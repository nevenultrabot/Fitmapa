'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  FiArrowRight,
  FiCalendar,
  FiCheck,
  FiChevronRight,
  FiClock,
  FiHelpCircle,
  FiMapPin,
  FiPhone,
  FiPlus,
  FiStar,
  FiX,
} from 'react-icons/fi';
import MapExplorer from './MapExplorer';
import GymBrowse from './GymBrowse';
import GymCover from './GymCover';
import Avatar from './Avatar';
import Guide from './Guide';
import WeekNav from './WeekNav';
import { FeaturedGyms, useDarkPage, useFocusGlow, vocative } from './ClientHome';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { withGymFields } from '@/lib/data';
import { useWeek } from '@/lib/useWeek';
import { dayKey, formatDate, formatDayLong, formatDayShort, formatTime } from '@/lib/format';
import { useLang, useT } from '@/lib/i18n';

/*
  Početna za PRIJAVLJENOG TRENERA — isto kao za vežbače (ClientHome), u plavoj boji (tema trenera):
   1. pozdrav + sledeći trening + zahtevi koji čekaju + dugmad (Dodaj termine, Moji termini, Prethodni treninzi, Uputstvo, Mapa)
   2. MOJI TERMINI, Pon–Ned, do mesec dana unapred: zakazani treninzi (vreme + ime vežbača), broj slobodnih termina po danu;
      klik na trening → detalji (telefon, poruka) + Prihvati/Odbij zahtev ili Otkaži
   3. moji vežbači · moje teretane · prethodni treninzi
   4. izdvojene teretane · 5. uputstvo za trenere · 6. mapa
  Sve izmene rasporeda (blokiranje, brisanje, pravljenje) i dalje su u panelu (/panel).
*/

const HISTORY_SHOWN = 5;
const FEATURED_MAX = 10;

const gymOf = (b) => b.place || b.slots?.gyms || null;
const clientName = (b) => b.client?.full_name || '';

export default function TrainerHome({ user, profile }) {
  const L = useT();
  const { lang } = useLang();
  const router = useRouter();
  const params = useSearchParams();
  const [weekOffset, setWeekOffset] = useState(0);
  const week = useWeek(weekOffset);
  const [bookings, setBookings] = useState(null);
  const [openSlots, setOpenSlots] = useState({}); // dan → broj slobodnih termina
  const [clients, setClients] = useState(null);
  const [clientRequests, setClientRequests] = useState(0);
  const [myGyms, setMyGyms] = useState(null);
  const [gyms, setGyms] = useState(null);
  const [openBooking, setOpenBooking] = useState(null);
  const refs = {
    clients: useRef(null),
    raspored: useRef(null),
    history: useRef(null),
    guide: useRef(null),
    map: useRef(null),
  };
  const { focus, glowCls } = useFocusGlow(refs);
  useDarkPage();

  const loadBookings = useCallback(() => {
    getSupabase()
      .from('bookings')
      .select(
        'id, status, client_id, note, expires_at, place:gyms(id, name, address), slots(starts_at, ends_at, gyms(id, name, address)), client:profiles!bookings_client_id_fkey(full_name, phone)'
      )
      .eq('trainer_id', user.id)
      .then(({ data }) => setBookings((data || []).filter((b) => b.slots)));
  }, [user.id]);

  useEffect(() => {
    loadBookings();
    const supabase = getSupabase();
    supabase.rpc('trainer_client_list', { p_trainer_id: user.id }).then(({ data }) => setClients(data || []));
    supabase.rpc('my_client_requests').then(({ data }) => setClientRequests((data || []).length));
    supabase
      .from('trainer_gyms')
      .select('is_primary, gyms(id, name, address, image_url)')
      .eq('trainer_id', user.id)
      .then(({ data }) =>
        setMyGyms(
          (data || [])
            .filter((r) => r.gyms)
            .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
            .map((r) => ({ ...r.gyms, primary: r.is_primary }))
        )
      );
    withGymFields((f) => supabase.from('gyms').select(`${f}, trainer_gyms(trainers(id))`).order('name')).then(({ data }) =>
      setGyms((data || []).map((g) => ({ ...g, trainerCount: (g.trainer_gyms || []).filter((tg) => tg.trainers).length })))
    );
  }, [user.id, loadBookings]);

  // slobodni termini u nedelji koja se gleda (koliko je još otvoreno po danu)
  useEffect(() => {
    if (!week) return;
    let alive = true;
    getSupabase()
      .from('slots')
      .select('starts_at')
      .eq('trainer_id', user.id)
      .eq('status', 'open')
      .gte('starts_at', week.start)
      .lt('starts_at', week.end)
      .then(({ data }) => {
        if (!alive) return;
        const m = {};
        for (const s of data || []) if (new Date(s.starts_at).getTime() > Date.now()) m[dayKey(s.starts_at)] = (m[dayKey(s.starts_at)] || 0) + 1;
        setOpenSlots(m);
      });
    return () => {
      alive = false;
    };
  }, [week, user.id, bookings]);

  // /?pogled=raspored (zvono, meni) → raspored, osvetljen
  const pogled = params?.get('pogled');
  const ready = bookings !== null && week !== null;
  useEffect(() => {
    if (pogled !== 'raspored' || !ready) return undefined;
    setWeekOffset(0);
    const t = setTimeout(() => focus('raspored'), 120);
    router.replace('/', { scroll: false });
    return () => clearTimeout(t);
  }, [pogled, ready, focus, router]);

  const now = Date.now();
  const active = useMemo(
    () =>
      (bookings || [])
        .filter((b) => b.status === 'confirmed' || b.status === 'pending')
        .sort((a, b) => new Date(a.slots.starts_at) - new Date(b.slots.starts_at)),
    [bookings]
  );
  const next = active.find((b) => b.status === 'confirmed' && new Date(b.slots.ends_at).getTime() > now) || null;
  const pendingCount = active.filter((b) => b.status === 'pending' && new Date(b.slots.starts_at).getTime() > now).length;

  const byDay = useMemo(() => {
    const m = {};
    for (const b of active) (m[dayKey(b.slots.starts_at)] ||= []).push(b);
    return m;
  }, [active]);
  const weekCount = week ? week.days.reduce((n, d) => n + (byDay[d.key]?.length || 0), 0) : 0;
  const weekFree = week ? week.days.reduce((n, d) => n + (openSlots[d.key] || 0), 0) : 0;

  const history = useMemo(
    () =>
      (bookings || [])
        .filter((b) => b.status === 'confirmed' && new Date(b.slots.ends_at).getTime() < Date.now())
        .sort((a, b) => new Date(b.slots.starts_at) - new Date(a.slots.starts_at)),
    [bookings]
  );

  // moji vežbači: broj odrađenih treninga i sledeći zakazan, po vežbaču
  const clientInfo = useMemo(() => {
    const m = new Map();
    for (const b of history) m.set(b.client_id, { ...(m.get(b.client_id) || {}), done: (m.get(b.client_id)?.done || 0) + 1 });
    for (const b of active) {
      if (new Date(b.slots.starts_at).getTime() <= Date.now()) continue;
      const c = m.get(b.client_id) || {};
      if (!c.next) m.set(b.client_id, { ...c, next: b });
    }
    return m;
  }, [history, active]);
  const clientList = useMemo(
    () =>
      [...(clients || [])].sort((a, b) => {
        const na = clientInfo.get(a.client_id)?.next, nb = clientInfo.get(b.client_id)?.next;
        if (na && nb) return new Date(na.slots.starts_at) - new Date(nb.slots.starts_at);
        if (na || nb) return na ? -1 : 1;
        return (clientInfo.get(b.client_id)?.done || 0) - (clientInfo.get(a.client_id)?.done || 0);
      }),
    [clients, clientInfo]
  );

  const featured = useMemo(() => {
    if (!gyms) return null;
    const sorted = [...gyms].sort(
      (a, b) => b.trainerCount - a.trainerCount || Boolean(b.image_url) - Boolean(a.image_url) || a.name.localeCompare(b.name, 'sr')
    );
    const withTrainers = sorted.filter((g) => g.trainerCount > 0);
    return (withTrainers.length >= 3 ? withTrainers : sorted).slice(0, FEATURED_MAX);
  }, [gyms]);

  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0] || '';
  const greetName = lang === 'en' ? firstName : vocative(firstName);
  const waiting = pendingCount + clientRequests;

  return (
    <div className="ch ch-trainer">
      {/* 1 + 2. POZDRAV I MOJI TERMINI */}
      <section className="ch-hero" aria-label={L('Moja nedelja', 'My week')}>
        <div className="ch-inner">
          <header className="ch-greet">
            <h1>
              {L('Zdravo', 'Hi')}
              {greetName ? (
                <>
                  , <span className="ch-name">{greetName}</span>
                </>
              ) : null}
            </h1>
            <p className="ch-next">
              {bookings === null ? (
                ' '
              ) : next ? (
                <>
                  <FiClock aria-hidden="true" /> {L('Sledeći trening:', 'Next session:')}{' '}
                  <strong>
                    {formatDayShort(next.slots.starts_at)} {L('u', 'at')} {formatTime(next.slots.starts_at)}
                  </strong>
                  {(clientName(next) || gymOf(next)?.name) && (
                    <span className="ch-next-meta">{[clientName(next), gymOf(next)?.name].filter(Boolean).join(' · ')}</span>
                  )}
                </>
              ) : (
                L('Nemaš zakazan trening. Proveri da li su ti termini otvoreni za ovu nedelju.', 'You have no session booked. Check that your slots are open for this week.')
              )}
            </p>
            {waiting > 0 && (
              <Link href="/panel" className="ch-waiting">
                <span className="ch-waiting-dot" aria-hidden="true" />
                {waiting === 1
                  ? L('1 zahtev čeka tvoj odgovor', '1 request is waiting for your answer')
                  : L(`${waiting} zahteva čeka tvoj odgovor`, `${waiting} requests are waiting for your answer`)}
                <FiArrowRight aria-hidden="true" />
              </Link>
            )}
            <nav className="ch-actions" aria-label={L('Brze akcije', 'Quick actions')}>
              <Link href="/panel?tab=add" className="ch-btn ch-btn-main">
                <FiPlus aria-hidden="true" /> {L('Podesi termine', 'Set up slots')}
              </Link>
              <button type="button" className="ch-btn" onClick={() => focus('raspored')}>
                <FiCalendar aria-hidden="true" /> {L('Moji termini', 'My sessions')}
              </button>
              <button type="button" className="ch-btn" onClick={() => focus('history')}>
                <FiClock aria-hidden="true" /> {L('Prethodni treninzi', 'Past sessions')}
              </button>
              <button type="button" className="ch-btn" onClick={() => focus('guide')}>
                <FiHelpCircle aria-hidden="true" /> {L('Uputstvo', 'Guide')}
              </button>
              <button type="button" className="ch-btn" onClick={() => focus('map')}>
                <FiMapPin aria-hidden="true" /> {L('Mapa', 'Map')}
              </button>
            </nav>
          </header>

          <div className={`ch-week-card${glowCls('raspored')}`} ref={refs.raspored} id="raspored">
            <div className="ch-week-head">
              <h2>
                <FiCalendar aria-hidden="true" /> {L('Moji termini', 'My sessions')}
              </h2>
              <WeekNav offset={weekOffset} onChange={setWeekOffset} week={week} dark className="ch-week-nav" />
              {ready && (
                <span className="ch-week-count">
                  {weekCount === 0
                    ? L('nema zakazanih', 'nothing booked')
                    : weekCount === 1
                      ? L('1 zakazan trening', '1 booked session')
                      : L(`${weekCount} zakazanih treninga`, `${weekCount} booked sessions`)}
                  <span className="ch-week-total">
                    {' · '}
                    {L(`${weekFree} slobodnih termina`, `${weekFree} free slots`)}
                  </span>
                </span>
              )}
            </div>

            {!ready ? (
              <div className="ch-week ch-week-loading" aria-hidden="true">
                {Array.from({ length: 7 }, (_, i) => (
                  <div key={i} className="ch-day" />
                ))}
              </div>
            ) : (
              <ol className="ch-week">
                {week.days.map((d) => {
                  const items = byDay[d.key] || [];
                  const free = openSlots[d.key] || 0;
                  return (
                    <li
                      key={d.key}
                      className={`ch-day${items.length ? ' has' : ''}${d.today ? ' today' : ''}${d.past ? ' past' : ''}`}
                    >
                      <div className="ch-day-head">
                        <span className="ch-day-name">{d.short}</span>
                        <span className="ch-day-num">{d.num}</span>
                        {d.today && <span className="ch-day-today">{L('danas', 'today')}</span>}
                      </div>
                      <div className="ch-day-body">
                        {items.map((b) => (
                          <button type="button" key={b.id} className={`ch-session st-${b.status}`} onClick={() => setOpenBooking(b)}>
                            <span className="ch-session-time">
                              {formatTime(b.slots.starts_at)}–{formatTime(b.slots.ends_at)}
                            </span>
                            <strong className="ch-session-trainer">{clientName(b) || L('Vežbač', 'Client')}</strong>
                            {gymOf(b)?.name && <span className="ch-session-gym">{gymOf(b).name}</span>}
                            {b.status === 'pending' && <span className="ch-tag">{L('čeka tvoj odgovor', 'awaiting your answer')}</span>}
                          </button>
                        ))}
                        {!d.past && free > 0 && (
                          <Link href="/panel" className="ch-day-free">
                            {free === 1 ? L('1 slobodan', '1 free') : L(`${free} slobodnih`, `${free} free`)}
                          </Link>
                        )}
                        {items.length === 0 && (d.past || free === 0) && (
                          <span className="ch-day-empty">{d.past ? '' : L('nema termina', 'no slots')}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {ready && (
              <div className="ch-week-empty">
                <span>
                  {L(
                    'Klikni na trening za detalje. Termine praviš, blokiraš i brišeš u panelu — do mesec dana unapred.',
                    'Tap a session for details. Create, block and delete slots in your dashboard — up to a month ahead.'
                  )}
                </span>
                <Link href="/panel" className="ch-link">
                  {L('Otvori panel', 'Open dashboard')} <FiArrowRight aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. MOJI VEŽBAČI · MOJE TERETANE · PRETHODNI TRENINZI */}
      <section className="ch-body">
        <div className="ch-inner ch-grid">
          <section className={`ch-panel${glowCls('clients')}`} ref={refs.clients}>
            <div className="ch-panel-head">
              <h2>
                {L('Moji vežbači', 'My clients')}
                {clients?.length > 0 && <span className="ch-count">{clients.length}</span>}
              </h2>
              <Link href="/panel?tab=clients" className="ch-link">
                {L('Svi', 'All')} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {clientRequests > 0 && (
              <Link href="/panel?tab=clients" className="ch-waiting ch-waiting-sm">
                <span className="ch-waiting-dot" aria-hidden="true" />
                {clientRequests === 1
                  ? L('1 vežbač želi da te doda', '1 client wants to add you')
                  : L(`${clientRequests} vežbača žele da te dodaju`, `${clientRequests} clients want to add you`)}
              </Link>
            )}
            {clients === null ? (
              <p className="ch-empty">{L('Učitavam…', 'Loading…')}</p>
            ) : clientList.length === 0 ? (
              <p className="ch-empty">
                {L(
                  'Još nemaš vežbača. Dodaju te sa tvog profila, a posle prvog odrađenog treninga postaju tvoji automatski.',
                  'No clients yet. They add you from your profile, and after their first completed session they become yours automatically.'
                )}
              </p>
            ) : (
              <ul className="ch-trainers">
                {clientList.slice(0, 4).map((c) => {
                  const info = clientInfo.get(c.client_id) || {};
                  return (
                    <li key={c.client_id}>
                      <Avatar name={c.full_name} size="sm" />
                      <span className="ch-trainer-text">
                        <strong>{c.full_name || L('Vežbač', 'Client')}</strong>
                        <span>
                          {info.next
                            ? `${L('sledeći', 'next')}: ${formatDayShort(info.next.slots.starts_at)} ${formatTime(info.next.slots.starts_at)}`
                            : info.done
                              ? L(`${info.done} odrađenih treninga`, `${info.done} completed sessions`)
                              : c.since
                                ? `${L('od', 'since')} ${formatDate(c.since)}`
                                : ''}
                        </span>
                      </span>
                      {info.next && (
                        <button type="button" className="ch-btn ch-btn-sm" onClick={() => setOpenBooking(info.next)}>
                          {L('Detalji', 'Details')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="ch-panel">
            <div className="ch-panel-head">
              <h2>{L('Moje teretane', 'My gyms')}</h2>
              <Link href="/panel?tab=profile" className="ch-link">
                {L('Izmeni', 'Edit')} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {myGyms === null ? (
              <p className="ch-empty">{L('Učitavam…', 'Loading…')}</p>
            ) : myGyms.length === 0 ? (
              <div className="ch-empty">
                <p>{L('Dodaj teretane u kojima radiš — tako te vežbači pronalaze na mapi.', 'Add the gyms where you work — that is how clients find you on the map.')}</p>
                <Link href="/panel?tab=profile" className="ch-btn ch-btn-main ch-btn-sm">
                  <FiPlus aria-hidden="true" /> {L('Dodaj teretanu', 'Add gym')}
                </Link>
              </div>
            ) : (
              <ul className="ch-mygyms">
                {myGyms.slice(0, 4).map((g) => (
                  <li key={g.id}>
                    <Link href={`/teretane/${g.id}`} className="ch-mygym">
                      <span className="ch-mygym-cover">
                        <GymCover gym={g} />
                      </span>
                      <span className="ch-mygym-text">
                        <strong>{g.name}</strong>
                        <span>
                          {g.primary && (
                            <em className="ch-primary">
                              <FiStar aria-hidden="true" /> {L('primarna', 'primary')}
                            </em>
                          )}
                          {g.address}
                        </span>
                      </span>
                      <FiChevronRight className="ch-mygym-go" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`ch-panel${glowCls('history')}`} ref={refs.history}>
            <div className="ch-panel-head">
              <h2>
                {L('Prethodni treninzi', 'Past sessions')}
                {history.length > 0 && <span className="ch-count">{history.length}</span>}
              </h2>
              <Link href="/istorija" className="ch-link">
                {L('Sve', 'All')} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {bookings === null ? (
              <p className="ch-empty">{L('Učitavam…', 'Loading…')}</p>
            ) : history.length === 0 ? (
              <p className="ch-empty">{L('Odrađeni treninzi se ovde pojavljuju automatski.', 'Completed sessions appear here automatically.')}</p>
            ) : (
              <ul className="ch-history">
                {history.slice(0, HISTORY_SHOWN).map((b) => (
                  <li key={b.id}>
                    <span className="ch-history-date">
                      <strong>{formatDayShort(b.slots.starts_at)}</strong>
                      <span>{formatTime(b.slots.starts_at)}</span>
                    </span>
                    <Avatar name={clientName(b)} size="sm" />
                    <span className="ch-history-who">
                      <strong>{clientName(b) || L('Vežbač', 'Client')}</strong>
                      {gymOf(b)?.name && <span>{gymOf(b).name}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* 4. IZDVOJENE TERETANE */}
        <div className="ch-inner">
          <FeaturedGyms gyms={featured} />
        </div>
      </section>

      {/* 5. UPUTSTVO ZA TRENERE */}
      <div ref={refs.guide} className={`ch-guide${glowCls('guide')}`}>
        <Guide />
      </div>

      {/* 6. MAPA */}
      <section className={`home-map ch-map${glowCls('map')}`} ref={refs.map} aria-label={L('Mapa teretana', 'Gym map')}>
        <MapExplorer embedded />
      </section>
      <GymBrowse />

      {openBooking && (
        <TrainerSessionDialog
          booking={openBooking}
          onClose={() => setOpenBooking(null)}
          onChanged={() => {
            setOpenBooking(null);
            loadBookings();
          }}
        />
      )}
    </div>
  );
}

// Klik na trening: vežbač (telefon, poruka), teretana; zahtev → Prihvati / Odbij; potvrđen → Otkaži
function TrainerSessionDialog({ booking: b, onClose, onChanged }) {
  const L = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const pending = b.status === 'pending';
  const started = new Date(b.slots.starts_at).getTime() <= Date.now();
  const gym = gymOf(b);
  const phone = b.client?.phone;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function run(fn) {
    setBusy(true);
    setError(null);
    const { error: err } = await fn();
    setBusy(false);
    if (err) setError(errorMessage(err));
    else onChanged();
  }
  const respond = (accept) => run(() => getSupabase().rpc('respond_booking', { p_booking_id: b.id, p_accept: accept }));
  const cancel = () => {
    if (
      !window.confirm(
        L(
          'Otkazati ovaj trening? Vežbač će u aplikaciji videti da si otkazao, a termin ponovo postaje slobodan.',
          'Cancel this session? The client will see in the app that you cancelled, and the slot becomes free again.'
        )
      )
    )
      return;
    run(() => getSupabase().rpc('cancel_booking', { p_booking_id: b.id, p_reopen: true }));
  };

  return (
    <div className="modal-backdrop ch-modal-backdrop" onClick={onClose}>
      <div className="modal ch-modal" role="dialog" aria-modal="true" aria-label={L('Trening', 'Session')} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ch-modal-x" onClick={onClose} aria-label={L('Zatvori', 'Close')}>
          <FiX aria-hidden="true" />
        </button>
        <p className="ch-modal-day">{formatDayLong(b.slots.starts_at)}</p>
        <p className="ch-modal-time">
          {formatTime(b.slots.starts_at)}–{formatTime(b.slots.ends_at)}
        </p>
        <div className="ch-modal-who">
          <Avatar name={clientName(b)} size="sm" />
          <span>
            <strong>{clientName(b) || L('Vežbač', 'Client')}</strong>
            {gym?.name && (
              <span>
                <FiMapPin aria-hidden="true" /> {gym.name}
                {gym.address ? `, ${gym.address}` : ''}
              </span>
            )}
          </span>
        </div>
        {b.note && <p className="ch-modal-note">„{b.note}”</p>}
        {pending && (
          <p className="ch-modal-note">
            <span className="ch-tag">{L('čeka tvoj odgovor', 'awaiting your answer')}</span>{' '}
            {L('Vežbač traži trening u ovoj teretani.', 'The client is requesting a session at this gym.')}
            {b.expires_at && (
              <>
                {' '}
                {L('Odgovori do', 'Reply by')} {formatDayShort(b.expires_at)} {formatTime(b.expires_at)}.
              </>
            )}
          </p>
        )}
        {error && <p className="alert alert-error">{error}</p>}
        <div className="ch-modal-actions">
          {pending && !started && (
            <>
              <button type="button" className="ch-btn ch-btn-main" onClick={() => respond(true)} disabled={busy}>
                <FiCheck aria-hidden="true" /> {L('Prihvati', 'Accept')}
              </button>
              <button type="button" className="ch-btn ch-btn-danger" onClick={() => respond(false)} disabled={busy}>
                {L('Odbij', 'Decline')}
              </button>
            </>
          )}
          {phone && (
            <a href={`tel:${phone}`} className="ch-btn">
              <FiPhone aria-hidden="true" /> {L('Pozovi', 'Call')}
            </a>
          )}
          {!pending && !started && (
            <button type="button" className="ch-btn ch-btn-danger" onClick={cancel} disabled={busy}>
              {busy ? L('Sačekaj…', 'Please wait…') : L('Otkaži trening', 'Cancel session')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
