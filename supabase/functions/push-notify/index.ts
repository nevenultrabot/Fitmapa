// Gymby — slanje push obaveštenja (Supabase Edge Function "push-notify").
// Treneru: novi trening, zahtev, klijent otkazao. Vežbaču: trener otkazao trening.
// Obema stranama: nova poruka u chatu (SQL 018, kind = 'message').
// Tekst je na jeziku primaoca (profiles.language: sr / en).
//
// Poziva je baza (okidač na tabeli bookings) sa { event_id }. Funkcija:
//   1. uzme taj događaj iz push_events, samo ako još nije poslat i nije stariji od 10 min
//      (zato ne treba nikakva lozinka — niko ne može da pošalje nešto što baza nije tražila),
//   2. pročita rezervaciju i pretplate primaoca (trener, ili vežbač kad trener otkaže),
//   3. pošalje šifrovano obaveštenje na svaki njegov uređaj (Web Push standard).
//
// Tajna: VAPID_PRIVATE_KEY (Edge Functions → Secrets). Javni ključ je ispod i u lib/push.js.
// Podešavanje funkcije: "Verify JWT" mora biti ISKLJUČENO.

const VAPID_PUBLIC_KEY = 'BAte5mm2msJAUllv1S5yd_Flwl3mm5V1ruAr9R8L-NOWGWNMP9W_g4H_BZByRntje-fOac1Y3txPIRhVZM31ddQ';
const VAPID_SUBJECT = 'https://fitmapa.vercel.app';
const SITE = 'https://fitmapa.vercel.app';

const enc = new TextEncoder();

export function b64uDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
export function b64uEncode(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// RFC 8291 (aes128gcm). `fixed` služi samo za proveru sa primerom iz standarda.
export async function encryptPayload(payload, p256dh, authSecret, fixed) {
  const uaPublic = b64uDecode(p256dh);
  const auth = b64uDecode(authSecret);

  let asPrivate, asPublic;
  if (fixed) {
    asPublic = b64uDecode(fixed.publicKey);
    asPrivate = await crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', d: fixed.privateKey, x: b64uEncode(asPublic.slice(1, 33)), y: b64uEncode(asPublic.slice(33)) },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
  } else {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  }

  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));

  const ikm = await hkdf(auth, ecdhSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = fixed ? b64uDecode(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2])))
  );

  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

// RFC 8292 (VAPID): potpis koji dokazuje push servisu da poruka stiže od Gymby-ja
export async function vapidHeader(endpoint, publicKey, privateKey, subject) {
  const pub = b64uDecode(publicKey);
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: privateKey, x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33)) },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const head = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64uEncode(
    enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }))
  );
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64uEncode(sig)}, k=${publicKey}`;
}

// Adresu uređaja upisuje korisnik, pa se prihvataju samo pravi push servisi (Google, Apple, Mozilla, Microsoft).
// Bez ovoga bi neko mogao da natera server da šalje zahteve na proizvoljnu adresu.
const PUSH_HOSTS = /(^|\.)(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function isPushEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

export async function sendPush(sub, message, privateKey) {
  if (!isPushEndpoint(sub.endpoint)) return new Response(null, { status: 410 }); // 410 = pretplata se briše
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), sub.p256dh, sub.auth);
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint, VAPID_PUBLIC_KEY, privateKey, VAPID_SUBJECT),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body,
  });
}

function when(iso, lang) {
  const en = lang === 'en';
  const p = Object.fromEntries(
    new Intl.DateTimeFormat(en ? 'en-GB' : 'sr-Latn-RS', {
      timeZone: 'Europe/Belgrade',
      weekday: 'short',
      day: 'numeric',
      month: en ? 'short' : 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value])
  );
  return en ? `${p.weekday} ${p.day} ${p.month} at ${p.hour}:${p.minute}` : `${p.weekday} ${p.day}.${p.month}. u ${p.hour}:${p.minute}`;
}

// Tekstovi na jeziku primaoca (profiles.language, SQL 015): 'sr' ili 'en'
const TEXT = {
  sr: {
    client: 'Klijent',
    trainer: 'Trener',
    request: (who) => `Zahtev za trening: ${who}`,
    requestBody: 'Potvrdi ili odbij u roku od 12h.',
    cancelled: (who) => `Otkazan trening: ${who}`,
    clientCancelledBody: 'Termin je ponovo slobodan.',
    trainerCancelledBody: 'Trener je otkazao termin.',
    booked: (who) => `Novi trening: ${who}`,
    someone: 'Nova poruka',
  },
  en: {
    client: 'Client',
    trainer: 'Trainer',
    request: (who) => `Session request: ${who}`,
    requestBody: 'Accept or decline within 12h.',
    cancelled: (who) => `Session cancelled: ${who}`,
    clientCancelledBody: 'The slot is free again.',
    trainerCancelledBody: 'Your trainer cancelled the session.',
    booked: (who) => `New session: ${who}`,
    someone: 'New message',
  },
};

export function buildMessage(kind, b, lang = 'sr') {
  const t = TEXT[lang] || TEXT.sr;
  const who = b.client?.full_name || t.client;
  const place = b.place?.name || b.slots?.gyms?.name || '';
  const at = b.slots?.starts_at ? when(b.slots.starts_at, lang) : '';
  if (kind === 'request')
    return { title: t.request(who), body: `${at} · ${place}. ${t.requestBody}`, url: '/panel', tag: b.id };
  if (kind === 'client_cancelled')
    return { title: t.cancelled(who), body: `${at} · ${place}. ${t.clientCancelledBody}`, url: '/panel', tag: b.id };
  if (kind === 'trainer_cancelled') {
    const trainer = b.trainer?.profiles?.full_name || t.trainer;
    return { title: t.cancelled(trainer), body: `${at} · ${place}. ${t.trainerCancelledBody}`, url: '/moji-termini', tag: b.id };
  }
  return { title: t.booked(who), body: `${at} · ${place}`, url: '/panel', tag: b.id };
}

// nova poruka u chatu → primalac (druga strana razgovora)
async function sendMessagePush(messageId, rest, privateKey) {
  const [m] = await rest(
    `messages?id=eq.${messageId}&select=id,sender_id,conversation_id,sender:profiles!messages_sender_id_fkey(full_name),conv:conversations(trainer_id,client_id)`
  ).then((r) => r.json());
  if (!m?.conv) return new Response('no message');
  const to = m.conv.trainer_id === m.sender_id ? m.conv.client_id : m.conv.trainer_id;
  const lang = await langOf(rest, to);
  const t = TEXT[lang] || TEXT.sr;
  const message = {
    title: m.sender?.full_name || t.someone,
    body: t.someone, // poruke su end-to-end šifrovane (SQL 019): server ne zna šta piše
    url: `/poruke?c=${m.conversation_id}`,
    tag: `chat-${m.conversation_id}`,
  };
  const sent = await deliver(rest, to, message, privateKey);
  return new Response(JSON.stringify({ sent }), { headers: { 'Content-Type': 'application/json' } });
}

function langOf(rest, to) {
  return rest(`profiles?id=eq.${to}&select=language`)
    .then((r) => (r.ok ? r.json() : []))
    .then((rows) => (rows?.[0]?.language === 'en' ? 'en' : 'sr'))
    .catch(() => 'sr');
}

// pošalje obaveštenje na sve uređaje primaoca; odjavljene uređaje briše
async function deliver(rest, to, message, privateKey) {
  const subs = await rest(`push_subscriptions?user_id=eq.${to}&select=id,endpoint,p256dh,auth`).then((r) => r.json());
  let sent = 0;
  for (const sub of subs || []) {
    try {
      const res = await sendPush(sub, message, privateKey);
      if (res.status === 404 || res.status === 410) {
        await rest(`push_subscriptions?id=eq.${sub.id}`, { method: 'DELETE' }); // uređaj se odjavio
      } else if (res.ok) {
        sent++;
      } else {
        console.log('push odbijen', res.status, await res.text());
      }
    } catch (e) {
      console.log('push greška', String(e));
    }
  }
  return sent;
}

async function handle(req) {
  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!url || !service || !privateKey) return new Response('missing config', { status: 500 });

  const { event_id } = await req.json().catch(() => ({}));
  if (!event_id) return new Response('bad request', { status: 400 });

  const rest = (path, init = {}) =>
    fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });

  // preuzmi događaj samo jednom
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const claimed = await rest(
    `push_events?id=eq.${Number(event_id)}&sent_at=is.null&created_at=gte.${since}&select=booking_id,message_id,kind`,
    { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ sent_at: new Date().toISOString() }) }
  ).then((r) => r.json());
  const ev = Array.isArray(claimed) ? claimed[0] : null;
  if (!ev) return new Response('nothing to send');
  if (ev.kind === 'message') return sendMessagePush(ev.message_id, rest, privateKey);

  const [booking] = await rest(
    `bookings?id=eq.${ev.booking_id}&select=id,trainer_id,client_id,place:gyms(name),slots(starts_at,gyms(name)),client:profiles!bookings_client_id_fkey(full_name),trainer:trainers(profiles!trainers_id_fkey(full_name))`
  ).then((r) => r.json());
  if (!booking) return new Response('no booking');

  const to = ev.kind === 'trainer_cancelled' ? booking.client_id : booking.trainer_id;
  const subs = await rest(`push_subscriptions?user_id=eq.${to}&select=id,endpoint,p256dh,auth`).then((r) => r.json());
  // jezik primaoca (SQL 015); ako kolona još ne postoji ili nešto zapne → srpski
  const lang = await rest(`profiles?id=eq.${to}&select=language`)
    .then((r) => (r.ok ? r.json() : []))
    .then((rows) => (rows?.[0]?.language === 'en' ? 'en' : 'sr'))
    .catch(() => 'sr');
  const message = buildMessage(ev.kind, booking, lang);

  // broj nepročitanih → telefon ga stavi na ikonicu aplikacije (SQL 010: unseen_count)
  const badge = await rest('rpc/unseen_count', { method: 'POST', body: JSON.stringify({ p_user: to }) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (typeof badge === 'number') message.badge = badge;

  let sent = 0;
  for (const sub of subs || []) {
    try {
      const res = await sendPush(sub, message, privateKey);
      if (res.status === 404 || res.status === 410) {
        await rest(`push_subscriptions?id=eq.${sub.id}`, { method: 'DELETE' }); // uređaj se odjavio
      } else if (res.ok) {
        sent++;
      } else {
        console.log('push odbijen', res.status, await res.text());
      }
    } catch (e) {
      console.log('push greška', String(e));
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { 'Content-Type': 'application/json' } });
}

if (typeof Deno !== 'undefined') Deno.serve(handle);

