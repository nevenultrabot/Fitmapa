'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { FiArrowRight, FiMapPin } from 'react-icons/fi';
import GymCover from './GymCover';
import { getSupabase } from '@/lib/supabase';
import { loadTrainers, withGymFields } from '@/lib/data';
import { useT } from '@/lib/i18n';

/*
  Početna, posle uputstva: TERETANE.
  Skrol (p: 0 = sekcija tek ulazi odozdo, 1 = vrh sekcije na vrhu ekrana):
  - prazno i tamno; po sredini konopac, niz koji se stikman spušta (nazad gore → penje se)
  - pojavi se ploča sa teretanama; stikman skoči na nju, konopac se povuče gore i nestane,
    a naslov padne odozgo (odakle je otišao konopac)
  - na ploči stikman šeta levo-desno i razmišlja koju teretanu da izabere (oblačić)
  Ploča: dva reda teretana klize sami; prelaz mišem → kartica 1,5× (kao heroji na dota2.com).
  „Vidi sve teretane” → /teretane (pretraga).
*/

const MIN_PER_ROW = 8; // red mora da bude širi od ekrana da bi klizanje bilo bez praznine
const P_HANG = 0.6; // do ovde se spušta niz konopac
const P_LAND = 0.78; // skok završen
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export default function HomeGyms() {
  const L = useT();
  const [gyms, setGyms] = useState(null);
  const rootRef = useRef(null);
  const plateRef = useRef(null);
  const [s, setS] = useState({ p: 0, x: 0, y: -200, land: 400, rope: 0, ropeO: 1, jump: false, landed: false, frame: 0 });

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

  // stikman i konopac prema skrolu
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const phone = window.innerWidth < 900;
      const p = clamp01((vh - r.top) / vh);
      const plate = plateRef.current;
      const land = plate ? plate.getBoundingClientRect().top - r.top + 4 : 420; // stopala na vrhu ploče
      const H = phone ? 104 : 150; // visina stikmana
      const hang = land - (phone ? 150 : 210); // stopala dok visi na dnu konopca
      const landX = phone ? -60 : -110;
      let x = 0;
      let y;
      let jump = false;
      if (p <= P_HANG) {
        y = -H + (hang + H) * (p / P_HANG);
      } else {
        const k = clamp01((p - P_HANG) / (P_LAND - P_HANG));
        jump = k < 1;
        x = landX * k;
        y = hang + (land - hang) * k - Math.sin(Math.PI * k) * (phone ? 60 : 90);
      }
      const hands = Math.min(y, hang) - H * 0.94;
      const pull = clamp01((p - (P_HANG + 0.03)) / 0.2); // konopac se povlači gore
      setS({
        p,
        x,
        y,
        land,
        rope: Math.max(0, hands * (1 - pull)),
        ropeO: 1 - pull,
        jump,
        landed: p >= P_LAND,
        frame: Math.floor(y / 22) % 2,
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

  const show = s.p >= P_LAND + 0.02; // naslov i dugme
  const board = clamp01((s.p - 0.3) / 0.25); // ploča izranja iz mraka

  return (
    <section className={`hgym${s.landed ? ' landed' : ''}${show ? ' show' : ''}`} ref={rootRef} aria-label={L('Teretane', 'Gyms')}>
      <span className="stack-shade" aria-hidden="true" />
      <span className="hgym-lights" aria-hidden="true" />

      {/* konopac + stikman (spušta se, skače, pa šeta po ploči) */}
      <div className="hgym-actor" aria-hidden="true">
        <span className="hgym-rope" style={{ height: s.rope, opacity: s.ropeO }} />
        {s.landed ? (
          <Walker top={s.land} names={(gyms || []).map((g) => g.name)} />
        ) : (
          <span className="hgym-stick" style={{ transform: `translate(${s.x}px, ${s.y}px)` }}>
            {s.jump ? <StickJump /> : <StickClimb frame={s.frame} />}
          </span>
        )}
      </div>

      <div className="hgym-inner">
        <header className="hgym-head">
          <span className="hgym-eyebrow">{L('Teretane', 'Gyms')}</span>
          <h2>
            {L('Teretane u', 'Gyms in')} <span className="hgym-accent">{L('Novom Sadu', 'Novi Sad')}</span>
          </h2>
          <p>{L('Izaberi teretanu i vidi njene trenere i slobodne termine.', 'Pick a gym to see its trainers and free slots.')}</p>
        </header>

        <div className="hgym-stage" style={{ opacity: board, transform: `translateY(${(1 - board) * 40}px)` }}>
          <div className="hgym-plate" ref={plateRef}>
            {gyms === null ? (
              <div className="hgym-row hgym-skeleton">
                {Array.from({ length: 6 }, (_, i) => (
                  <span key={i} className="hgym-card" />
                ))}
              </div>
            ) : (
              rows.map((row, r) => (
                <div key={r} className={`hgym-row${r % 2 ? ' rev' : ''}`} style={{ '--n': row.length }}>
                  <div className="hgym-track">
                    {/* dva ista niza jedan za drugim → beskonačno klizanje */}
                    {[0, 1].map((copy) =>
                      row.map((g, i) => (
                        <Link
                          key={`${copy}-${i}-${g.id}`}
                          href={`/teretane/${g.id}`}
                          className="hgym-card"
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
              ))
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

/* Šeta po ploči levo-desno, zastane i razmišlja (oblačić sa nazivom teretane i „?”) */
function Walker({ top, names }) {
  const [st, setSt] = useState({ x: 0, dir: 1, walk: false, think: '', ms: 0 });
  const namesRef = useRef(names);
  namesRef.current = names;
  useEffect(() => {
    const phone = window.innerWidth < 900;
    const far = phone ? 110 : 320;
    const plan = [
      { x: far * 0.9, ms: phone ? 1800 : 2600 },
      { think: true, ms: 1700 },
      { x: -far * 0.75, ms: phone ? 2600 : 3800 },
      { think: true, ms: 1700 },
      { x: far * 0.3, ms: phone ? 1500 : 2200 },
      { think: true, ms: 1500 },
    ];
    let i = 0;
    let cur = 0;
    let t = 0;
    const step = () => {
      const s = plan[i % plan.length];
      i++;
      if (s.think) {
        const list = namesRef.current;
        const name = list.length ? list[Math.floor(Math.random() * list.length)] : '';
        setSt((o) => ({ ...o, walk: false, think: name || '?', ms: 0 }));
      } else {
        const dir = s.x > cur ? 1 : -1;
        cur = s.x;
        setSt({ x: s.x, dir, walk: true, think: '', ms: s.ms });
      }
      t = setTimeout(step, s.ms);
    };
    t = setTimeout(step, 450); // prvo se pribere posle skoka
    return () => clearTimeout(t);
  }, []);
  return (
    <span
      className={`hgym-walker${st.walk ? ' walking' : ''}`}
      style={{ top, transform: `translateX(${st.x}px)`, transitionDuration: `${st.ms}ms` }}
    >
      {st.think && (
        <span className="hgym-think">
          {st.think} <b>?</b>
        </span>
      )}
      <span className="hgym-face" style={{ transform: `scaleX(${st.dir})` }}>
        <StickWalk thinking={Boolean(st.think)} />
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

// hoda (noge i ruke se njišu) ili stoji i razmišlja (ruka na bradi)
function StickWalk({ thinking }) {
  return (
    <svg viewBox="0 0 60 96" className="hgym-svg" aria-hidden="true">
      <circle cx="30" cy="24" r="7" {...S} />
      <path d="M30 31v32" {...S} />
      {thinking ? (
        <>
          <path d="M30 40l-10 14" {...S} />
          <path d="M30 40l9 8-5-18" {...S} />
        </>
      ) : (
        <>
          <path className="hgym-arm-a" d="M30 40l-10 14" {...S} />
          <path className="hgym-arm-b" d="M30 40l10 14" {...S} />
        </>
      )}
      <path className="hgym-leg-a" d="M30 63l-8 28" {...S} />
      <path className="hgym-leg-b" d="M30 63l8 28" {...S} />
    </svg>
  );
}
