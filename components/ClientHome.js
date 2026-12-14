'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FiArrowRight,
  FiBookmark,
  FiCalendar,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiMapPin,
  FiPlus,
  FiUsers,
} from 'react-icons/fi';
import MapExplorer from './MapExplorer';
import GymBrowse from './GymBrowse';
import GymCover from './GymCover';
import Avatar from './Avatar';
import { getSupabase } from '@/lib/supabase';
import { withGymFields } from '@/lib/data';
import { useWeek } from '@/lib/useWeek';
import { dayKey, formatDayShort, formatTime } from '@/lib/format';
import { useLang, useT } from '@/lib/i18n';

/*
  Početna za PRIJAVLJENOG VEŽBAČA (umesto uvoda za goste):
   1. pozdrav po imenu + sledeći trening + brze akcije
   2. raspored za ovu nedelju, Pon–Ned (dani sa treningom obojeni, ispod vremena ime trenera) — glavni deo
   3. moje teretane + istorija treninga (kratka kolona)
   4. izdvojene teretane — slajder koji se sam pomera
   5. mapa (+ na telefonu pretraga i slajder teretana ispod nje)
*/

const HEADER_PX = 56;
const HISTORY_SHOWN = 5;
const FEATURED_MAX = 10;
const AUTO_MS = 4000;
const PAUSE_MS = 7000;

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

const gymOf = (b) => b.place || b.slots?.gyms || null;
const trainerName = (b) => b.trainers?.profiles?.full_name || '';

export default function ClientHome({ user, profile }) {
  const L = useT();
  const { lang } = useLang();
  const week = useWeek();
  const [bookings, setBookings] = useState(null);
  const [trainerGyms, setTrainerGyms] = useState([]);
  const [gyms, setGyms] = useState(null);
  const mapRef = useRef(null);

  useEffect(() => {
    const supabase = getSupabase();
    supabase
      .from('bookings')
      .select(
        'id, status, trainer_id, place:gyms(id, name, address, image_url), slots(starts_at, ends_at, gyms(id, name, address, image_url)), trainers(avatar_url, profiles!trainers_id_fkey(full_name))'
      )
      .eq('client_id', user.id)
      .then(({ data }) => setBookings((data || []).filter((b) => b.slots)));

    // teretane mojih trenera (i kad još nismo trenirali tamo)
    supabase
      .from('trainer_clients')
      .select('status, trainers(trainer_gyms(gyms(id, name, address, image_url)))')
      .eq('client_id', user.id)
      .eq('status', 'accepted')
      .then(({ data }) =>
        setTrainerGyms(
          (data || []).flatMap((r) => (r.trainers?.trainer_gyms || []).map((tg) => tg.gyms)).filter(Boolean)
        )
      );

    withGymFields((f) => supabase.from('gyms').select(`${f}, trainer_gyms(trainers(id))`).order('name')).then(({ data }) =>
      setGyms((data || []).map((g) => ({ ...g, trainerCount: (g.trainer_gyms || []).filter((tg) => tg.trainers).length })))
    );
  }, [user.id]);

  const now = Date.now();
  const active = useMemo(
    () =>
      (bookings || [])
        .filter((b) => b.status === 'confirmed' || b.status === 'pending')
        .sort((a, b) => new Date(a.slots.starts_at) - new Date(b.slots.starts_at)),
    [bookings]
  );
  const next = active.find((b) => new Date(b.slots.ends_at).getTime() > now) || null;

  const byDay = useMemo(() => {
    const m = {};
    for (const b of active) (m[dayKey(b.slots.starts_at)] ||= []).push(b);
    return m;
  }, [active]);
  const weekCount = week ? week.days.reduce((n, d) => n + (byDay[d.key]?.length || 0), 0) : 0;

  const history = useMemo(
    () =>
      (bookings || [])
        .filter((b) => b.status === 'confirmed' && new Date(b.slots.ends_at).getTime() < now)
        .sort((a, b) => new Date(b.slots.starts_at) - new Date(a.slots.starts_at)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings]
  );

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
    for (const g of trainerGyms) if (!count.has(g.id)) count.set(g.id, { gym: g, n: 0 });
    return [...count.values()].sort((a, b) => b.n - a.n).map((c) => c.gym);
  }, [bookings, trainerGyms]);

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

  const goMap = useCallback(() => {
    const el = mapRef.current;
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - HEADER_PX, behavior: 'smooth' });
  }, []);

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
              <Link href="/treneri" className="ch-btn ch-btn-main">
                <FiPlus aria-hidden="true" /> {L('Zakaži trening', 'Book a session')}
              </Link>
              <Link href="/moji-termini" className="ch-btn">
                <FiBookmark aria-hidden="true" /> {L('Moji termini', 'My sessions')}
              </Link>
              <Link href="/istorija" className="ch-btn">
                <FiClock aria-hidden="true" /> {L('Istorija', 'History')}
              </Link>
              <button type="button" className="ch-btn" onClick={goMap}>
                <FiMapPin aria-hidden="true" /> {L('Mapa', 'Map')}
              </button>
            </nav>
          </header>

          <div className="ch-week-card">
            <div className="ch-week-head">
              <h2>
                <FiCalendar aria-hidden="true" /> {L('Moj raspored', 'My schedule')}
              </h2>
              {week && <span className="ch-week-range">{week.range}</span>}
              {week && (
                <span className="ch-week-count">
                  {weekCount === 0
                    ? L('nema treninga ove nedelje', 'no sessions this week')
                    : weekCount === 1
                      ? L('1 trening', '1 session')
                      : L(`${weekCount} treninga`, `${weekCount} sessions`)}
                </span>
              )}
            </div>

            {!week || bookings === null ? (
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
                            <Link key={b.id} href={`/trener/${b.trainer_id}`} className={`ch-session st-${b.status}`}>
                              <span className="ch-session-time">
                                {formatTime(b.slots.starts_at)}–{formatTime(b.slots.ends_at)}
                              </span>
                              <strong className="ch-session-trainer">{trainerName(b) || L('Trener', 'Trainer')}</strong>
                              {gymOf(b)?.name && <span className="ch-session-gym">{gymOf(b).name}</span>}
                              {b.status === 'pending' && <span className="ch-tag">{L('čeka potvrdu', 'awaiting confirmation')}</span>}
                            </Link>
                          ))
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {week && bookings !== null && weekCount === 0 && (
              <div className="ch-week-empty">
                <span>{L('Ove nedelje još nemaš trening.', 'No sessions this week yet.')}</span>
                <Link href="/treneri" className="ch-link">
                  {L('Pronađi termin', 'Find a slot')} <FiArrowRight aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. MOJE TERETANE + ISTORIJA */}
      <section className="ch-body">
        <div className="ch-inner ch-grid">
          <section className="ch-panel">
            <div className="ch-panel-head">
              <h2>{L('Moje teretane', 'My gyms')}</h2>
              <Link href="/teretane" className="ch-link">
                {L('Sve teretane', 'All gyms')} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {bookings === null ? (
              <p className="muted small">{L('Učitavam…', 'Loading…')}</p>
            ) : myGyms.length === 0 ? (
              <p className="ch-empty">
                {L('Ovde će se pojaviti teretane u kojima treniraš.', 'The gyms where you train will appear here.')}{' '}
                <button type="button" className="link-btn" onClick={goMap}>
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

          <section className="ch-panel">
            <div className="ch-panel-head">
              <h2>
                {L('Istorija treninga', 'Session history')}
                {history.length > 0 && <span className="ch-count">{history.length}</span>}
              </h2>
              <Link href="/istorija" className="ch-link">
                {L('Sve', 'All')} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
            {bookings === null ? (
              <p className="muted small">{L('Učitavam…', 'Loading…')}</p>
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

      {/* 5. MAPA */}
      <section className="home-map ch-map" ref={mapRef} aria-label={L('Mapa teretana', 'Gym map')}>
        <MapExplorer embedded />
      </section>
      <GymBrowse />
    </div>
  );
}

// Slajder izdvojenih teretana: sam se pomera za jednu karticu, staje dok ga korisnik dira
function FeaturedGyms({ gyms }) {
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
        <p className="muted small">{L('Učitavam…', 'Loading…')}</p>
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
