'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FiArrowLeft, FiEdit, FiImage, FiKey, FiLock, FiSearch, FiSend, FiX } from 'react-icons/fi';
import Avatar from '@/components/Avatar';
import Lightbox from '@/components/Lightbox';
import ChatGate, { CodeModal } from '@/components/ChatGate';
import ChatInfo from '@/components/ChatInfo';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { loadTrainers } from '@/lib/data';
import { chatImageUrl, uploadChatImage } from '@/lib/chat';
import { decryptMessage, encryptMessage, keyState, linksIn, refreshKeys, savedCode, syncWaiting } from '@/lib/e2e';
import { fold } from '@/lib/format';
import { useT } from '@/lib/i18n';

// Poruke: lista razgovora levo, razgovor desno (na telefonu jedno pa drugo).
// /poruke?c=<razgovor> otvara razgovor, /poruke?t=<trener> započinje razgovor sa trenerom.
// Poruke su end-to-end šifrovane (lib/e2e.js): baza čuva samo nečitljiv zapis.
export default function PorukePage() {
  const L = useT();
  return (
    <Suspense fallback={<div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>}>
      <Poruke />
    </Suspense>
  );
}

const PAGE = 40; // koliko poruka se učita odjednom
const COLS = 'id, conversation_id, kind, ciphertext, iv, image_path, sender_id, sender_key, recipient_key, created_at';
const openAll = (rows) => Promise.all((rows || []).map(decryptMessage));

function Poruke() {
  const L = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { loading, user, profile } = useSession();
  const activeId = params.get('c');
  const startWith = params.get('t');
  const [convs, setConvs] = useState(null);
  const [picker, setPicker] = useState(false);
  const [err, setErr] = useState('');
  const [gate, setGate] = useState(null); // stanje ključa na ovom uređaju
  const [codeOpen, setCodeOpen] = useState(null);
  const userId = user?.id;
  const ready = gate?.state === 'ready';

  const checkKey = useCallback(async () => {
    try {
      setGate(await keyState(userId));
    } catch (e) {
      setGate({ state: 'error', text: errorMessage(e) });
    }
  }, [userId]);
  useEffect(() => {
    if (userId) checkKey();
  }, [userId, checkKey]);
  // ekran sa kodom: kad se korisnik vrati u aplikaciju, proveri da li je administrator u međuvremenu resetovao ključ
  const waitingForCode = gate?.state === 'locked';
  useEffect(() => {
    if (!waitingForCode) return undefined;
    const again = () => document.visibilityState === 'visible' && checkKey();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [waitingForCode, checkKey]);

  const loadConvs = useCallback(async () => {
    const [{ data, error }] = await Promise.all([getSupabase().rpc('my_conversations'), refreshKeys().catch(() => {})]);
    if (error) setErr(errorMessage(error));
    // pregled poslednje poruke otključava uređaj
    setConvs(await Promise.all((data || []).map(async (c) => ({ ...c, last: c.last_message ? await decryptMessage(c.last_message) : null }))));
  }, []);

  useEffect(() => {
    if (!userId || !ready) return undefined;
    loadConvs();
    const supabase = getSupabase();
    const channel = supabase
      .channel(`convs-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => loadConvs())
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [userId, ready, loadConvs]);

  const open = useCallback(
    async (otherId) => {
      setErr('');
      const { data, error } = await getSupabase().rpc('start_conversation', { p_other: otherId });
      if (error) return setErr(errorMessage(error));
      setPicker(false);
      await loadConvs();
      router.replace(`/poruke?c=${data}`, { scroll: false });
    },
    [router, loadConvs]
  );

  // /poruke?t=<trener> (npr. sa profila trenera)
  useEffect(() => {
    if (ready && startWith) open(startWith);
  }, [ready, startWith, open]);

  if (loading) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;
  if (!user)
    return (
      <div className="page narrow chat-guest">
        <h1>{L('Poruke', 'Messages')}</h1>
        <p className="muted">{L('Prijavi se da bi se dopisivao sa trenerima.', 'Sign in to message trainers.')}</p>
        <Link href="/prijava?next=/poruke" className="btn btn-accent">{L('Prijava', 'Sign in')}</Link>
      </div>
    );

  if (!gate) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;
  if (gate.state === 'error')
    return (
      <div className="page narrow chat-guest">
        <h1>{L('Poruke', 'Messages')}</h1>
        <p className="form-error">{gate.text}</p>
        <button type="button" className="btn btn-accent" onClick={checkKey}>{L('Pokušaj ponovo', 'Try again')}</button>
      </div>
    );
  if (!ready) return <ChatGate key={gate.state} userId={user.id} info={gate} onReady={checkKey} />;

  const isTrainer = profile?.role === 'trainer';
  const active = convs?.find((c) => c.id === activeId) || null;

  return (
    <div className={`page chat-page${activeId ? ' has-thread' : ''}`}>
      <div className="chat-shell">
        <aside className="chat-list" aria-label={L('Razgovori', 'Conversations')}>
          <div className="chat-list-head">
            <h1>{L('Poruke', 'Messages')}</h1>
            <button
              type="button"
              className="chat-icon-btn chat-key-btn"
              onClick={async () => setCodeOpen({ code: await savedCode(user.id).catch(() => null) })}
              aria-label={L('Kod za oporavak', 'Recovery code')}
              title={L('Kod za oporavak', 'Recovery code')}
            >
              <FiKey aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-small btn-accent" onClick={() => setPicker(true)}>
              <FiEdit aria-hidden="true" /> {L('Nova poruka', 'New message')}
            </button>
          </div>
          {err && <p className="form-error">{err}</p>}
          {convs === null ? (
            <p className="muted chat-pad">{L('Učitavam…', 'Loading…')}</p>
          ) : convs.length === 0 ? (
            <div className="chat-empty-list">
              <p>{isTrainer ? L('Još nema poruka. Kad ti vežbač piše, razgovor će se pojaviti ovde.', 'No messages yet. When a client writes to you, the conversation shows up here.') : L('Još nema poruka. Piši treneru i pitaj šta te zanima.', 'No messages yet. Write to a trainer and ask anything.')}</p>
            </div>
          ) : (
            <ul className="chat-convs">
              {convs.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`chat-conv${c.id === activeId ? ' on' : ''}${c.unread > 0 ? ' unread' : ''}`}
                    onClick={() => router.push(`/poruke?c=${c.id}`, { scroll: false })}
                  >
                    <Avatar url={c.other_avatar} name={c.other_name} size="sm" />
                    <span className="chat-conv-text">
                      <span className="chat-conv-top">
                        <strong>{c.other_name || L('Korisnik', 'User')}</strong>
                        <time>{shortWhen(c.last_message_at, L)}</time>
                      </span>
                      <span className="chat-conv-last">
                        {c.last_sender === user.id ? L('Ti: ', 'You: ') : ''}
                        {preview(c.last, L)}
                      </span>
                    </span>
                    {c.unread > 0 && <span className="tab-badge">{c.unread}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="chat-thread">
          {activeId ? (
            <Thread
              key={activeId}
              convId={activeId}
              conv={active}
              me={user.id}
              onStale={checkKey}
              onBack={() => router.push('/poruke', { scroll: false })}
            />
          ) : (
            <div className="chat-placeholder">
              <p className="muted">{L('Izaberi razgovor ili započni novi.', 'Pick a conversation or start a new one.')}</p>
            </div>
          )}
        </section>
      </div>

      {picker && <Picker isTrainer={isTrainer} me={user.id} onPick={open} onClose={() => setPicker(false)} />}
      {codeOpen && (
        <CodeModal
          userId={user.id}
          code={codeOpen.code}
          oldLocked={gate.oldLocked}
          onClose={() => setCodeOpen(null)}
          onUnlocked={() => window.location.reload()}
        />
      )}
    </div>
  );
}

// ───────────── jedan razgovor ─────────────
function preview(m, L) {
  if (!m) return L('Započet razgovor', 'Conversation started');
  if (m.state === 'waiting') return L('🔒 Čeka da se otključa', '🔒 Waiting to be unlocked');
  if (m.state === 'locked') return L('🔒 Zaključana poruka', '🔒 Locked message');
  return m.image ? L('📷 Slika', '📷 Photo') : m.text;
}

function Thread({ convId, conv, me, onBack, onStale }) {
  const L = useT();
  const [msgs, setMsgs] = useState(null);
  const [more, setMore] = useState(false);
  const [otherRead, setOtherRead] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState(null);
  const [info, setInfo] = useState(false); // Pretraga / Mediji / Linkovi
  const [flash, setFlash] = useState(null); // poruka nađena pretragom
  const scroller = useRef(null);
  const inner = useRef(null);
  const fileRef = useRef(null);
  const stick = useRef(true); // drži dno razgovora u vidu (osim kad korisnik čita starije)
  const iAmTrainer = conv?.i_am_trainer;

  useEffect(() => {
    if (conv) setOtherRead(conv.other_read_at);
  }, [conv]);

  const markRead = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    getSupabase()
      .rpc('mark_conversation_read', { p_conv: convId })
      .then(() => window.dispatchEvent(new Event('fitmapa:poruke-procitane')), () => {});
  }, [convId]);

  const add = useCallback((list) => {
    setMsgs((cur) => {
      const byId = new Map((cur || []).map((m) => [m.id, m]));
      // nova verzija iste poruke (otključana kasnije) menja staru; već otključana ostaje
      for (const m of list) if (byId.get(m.id)?.state !== 'ok' || m.state === 'ok') byId.set(m.id, m);
      return [...byId.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    });
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    let alive = true;
    supabase
      .from('messages')
      .select(COLS)
      .eq('conversation_id', convId)
      .order('created_at', { ascending: false })
      .limit(PAGE)
      .then(async ({ data, error }) => {
        const list = await openAll(data);
        if (!alive) return;
        if (error) setErr(errorMessage(error));
        add(list); // ne setMsgs: u međuvremenu je mogla da stigne nova
        setMore((data || []).length === PAGE);
        markRead();
      });

    const channel = supabase
      .channel(`chat-${convId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, async ({ new: m }) => {
        const list = await openAll([m]);
        if (!alive) return;
        add(list);
        if (m.sender_id !== me) markRead();
      })
      // poruka koja je čekala moj ključ: pošiljalac ju je sada zaključao za mene
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, async ({ new: m }) => {
        const list = await openAll([m]);
        if (alive) add(list);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${convId}` }, ({ new: c }) => {
        setOtherRead(c.trainer_id === me ? c.client_read_at : c.trainer_read_at);
        syncWaiting(me);
      })
      .subscribe();
    const onVisible = () => document.visibilityState === 'visible' && markRead();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [convId, me, add, markRead]);

  // nova poruka → skroluj na dno (ako je korisnik već bio pri dnu ili je on poslao)
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  // kad se slike učitaju (pa razgovor naraste), ostani na dnu
  useEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      const sc = scroller.current;
      if (sc && stick.current) sc.scrollTop = sc.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toBottomIfStuck = useCallback(() => {
    const sc = scroller.current;
    if (sc && stick.current) sc.scrollTop = sc.scrollHeight;
  }, []);

  const onScroll = () => {
    const el = scroller.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  async function loadOlder() {
    if (!msgs?.length) return;
    const el = scroller.current;
    const before = el ? el.scrollHeight : 0;
    const { data } = await getSupabase()
      .from('messages')
      .select(COLS)
      .eq('conversation_id', convId)
      .lt('created_at', msgs[0].created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE);
    stick.current = false;
    add(await openAll(data));
    setMore((data || []).length === PAGE);
    requestAnimationFrame(() => el && (el.scrollTop = el.scrollHeight - before));
  }

  // cela istorija razgovora, otključana na uređaju (za Pretragu / Medije / Linkove)
  async function loadAll() {
    const all = [];
    let before = null;
    for (;;) {
      let query = getSupabase().from('messages').select(COLS).eq('conversation_id', convId);
      if (before) query = query.lt('created_at', before);
      const { data, error } = await query.order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      all.push(...(await openAll(data)));
      if (data.length < 500) break;
      before = data[data.length - 1].created_at;
    }
    return all.reverse();
  }

  // skok na poruku iz pretrage: učitaj sve od nje do danas, pa skroluj i kratko je istakni
  async function jumpTo(target) {
    setInfo(false);
    stick.current = false;
    if (!msgs?.some((m) => m.id === target.id)) {
      add(await loadAll());
      setMore(false);
    }
    setFlash(target.id);
    setTimeout(() => document.getElementById(`msg-${target.id}`)?.scrollIntoView({ block: 'center' }), 60);
    setTimeout(() => setFlash(null), 2200);
  }

  async function post(content) {
    const attempt = async () =>
      getSupabase().from('messages').insert(await encryptMessage(convId, conv.other_id, content)).select(COLS).single();
    let { data, error } = await attempt();
    if (error?.message?.includes('stale_key')) {
      await refreshKeys(); // druga strana je u međuvremenu napravila (nov) ključ
      ({ data, error } = await attempt());
      if (error?.message?.includes('stale_key')) onStale(); // moj ključ je resetovan
    }
    if (error) throw error;
    stick.current = true;
    add(await openAll([data]));
  }

  async function send() {
    const body = text.trim();
    if (!body || busy || !conv) return;
    setBusy(true);
    setErr('');
    try {
      await post({ text: body });
      setText('');
    } catch (error) {
      setErr(errorMessage(error));
    }
    setBusy(false);
  }

  async function pickImage(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !conv) return;
    setBusy(true);
    setErr('');
    try {
      await post({ image: await uploadChatImage(convId, file) });
    } catch (error) {
      setErr(errorMessage(error));
    }
    setBusy(false);
  }

  const onKey = (e) => {
    // računar: Enter šalje, Shift+Enter novi red; telefon: Enter je novi red (dugme šalje)
    if (e.key === 'Enter' && !e.shiftKey && window.matchMedia?.('(hover: hover)').matches) {
      e.preventDefault();
      send();
    }
  };

  const lastMine = useMemo(() => [...(msgs || [])].reverse().find((m) => m.sender_id === me), [msgs, me]);
  const keyChanges = useMemo(() => {
    const out = new Set();
    let last = null;
    for (const m of msgs || []) {
      const theirs = m.sender_id === me ? m.recipient_key : m.sender_key;
      if (theirs && last && theirs !== last) out.add(m.id);
      if (theirs) last = theirs;
    }
    return out;
  }, [msgs, me]);
  const otherIsTrainer = conv && !iAmTrainer;

  return (
    <div className="chat-thread-inner">
      <header className="chat-thread-head">
        <button type="button" className="chat-back" onClick={onBack} aria-label={L('Nazad na razgovore', 'Back to conversations')}>
          <FiArrowLeft aria-hidden="true" />
        </button>
        {conv && <Avatar url={conv.other_avatar} name={conv.other_name} size="sm" />}
        <div className="chat-thread-who">
          <strong>{conv?.other_name || ' '}</strong>
          {otherIsTrainer && (
            <Link href={`/trener/${conv.other_id}`}>{L('Profil trenera i termini →', 'Trainer profile and slots →')}</Link>
          )}
          {conv && iAmTrainer && <span className="muted">{L('Vežbač', 'Client')}</span>}
        </div>
        <button type="button" className="chat-icon-btn chat-info-btn" onClick={() => setInfo(true)} aria-label={L('Pretraga, mediji i linkovi', 'Search, media and links')} title={L('Pretraga, mediji i linkovi', 'Search, media and links')}>
          <FiSearch aria-hidden="true" />
        </button>
      </header>

      <div className="chat-msgs" ref={scroller} onScroll={onScroll}>
        <div ref={inner}>
        {!more && msgs !== null && (
          <p className="chat-e2e"><FiLock aria-hidden="true" /> {L('Poruke su zaključane. Čitate ih samo vas dvoje, ne i FitMapa.', 'Messages are locked. Only the two of you can read them, not FitMapa.')}</p>
        )}
        {more && (
          <button type="button" className="chat-older" onClick={loadOlder}>
            {L('Učitaj starije poruke', 'Load older messages')}
          </button>
        )}
        {msgs === null ? (
          <p className="muted chat-pad">{L('Učitavam…', 'Loading…')}</p>
        ) : msgs.length === 0 ? (
          <p className="muted chat-pad chat-first">{L('Napiši prvu poruku 👋', 'Write the first message 👋')}</p>
        ) : (
          msgs.map((m, i) => {
            const mine = m.sender_id === me;
            const day = dayLabel(m.created_at, L);
            const showDay = i === 0 || dayLabel(msgs[i - 1].created_at, L) !== day;
            // ključ druge strane se razlikuje od prethodnog poznatog → javi (reset ili nov nalog za poruke)
            const newKey = keyChanges.has(m.id);
            return (
              <div key={m.id} id={`msg-${m.id}`} className={`chat-row-wrap${flash === m.id ? ' flash' : ''}`}>
                {showDay && <div className="chat-day"><span>{day}</span></div>}
                {newKey && <p className="chat-e2e"><FiKey aria-hidden="true" /> {L(`${conv?.other_name || 'Druga strana'}: ključ za poruke je promenjen.`, `${conv?.other_name || 'The other person'}: message key changed.`)}</p>}
                <div className={`chat-row${mine ? ' mine' : ''}`}>
                  <div className={`chat-bubble${m.image ? ' has-img' : ''}`}>
                    {m.image && <ChatImage image={m.image} onOpen={setZoom} onLoad={toBottomIfStuck} />}
                    {m.text && <ChatText text={m.text} />}
                    {m.state === 'waiting' && <span className="chat-text chat-locked"><FiLock aria-hidden="true" /> {L(`Poslato pre nego što su ti poruke bile uključene. Otključaće se kad ${conv?.other_name || 'pošiljalac'} sledeći put otvori FitMapu.`, `Sent before you turned on messages. It unlocks the next time ${conv?.other_name || 'the sender'} opens FitMapa.`)}</span>}
                    {m.state === 'locked' && <span className="chat-text chat-locked"><FiLock aria-hidden="true" /> {L('Zaključano starim ključem.', 'Locked with an old key.')}</span>}
                    <time>{hhmm(m.created_at)}</time>
                  </div>
                </div>
                {mine && lastMine?.id === m.id && (
                  <div className="chat-seen">
                    {otherRead && Date.parse(otherRead) >= Date.parse(m.created_at) ? L('Pročitano', 'Read') : L('Poslato', 'Sent')}
                    {!m.recipient_key && ` · ${L('čeka da uključi poruke', 'waiting for them to turn on messages')}`}
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
      </div>

      {err && <p className="form-error chat-err">{err}</p>}
      {conv && !conv.other_has_key && (
        <p className="chat-nokey">
          {L(`${conv.other_name || 'Druga strana'} još nije uključio/la poruke. Piši slobodno: poruke će se otključati kad ih uključi i kad ti posle toga otvoriš FitMapu.`, `${conv.other_name || 'The other person'} has not turned on messages yet. Write anyway: your messages unlock once they do and you open FitMapa after that.`)}
        </p>
      )}
      <form
        className="chat-compose"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <button type="button" className="chat-icon-btn" onClick={() => fileRef.current?.click()} disabled={busy} aria-label={L('Pošalji sliku', 'Send a photo')}>
          <FiImage aria-hidden="true" />
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickImage} />
        <textarea
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder={L('Poruka…', 'Message…')}
          maxLength={4000}
          aria-label={L('Poruka', 'Message')}
        />
        <button type="submit" className="chat-send" disabled={busy || !text.trim()} aria-label={L('Pošalji', 'Send')}>
          <FiSend aria-hidden="true" />
        </button>
      </form>

      {info && (
        <ChatInfo
          loadAll={loadAll}
          me={me}
          otherName={conv?.other_name || ''}
          when={(iso) => shortWhen(iso, L)}
          ImageView={ChatImage}
          onJump={jumpTo}
          onZoom={setZoom}
          onClose={() => !zoom && setInfo(false)}
        />
      )}
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

// tekst poruke sa klikabilnim linkovima (samo http/https)
function ChatText({ text }) {
  const parts = [];
  let rest = text;
  for (const url of linksIn(text)) {
    const at = rest.indexOf(url);
    parts.push(rest.slice(0, at), <a key={parts.length} href={url} target="_blank" rel="noopener noreferrer">{url}</a>);
    rest = rest.slice(at + url.length);
  }
  return <span className="chat-text">{parts}{rest}</span>;
}

function ChatImage({ image, onOpen, onLoad }) {
  const L = useT();
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    chatImageUrl(image).then(
      (u) => alive && setUrl(u),
      () => alive && setFailed(true)
    );
    return () => {
      alive = false;
    };
  }, [image]);
  if (failed) return <span className="chat-img chat-img-wait chat-img-bad">{L('Slika nije učitana', 'Photo did not load')}</span>;
  if (!url) return <span className="chat-img chat-img-wait" />;
  return (
    <button type="button" className="chat-img" onClick={() => onOpen(url)}>
      <img src={url} alt="" onLoad={onLoad} />
    </button>
  );
}

// ───────────── nova poruka: izbor trenera (vežbač) ili vežbača (trener) ─────────────
function Picker({ isTrainer, me, onPick, onClose }) {
  const L = useT();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    if (isTrainer) {
      getSupabase()
        .rpc('trainer_client_list', { p_trainer_id: me })
        .then(({ data }) => alive && setList((data || []).map((c) => ({ id: c.client_id, name: c.full_name, avatar: null, sub: L('Vežbač', 'Client') }))));
    } else {
      loadTrainers().then(
        (data) =>
          alive &&
          setList(
            (data || [])
              .filter((t) => t.id !== me)
              .map((t) => ({ id: t.id, name: t.profiles?.full_name, avatar: t.avatar_url, sub: (t.trainer_gyms || []).map((g) => g.gyms?.name).filter(Boolean).join(', ') }))
          )
      );
    }
    return () => {
      alive = false;
    };
  }, [isTrainer, me, L]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = (list || []).filter((p) => fold(p.name).includes(fold(q.trim())));

  return (
    <div className="chat-picker-bg" onClick={onClose}>
      <div className="chat-picker" role="dialog" aria-modal="true" aria-label={L('Nova poruka', 'New message')} onClick={(e) => e.stopPropagation()}>
        <div className="chat-picker-head">
          <strong>{isTrainer ? L('Piši vežbaču', 'Message a client') : L('Piši treneru', 'Message a trainer')}</strong>
          <button type="button" className="chat-icon-btn" onClick={onClose} aria-label={L('Zatvori', 'Close')}>
            <FiX aria-hidden="true" />
          </button>
        </div>
        <label className="chat-search">
          <FiSearch aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Traži po imenu', 'Search by name')} autoFocus />
        </label>
        <ul className="chat-picker-list">
          {list === null ? (
            <li className="muted chat-pad">{L('Učitavam…', 'Loading…')}</li>
          ) : shown.length === 0 ? (
            <li className="muted chat-pad">{isTrainer && list.length === 0 ? L('Još nemaš vežbače.', 'You have no clients yet.') : L('Nema rezultata.', 'No results.')}</li>
          ) : (
            shown.map((p) => (
              <li key={p.id}>
                <button type="button" className="chat-conv" onClick={() => onPick(p.id)}>
                  <Avatar url={p.avatar} name={p.name} size="sm" />
                  <span className="chat-conv-text">
                    <strong>{p.name}</strong>
                    {p.sub && <span className="chat-conv-last">{p.sub}</span>}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}

// ───────────── vreme ─────────────
const pad = (n) => String(n).padStart(2, '0');
function hhmm(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
const DAYS_SR = ['nedelja', 'ponedeljak', 'utorak', 'sreda', 'četvrtak', 'petak', 'subota'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayLabel(iso, L) {
  const d = new Date(iso);
  const now = new Date();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return L('Danas', 'Today');
  if (sameDay(d, y)) return L('Juče', 'Yesterday');
  return L(`${DAYS_SR[d.getDay()]}, ${d.getDate()}. ${d.getMonth() + 1}.`, `${DAYS_EN[d.getDay()]}, ${d.getDate()} ${MON_EN[d.getMonth()]}`);
}
function shortWhen(iso, L) {
  if (!iso) return '';
  const d = new Date(iso);
  if (sameDay(d, new Date())) return hhmm(iso);
  if ((Date.now() - d.getTime()) / 86400000 < 6) return L(DAYS_SR[d.getDay()].slice(0, 3), DAYS_EN[d.getDay()].slice(0, 3));
  return L(`${d.getDate()}. ${d.getMonth() + 1}.`, `${d.getDate()} ${MON_EN[d.getMonth()]}`);
}
