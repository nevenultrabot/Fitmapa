'use client';

import { useEffect, useMemo, useState } from 'react';
import { FiExternalLink, FiSearch, FiX } from 'react-icons/fi';
import { linksIn } from '@/lib/e2e';
import { useT } from '@/lib/i18n';

// Panel razgovora: Pretraga / Mediji / Linkovi. Radi na uređaju, nad već otključanim porukama
// (server ne zna šta piše, pa ne može ni da pretražuje).
export default function ChatInfo({ loadAll, me, otherName, when, ImageView, onJump, onZoom, onClose }) {
  const L = useT();
  const [tab, setTab] = useState('search');
  const [all, setAll] = useState(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    loadAll().then(
      (list) => alive && setAll([...list].reverse()),
      () => alive && setErr(L('Istorija nije učitana. Zatvori i pokušaj ponovo.', 'History did not load. Close and try again.'))
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const term = plain(q.trim());
  const found = useMemo(() => (term && all ? all.filter((m) => plain(m.text).includes(term)) : []), [all, term]);
  const media = useMemo(() => (all || []).filter((m) => m.image), [all]);
  const links = useMemo(() => (all || []).flatMap((m) => linksIn(m.text).map((url, i) => ({ m, url, key: `${m.id}-${i}` }))), [all]);
  const who = (m) => (m.sender_id === me ? L('Ti', 'You') : otherName);

  return (
    <div className="chat-info">
      <div className="chat-info-head">
        <div className="chat-info-tabs" role="tablist">
          {[['search', L('Pretraga', 'Search')], ['media', L('Mediji', 'Media')], ['links', L('Linkovi', 'Links')]].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="chat-icon-btn" onClick={onClose} aria-label={L('Zatvori', 'Close')}>
          <FiX aria-hidden="true" />
        </button>
      </div>

      {tab === 'search' && (
        <label className="chat-search">
          <FiSearch aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Traži u razgovoru', 'Search this conversation')} autoFocus />
        </label>
      )}

      <div className="chat-info-body">
        {err ? (
          <p className="form-error chat-pad">{err}</p>
        ) : all === null ? (
          <p className="muted chat-pad">{L('Učitavam istoriju…', 'Loading history…')}</p>
        ) : tab === 'search' ? (
          !term ? (
            <p className="muted chat-pad">{L('Upiši reč da je nađeš u svim porukama.', 'Type a word to find it in all messages.')}</p>
          ) : found.length === 0 ? (
            <p className="muted chat-pad">{L('Nema poruka sa tom rečju.', 'No messages with that word.')}</p>
          ) : (
            <ul className="chat-found">
              {found.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => onJump(m)}>
                    <span className="chat-found-top"><strong>{who(m)}</strong><time>{when(m.created_at)}</time></span>
                    <Snippet text={m.text} term={term} />
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : tab === 'media' ? (
          media.length === 0 ? (
            <p className="muted chat-pad">{L('Još nema slika u ovom razgovoru.', 'No photos in this conversation yet.')}</p>
          ) : (
            <div className="chat-media">{media.map((m) => <ImageView key={m.id} image={m.image} onOpen={onZoom} />)}</div>
          )
        ) : links.length === 0 ? (
          <p className="muted chat-pad">{L('Još nema linkova u ovom razgovoru.', 'No links in this conversation yet.')}</p>
        ) : (
          <ul className="chat-found">
            {links.map(({ m, url, key }) => (
              <li key={key}>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <span className="chat-found-top"><strong>{host(url)} <FiExternalLink aria-hidden="true" /></strong><time>{when(m.created_at)}</time></span>
                  <span className="chat-found-text">{url}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// „cucanj” nalazi „Čučanj”: bez velikih slova i kvačica. Dužina teksta ostaje ista (važno za isticanje).
const PLAIN = { č: 'c', ć: 'c', š: 's', ž: 'z', đ: 'd' };
const plain = (s) => Array.from(s || '', (ch) => { const l = ch.toLowerCase(); return l.length === ch.length ? PLAIN[l] || l : ch; }).join('');

function Snippet({ text, term }) {
  const at = plain(text).indexOf(term);
  const from = Math.max(0, at - 30);
  return (
    <span className="chat-found-text">
      {from > 0 && '…'}
      {text.slice(from, at)}
      <mark>{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length, at + term.length + 80)}
    </span>
  );
}

function host(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
