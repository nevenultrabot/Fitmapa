'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  FiArrowRight,
  FiCalendar,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiHelpCircle,
  FiMapPin,
  FiPlus,
  FiUser,
  FiUsers,
  FiX,
} from 'react-icons/fi';
import MapExplorer from './MapExplorer';
import GymBrowse from './GymBrowse';
import GymCover from './GymCover';
import Avatar from './Avatar';
import Guide from './Guide';
import WeekNav from './WeekNav';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { withGymFields } from '@/lib/data';
import { useWeek } from '@/lib/useWeek';
import { dayKey, formatDayLong, formatDayShort, formatTime } from '@/lib/format';
import { useLang, useT } from '@/lib/i18n';

/*
  Početna za PRIJAVLJENOG VEŽBAČA (umesto uvoda za goste) — sve u tamnom, crno-zelenom stilu:
   1. pozdrav po imenu + sledeći trening + dugmad (spuste stranu do dela i osvetle ga)
   2. MOJ RASPORED, Pon–Ned, do mesec dana unapred; klik na trening → detalji + otkazivanje
   3. moji treneri (odatle se zakazuje) · moje teretane · prethodni treninzi
   4. izdvojene teretane — slajder koji se sam pomera
   5. uputstvo sa telefonom (za one koji ne znaju kako)
   6. mapa
  Adresa /?pogled=raspored (zvono, kalendar u zaglavlju, meni, profil) otvara ovu stranu sa osvetljenim „Moji termini”.
*/

const HEADER_PX = 56;
const HISTORY_SHOWN = 5;
const FEATURED_MAX = 10;
const AUTO_MS = 4000;
const PAUSE_MS = 7000;
const GLOW_MS = 2400;

// Vokativ za pozdrav: Neven → Nevene, Petar → Petre, Vuk → Vuče, Ana → Ana
export function vocative(name) {
  const n = (name || '').trim();
  if (!n) return '';
  const low = n.toLowerCase();
  if (/[aeiou]$/.test(low) || /s$/.test(low)) return n;
  if (/(tar|ndar)$/.test(low)) return n.slice(0, -2) + 're';
  if (/[kc]$/.test(low)) return n.slice(0, -1) + 'če';
  if (/g$/.test(low)) return n.slice(0, -1) + 'že';
  if (/h$/.test(low)) return n.slice(0, -1) + 'še';
  if (/j$/.test(low)) return n + 'u';
  return n + 'e';
}

// tamna pozadina iza cele strane: kad se na telefonu povuče nadole, ne vidi se bela traka
export function useDarkPage() {
  useEffect(() => {
    const html = document.documentElement;
    const prev = [html.style.backgroundColor, document.body.style.backgroundColor];
    html.style.backgroundColor = '#14161a';
    document.body.style.backgroundColor = '#14161a';
    return () => {
      html.style.backgroundColor = prev[0];
      document.body.style.backgroundColor = prev[1];
    };
  }, []);
}

// spusti stranu do dela i kratko ga osvetli (dugmad na vrhu početne)
export function useFocusGlow(refs) {
  const [glow, setGlow] = useState(null);
  const focus = useCallback((key) => {
    const el = refs[key]?.current;
    if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - HEADER_PX - 16, behavior: 'smooth' });
    setGlow(null);
    requestAnimationFrame(() => setGlow(key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!glow) return undefined;
    const t = setTimeout(() => setGlow(null), GLOW_MS);
    return () => clearTimeout(t);
  }, [glow]);
  return { focus, glowCls: (key) => (glow === key ? ' ch-glow' : '') };
}

const gymOf = (b) => b.place || b.slots?.gyms || null;
const trainerName = (b) => b.trainers?.profiles?.full_name || '';

export default function ClientHome({ user, profile }) {
  const L = useT();
  const { lang } = useLang();
  const router = useRouter();
  const params = useSearchParams();
  const [weekOffset, setWeekOffset] = useState(0);
  const week = useWeek(weekOffset);
  const [bookings, setBookings] = useState(null);
  const [myTrainers, setMyTrainers] = useState([]);
  const [gyms, setGyms] = useState(null);
  const [openBooking, setOpenBooking] = useState(null);
  const [glow, setGlow] = useState(null);
  const trainersRef = useRef(null);
  const rasporedRef = useRef(null);
  const historyRef = useRef(null);
  const mapRef = useRef(null);
  const guideRef = useRef(null);

  const loadBookings = useCallback(() => {
    getSupabase()
      .from('bookings')
      .select(
        'id, status, trainer_id, place:gyms(id, name, address, image_url), slots(starts_at, ends_at, gyms(id, name, address, image_url)), trainers(avatar_url, profiles!trainers_id_fkey(full_name))'
      )
      .eq('client_id', user.id)
      .then(({ data }) => setBookings((data || []).filter((b) => b.slots)));
  }, [user.id]);

  useEffect(() => {
    loadBookings();
    const supabase = getSupabase();
    // moji treneri (prihvaćeni) — sa teretanama, za „Moji treneri” i „Moje teretane”
    supabase
      .from('trainer_clients')
      .select('status, trainers(id, avatar_url, profiles!trainers_id_fkey(full_name), trainer_gyms(gyms(id, name, address, image_url)))')
      .eq('client_id', user.id)
      .eq('status', 'accepted')
      .then(({ data }) => setMyTrainers((data || []).map((r) => r.trainers).filter(Boolean)));

    withGymFields((f) => supabase.from('gyms').select(`${f}, trainer_gyms(trainers(id))`).order('name')).then(({ data }) =>
      setGyms((data || []).map((g) => ({ ...g, trainerCount: (g.trainer_gyms || []).filter((tg) => tg.trainers).length })))
    );
  }, [user.id, loadBookings]);

  useDarkPage();

  // spusti stranu do dela i kratko ga osvetli, da korisnik vidi gde je
  const focus = useCallback((key) => {
    const el = { trainers: trainersRef, raspored: rasporedRef, history: historyRef, map: mapRef, guide: guideRef }[key]?.current;
    if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - HEADER_PX - 16, behavior: 'smooth' });
    setGlow(null);
    requestAnimationFrame(() => setGlow(key));
  }, []);
  useEffect(() => {
    if (!glow) return undefined;
    const t = setTimeout(() => setGlow(null), GLOW_MS);
    return () => clearTimeout(t);
  }, [glow]);

  // /?pogled=raspored (kalendar u zaglavlju, meni, zvono, profil) → raspored, osvetljen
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
  const next = active.find((b) => new Date(b.slots.ends_at).getTime() > now) || null;
  const upcomingCount = active.filter((b) => new Date(b.slots.ends_at).getTime() > now).length;

  const byDay = useMemo(() => {
    const m = {};
    for (const b of active) (m[dayKey(b.slots.starts_at)] ||= []).push(b);
    return m;
  }, [active]);
  const weekCount = week ? week.days.reduce((n, d) => n + (byDay[d.key]?.length || 0), 0) : 0;

  const history = useMemo(
    () =>
      (bookings || [])
        .filter((b) => b.status === 'confirmed' && new Date(b.slots.ends_at).getTime() < Date.now())
        .sort((a, b) => new Date(b.slots.starts_at) - new Date(a.slots.starts_at)),
    [bookings]
  );

  // moji treneri: prihvaćeni + oni kod kojih imam zakazano (najčešći prvo)
  const trainers = useMemo(() => {
    const m = new Map();
    for (const t of myTrainers)
      m.set(t.id, {
        id: t.id,
        name: t.profiles?.full_name || '',
        avatar: t.avatar_url,
        n: 0,
        gyms: (t.trainer_gyms || []).map((x) => x.gyms).filter(Boolean),
      });
    for (const b of bookings || []) {
      if (b.status !== 'confirmed' && b.status !== 'pending') continue;
      const t = m.get(b.trainer_id) || { id: b.trainer_id, name: trainerName(b), avatar: b.trainers?.avatar_url, n: 0, gyms: [] };
      t.n += 1;
      if (!t.gyms.length && gymOf(b)) t.gyms = [gymOf(b)];
      m.set(b.trainer_id, t);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [myTrainers, bookings]);

  // moje teretane: gde sam trenirao/zakazao (najčešće prvo) + teretane mojih trenera
  const myGyms = useMemo(() => {
    const count = new Map();
    for (const b of bookings || []) {
      const g = gymOf(b);
      if (!g) continue;
      const c = count.get(g.id) || { gym: g, n: 0 };
      c.n += 1;
      count.set(g.id, c);
    }
    for (const t of myTrainers)
      for (const tg of t.trainer_gyms || []) if (tg.gyms && !count.has(tg.gyms.id)) count.set(tg.gyms.id, { gym: tg.gyms, n: 0 });
    return [...count.values()].sort((a, b) => b.n - a.n).map((c) => c.gym);
  }, [bookings, myTrainers]);

  // izdvojene: najviše trenera, sa slikom napred; bez mojih teretana kad ih ima dovoljno drugih
  const featured = useMemo(() => {
    if (!gyms) return null;
    const mine = new Set(myGyms.map((g) => g.id));
    const sorted = [...gyms].sort(
      (a, b) => b.trainerCount - a.trainerCount || Boolean(b.image_url) - Boolean(a.image_url) || a.name.localeCompare(b.name, 'sr')
    );
    const withTrainers = sorted.filter((g) => g.trainerCount > 0);
    const pool = withTrainers.length >= 3 ? withTrainers : sorted;
    const others = pool.filter((g) => !mine.has(g.id));
    // dok je teretana malo, prikažu se sve (da slajder ne bude poluprazan)
    return (others.length >= 6 ? others : pool).slice(0, FEATURED_MAX);
  }, [gyms, myGyms]);

  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0] || '';
  const greetName = lang === 'en' ? firstName : vocative(firstName);
  const glowCls = (key) => (glow === key ? ' ch-glow' : '');

  return (
    <div className="ch">
      {/* 1 + 2. POZDRAV I RASPORED */}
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
                  {(trainerName(next) || gymOf(next)?.name) && (
                    <span className="ch-next-meta">{[trainerName(next), gymOf(next)?.name].filter(Boolean).join(' · ')}</span>
                  )}
                  {next.status === 'pending' && <span className="ch-tag">{L('čeka potvrdu', 'awaiting confirmation')}</span>}
                </>
              ) : (
                L('Nemaš zakazan trening. Izaberi trenera i termin koji ti odgovara.', 'You have no session booked. Pick a trainer and a time that suits you.')
              )}
            </p>
            <nav className="ch-actions" aria-label={L('Brze akcije', 'Quick actions')}>
              <button type="button" className="ch-btn ch-btn-main" onClick={() => focus('trainers')}>
                <FiPlus aria-hidden="true" /> {L('Zakaži trening', 'Book a session')}
              </button>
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

          <div className={`ch-week-card${glowCls('raspored')}`} ref={rasporedRef} id="raspored">
            <div className="ch-week-head">
              <h2>
                <FiCalendar aria-hidden="true" /> {L('Moji termini', 'My sessions')}
              </h2>
              <WeekNav offset={weekOffset} onChange={setWeekOffset} week={week} dark className="ch-week-nav" />
              {ready && (
                <span className="ch-week-count">
                  {weekCount === 0
                    ? L('nema treninga', 'no sessions')
                    : weekCount === 1
                      ? L('1 trening', '1 session')
                      : L(`${weekCount} treninga`, `${weekCount} sessions`)}
                  {upcomingCount > weekCount && (
                    <span className="ch-week-total">
                      {' · '}
                      {L(`ukupno zakazano ${upcomingCount}`, `${upcomingCount} booked in total`)}
                    </span>
                  )}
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
                        {items.length === 0 ? (
                          <span className="ch-day-empty">{d.past ? '' : L('slobodan dan', 'free day')}</span>
                        ) : (
                          items.map((b) => (
                            <button
                              type="button"
                              key={b.id}
                              className={`ch-session st-${b.status}`}
                              onClick={() => setOpenBooking(b)}
                            >
                              <span className="ch-session-time">
                                {formatTime(b.slots.starts_at)}–{formatTime(b.slots.ends_at)}
                              </span>
                              <strong className="ch-session-trainer">{trainerName(b) || L('Trener', 'Trainer')}</strong>
                              {gymOf(b)?.name && <span className="ch-session-gym">{gymOf(b).name}</span>}
                              {b.status === 'pending' && <span className="ch-tag">{L('čeka potvrdu', 'awaiting confirmation')}</span>}
                            </button>
                          ))
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {ready && weekCount === 0 && (
              <div className="ch-week-empty">
                <span>
                  {weekOffset === 0
                    ? L('Ove nedelje još nemaš trening.', 'No sessions this week yet.')
                    : L('Za ovu nedelju još nemaš trening.', 'No sessions for this week yet.')}
                </span>
                <button type="button" className="ch-link" onClick={() => focus('trainers')}>
                  {L('Zakaži trening', 'Book a session')} <FiArrowRight aria-hidden="true" />
                </button>
              </div>
            )}
            {ready && weekCount > 0 && (
              <p className="ch-week-hint">
                {L(
                  'Klikni na trening za detalje ili otkazivanje. Zakazati možeš do mesec dana unapred.',
                  'Tap a session for details or to cancel. You can book up to a month ahead.'
                )}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 3. MOJI TRENERI · MOJE TERETANE · ISTORIJA */}
      <section className="ch-body">
        <div className="ch-inner ch-grid">
          <section className={`ch-panel${glowCls('trainers')}`} ref={trainersRef}>
            <div className="ch-panel-head">
              <h2>{L('Moji treneri', 'My trainers')}</h2>
              <Link href="/treneri" className="ch-link">
                {L('Svi treneri', 'All trainers')} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {bookings === null ? (
              <p className="ch-empty">{L('Učitavam…', 'Loading…')}</p>
            ) : trainers.length === 0 ? (
              <div className="ch-empty">
                <p>{L('Još nemaš trenera. Izaberi trenera i zakaži prvi trening.', 'You have no trainer yet. Choose one and book your first session.')}</p>
                <Link href="/treneri" className="ch-btn ch-btn-main ch-btn-sm">
                  <FiUser aria-hidden="true" /> {L('Pronađi trenera', 'Find a trainer')}
                </Link>
              </div>
            ) : (
              <ul className="ch-trainers">
                {trainers.slice(0, 4).map((t) => (
                  <li key={t.id}>
                    <Avatar url={t.avatar} name={t.name} size="sm" />
                    <span className="ch-trainer-text">
                      <strong>{t.name || L('Trener', 'Trainer')}</strong>
                      {t.gyms[0]?.name && <span>{t.gyms.map((g) => g.name).join(' · ')}</span>}
                    </span>
                    <Link href={`/trener/${t.id}`} className="ch-btn ch-btn-main ch-btn-sm">
                      {L('Zakaži', 'Book')}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="ch-panel">
            <div className="ch-panel-head">
              <h2>{L('Moje teretane', 'My gyms')}</h2>
              <Link href="/teretane" className="ch-link">
                {L('Sve teretane', 'All gyms')} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {bookings === null ? (
              <p className="ch-empty">{L('Učitavam…', 'Loading…')}</p>
            ) : myGyms.length === 0 ? (
              <p className="ch-empty">
                {L('Ovde će se pojaviti teretane u kojima treniraš.', 'The gyms where you train will appear here.')}{' '}
                <button type="button" className="ch-link" onClick={() => focus('map')}>
                  {L('Izaberi na mapi', 'Choose on the map')}
                </button>
              </p>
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
                        {g.address && <span>{g.address}</span>}
                      </span>
                      <FiChevronRight className="ch-mygym-go" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`ch-panel${glowCls('history')}`} ref={historyRef}>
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
              <p className="ch-empty">
                {L('Odrađeni treninzi se ovde pojavljuju automatski.', 'Completed sessions appear here automatically.')}
              </p>
            ) : (
              <ul className="ch-history">
                {history.slice(0, HISTORY_SHOWN).map((b) => (
                  <li key={b.id}>
                    <span className="ch-history-date">
                      <strong>{formatDayShort(b.slots.starts_at)}</strong>
                      <span>{formatTime(b.slots.starts_at)}</span>
                    </span>
                    <Avatar url={b.trainers?.avatar_url} name={trainerName(b)} size="sm" />
                    <span className="ch-history-who">
                      <strong>{trainerName(b) || L('Trener', 'Trainer')}</strong>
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

      {/* 5. UPUTSTVO — za one koji ne znaju kako se koristi (dugme „Uputstvo” gore vodi ovde) */}
      <div ref={guideRef} className={`ch-guide${glowCls('guide')}`}>
        <Guide />
      </div>

      {/* 6. MAPA */}
      <section className={`home-map ch-map${glowCls('map')}`} ref={mapRef} aria-label={L('Mapa teretana', 'Gym map')}>
        <MapExplorer embedded />
      </section>
      <GymBrowse />

      {openBooking && (
        <SessionDialog
          booking={openBooking}
          onClose={() => setOpenBooking(null)}
          onCancelled={() => {
            setOpenBooking(null);
            loadBookings();
          }}
        />
      )}
    </div>
  );
}

// Klik na trening u rasporedu: detalji, profil trenera, otkazivanje / povlačenje zahteva
function SessionDialog({ booking: b, onClose, onCancelled }) {
  const L = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const pending = b.status === 'pending';
  const started = new Date(b.slots.starts_at).getTime() <= Date.now();

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function cancel() {
    const ok = window.confirm(
      pending ? L('Sigurno želiš da povučeš zahtev?', 'Withdraw this request?') : L('Sigurno želiš da otkažeš ovaj termin?', 'Cancel this session?')
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    const { error: err } = await getSupabase().rpc('cancel_booking', { p_booking_id: b.id });
    setBusy(false);
    if (err) setError(errorMessage(err));
    else onCancelled();
  }

  const gym = gymOf(b);
  return (
    <div className="modal-backdrop ch-modal-backdrop" onClick={onClose}>
      <div
        className="modal ch-modal"
        role="dialog"
        aria-modal="true"
        aria-label={L('Trening', 'Session')}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="ch-modal-x" onClick={onClose} aria-label={L('Zatvori', 'Close')}>
          <FiX aria-hidden="true" />
        </button>
        <p className="ch-modal-day">{formatDayLong(b.slots.starts_at)}</p>
        <p className="ch-modal-time">
          {formatTime(b.slots.starts_at)}–{formatTime(b.slots.ends_at)}
        </p>
        <div className="ch-modal-who">
          <Avatar url={b.trainers?.avatar_url} name={trainerName(b)} size="sm" />
          <span>
            <strong>{trainerName(b) || L('Trener', 'Trainer')}</strong>
            {gym?.name && (
              <span>
                <FiMapPin aria-hidden="true" /> {gym.name}
                {gym.address ? `, ${gym.address}` : ''}
              </span>
            )}
          </span>
        </div>
        {pending && (
          <p className="ch-modal-note">
            <span className="ch-tag">{L('čeka potvrdu', 'awaiting confirmation')}</span>{' '}
            {L('Trener treba da potvrdi trening u ovoj teretani.', 'The trainer needs to confirm the session at this gym.')}
          </p>
        )}
        {error && <p className="alert alert-error">{error}</p>}
        <div className="ch-modal-actions">
          <Link href={`/trener/${b.trainer_id}`} className="ch-btn ch-btn-main">
            {L('Profil trenera', 'Trainer profile')} <FiArrowRight aria-hidden="true" />
          </Link>
          {!started && (
            <button type="button" className="ch-btn ch-btn-danger" onClick={cancel} disabled={busy}>
              {busy ? L('Sačekaj…', 'Please wait…') : pending ? L('Povuci zahtev', 'Withdraw request') : L('Otkaži termin', 'Cancel session')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Slajder izdvojenih teretana: sam se pomera za jednu karticu, staje dok ga korisnik dira (koristi ga i TrainerHome)
export function FeaturedGyms({ gyms }) {
  const L = useT();
  const trackRef = useRef(null);
  const pausedUntil = useRef(0);
  const [index, setIndex] = useState(0);
  const count = gyms?.length || 0;

  const go = useCallback(
    (n) => {
      const track = trackRef.current;
      if (!track || count === 0) return;
      const card = track.children[0];
      const step = card ? card.getBoundingClientRect().width + 14 : track.clientWidth;
      const perView = Math.max(1, Math.round(track.clientWidth / step));
      const last = Math.max(0, count - perView);
      const i = n > last ? 0 : n < 0 ? last : n;
      track.scrollTo({ left: i * step, behavior: 'smooth' });
      setIndex(i);
    },
    [count]
  );

  useEffect(() => {
    if (count < 2) return undefined;
    const t = setInterval(() => {
      if (Date.now() < pausedUntil.current || document.hidden) return;
      go(index + 1);
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [go, index, count]);

  const pause = () => {
    pausedUntil.current = Date.now() + PAUSE_MS;
  };

  function onScroll() {
    const track = trackRef.current;
    const card = track?.children[0];
    if (!card) return;
    const i = Math.round(track.scrollLeft / (card.getBoundingClientRect().width + 14));
    if (i !== index) setIndex(i);
  }

  return (
    <section className="ch-featured">
      <div className="ch-panel-head">
        <h2>{L('Izdvojene teretane', 'Featured gyms')}</h2>
        {count > 1 && (
          <div className="ch-featured-nav">
            <button
              type="button"
              onClick={() => {
                pause();
                go(index - 1);
              }}
              aria-label={L('Prethodna teretana', 'Previous gym')}
            >
              <FiChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                pause();
                go(index + 1);
              }}
              aria-label={L('Sledeća teretana', 'Next gym')}
            >
              <FiChevronRight aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {gyms === null ? (
        <p className="ch-empty">{L('Učitavam…', 'Loading…')}</p>
      ) : count === 0 ? (
        <p className="ch-empty">{L('Još nema teretana.', 'No gyms yet.')}</p>
      ) : (
        <div
          className="ch-featured-track"
          ref={trackRef}
          onScroll={onScroll}
          onPointerDown={pause}
          onTouchStart={pause}
          onMouseEnter={pause}
          onFocus={pause}
        >
          {gyms.map((g) => (
            <Link key={g.id} href={`/teretane/${g.id}`} className="ch-gym-card">
              <span className="ch-gym-cover">
                <GymCover gym={g.image_url || !g.photos?.[0] ? g : { ...g, image_url: g.photos[0] }} />
                <span className="ch-gym-pill">
                  <FiUsers aria-hidden="true" /> {g.trainerCount}{' '}
                  {g.trainerCount === 1 ? L('trener', 'trainer') : L('trenera', 'trainers')}
                </span>
              </span>
              <span className="ch-gym-body">
                <strong>{g.name}</strong>
                {g.address && <span>{g.address}</span>}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
