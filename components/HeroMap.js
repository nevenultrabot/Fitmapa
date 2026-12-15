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
import { formatDayShort, formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

/*
  Uvod za goste: iskošena „ploča” koja lebdi (kao 3D mapa), iznad nje prekidač Vežbači | Treneri.
  Vežbači: na ploču padaju pinovi teretana (7 običnih), 8. padne poslednji i otvori brzi pregled:
           teretana + treneri koji tamo rade (i prvi slobodan termin). Ostali pinovi: klik/miš → njihov pregled.
  Treneri: na ploči nedeljni raspored u koji padaju termini, pa istorija klijenta iz označenog termina
           (svaki korak ~4 s; klik na korak ispod ploče ga prikaže).
  Teretane i treneri su pravi (iz baze); mesta pinova su za sada nasumična. Primeri za trenere su izmišljeni.
*/

const PIN_COUNT = 8;
const DROP_MS = 420; // razmak između običnih pinova
const LAST_PAUSE_MS = 900; // kratka pauza pre poslednjeg (glavnog) pina
const SCENE_MS = 4400; // koliko traje jedan korak animacije za trenere
const PAUSE_MS = 9000; // posle klika automatika staje
const CLIENT_MS = 10000; // vežbači: pinovi padnu, pregled stoji par sekundi → prelazi na trenere
const TRAINER_MS = SCENE_MS * 2; // treneri: dva koraka (raspored, istorija) → nazad na vežbače

export default function HeroMap({ start = true, aud = 'client', onAud, hold = false }) {
  const L = useT();
  const label = (a) => (a === 'client' ? L('Vežbači', 'Clients') : L('Treneri', 'Trainers'));
  const [data, setData] = useState(null); // teretane + njihovi treneri (učita se jednom)
  const pausedUntil = useRef(0);
  const elapsed = useRef(0);
  const holdRef = useRef(hold);
  holdRef.current = hold;

  useEffect(() => {
    let alive = true;
    Promise.all([
      withGymFields((f) => getSupabase().from('gyms').select(f).order('name')),
      loadTrainers().catch(() => []),
    ]).then(([{ data: rows }, trainers]) => {
      if (!alive) return;
      setData(
        (rows || []).map((g) => ({
          ...g,
          // prvo treneri sa slobodnim terminom
          trainers: trainers
            .filter((t) => t.gyms.some((x) => x.id === g.id))
            .sort((a, b) => Boolean(b.nextSlot) - Boolean(a.nextSlot)),
        }))
      );
    });
    return () => {
      alive = false;
    };
  }, []);

  // smenjuju se same: vežbači → treneri → vežbači … (kao uputstvo);
  // staje dok je miš na kartici levo, posle klika na prekidač/pin/korak i kad je tab skriven
  useEffect(() => {
    elapsed.current = 0;
  }, [aud]);
  useEffect(() => {
    if (!start) return undefined;
    const t = setInterval(() => {
      if (holdRef.current || document.hidden || Date.now() < pausedUntil.current) return;
      elapsed.current += 250;
      if (elapsed.current >= (aud === 'client' ? CLIENT_MS : TRAINER_MS)) {
        elapsed.current = 0;
        onAud?.(aud === 'client' ? 'trainer' : 'client');
      }
    }, 250);
    return () => clearInterval(t);
  }, [start, aud, onAud]);

  const interact = useCallback(() => {
    pausedUntil.current = Date.now() + PAUSE_MS;
  }, []);

  return (
    <div className={`hb-wrap aud-${aud}`}>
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
        <ClientBoard key="c" start={start} data={data} onInteract={interact} />
      ) : (
        <TrainerBoard key="t" start={start} onInteract={interact} />
      )}
    </div>
  );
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

function ClientBoard({ start, data, onInteract }) {
  const L = useT();
  const [dropped, setDropped] = useState(0);
  const [open, setOpen] = useState(-1);
  const [pos, setPos] = useState(null);
  const [phone, setPhone] = useState(false);
  const [link, setLink] = useState(null); // linija od pina do pregleda
  const floatRef = useRef(null);
  const cardRef = useRef(null);
  const pinRefs = useRef([]);

  // svaki put drugi raspored pinova (glavni = teretana sa trenerima, po mogućstvu sa slobodnim terminom)
  const gyms = useMemo(() => {
    if (!data) return null;
    if (!data.length) return [];
    const score = (g) => g.trainers.length * 2 + (g.trainers.some((t) => t.nextSlot) ? 5 : 0);
    const best = data.reduce((a, b) => (score(b) > score(a) ? b : score(b) === score(a) && Math.random() < 0.5 ? b : a));
    const rest = data.filter((g) => g !== best).sort(() => Math.random() - 0.5);
    const shown = [...rest.slice(0, PIN_COUNT - 1), best];
    const spots = randomSpots(shown.length);
    return shown.map((g, i) => ({ ...g, spot: spots[i] }));
  }, [data]);

  const count = gyms?.length || 0;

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
    const t = setTimeout(() => setOpen((o) => (o < 0 ? count - 1 : o)), 750);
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


  // poveznica: od vrha pina do pregleda (računar: levo/desno od pina; telefon: kartica ispod ploče)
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
      // od vrha pina, kroz ploču, do vrha kartice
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
                onMouseEnter={() => {
                  if (dropped < count) return;
                  onInteract?.();
                  setOpen(i);
                }}
                onFocus={() => setOpen(i)}
                onClick={() => {
                  onInteract?.();
                  setOpen(i);
                }}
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
            onMouseEnter={onInteract}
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
            {g.trainers.length > 0 ? (
              <ul className="hb-trainers">
                {g.trainers.slice(0, 2).map((t) => (
                  <li key={t.id}>
                    <Avatar url={t.avatar_url} name={t.name} size="sm" />
                    <span>
                      <strong>{t.name}</strong>
                      <em>
                        {t.nextSlot
                          ? `${L('slobodan', 'free')} ${formatDayShort(t.nextSlot)} ${formatTime(t.nextSlot)}`
                          : t.specialties?.[0] || L('personalni trener', 'personal trainer')}
                      </em>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hb-none">{L('Treneri uskoro', 'Trainers coming soon')}</p>
            )}
            <span className="hb-card-go">
              {g.trainers.length === 1
                ? L('1 trener', '1 trainer')
                : L(`${g.trainers.length} trenera`, `${g.trainers.length} trainers`)}
              <span>
                {L('Pogledaj', 'View')} <FiArrowRight aria-hidden="true" />
              </span>
            </span>
          </Link>
        )}
      </div>
      <span className="hb-ground" aria-hidden="true" />
      <p className="hb-hint">
        <FiMapPin aria-hidden="true" /> {L('Teretane i treneri Novog Sada — klikni na pin', 'Novi Sad gyms and trainers — tap a pin')}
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

const PICK = 10; // termin (MP, subota 10h) iz kog se otvara istorija klijenta
const SLOTS = [
  [0, 0], [0, 3, 'MP'], [1, 1], [1, 4], [2, 0, 'AN'], [2, 3], [3, 1], [3, 2, 'JS'], [4, 0], [4, 3], [5, 1, 'MP'], [6, 2],
];

function TrainerBoard({ start, onInteract }) {
  const L = useT();
  const [scene, setScene] = useState(0);
  const [round, setRound] = useState(0); // novi krug → raspored se ponovo „puni”
  const pausedUntil = useRef(0);
  const floatRef = useRef(null);
  const pickRef = useRef(null);
  const histRef = useRef(null);
  const [link, setLink] = useState(null);

  // istorija: linija od označenog termina do kartice (posle pomeranja ploče u stranu)
  useEffect(() => {
    setLink(null);
    if (!start || scene !== 1) return undefined;
    const measure = () => {
      const f = floatRef.current;
      const s = pickRef.current;
      const c = histRef.current;
      if (!f || !s || !c) return;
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
    };
    const t = setTimeout(measure, 650);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, [scene, start]);

  useEffect(() => {
    if (!start) return undefined;
    const t = setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil.current) return;
      setScene((s) => (s + 1) % 2);
    }, SCENE_MS);
    return () => clearInterval(t);
  }, [start]);

  // svaki put kad se vrati na raspored, termini ponovo „padaju”
  useEffect(() => {
    if (scene === 0) setRound((r) => r + 1);
  }, [scene]);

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
    <div className={`hb hb-trainer scene-${scene}${start ? ' go' : ''}`}>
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
                SLOTS.map(([c, r, who], i) => (
                  <span
                    key={`${c}-${r}`}
                    ref={i === PICK ? pickRef : undefined}
                    className={`hb-slot${who ? ' booked' : ''}${i === PICK && scene === 1 ? ' pick' : ''}`}
                    style={{ gridColumn: c + 2, gridRow: r + 2, '--d': `${0.5 + i * 0.16}s`, '--b': `${2.6 + i * 0.05}s` }}
                  >
                    {who && <b>{who}</b>}
                  </span>
                ))}
            </div>
          }
        />

        {start && scene === 0 && (
          <div key={`s0-${round}`} className="hb-pop hb-toast">
            <FiCheck aria-hidden="true" /> {L('12 termina dodato za ovu nedelju', '12 slots added this week')}
          </div>
        )}

        {start && scene === 1 && (
          <div key="s1" ref={histRef} className="hb-pop hb-hist">
            <div className="hb-pop-head">
              <span className="hb-ava">MP</span>
              <span className="hb-pop-who">
                <strong>Marko Petrović</strong>
                <em>{L('Istorija treninga', 'Training history')}</em>
              </span>
              <span className="hb-count">
                <b>12</b>
                {L('treninga', 'sessions')}
              </span>
            </div>
            <ul>
              {[
                [L('pon 8. 12.', 'Mon 8 Dec'), L('Snaga', 'Strength'), true],
                [L('sre 10. 12.', 'Wed 10 Dec'), L('Kardio', 'Cardio'), true],
                [L('pet 12. 12.', 'Fri 12 Dec'), L('Snaga', 'Strength'), true],
                [L('pon 15. 12.', 'Mon 15 Dec'), L('Mobilnost', 'Mobility'), false],
              ].map(([d, w, done], i) => (
                <li key={i} style={{ '--d': `${0.35 + i * 0.22}s` }} className={done ? 'done' : 'next'}>
                  <span>{d}</span>
                  <span>{w}</span>
                  {done ? <FiCheck aria-label={L('odrađen', 'done')} /> : <FiClock aria-label={L('zakazan', 'booked')} />}
                </li>
              ))}
            </ul>
          </div>
        )}

        {start && scene === 1 && <Connector link={link} />}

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
