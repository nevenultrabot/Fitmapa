'use client';

import { getSupabase } from './supabase';

/*
 * End-to-end šifrovanje poruka (SQL 019). Sve se dešava na uređaju; server dobija samo nečitljiv zapis.
 *
 * - Svaki nalog ima par ključeva (ECDH P-256). Privatni ključ živi na uređaju (IndexedDB, ne može da se izvuče).
 * - Rezervna kopija privatnog ključa je u bazi, zaključana KODOM ZA OPORAVAK (28 znakova = 140 bita).
 *   Kod se nikad ne šalje serveru. Na novom uređaju korisnik ga upiše i vidi stare poruke.
 * - Ključ razgovora obe strane izračunaju same: ECDH(moj privatni, tuđi javni) → HKDF → AES-GCM 256.
 * - Primalac još nema ključ? Poruka se zaključa samo za pošiljaoca, a njegov uređaj je ponovo
 *   zaključa za primaoca čim ga ovaj napravi (syncWaiting).
 * - Slika: šifruje se svojim, nasumičnim ključem koji putuje unutar šifrovane poruke.
 */

const enc = new TextEncoder();
const dec = new TextDecoder();
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // bez I, L, O, U — da se ne pomešaju pri prepisivanju
const CODE_LEN = 28;

const b64 = (buf) => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ───────────── ključevi na uređaju (IndexedDB) ─────────────
function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('fitmapa-poruke', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys', { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function dbRun(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('keys', mode);
      const req = fn(tx.objectStore('keys'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
const localKeys = async (userId) => (await dbRun('readonly', (s) => s.getAll())).filter((k) => k.userId === userId);
const saveLocal = (row) => dbRun('readwrite', (s) => s.put(row));
const dropLocal = (id) => dbRun('readwrite', (s) => s.delete(id));

// ───────────── kod za oporavak ─────────────
function newCode() {
  const r = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  return Array.from(r, (b) => ALPHABET[b & 31]).join(''); // 256 je deljivo sa 32, pa je svaki znak jednako verovatan
}
export const formatCode = (code) => (code || '').match(/.{1,4}/g)?.join('-') || '';
export const cleanCode = (s) =>
  (s || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '').slice(0, CODE_LEN);
export const isFullCode = (s) => cleanCode(s).length === CODE_LEN;

async function hkdf(secret, info) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}
const codeKey = (code, userId) => hkdf(enc.encode(code), `fitmapa-oporavak-v1|${userId}`);

async function seal(key, bytes, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, bytes);
  return { iv: b64(iv), ct: b64(ct) };
}
const unseal = (key, { iv, ct }, aad) =>
  crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(aad) }, key, unb64(ct));

const importPrivate = (pkcs8) => crypto.subtle.importKey('pkcs8', pkcs8, CURVE, false, ['deriveBits']);

// ───────────── stanje naloga na ovom uređaju ─────────────
let ring = null; // { userId, mine: Map(id → privatni), pubs: Map(id → {userId, key, active}), activeId }
const derived = new Map(); // izračunati ključevi razgovora

async function rpc(name, args) {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  return data;
}

export async function refreshKeys() {
  if (!ring) return;
  const r = ring;
  const rows = await rpc('chat_public_keys');
  const pubs = new Map();
  for (const k of rows || []) pubs.set(k.id, { userId: k.user_id, raw: k.public_key, active: k.active });
  r.pubs = pubs;
}

/** 'ready' = ima ključ · 'setup' = nalog nema ključ · 'locked' = ključ postoji, ali ne na ovom uređaju */
export async function keyState(userId) {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) return { state: 'unsupported' };
  const [server, local] = await Promise.all([rpc('my_chat_keys'), localKeys(userId)]);
  const active = (server || []).find((k) => k.active);
  const mine = new Map(local.map((k) => [k.id, k.privateKey]));
  if (active && mine.has(active.id)) {
    ring = { userId, mine, pubs: new Map(), activeId: active.id };
    await refreshKeys();
    return { state: 'ready', oldLocked: server.some((k) => !k.active && !mine.has(k.id)) };
  }
  ring = null;
  if (!active) return { state: 'setup', wasReset: (server || []).length > 0 };
  return { state: 'locked', resetRequested: Boolean(active.reset_requested_at) };
}

/** Napravi ključ za nalog. Vraća kod za oporavak (prikazuje se korisniku). */
export async function createKey(userId) {
  const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const publicKey = b64(await crypto.subtle.exportKey('raw', pair.publicKey));
  const code = newCode();
  const backup = JSON.stringify(await seal(await codeKey(code, userId), pkcs8, userId));
  const id = crypto.randomUUID();
  // prvo na uređaj, pa na server — da se ključ ne izgubi ako veza pukne između
  await saveLocal({ id, userId, privateKey: await importPrivate(pkcs8), code });
  const { error } = await getSupabase().rpc('register_chat_key', { p_id: id, p_public_key: publicKey, p_backup: backup });
  if (error) {
    // veza je mogla da pukne i POSLE upisa: obriši lokalni ključ samo ako ga server sigurno nema
    const rows = await rpc('my_chat_keys').catch(() => null);
    if (rows && !rows.some((k) => k.id === id)) await dropLocal(id);
    if (!rows?.some((k) => k.id === id)) throw error;
  }
  navigator.storage?.persist?.().catch(() => {});
  return code;
}

/** Otključaj ovaj uređaj kodom. Radi i sa kodom ranijeg (resetovanog) ključa. Vraća true/false. */
export async function unlock(userId, input) {
  const code = cleanCode(input);
  if (code.length !== CODE_LEN) return false;
  const key = await codeKey(code, userId);
  let ok = false;
  for (const k of (await rpc('my_chat_keys')) || []) {
    try {
      const pkcs8 = await unseal(key, JSON.parse(k.backup), userId);
      await saveLocal({ id: k.id, userId, privateKey: await importPrivate(pkcs8), code });
      ok = true;
    } catch {
      // kod nije za ovaj ključ
    }
  }
  if (ok) navigator.storage?.persist?.().catch(() => {});
  return ok;
}

/** Kod aktivnog ključa sačuvan na ovom uređaju (da može ponovo da se pogleda). */
export async function savedCode(userId) {
  const row = (await localKeys(userId)).find((k) => k.id === ring?.activeId);
  return row?.code || null;
}

// ───────────── šifrovanje poruka ─────────────
async function sharedKey(myKeyId, peerKeyId, convId) {
  const cacheKey = `${myKeyId}|${peerKeyId}|${convId}`;
  if (derived.has(cacheKey)) return derived.get(cacheKey);
  const priv = ring?.mine.get(myKeyId);
  if (!priv) return null;
  if (!ring.pubs.has(peerKeyId)) await refreshKeys();
  const peer = ring?.pubs.get(peerKeyId);
  if (!peer) return null;
  const pub = await crypto.subtle.importKey('raw', unb64(peer.raw), CURVE, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const key = await hkdf(bits, `fitmapa-poruke-v1|${convId}`);
  derived.set(cacheKey, key);
  return key;
}

// sve što je uz poruku čitljivo vezano je za zapis: server ne može da je premesti ili pripiše drugome
const aadOf = (m) => ['v1', m.conversation_id, m.sender_id, m.sender_key, m.recipient_key || '-', m.kind].join('|');

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
export const linksIn = (text) => ((text || '').match(URL_RE) || []).map((u) => u.replace(/[.,!?;:)\]]+$/, ''));

/** Zapis za tabelu messages. content: { text } ili { image } */
export async function encryptMessage(convId, otherId, content) {
  if (!ring) throw new Error('no_key');
  const recipient = [...ring.pubs].find(([, k]) => k.userId === otherId && k.active)?.[0] || null;
  const row = {
    conversation_id: convId,
    sender_id: ring.userId,
    sender_key: ring.activeId,
    recipient_key: recipient,
    kind: content.image ? 'image' : linksIn(content.text).length ? 'link' : 'text',
    image_path: content.image?.path || null,
  };
  const key = await sharedKey(ring.activeId, recipient || ring.activeId, convId);
  if (!key) throw new Error('no_key');
  const { iv, ct } = await seal(key, enc.encode(JSON.stringify(content)), aadOf(row));
  return { ...row, ciphertext: ct, iv };
}

/** Vraća poruku sa .text / .image, ili .state: 'waiting' (još nije zaključana za mene) / 'locked' (nemam ključ) */
export async function decryptMessage(m) {
  const mine = m.sender_id === ring?.userId;
  if (!mine && !m.recipient_key) return { ...m, state: 'waiting' };
  try {
    const key = await sharedKey(mine ? m.sender_key : m.recipient_key, mine ? m.recipient_key || m.sender_key : m.sender_key, m.conversation_id);
    if (!key) return { ...m, state: 'locked' };
    const content = JSON.parse(dec.decode(await unseal(key, { iv: m.iv, ct: m.ciphertext }, aadOf(m))));
    return { ...m, state: 'ok', text: content.text || '', image: content.image || null };
  } catch {
    return { ...m, state: 'locked' };
  }
}

// ───────────── poruke koje su čekale da primalac napravi ključ ─────────────
let syncing = null;
export function syncWaiting(userId) {
  if (syncing || !userId || !globalThis.indexedDB || !globalThis.crypto?.subtle) return syncing || Promise.resolve();
  syncing = (async () => {
    const rows = await rpc('my_waiting_messages');
    if (!rows?.length) return;
    if (ring?.userId !== userId && (await keyState(userId)).state !== 'ready') return;
    await refreshKeys();
    for (const m of rows) {
      const from = await sharedKey(m.sender_key, m.sender_key, m.conversation_id);
      const to = await sharedKey(m.sender_key, m.new_key, m.conversation_id);
      if (!from || !to) continue;
      const plain = await unseal(from, { iv: m.iv, ct: m.ciphertext }, aadOf(m)).catch(() => null);
      if (!plain) continue;
      const { iv, ct } = await seal(to, plain, aadOf({ ...m, recipient_key: m.new_key }));
      await rpc('seal_message', { p_id: m.id, p_ciphertext: ct, p_iv: iv, p_recipient_key: m.new_key });
    }
  })()
    .catch(() => {}) // pokušaće ponovo pri sledećem otvaranju
    .finally(() => {
      syncing = null;
    });
  return syncing;
}

// ───────────── slike ─────────────
export async function encryptBlob(blob) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await blob.arrayBuffer());
  return {
    file: new Blob([ct], { type: 'application/octet-stream' }),
    secret: { key: b64(raw), iv: b64(iv), type: blob.type || 'image/jpeg' },
  };
}
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif'];
export async function decryptBlob(blob, secret) {
  const key = await crypto.subtle.importKey('raw', unb64(secret.key), 'AES-GCM', false, ['decrypt']);
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(secret.iv) }, key, await blob.arrayBuffer());
  return new Blob([data], { type: IMAGE_TYPES.includes(secret.type) ? secret.type : 'image/jpeg' });
}
