'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FiChevronDown, FiX, FiCheck, FiAlertCircle } from 'react-icons/fi';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { formatDate, formatDateTime, formatDayShort, formatTime, monthKey, monthLabel, whatsappLink } from '@/lib/format';
import { useT } from '@/lib/i18n';

// Panel → Vežbači.
// Levo: zahtevi + vežbači (klik na vežbača otvara njegove prethodne treninge).
// Desno: istorija svih odrađenih treninga. Na telefonu jedno ispod drugog.
// Klik na trening (levo ili desno) → oznaka Plaćeno (zeleno) / Duguje (crveno).
// Oznake vidi samo trener (tabela booking_payments).

const PAY_LABEL = { paid: ['Plaćeno', 'Paid'], unpaid: ['Duguje', 'Owes'] };

function PayBadge({ status }) {
  const L = useT();
  if (!status) return <span className="pay-badge pay-empty">{L('Označi', 'Mark')}</span>;
  return (
    <span className={`pay-badge pay-${status}`}>
      {status === 'paid' ? <FiCheck aria-hidden="true" /> : <FiAlertCircle aria-hidden="true" />}
      {L(...PAY_LABEL[status])}
    </span>
  );
}

function PayPicker({ status, onPick }) {
  const L = useT();
  return (
    <div className="pay-pick" onClick={(e) => e.stopPropagation()}>
      <button type="button" className={`pay-opt pay-paid${status === 'paid' ? ' on' : ''}`} onClick={() => onPick('paid')}>
        <FiCheck aria-hidden="true" /> {L('Plaćeno', 'Paid')}
      </button>
      <button type="button" className={`pay-opt pay-unpaid${status === 'unpaid' ? ' on' : ''}`} onClick={() => onPick('unpaid')}>
        <FiAlertCircle aria-hidden="true" /> {L('Duguje', 'Owes')}
      </button>
      {status && (
        <button type="button" className="pay-opt pay-clear" onClick={() => onPick(null)}>
          {L('Bez oznake', 'No mark')}
        </button>
      )}
    </div>
  );
}

// Red treninga na koji može da se klikne (Enter/Space sa tastature)
function rowProps(id, selected, setSelected) {
  const toggle = () => setSelected(selected ? null : id);
  return {
    role: 'button',
    tabIndex: 0,
    'aria-expanded': selected,
    onClick: toggle,
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    },
  };
}

export default function Clients({ userId, onCountChange }) {
  const L = useT();
  const [requests, setRequests] = useState(null);
  const [list, setList] = useState([]);
  const [trainings, setTrainings] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [payments, setPayments] = useState({});
  const [selected, setSelected] = useState(null); // 'h:<id>' desno ili 'c:<id>' levo

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const [r, l, t, p] = await Promise.all([
      supabase.rpc('my_client_requests'),
      supabase.rpc('trainer_client_list', { p_trainer_id: userId }),
      supabase
        .from('bookings')
        .select('id, client_id, place:gyms(name), slots!inner(starts_at, ends_at, gyms(name)), client:profiles!bookings_client_id_fkey(full_name)')
        .eq('trainer_id', userId)
        .eq('status', 'confirmed')
        .lt('slots.ends_at', new Date().toISOString()),
      supabase.from('booking_payments').select('booking_id, status'),
    ]);
    // Ako tabela još ne postoji (SQL 014 nije pokrenut), samo nema oznaka
    setPayments(Object.fromEntries((p.data || []).map((x) => [x.booking_id, x.status])));
    setRequests(r.data || []);
    setList(l.data || []);
    setTrainings(
      (t.data || [])
        .filter((b) => b.slots)
        .map((b) => ({
          id: b.id,
          clientId: b.client_id,
          name: b.client?.full_name || L('Vežbač', 'Client'),
          start: b.slots.starts_at,
          end: b.slots.ends_at,
          gym: b.place?.name || b.slots.gyms?.name || '',
        }))
        .sort((a, b) => new Date(b.start) - new Date(a.start))
    );
    onCountChange?.((r.data || []).length);
  }, [userId, onCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const byClient = useMemo(() => {
    const map = new Map();
    for (const t of trainings) {
      if (!map.has(t.clientId)) map.set(t.clientId, []);
      map.get(t.clientId).push(t);
    }
    return map;
  }, [trainings]);

  const months = useMemo(() => {
    const shown = showAll ? trainings : trainings.slice(0, 12);
    const map = new Map();
    for (const t of shown) {
      const k = monthKey(t.start);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(t);
    }
    return [...map.entries()];
  }, [trainings, showAll]);

  const owesTotal = trainings.filter((t) => payments[t.id] === 'unpaid').length;

  async function setPay(id, status) {
    const prev = payments[id];
    setPayments((m) => {
      const next = { ...m };
      if (status) next[id] = status;
      else delete next[id];
      return next;
    });
    setSelected(null);
    const { error } = await getSupabase().rpc('set_booking_payment', { p_booking_id: id, p_status: status });
    if (error) {
      setPayments((m) => {
        const next = { ...m };
        if (prev) next[id] = prev;
        else delete next[id];
        return next;
      });
      setMessage({ type: 'error', text: errorMessage(error) });
    }
  }

  async function run(id, fn, ok) {
    setBusy(id);
    const { error } = await fn();
    setBusy(null);
    setMessage(error ? { type: 'error', text: errorMessage(error) } : { type: 'ok', text: ok });
    load();
  }

  const respond = (c, accept) =>
    run(c.client_id, () => getSupabase().rpc('respond_client', { p_client_id: c.client_id, p_accept: accept }),
      accept ? L(`${c.full_name} je sada tvoj vežbač.`, `${c.full_name} is now your client.`) : L('Zahtev je odbijen.', 'Request declined.'));

  const remove = (c) => {
    if (!window.confirm(L(`Ukloniti ${c.full_name} iz vežbača?`, `Remove ${c.full_name} from your clients?`))) return;
    run(c.client_id, () => getSupabase().rpc('remove_trainer_client', { p_other: c.client_id }), 'Uklonjeno.');
  };

  if (requests === null) return <p className="muted">{L('Učitavam…', 'Loading…')}</p>;

  return (
    <div className="clients-panel">
      {message && <p className={`alert alert-${message.type}`} onClick={() => setMessage(null)}>{message.text}</p>}

      <div className="clients-cols">
        {/* LEVO: zahtevi + vežbači */}
        <div className="clients-col">
          {requests.length > 0 && (
            <section className="card">
              <h2 className="section-title">{L('Zahtevi', 'Requests')} <span className="pill">{requests.length}</span></h2>
              <ul className="client-rows">
                {requests.map((c) => (
                  <li key={c.client_id}>
                    <span className="clients-initial" aria-hidden="true">{c.full_name.charAt(0).toUpperCase()}</span>
                    <span className="client-rows-text">
                      <strong>{c.full_name}</strong>
                      <span className="small muted">
                        {L('zahtev', 'request')} {formatDateTime(c.created_at)}
                        {c.phone && (
                          <>
                            {' · '}
                            <a href={whatsappLink(c.phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                          </>
                        )}
                      </span>
                    </span>
                    <span className="requests-actions">
                      <button className="btn btn-small btn-primary" disabled={busy === c.client_id} onClick={() => respond(c, true)}>{L('Prihvati', 'Accept')}</button>
                      <button className="btn btn-small btn-danger btn-outline" disabled={busy === c.client_id} onClick={() => respond(c, false)}>{L('Odbij', 'Decline')}</button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h2 className="section-title">{L('Moji vežbači', 'My clients')} · {list.length}</h2>
            {list.length === 0 ? (
              <p className="small muted">
                {L(
                  'Još nemaš vežbača. Dodaju te sa tvog profila, a posle prvog odrađenog treninga postaju tvoji automatski.',
                  'No clients yet. They add you from your profile, and after their first completed session they become yours automatically.'
                )}
              </p>
            ) : (
              <ul className="client-acc">
                {list.map((c) => {
                  const done = byClient.get(c.client_id) || [];
                  const isOpen = openId === c.client_id;
                  const owes = done.filter((t) => payments[t.id] === 'unpaid').length;
                  return (
                    <li key={c.client_id} className={isOpen ? 'open' : ''}>
                      <div className="client-acc-row">
                        <button
                          type="button"
                          className="client-acc-btn"
                          onClick={() => setOpenId(isOpen ? null : c.client_id)}
                          aria-expanded={isOpen}
                        >
                          <span className="clients-initial" aria-hidden="true">{c.full_name.charAt(0).toUpperCase()}</span>
                          <span className="client-rows-text">
                            <strong>{c.full_name}</strong>
                            <span className="small muted">
                              {done.length === 0
                                ? L('još nema odrađenih treninga', 'no completed sessions yet')
                                : `${done.length} ${done.length === 1 ? L('trening', 'session') : L('treninga', 'sessions')} · ${L('poslednji', 'last')} ${formatDate(done[0].start)}`}
                              {owes > 0 && (
                                <span className="pay-owes">
                                  {L('duguje', 'owes')} {owes === 1 ? L('1 trening', '1 session') : L(`${owes} treninga`, `${owes} sessions`)}
                                </span>
                              )}
                            </span>
                          </span>
                          <FiChevronDown className="client-acc-chev" aria-hidden="true" />
                        </button>
                        <button className="btn btn-small btn-ghost" disabled={busy === c.client_id} onClick={() => remove(c)} aria-label={`${L('Ukloni', 'Remove')} ${c.full_name}`}>
                          <FiX aria-hidden="true" />
                        </button>
                      </div>
                      {isOpen && (
                        <div className="client-acc-body">
                          {done.length === 0 ? (
                            <p className="small muted">{L('Ovde će se pojaviti treninzi čim ih odradite.', 'Sessions will appear here once you complete them.')}</p>
                          ) : (
                            <ol className="client-trainings">
                              {done.map((t, i) => {
                                const sel = selected === `c:${t.id}`;
                                return (
                                  <li key={t.id} className={`pay-row${sel ? ' sel' : ''}`} {...rowProps(`c:${t.id}`, sel, setSelected)}>
                                    <span className="client-trainings-n">{done.length - i}.</span>
                                    <span className="client-trainings-date">{formatDayShort(t.start)}</span>
                                    <span className="small muted client-trainings-meta">
                                      {formatTime(t.start)}–{formatTime(t.end)} · {t.gym}
                                    </span>
                                    <PayBadge status={payments[t.id]} />
                                    {sel && <PayPicker status={payments[t.id]} onPick={(st) => setPay(t.id, st)} />}
                                  </li>
                                );
                              })}
                            </ol>
                          )}
                          {c.since && <p className="small muted client-since">{L('Tvoj vežbač od', 'Your client since')} {formatDate(c.since)}</p>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* DESNO: istorija svih treninga */}
        <section className="card clients-col clients-history">
          <div className="clients-history-head">
            <h2 className="section-title">
              {L('Istorija treninga', 'Session history')} · {trainings.length}
              {owesTotal > 0 && <span className="pay-owes pay-owes-head">{L('duguje', 'owes')} {owesTotal}</span>}
            </h2>
            <Link href="/istorija" className="small">{L('Filteri i tabela →', 'Filters and table →')}</Link>
          </div>
          {trainings.length === 0 ? (
            <p className="small muted">{L('Još nema odrađenih treninga. Pojavljuju se ovde automatski čim prođu.', 'No completed sessions yet. They appear here automatically once they’re over.')}</p>
          ) : (
            <>
              {months.map(([m, items]) => (
                <div key={m} className="clients-history-month">
                  <h3>{monthLabel(m)}</h3>
                  <ul className="history-rows">
                    {items.map((t) => {
                      const sel = selected === `h:${t.id}`;
                      return (
                      <li key={t.id} className={`pay-row${sel ? ' sel' : ''}`} {...rowProps(`h:${t.id}`, sel, setSelected)}>
                        <span className="history-date">
                          <strong>{formatDayShort(t.start)}</strong>
                          <span className="small muted">{formatTime(t.start)}–{formatTime(t.end)}</span>
                        </span>
                        <span className="history-who-row">
                          <span className="clients-initial sm" aria-hidden="true">{t.name.charAt(0).toUpperCase()}</span>
                          <span className="history-who">
                            <strong>{t.name}</strong>
                            <span className="small muted">{t.gym}</span>
                          </span>
                        </span>
                        <PayBadge status={payments[t.id]} />
                        {sel && <PayPicker status={payments[t.id]} onPick={(st) => setPay(t.id, st)} />}
                      </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {trainings.length > 12 && (
                <button className="btn btn-small" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? L('Prikaži manje', 'Show less') : L(`Prikaži sve (${trainings.length})`, `Show all (${trainings.length})`)}
                </button>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
