'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FiArrowLeft, FiEdit, FiImage, FiSearch, FiSend, FiX } from 'react-icons/fi';
import Avatar from '@/components/Avatar';
import Lightbox from '@/components/Lightbox';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { loadTrainers } from '@/lib/data';
import { chatImageUrl, uploadChatImage } from '@/lib/chat';
import { useT } from '@/lib/i18n';

// Poruke: lista razgovora levo, razgovor desno (na telefonu jedno pa drugo).
// /poruke?c=<razgovor> otvara razgovor, /poruke?t=<trener> započinje razgovor sa trenerom.
export default function PorukePage() {
  const L = useT();
  return (
    <Suspense fallback={<div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>}>
      <Poruke />
    </Suspense>
  );
}

const PAGE = 40; // koliko poruka se učita odjednom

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

  const loadConvs = useCallback(async () => {
    const { data, error } = await getSupabase().rpc('my_conversations');
    if (error) setErr(errorMessage(error));
    setConvs(data || []);
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    loadConvs();
    const supabase = getSupabase();
    const channel = supabase
      .channel(`convs-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => loadConvs())
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [user, loadConvs]);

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
    if (user && startWith) open(startWith);
  }, [user, startWith, open]);

  if (loading) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;
  if (!user)
    return (
      <div className="page narrow chat-guest">
        <h1>{L('Poruke', 'Messages')}</h1>
        <p className="muted">{L('Prijavi se da bi se dopisivao sa trenerima.', 'Sign in to message trainers.')}</p>
        <Link href="/prijava?next=/poruke" className="btn btn-accent">{L('Prijava', 'Sign in')}</Link>
      </div>
    );

  const isTrainer = profile?.role === 'trainer';
  const active = convs?.find((c) => c.id === activeId) || null;

  return (
    <div className={`page chat-page${activeId ? ' has-thread' : ''}`}>
      <div className="chat-shell">
        <aside className="chat-list" aria-label={L('Razgovori', 'Conversations')}>
          <div className="chat-list-head">
            <h1>{L('Poruke', 'Messages')}</h1>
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
                        {c.last_message === '📷' ? L('📷 Slika', '📷 Photo') : c.last_message || L('Započet razgovor', 'Conversation started')}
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
    </div>
  );
}

// ───────────── jedan razgovor ─────────────
function Thread({ convId, conv, me, onBack }) {
  const L = useT();
  const [msgs, setMsgs] = useState(null);
  const [more, setMore] = useState(false);
  const [otherRead, setOtherRead] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState(null);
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
      const seen = new Set((cur || []).map((m) => m.id));
      return [...(cur || []), ...list.filter((m) => !seen.has(m.id))].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    });
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    let alive = true;
    supabase
      .from('messages')
      .select('id, body, image_path, sender_id, created_at')
      .eq('conversation_id', convId)
      .order('created_at', { ascending: false })
      .limit(PAGE)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setErr(errorMessage(error));
        setMsgs((data || []).reverse());
        setMore((data || []).length === PAGE);
        markRead();
      });

    const channel = supabase
      .channel(`chat-${convId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${convId}` }, ({ new: m }) => {
        add([m]);
        if (m.sender_id !== me) markRead();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${convId}` }, ({ new: c }) => {
        setOtherRead(c.trainer_id === me ? c.client_read_at : c.trainer_read_at);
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
      .select('id, body, image_path, sender_id, created_at')
      .eq('conversation_id', convId)
      .lt('created_at', msgs[0].created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE);
    stick.current = false;
    add(data || []);
    setMore((data || []).length === PAGE);
    requestAnimationFrame(() => el && (el.scrollTop = el.scrollHeight - before));
  }

  async function send(imagePath = null) {
    const body = text.trim();
    if ((!body && !imagePath) || busy) return;
    setBusy(true);
    setErr('');
    const { data, error } = await getSupabase()
      .from('messages')
      .insert({ conversation_id: convId, body: imagePath ? null : body, image_path: imagePath })
      .select('id, body, image_path, sender_id, created_at')
      .single();
    setBusy(false);
    if (error) return setErr(errorMessage(error));
    if (!imagePath) setText('');
    stick.current = true;
    add([data]);
  }

  async function pickImage(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const path = await uploadChatImage(convId, file);
      setBusy(false);
      await send(path);
    } catch (error) {
      setBusy(false);
      setErr(errorMessage(error));
    }
  }

  const onKey = (e) => {
    // računar: Enter šalje, Shift+Enter novi red; telefon: Enter je novi red (dugme šalje)
    if (e.key === 'Enter' && !e.shiftKey && window.matchMedia?.('(hover: hover)').matches) {
      e.preventDefault();
      send();
    }
  };

  const lastMine = useMemo(() => [...(msgs || [])].reverse().find((m) => m.sender_id === me), [msgs, me]);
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
      </header>

      <div className="chat-msgs" ref={scroller} onScroll={onScroll}>
        <div ref={inner}>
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
            return (
              <div key={m.id} className="chat-row-wrap">
                {showDay && <div className="chat-day"><span>{day}</span></div>}
                <div className={`chat-row${mine ? ' mine' : ''}`}>
                  <div className={`chat-bubble${m.image_path ? ' has-img' : ''}`}>
                    {m.image_path && <ChatImage path={m.image_path} onOpen={setZoom} onLoad={toBottomIfStuck} />}
                    {m.body && <span className="chat-text">{m.body}</span>}
                    <time>{hhmm(m.created_at)}</time>
                  </div>
                </div>
                {mine && lastMine?.id === m.id && (
                  <div className="chat-seen">
                    {otherRead && Date.parse(otherRead) >= Date.parse(m.created_at) ? L('Pročitano', 'Read') : L('Poslato', 'Sent')}
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
      </div>

      {err && <p className="form-error chat-err">{err}</p>}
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

      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

function ChatImage({ path, onOpen, onLoad }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    chatImageUrl(path).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path]);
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

  const shown = (list || []).filter((p) => (p.name || '').toLowerCase().includes(q.trim().toLowerCase()));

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
