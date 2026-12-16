'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FiArrowRight,
  FiCalendar,
  FiCheck,
  FiChevronsLeft,
  FiChevronsRight,
  FiClock,
  FiMapPin,
  FiUsers,
} from 'react-icons/fi';
import GymCover from './GymCover';
import Avatar from './Avatar';
import { getSupabase } from '@/lib/supabase';
import { loadTrainers, withGymFields } from '@/lib/data';
import { useT } from '@/lib/i18n';

/*
  Uvod za goste: iskošena „ploča” koja lebdi (kao 3D mapa), iznad nje prekidač Vežbači | Treneri.
  Vežbači: na ploču padaju pinovi teretana (7 običnih), 8. padne poslednji i otvori brzi pregled
           teretane i trenera (linija od pina do pregleda).
  Treneri: na ploči nedeljni raspored u koji padaju termini, pa istorija klijenta iz označenog termina.
  Miš: pin / rezervisan termin → njegov pregled; kad miš ode sa pina pregled stoji još 1,5 s,
       dok je miš na pregledu on stoji, kad ode sa pregleda — zatvara se i animacija nastavlja.
  PRIVATNOST: gost ne vidi prave ljude ni rasporede — imena trenera i vežbača i termini su uvek
  nasumično izmišljeni. Pravi su samo nazivi i adrese teretana i broj trenera.
*/

const PIN_COUNT = 8;
const DROP_MS = 420; // razmak između običnih pinova
const LAST_PAUSE_MS = 900; // kratka pauza pre poslednjeg (glavnog) pina
const SCENE_MS = 4400; // koliko traje jedan korak animacije za trenere
const PAUSE_MS = 9000; // posle klika automatika staje
const CLIENT_MS = 10000; // vežbači: pinovi padnu, pregled stoji par sekundi → prelazi na trenere
const TRAINER_MS = SCENE_MS * 2; // treneri: dva koraka (raspored, istorija) → nazad na vežbače
const LINGER_MS = 1500; // pregled ostaje posle odlaska miša sa pina / termina

/* ---------- izmišljeni ljudi i termini (za goste) ---------- */
const FIRST = ['Marko', 'Jovana', 'Nikola', 'Ana', 'Stefan', 'Milica', 'Luka', 'Teodora', 'Nemanja', 'Sara', 'Filip', 'Katarina', 'Vuk', 'Ivana', 'Aleksa', 'Mina', 'Đorđe', 'Tamara'];
const LAST = ['Petrović', 'Jovanović', 'Ilić', 'Nikolić', 'Marković', 'Đorđević', 'Stojanović', 'Pavlović', 'Kovačević', 'Popović', 'Simić', 'Lukić', 'Tomić', 'Savić'];
const KINDS = [
  ['Snaga', 'Strength'],
  ['Kardio', 'Cardio'],
  ['Mobilnost', 'Mobility'],
  ['HIIT', 'HIIT'],
  ['Funkcionalni', 'Functional'],
];
const DAY_SR = ['ned', 'pon', 'uto', 'sre', 'čet', 'pet', 'sub'];
const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const rnd = (n) => Math.floor(Math.random() * n);
const pickOne = (a) => a[rnd(a.length)];
function fakeNames(n) {
  const set = new Set();
  while (set.size < n) set.add(`${pickOne(FIRST)} ${pickOne(LAST)}`);
  return [...set];
}
const initials = (name) => name.split(' ').map((w) => w[0]).join('');
// datum pomeren za `days` dana od danas, u nasumičan sat
function fakeDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(pickOne([7, 8, 9, 10, 17, 18, 19, 20]), 0, 0, 0);
  return d;
}
const fmtDay = (L, d) => L(`${DAY_SR[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.`, `${DAY_EN[d.getDay()]} ${d.getDate()} ${MON_EN[d.getMonth()]}`);
const fmtTime = (d) => `${String(d.getHours()).padStart(2, '0')}:00`;

export default function HeroMap({ start = true, aud = 'client', onAud, hold = false, onProg }) {
  const L = useT();
  const label = (a) => (a === 'client' ? L('Vežbači', 'Clients') : L('Treneri', 'Trainers'));
  const [data, setData] = useState(null); // teretane + broj trenera (učita se jednom)
  const pausedUntil = useRef(0);
  const elapsed = useRef(0);
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const boardHold = useRef(false); // miš na pinu / terminu / pregledu
  const audRef = useRef(aud);
  audRef.current = aud;

  useEffect(() => {
    let alive = true;
    Promise.all([
      withGymFields((f) => getSupabase().from('gyms').select(f).order('name')),
      loadTrainers().catch(() => []),
    ]).then(([{ data: rows }, trainers]) => {
      if (!alive) return;
      // od trenera uzimamo samo BROJ po teretani — imena se gostu ne prikazuju
      setData(
        (rows || []).map((g) => ({
          ...g,
          trainerCount: trainers.filter((t) => t.gyms.some((x) => x.id === g.id)).length,
        }))
      );
    });
    return () => {
      alive = false;
    };
  }, []);

  // smenjuju se same: vežbači → treneri → vežbači … (kao uputstvo);
  // staje dok je miš na kartici levo ili na pinu/terminu/pregledu, posle klika na prekidač/korak i kad je tab skriven
  // onProg(0 → 1, strana): koliko je prošlo od animacije te strane — okvir kartice levo se puni ukrug
  const progRef = useRef(onProg);
  progRef.current = onProg;
  useEffect(() => {
    elapsed.current = 0;
    boardHold.current = false;
    progRef.current?.(0, aud);
  }, [aud]);
  useEffect(() => {
    if (!start) return undefined;
    const dur = aud === 'client' ? CLIENT_MS : TRAINER_MS;
    const t = setInterval(() => {
      if (holdRef.current || boardHold.current || document.hidden || Date.now() < pausedUntil.current) return;
      elapsed.current += 250;
      progRef.current?.(Math.min(1, elapsed.current / dur), aud);
      if (elapsed.current >= dur) {
        elapsed.current = 0;
        onAud?.(aud === 'client' ? 'trainer' : 'client');
      }
    }, 250);
    return () => clearInterval(t);
  }, [start, aud, onAud]);

  const interact = useCallback(() => {
    pausedUntil.current = Date.now() + PAUSE_MS;
  }, []);
  const onBoardHold = useCallback((v) => {
    boardHold.current = v;
    // posle hovera ostavi bar još 3 s pre prelaska na drugu stranu
    if (!v) elapsed.current = Math.min(elapsed.current, (audRef.current === 'client' ? CLIENT_MS : TRAINER_MS) - 3000);
  }, []);

  // telefon: prevlačenje levo/desno preko ploče menja stranu (kao uputstvo)
  const touch = useRef(null);
  const onTouchStart = (e) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    const next = dx < 0 ? 'trainer' : 'client';
    if (next === aud) return;
    interact();
    elapsed.current = 0;
    onAud?.(next);
  };

  return (
    <div className={`hb-wrap aud-${aud}`} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className={`guide-switch hb-switch on-${aud}`} role="tablist" aria-label={L('Prikaži za', 'Show for')}>
        {['client', 'trainer'].map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={aud === a}
            className={`guide-switch-side side-${a}`}
            onClick={() => {
              interact();
              elapsed.current = 0;
              onAud?.(a);
            }}
          >
            {a === 'trainer' && aud === 'client' && <FiChevronsRight className="guide-switch-arrow" aria-hidden="true" />}
            {a === 'client' && aud === 'trainer' && <FiChevronsLeft className="guide-switch-arrow" aria-hidden="true" />}
            {label(a)}
          </button>
        ))}
        <span className="guide-switch-knob" aria-hidden="true">
          {aud === 'client' ? <FiUsers /> : <FiCalendar />}
          {label(aud)}
        </span>
      </div>

      {aud === 'client' ? (
        <ClientBoard key="c" start={start} data={data} onHold={onBoardHold} />
      ) : (
        <TrainerBoard key="t" start={start} onInteract={interact} onHold={onBoardHold} />
      )}
    </div>
  );
}

/* pregled koji se otvara mišem: ostaje 1,5 s posle odlaska sa izvora, stoji dok je miš na njemu,
   zatvara se čim miš ode sa njega; onClosed → animacija nastavlja */
function useHoverPanel(onHold, onClosed) {
  const closeT = useRef(null);
  const [hovered, setHovered] = useState(-1);
  const close = useCallback(() => {
    clearTimeout(closeT.current);
    setHovered(-1);
    onHold?.(false);
    onClosed?.();
  }, [onHold, onClosed]);
  useEffect(() => () => clearTimeout(closeT.current), []);
  return {
    hovered,
    enterSource: (i) => {
      clearTimeout(closeT.current);
      setHovered(i);
      onHold?.(true);
    },
    leaveSource: () => {
      clearTimeout(closeT.current);
      closeT.current = setTimeout(close, LINGER_MS);
    },
    enterPanel: (i) => {
      clearTimeout(closeT.current);
      setHovered(i);
      onHold?.(true);
    },
    leavePanel: () => close(),
  };
}

/* Ploča: lice + debljina (nekoliko slojeva ispod lica) — sve u 3D */
function Plate({ face, faceClass = '', children }) {
  return (
    <div className="hb-plate">
      {[6, 5, 4, 3, 2, 1].map((i) => (
        <span key={i} className={`hb-edge${i === 6 ? ' last' : ''}`} style={{ '--z': `${-i * 2.6}px` }} aria-hidden="true" />
      ))}
      <div className={`hb-face ${faceClass}`}>{face}</div>
      {children}
    </div>
  );
}

/* poveznica: linija od pina / termina do kartice (v = ide naniže, inače u stranu) */
function Connector({ link }) {
  if (!link) return null;
  const my = (link.y1 + link.y2) / 2;
  const mx = (link.x1 + link.x2) / 2;
  const d = link.v
    ? `M${link.x1} ${link.y1} C ${link.x1} ${my}, ${link.x2} ${my}, ${link.x2} ${link.y2}`
    : `M${link.x1} ${link.y1} C ${mx} ${link.y1}, ${mx} ${link.y2}, ${link.x2} ${link.y2}`;
  return (
    <svg className="hb-link" aria-hidden="true">
      <path pathLength="1" d={d} />
      <circle cx={link.x1} cy={link.y1} r="3.5" />
      <circle className="end" cx={link.x2} cy={link.y2} r="4" />
    </svg>
  );
}

/* ---------------------------------- VEŽBAČI ---------------------------------- */

// nasumična mesta (u % ploče); poslednji (glavni) pin je blizu sredine
function randomSpots(n) {
  const main = { x: 44 + Math.random() * 10, y: 42 + Math.random() * 10 };
  const spots = [];
  let tries = 0;
  while (spots.length < n - 1 && tries < 800) {
    tries++;
    const p = { x: 10 + Math.random() * 80, y: 12 + Math.random() * 74 };
    if ([...spots, main].every((s) => Math.hypot(s.x - p.x, s.y - p.y) > 17)) spots.push(p);
  }
  while (spots.length < n - 1) spots.push({ x: 10 + Math.random() * 80, y: 12 + Math.random() * 74 });
  return [...spots, main];
}

function ClientBoard({ start, data, onHold }) {
  const L = useT();
  const [dropped, setDropped] = useState(0);
  const [auto, setAuto] = useState(-1); // pregled koji otvara animacija
  const [pos, setPos] = useState(null);
  const [phone, setPhone] = useState(false);
  const [link, setLink] = useState(null); // linija od pina do pregleda
  const floatRef = useRef(null);
  const cardRef = useRef(null);
  const pinRefs = useRef([]);
  const lastHover = useRef(-1);
  const autoT = useRef(null);

  // svaki put drugi raspored pinova (glavni = teretana sa najviše trenera); treneri su izmišljeni
  const gyms = useMemo(() => {
    if (!data) return null;
    if (!data.length) return [];
    const best = data.reduce((a, b) => (b.trainerCount > a.trainerCount || (b.trainerCount === a.trainerCount && Math.random() < 0.5) ? b : a));
    const rest = data.filter((g) => g !== best).sort(() => Math.random() - 0.5);
    const shown = [...rest.slice(0, PIN_COUNT - 1), best];
    const spots = randomSpots(shown.length);
    return shown.map((g, i) => ({
      ...g,
      spot: spots[i],
      fakes: fakeNames(Math.min(2, g.trainerCount)).map((name) => ({ name, at: fakeDate(1 + rnd(6)) })),
    }));
  }, [data]);

  const count = gyms?.length || 0;

  // kad se pregled zatvori posle hovera, animacija nastavlja: posle kratke pauze otvori neki drugi pin
  const onClosed = useCallback(() => {
    clearTimeout(autoT.current);
    setAuto(-1);
    autoT.current = setTimeout(() => {
      const others = [...Array(count).keys()].filter((i) => i !== lastHover.current);
      if (others.length) setAuto(pickOne(others));
    }, 1100);
  }, [count]);
  const hp = useHoverPanel(onHold, onClosed);
  useEffect(() => () => clearTimeout(autoT.current), []);

  const open = hp.hovered >= 0 ? hp.hovered : auto;

  // pinovi padaju jedan po jedan; poslednji malo kasnije
  useEffect(() => {
    if (!start || !count || dropped >= count) return undefined;
    const last = dropped === count - 1;
    const t = setTimeout(() => setDropped((d) => d + 1), dropped === 0 ? 900 : last ? LAST_PAUSE_MS : DROP_MS);
    return () => clearTimeout(t);
  }, [start, count, dropped]);

  // poslednji je pao → otvori njegov pregled
  useEffect(() => {
    if (!count || dropped < count) return undefined;
    const t = setTimeout(() => setAuto((o) => (o < 0 ? count - 1 : o)), 750);
    return () => clearTimeout(t);
  }, [count, dropped]);

  // gde da stoji pregled: pored pina (računar) ili ispod ploče (telefon)
  const place = useCallback(() => {
    const isPhone = window.matchMedia('(max-width: 899px)').matches;
    setPhone(isPhone);
    const f = floatRef.current;
    const p = pinRefs.current[open];
    if (isPhone || !f || !p) return setPos(null);
    const fr = f.getBoundingClientRect();
    const r = p.getBoundingClientRect();
    const cw = 262;
    let x = r.right - fr.left + 56; // razmak da se vidi linija do pina
    if (x + cw > fr.width + 110) x = r.left - fr.left - 56 - cw;
    setPos({ x, y: r.top - fr.top - 34 });
  }, [open]);

  // poveznica: od pina do pregleda (računar: levo/desno od pina; telefon: kartica ispod ploče)
  const measureLink = useCallback(() => {
    const f = floatRef.current;
    const p = pinRefs.current[open];
    const c = cardRef.current;
    if (!f || !p || !c) return setLink(null);
    const fr = f.getBoundingClientRect();
    const r = p.getBoundingClientRect();
    const px = r.left - fr.left + r.width / 2;
    const cx = c.offsetLeft;
    const cy = c.offsetTop;
    if (phone) {
      setLink({ x1: px, y1: r.bottom - fr.top, x2: Math.min(Math.max(px, cx + 30), cx + c.offsetWidth - 30), y2: cy, v: true });
    } else {
      const right = cx > px;
      setLink({ x1: right ? r.right - fr.left - 4 : r.left - fr.left + 4, y1: r.top - fr.top + r.height * 0.35, x2: right ? cx : cx + c.offsetWidth, y2: cy + 26, v: false });
    }
  }, [open, phone]);

  useLayoutEffect(() => {
    if (open < 0) return setLink(null);
    measureLink();
    return undefined;
  }, [open, pos, phone, measureLink]);

  useLayoutEffect(() => {
    if (open < 0) return undefined;
    place();
    const onResize = () => {
      place();
      requestAnimationFrame(measureLink);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, place, measureLink]);

  const g = open >= 0 && gyms ? gyms[open] : null;
  const enterPin = (i) => {
    if (dropped < count) return;
    clearTimeout(autoT.current);
    lastHover.current = i;
    hp.enterSource(i);
  };

  return (
    <div className="hb hb-client">
      <div className="hb-float" ref={floatRef}>
        <Plate face={<BoardMap />} faceClass="hb-face-map">
          {(gyms || []).slice(0, dropped).map((gym, i) => (
            <span key={`s${gym.id}`} className={`hb-pin-ground${i === open ? ' on' : ''}`} style={{ left: `${gym.spot.x}%`, top: `${gym.spot.y}%` }} aria-hidden="true">
              <span className="hb-pin-shadow" />
              <span className="hb-pin-ring" />
            </span>
          ))}
          {(gyms || []).slice(0, dropped).map((gym, i) => (
            <span key={gym.id} className={`hb-pin${i === open ? ' on' : ''}${i === count - 1 ? ' hb-pin-main' : ''}`} style={{ left: `${gym.spot.x}%`, top: `${gym.spot.y}%` }}>
              <button
                ref={(el) => (pinRefs.current[i] = el)}
                type="button"
                className="hb-pin-body"
                onMouseEnter={() => enterPin(i)}
                onMouseLeave={hp.leaveSource}
                onFocus={() => enterPin(i)}
                onBlur={hp.leaveSource}
                onClick={() => enterPin(i)}
                aria-label={gym.name}
              >
                <svg viewBox="0 0 64 64" aria-hidden="true">
                  <path d="M32 4C20.4 4 11 13.2 11 24.6 11 39.5 32 60 32 60s21-20.5 21-35.4C53 13.2 43.6 4 32 4z" />
                  <rect x="20" y="22.5" width="24" height="4" rx="2" />
                  <rect x="18" y="17" width="5" height="15" rx="2" />
                  <rect x="41" y="17" width="5" height="15" rx="2" />
                </svg>
              </button>
              {i === open && <span className="hb-pin-label">{gym.name}</span>}
            </span>
          ))}
        </Plate>

        {g && link && <Connector key={`l${g.id}`} link={link} />}

        {g && (pos || phone) && (
          <Link
            ref={cardRef}
            key={g.id}
            href={`/teretane/${g.id}`}
            className="hb-card"
            style={pos ? { left: pos.x, top: pos.y } : undefined}
            onMouseEnter={() => {
              clearTimeout(autoT.current);
              hp.enterPanel(open);
            }}
            onMouseLeave={hp.leavePanel}
          >
            <span className="hb-card-head">
              <span className="hb-card-cover">
                <GymCover gym={g.image_url || !g.photos?.[0] ? g : { ...g, image_url: g.photos[0] }} />
              </span>
              <span className="hb-card-title">
                <strong>{g.name}</strong>
                {g.address && (
                  <span>
                    <FiMapPin aria-hidden="true" /> {g.address}
                  </span>
                )}
              </span>
            </span>
            {g.fakes.length > 0 ? (
              <ul className="hb-trainers">
                {g.fakes.map((t) => (
                  <li key={t.name}>
                    <Avatar url={null} name={t.name} size="sm" />
                    <span>
                      <strong>{t.name}</strong>
                      <em>
                        {L('slobodan', 'free')} {fmtDay(L, t.at)} {fmtTime(t.at)}
                      </em>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hb-none">{L('Treneri uskoro', 'Trainers coming soon')}</p>
            )}
            <span className="hb-card-go">
              {g.trainerCount === 1 ? L('1 trener', '1 trainer') : L(`${g.trainerCount} trenera`, `${g.trainerCount} trainers`)}
              <span>
                {L('Pogledaj', 'View')} <FiArrowRight aria-hidden="true" />
              </span>
            </span>
          </Link>
        )}
      </div>
      <span className="hb-ground" aria-hidden="true" />
      <p className="hb-hint">
        <FiMapPin aria-hidden="true" /> {L('Teretane Novog Sada — izaberi pin', 'Novi Sad gyms — pick a pin')}
      </p>
    </div>
  );
}

// stilizovana mapa na licu ploče (dvobojna: grafit + boja strane)
function BoardMap() {
  const blocks = useMemo(() => {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const out = [];
    for (let y = 12; y < 392; y += 40) {
      for (let x = 12; x < 492; x += 46) {
        if (rnd() < 0.14) continue;
        out.push({ x: x + rnd() * 4, y: y + rnd() * 4, w: 30 + rnd() * 10, h: 24 + rnd() * 8 });
      }
    }
    return out;
  }, []);
  return (
    <svg className="hb-svg" viewBox="0 0 500 400" preserveAspectRatio="none" aria-hidden="true">
      <rect width="500" height="400" className="hb-bg" />
      {blocks.map((b, i) => (
        <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="4" className="hb-block" />
      ))}
      <path className="hb-park" d="M330 60c30-16 84-10 98 18s-6 64-46 68-78-6-82-34 2-36 30-52z" />
      <path className="hb-park" d="M60 250c22-14 62-10 70 12s-12 42-42 44-46-12-44-30 2-14 16-26z" />
      <path className="hb-road" d="M-10 96 C 160 120, 340 70, 510 92" />
      <path className="hb-road" d="M70 -10 L 150 410" />
      <path className="hb-road" d="M400 -10 C 370 120, 360 240, 350 410" />
      <path className="hb-road main" d="M-10 210 C 160 170, 320 250, 510 190" />
      <path className="hb-road main" d="M230 -10 C 240 110, 280 230, 300 410" />
      <path className="hb-river" d="M-10 340 C 120 310, 260 372, 380 336 S 470 300, 510 312 L 510 410 L -10 410 Z" />
      <path className="hb-river-edge" d="M-10 340 C 120 310, 260 372, 380 336 S 470 300, 510 312" />
      <path className="hb-bridge" d="M200 330 L 214 410" />
      <path className="hb-bridge" d="M420 318 L 430 410" />
    </svg>
  );
}

/* ---------------------------------- TRENERI ---------------------------------- */

const PICK = 10; // rezervisan termin (subota 10h) iz kog animacija otvara istoriju klijenta
// [kolona (dan), red (vreme), rezervisan?]
const SLOTS = [
  [0, 0], [0, 3, true], [1, 1], [1, 4], [2, 0, true], [2, 3], [3, 1], [3, 2, true], [4, 0], [4, 3], [5, 1, true], [6, 2],
];

// izmišljeni klijenti za rezervisane termine + njihova istorija
function fakeClients() {
  const booked = SLOTS.map((s, i) => (s[2] ? i : -1)).filter((i) => i >= 0);
  const names = fakeNames(booked.length);
  const out = {};
  booked.forEach((slot, k) => {
    const past = [-9, -6, -3].map((d) => fakeDate(d - rnd(2)));
    out[slot] = {
      name: names[k],
      ini: initials(names[k]),
      total: 6 + rnd(30),
      rows: [
        ...past.map((d) => ({ d, kind: pickOne(KINDS), done: true })),
        { d: fakeDate(1 + rnd(5)), kind: pickOne(KINDS), done: false },
      ],
    };
  });
  return out;
}

function TrainerBoard({ start, onInteract, onHold }) {
  const L = useT();
  const [scene, setScene] = useState(0);
  const [round, setRound] = useState(0); // novi krug → raspored se ponovo „puni”
  const pausedUntil = useRef(0);
  const floatRef = useRef(null);
  const slotRefs = useRef([]);
  const histRef = useRef(null);
  const [link, setLink] = useState(null);
  const clients = useMemo(fakeClients, []);
  const hp = useHoverPanel(onHold);
  const hoverRef = useRef(false);
  hoverRef.current = hp.hovered >= 0;

  // otvorena istorija: mišem izabran termin, inače (u 2. koraku) označeni termin
  const active = hp.hovered >= 0 ? hp.hovered : start && scene === 1 ? PICK : -1;
  const client = active >= 0 ? clients[active] : null;
  // telefon: ploča je niža dok se prvi put ne otvori istorija, posle ostaje visoka (bez praznog prostora i skakanja)
  const [tall, setTall] = useState(false);
  useEffect(() => {
    if (active >= 0) setTall(true);
  }, [active]);

  useEffect(() => {
    if (!start) return undefined;
    const t = setInterval(() => {
      if (document.hidden || hoverRef.current || Date.now() < pausedUntil.current) return;
      setScene((s) => (s + 1) % 2);
    }, SCENE_MS);
    return () => clearInterval(t);
  }, [start]);

  // svaki put kad se vrati na raspored, termini ponovo „padaju”
  useEffect(() => {
    if (scene === 0) setRound((r) => r + 1);
  }, [scene]);

  // linija od termina do kartice istorije
  const measure = useCallback(() => {
    const f = floatRef.current;
    const s = slotRefs.current[active];
    const c = histRef.current;
    if (!f || !s || !c) return setLink(null);
    const fr = f.getBoundingClientRect();
    const r = s.getBoundingClientRect();
    const x1 = r.left - fr.left + r.width / 2;
    const y1 = r.top - fr.top + r.height / 2;
    if (window.matchMedia('(max-width: 899px)').matches) {
      // od donje ivice termina naniže do kartice
      setLink({ x1, y1: r.bottom - fr.top - 2, x2: Math.min(Math.max(x1, c.offsetLeft + 30), c.offsetLeft + c.offsetWidth - 30), y2: c.offsetTop, v: true });
    } else {
      // od desne ivice termina do kartice
      setLink({ x1: r.right - fr.left - 2, y1, x2: c.offsetLeft, y2: c.offsetTop + 30, v: false });
    }
  }, [active]);

  useLayoutEffect(() => {
    if (active < 0) return setLink(null);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [active, measure]);

  const pick = (i) => {
    pausedUntil.current = Date.now() + PAUSE_MS;
    onInteract?.();
    setScene(i);
  };

  const days = [L('P', 'M'), L('U', 'T'), L('S', 'W'), L('Č', 'T'), L('P', 'F'), L('S', 'S'), L('N', 'S')];
  const times = ['08', '10', '12', '17', '19'];
  const steps = [
    { icon: <FiCalendar />, t: L('Napravi raspored', 'Build your schedule') },
    { icon: <FiUsers />, t: L('Istorija klijenata', 'Client history') },
  ];

  return (
    <div className={`hb hb-trainer scene-${scene}${start ? ' go' : ''}${tall ? ' tall' : ''}`}>
      <div className="hb-float" ref={floatRef}>
        <Plate
          faceClass="hb-face-week"
          face={
            <div className="hb-week" key={`w${round}`}>
              <span className="hb-week-corner" />
              {days.map((d, i) => (
                <span key={`d${i}`} className="hb-week-day" style={{ gridColumn: i + 2 }}>
                  {d}
                </span>
              ))}
              {times.map((t, i) => (
                <span key={`t${t}`} className="hb-week-time" style={{ gridRow: i + 2 }}>
                  {t}
                </span>
              ))}
              {start &&
                SLOTS.map(([c, r, booked], i) => (
                  <span
                    key={`${c}-${r}`}
                    ref={(el) => (slotRefs.current[i] = el)}
                    className={`hb-slot${booked ? ' booked' : ''}${i === active ? ' pick' : ''}`}
                    style={{ gridColumn: c + 2, gridRow: r + 2, '--d': `${0.5 + i * 0.16}s`, '--b': `${2.6 + i * 0.05}s` }}
                    {...(booked
                      ? {
                          onMouseEnter: () => hp.enterSource(i),
                          onMouseLeave: hp.leaveSource,
                          onClick: () => hp.enterSource(i),
                        }
                      : {})}
                  >
                    {booked && <b>{clients[i].ini}</b>}
                  </span>
                ))}
            </div>
          }
        />

        {start && scene === 0 && active < 0 && (
          <div key={`s0-${round}`} className="hb-pop hb-toast">
            <FiCheck aria-hidden="true" /> {L('12 termina dodato za ovu nedelju', '12 slots added this week')}
          </div>
        )}

        {client && (
          <div
            key={`h${active}`}
            ref={histRef}
            className="hb-pop hb-hist"
            onMouseEnter={() => hp.enterPanel(active)}
            onMouseLeave={hp.leavePanel}
          >
            <div className="hb-pop-head">
              <span className="hb-ava">{client.ini}</span>
              <span className="hb-pop-who">
                <strong>{client.name}</strong>
                <em>{L('Istorija treninga', 'Training history')}</em>
              </span>
              <span className="hb-count">
                <b>{client.total}</b>
                {L('treninga', 'sessions')}
              </span>
            </div>
            <ul>
              {client.rows.map((row, i) => (
                <li key={i} style={{ '--d': `${0.35 + i * 0.22}s` }} className={row.done ? 'done' : 'next'}>
                  <span>{fmtDay(L, row.d)}</span>
                  <span>{L(...row.kind)}</span>
                  {row.done ? <FiCheck aria-label={L('odrađen', 'done')} /> : <FiClock aria-label={L('zakazan', 'booked')} />}
                </li>
              ))}
            </ul>
          </div>
        )}

        {active >= 0 && <Connector key={`l${active}`} link={link} />}
      </div>
      <span className="hb-ground" aria-hidden="true" />
      <ol className="hb-steps">
        {steps.map((s, i) => (
          <li key={i}>
            <button type="button" className={i === scene ? 'on' : ''} onClick={() => pick(i)}>
              {s.icon}
              <span>{s.t}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
