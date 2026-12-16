'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { FiArrowRight, FiMapPin } from 'react-icons/fi';
import GymCover from './GymCover';
import { getSupabase } from '@/lib/supabase';
import { loadTrainers, withGymFields } from '@/lib/data';
import { useT } from '@/lib/i18n';

/*
  Početna, posle uputstva: TERETANE. Skrol (p: 0 = sekcija tek ulazi odozdo, 1 = vrh sekcije na vrhu ekrana):
  1. uputstvo se zatamni u boju sajta (sve je tamno)
  2. sa vrha ekrana se spusti konopac, a niz njega stikman — ruku preko ruke (nazad gore → penje se)
  3. pusti se → pojavi se ploča sa teretanama i on doskoči na nju; konopac se povuče gore i nestane,
     naslov padne odozgo
  4. na ploči šeta levo-desno i povremeno se uhvati za glavu (razmišlja)
  Konopac i stikman dok visi su u sloju preko cele strane (fixed), jer konopac kreće od vrha ekrana.
  Ploča: dva reda teretana klize sami; prelaz mišem → kartica 1,5× (kao heroji na dota2.com).
  „Vidi sve teretane” → /teretane (pretraga).
*/

const MIN_PER_ROW = 8; // red mora da bude širi od ekrana da bi klizanje bilo bez praznine
const P_ROPE = 0.34; // sve je tamno → spušta se konopac
const P_CLIMB = 0.42; // stikman kreće niz konopac
const P_HANG = 0.66; // dno — pušta se
const P_LAND = 0.76; // doskočio na ploču
const P_PULL = 0.9; // konopac se povukao gore
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export default function HomeGyms() {
  const L = useT();
  const [gyms, setGyms] = useState(null);
  const rootRef = useRef(null);
  const plateRef = useRef(null);
  const [s, setS] = useState({ p: 0, vis: false, rope: 0, ropeTop: 0, x: 0, feet: 0, fall: false, landed: false, frame: 0, board: 0, land: 400 });
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      withGymFields((f) => getSupabase().from('gyms').select(f).order('name')),
      loadTrainers().catch(() => []),
    ]).then(([{ data }, trainers]) => {
      if (!alive) return;
      setGyms(
        (data || []).map((g) => ({
          ...g,
          trainerCount: trainers.filter((t) => t.gyms.some((x) => x.id === g.id)).length,
        }))
      );
    });
    return () => {
      alive = false;
    };
  }, []);

  // dva reda: naizmenično raspoređene teretane, ponovljene dok red ne bude dovoljno dug
  const rows = useMemo(() => {
    if (!gyms?.length) return [];
    const split = gyms.length > 3 ? [gyms.filter((_, i) => i % 2 === 0), gyms.filter((_, i) => i % 2 === 1)] : [gyms];
    return split.map((list) => {
      const out = [];
      while (out.length < MIN_PER_ROW) out.push(...list);
      return out;
    });
  }, [gyms]);

  // stikman i konopac prema skrolu (sve u koordinatama ekrana; posle doskoka prelazi u sekciju).
  // Samo unapred: kad jednom doskoči, skrol nagore ga ne vraća; ponovo kreće tek kad se sekcija
  // ceo put spusti ispod ekrana (uputstvo se opet vidi celo), pa se opet ide nadole.
  const doneRef = useRef(false);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const phone = window.innerWidth < 900;
      const hb = parseFloat(getComputedStyle(document.querySelector('.main') || document.body).paddingTop) || 0;
      const live = clamp01((vh - r.top) / vh);
      if (live <= 0) doneRef.current = false; // sekcija je skroz ispod ekrana → sledeći put iznova
      else if (live >= P_LAND) doneRef.current = true;
      const p = doneRef.current ? 1 : live;
      const H = phone ? 116 : 210; // visina stikmana
      const board = clamp01((p - P_HANG) / (P_LAND - P_HANG - 0.03)); // ploča se pojavi kad se pusti
      const plate = plateRef.current;
      // vrh ploče u odnosu na sekciju (bez pomeranja dok izranja)
      const land = plate ? plate.getBoundingClientRect().top - r.top - (1 - board) * 60 + 4 : 420;
      const hang = hb + (vh - hb) * (phone ? 0.42 : 0.38); // stopala kad je na dnu konopca (ekran)
      const ropeEnd = hang - H * 0.5; // konopac visi malo ispod ruku
      const climbK = clamp01((p - P_CLIMB) / (P_HANG - P_CLIMB));
      const dropK = clamp01((p - P_ROPE) / (P_CLIMB - P_ROPE));
      let feet = hb + (hang - hb) * climbK; // kreće ispod zaglavlja (glava „izađe” iz vrha)
      let x = 0;
      let fall = false;
      if (p > P_HANG) {
        const k = clamp01((p - P_HANG) / (P_LAND - P_HANG));
        fall = k < 1;
        x = (phone ? -60 : -120) * k;
        feet = hang + (r.top + land - hang) * k * k; // pada (ubrzava)
      }
      const pull = clamp01((p - P_LAND) / (P_PULL - P_LAND));
      setS({
        p,
        vis: p > P_ROPE && p < 1.5,
        ropeTop: hb,
        rope: Math.max(0, (ropeEnd - hb) * dropK * (1 - pull)),
        x,
        feet,
        fall,
        landed: p >= P_LAND,
        frame: Math.floor(feet / 30) % 2,
        board,
        land,
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [gyms]);

  const show = s.p >= P_LAND + 0.04; // naslov i dugme
  const board = s.board;

  return (
    <section className={`hgym${s.landed ? ' landed' : ''}${show ? ' show' : ''}`} ref={rootRef} aria-label={L('Teretane', 'Gyms')}>
      <span className="stack-shade" aria-hidden="true" />
      <span className="hgym-lights" aria-hidden="true" />

      {/* posle doskoka: šeta po ploči (u sekciji, ide sa njom) */}
      {s.landed && (
        <div className="hgym-actor" aria-hidden="true">
          <Walker top={s.land} />
        </div>
      )}

      {/* konopac sa vrha ekrana + stikman dok se spušta i pada (sloj preko cele strane) */}
      {mounted &&
        s.vis &&
        createPortal(
          <div className="hgym-fly" aria-hidden="true">
            <span className="hgym-rope" style={{ top: s.ropeTop, height: s.rope }} />
            {!s.landed && s.p >= P_CLIMB && (
              <span className="hgym-stick" style={{ transform: `translate(${s.x}px, ${s.feet}px)` }}>
                {s.fall ? <StickJump /> : <StickClimb frame={s.frame} />}
              </span>
            )}
          </div>,
          document.body
        )}

      <div className="hgym-inner">
        <header className="hgym-head">
          <span className="hgym-eyebrow">{L('Teretane', 'Gyms')}</span>
          <h2>
            {L('Teretane u', 'Gyms in')} <span className="hgym-accent">{L('Novom Sadu', 'Novi Sad')}</span>
          </h2>
          <p>{L('Izaberi teretanu i vidi njene trenere i slobodne termine.', 'Pick a gym to see its trainers and free slots.')}</p>
        </header>

        <div className="hgym-stage" style={{ opacity: board, transform: `translateY(${(1 - board) * 60}px)` }}>
          <div className="hgym-plate" ref={plateRef}>
            {gyms === null ? (
              <div className="hgym-row hgym-skeleton">
                {Array.from({ length: 6 }, (_, i) => (
                  <span key={i} className="hgym-card" />
                ))}
              </div>
            ) : (
              rows.map((row, r) => <GymRow key={r} row={row} rev={r % 2 === 1} />)
            )}
          </div>
        </div>

        <div className="hgym-cta">
          <Link href="/teretane" className="hgym-btn">
            {L('Vidi sve teretane', 'See all gyms')} <FiArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* Red teretana: klizi sam; mišem ili prstom se vuče levo-desno (sa zaletom posle puštanja),
   pa se teretane brže pretražuju. Pređeš mišem → red stane. Povučeno ≠ klik (ne otvara teretanu). */
function GymRow({ row, rev }) {
  const L = useT();
  const rowRef = useRef(null);
  const trackRef = useRef(null);
  const st = useRef({ x: 0, v: 0, drag: false, hover: false, lastX: 0, lastT: 0, moved: 0, id: null });

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const speed = (rev ? 1 : -1) * 34; // px/s
    let raf = 0;
    let last = performance.now();
    const tick = (t) => {
      const s = st.current;
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      if (!s.drag) {
        if (Math.abs(s.v) > 8) {
          s.x += s.v * dt; // zalet posle puštanja
          s.v *= Math.pow(0.03, dt);
        } else if (!s.hover && !still) {
          s.x += speed * dt;
        }
      }
      const half = track.scrollWidth / 2 || 1;
      s.x = ((s.x % half) + half) % half - half; // beskonačno: [-pola, 0)
      track.style.transform = `translate3d(${s.x}px,0,0)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rev, row]);

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const s = st.current;
    s.drag = true;
    s.v = 0;
    s.moved = 0;
    s.lastX = e.clientX;
    s.lastT = performance.now();
    s.id = e.pointerId;
  };
  const move = (e) => {
    const s = st.current;
    if (!s.drag || e.pointerId !== s.id) return;
    const now = performance.now();
    const dx = e.clientX - s.lastX;
    s.x += dx;
    s.moved += Math.abs(dx);
    s.v = 0.8 * (dx / Math.max(0.008, (now - s.lastT) / 1000)) + 0.2 * s.v;
    s.lastX = e.clientX;
    s.lastT = now;
    if (s.moved > 6 && !rowRef.current.hasPointerCapture?.(e.pointerId)) {
      rowRef.current.setPointerCapture?.(e.pointerId);
      rowRef.current.classList.add('dragging');
    }
  };
  const up = (e) => {
    const s = st.current;
    if (!s.drag) return;
    s.drag = false;
    if (performance.now() - s.lastT > 90) s.v = 0; // zastao pre puštanja → bez zaleta
    rowRef.current.classList.remove('dragging');
    rowRef.current.releasePointerCapture?.(e.pointerId);
  };

  return (
    <div
      ref={rowRef}
      className={`hgym-row${rev ? ' rev' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerEnter={(e) => e.pointerType === 'mouse' && (st.current.hover = true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && (st.current.hover = false)}
      onClickCapture={(e) => {
        if (st.current.moved > 6) {
          e.preventDefault(); // vučeno, ne klik
          e.stopPropagation();
        }
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="hgym-track" ref={trackRef}>
        {/* dva ista niza jedan za drugim → beskonačno klizanje */}
        {[0, 1].map((copy) =>
          row.map((g, i) => (
            <Link
              key={`${copy}-${i}-${g.id}`}
              href={`/teretane/${g.id}`}
              className="hgym-card"
              draggable={false}
              tabIndex={copy ? -1 : 0}
              aria-hidden={copy ? true : undefined}
            >
              <GymCover gym={g.image_url || !g.photos?.[0] ? g : { ...g, image_url: g.photos[0] }} />
              <span className="hgym-card-info">
                <strong>{g.name}</strong>
                {g.address && (
                  <em>
                    <FiMapPin aria-hidden="true" /> {g.address}
                  </em>
                )}
                <span className="hgym-card-go">
                  {g.trainerCount === 1 ? L('1 trener', '1 trainer') : L(`${g.trainerCount} trenera`, `${g.trainerCount} trainers`)}
                  <b>
                    {L('Pogledaj', 'View')} <FiArrowRight aria-hidden="true" />
                  </b>
                </span>
              </span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}

/* Na ploči: šeta levo-desno, a između šetnji vežba — skokovi, 3 čučnja, 3 skleka (naizmenično) */
const REP_MS = 420;
const EXERCISES = [
  ['crouch', 'air', 'stand', 'crouch', 'air', 'stand'], // 2 skoka
  ['stand', 'squat', 'stand', 'squat', 'stand', 'squat', 'stand'], // 3 čučnja
  ['crouch', 'plankUp', 'plankDown', 'plankUp', 'plankDown', 'plankUp', 'plankDown', 'plankUp', 'crouch', 'stand'], // 3 skleka
];
function Walker({ top }) {
  const [st, setSt] = useState({ x: 0, dir: 1, walk: false, pose: 'stand', ms: 0 });
  useEffect(() => {
    const phone = window.innerWidth < 900;
    const far = phone ? 110 : 340;
    const walks = [
      { x: far * 0.9, ms: phone ? 1900 : 2800 },
      { x: -far * 0.75, ms: phone ? 2700 : 4000 },
      { x: far * 0.3, ms: phone ? 1500 : 2300 },
    ];
    let i = 0;
    let cur = 0;
    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const step = () => {
      const w = walks[i % walks.length];
      const ex = EXERCISES[i % EXERCISES.length];
      i++;
      const dir = w.x > cur ? 1 : -1;
      cur = w.x;
      setSt({ x: w.x, dir, walk: true, pose: 'stand', ms: w.ms });
      // posle šetnje: vežba (poza po poza), pa sledeća šetnja
      later(() => {
        ex.forEach((pose, k) => later(() => setSt((o) => ({ ...o, walk: false, pose, ms: 0 })), k * REP_MS));
        later(step, ex.length * REP_MS + 300);
      }, w.ms);
    };
    later(step, 500); // prvo se pribere posle doskoka
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <span
      className={`hgym-walker${st.walk ? ' walking' : ''}`}
      style={{ top, transform: `translateX(${st.x}px)`, transitionDuration: `${st.ms}ms` }}
    >
      <span className="hgym-face" style={{ transform: `scaleX(${st.dir})` }}>
        {st.walk ? <StickWalk /> : <StickPose pose={st.pose} />}
      </span>
    </span>
  );
}

const S = { stroke: 'currentColor', strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };

// klizi niz konopac (x=30); dve poze se smenjuju dok se skroluje
function StickClimb({ frame }) {
  const a = frame === 0;
  return (
    <svg viewBox="0 0 60 96" className="hgym-svg" aria-hidden="true">
      <path d={a ? 'M30 30L27 14L30 4' : 'M30 30L33 16L30 9'} {...S} />
      <path d={a ? 'M30 30L34 20L30 12' : 'M30 30L26 12L30 2'} {...S} />
      <circle cx="30" cy="24" r="7" {...S} />
      <path d="M30 31v28" {...S} />
      <path d={a ? 'M30 59l-9 14 9 10' : 'M30 59l-6 17 6 6'} {...S} />
      <path d={a ? 'M30 59l8 16-2 12' : 'M30 59l10 12 1 14'} {...S} />
    </svg>
  );
}

// skok: ruke raširene, kolena savijena
function StickJump() {
  return (
    <svg viewBox="0 0 60 96" className="hgym-svg" aria-hidden="true">
      <circle cx="30" cy="22" r="7" {...S} />
      <path d="M30 29v30" {...S} />
      <path d="M30 38l-16-12M30 38l16-12" {...S} />
      <path d="M30 59l-12 8 2 16M30 59l12 8-2 16" {...S} />
    </svg>
  );
}

// hoda (noge i ruke se njišu)
function StickWalk() {
  return (
    <svg viewBox="0 0 60 96" className="hgym-svg" aria-hidden="true">
      <circle cx="30" cy="24" r="7" {...S} />
      <path d="M30 31v32" {...S} />
      <path className="hgym-arm-a" d="M30 40l-10 14" {...S} />
      <path className="hgym-arm-b" d="M30 40l10 14" {...S} />
      <path className="hgym-leg-a" d="M30 63l-8 28" {...S} />
      <path className="hgym-leg-b" d="M30 63l8 28" {...S} />
    </svg>
  );
}

// poze za vežbe (stopala na dnu crteža, y=91)
const POSES = {
  stand: { head: [30, 24], d: ['M30 31v32', 'M30 40l-10 14M30 40l10 14', 'M30 63l-8 28M30 63l8 28'] },
  crouch: { head: [30, 36], d: ['M30 43l0 22', 'M30 51l-14 6M30 51l14 6', 'M30 65l-9 12 3 14M30 65l9 12-3 14'] },
  air: { head: [30, 6], d: ['M30 13v32', 'M30 22l-12-14M30 22l12-14', 'M30 45l-6 26M30 45l6 26'] },
  squat: { head: [30, 44], d: ['M30 51l-2 20', 'M29 57l20 0M29 59l20 2', 'M28 71l-11 3 7 17M28 71l13 3-5 17'] },
  plankUp: { head: [9, 64], d: ['M15 70L54 88', 'M16 71L16 91', 'M54 88l3 3'] },
  plankDown: { head: [9, 77], d: ['M15 83L54 89', 'M17 84l9-6-9 13', 'M54 89l3 2'] },
};
function StickPose({ pose }) {
  const p = POSES[pose] || POSES.stand;
  return (
    <svg viewBox="0 0 60 96" className="hgym-svg" aria-hidden="true">
      <circle cx={p.head[0]} cy={p.head[1]} r="7" {...S} />
      {p.d.map((d, k) => (
        <path key={k} d={d} {...S} />
      ))}
    </svg>
  );
}
