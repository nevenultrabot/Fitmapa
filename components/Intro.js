'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  FiArrowRight,
  FiCalendar,
  FiChevronDown,
  FiMapPin,
  FiUser,
} from 'react-icons/fi';
import { LogoMark } from './Logo';
import HeroMap from './HeroMap';
import AudCta from './AudCta';
import MapExplorer from './MapExplorer';
import GymBrowse from './GymBrowse';
import Guide, { GUIDE_EVENT } from './Guide';
import { useSession } from '@/lib/useSession';
import { StickFlex, StickScale, StickWalk } from './Stickmen';
import { tr, useT } from '@/lib/i18n';

/* ---------------------------------------------------------------------
   Početna stranica
   1. UVOD: logo se zavrti (stranica se ne skroluje dok traje) → veliki logo i kratak uvod, pa brzo
      jedna za drugom dve kartice (za vežbače i za trenere) + „Registruj se”
   2. ANIMACIJE: „Put ka preokretu…”, pa u 2 kolone (računar) u isto vreme: levo 3 koraka,
      desno „Želiš da smršaš? / ojačaš? / konačno kreneš?” sa stickmanima; posle: „Ponovi” i
      „Zakažite svoj prvi trening” (kreću kad se dođe do sekcije)
   2b. UPUTSTVO (components/Guide.js) odmah ispod uvoda — pre animacija
   3. MAPA (+ na telefonu pretraga i slajder teretana)
   Animacije se puštaju jednom po sesiji; posle toga sve odmah u završnom stanju.
   --------------------------------------------------------------------- */

const SEEN_KEY = 'fitmapa-intro';
const LOGO_MS = 2500; // logo se zavrti, pa brend klizne gore
const MESSAGES = [
  { word: ['smršaš?', 'lose weight?'], Stick: StickScale },
  { word: ['ojačaš?', 'get stronger?'], Stick: StickFlex },
  { word: ['konačno kreneš?', 'finally start?'], Stick: StickWalk },
];
const TYPE_MS = 75;
const DELETE_MS = 40;
const HOLD_MS = 1500;
const HEADER_PX = 56;

const STEPS = [
  {
    Icon: FiMapPin,
    title: ['Izaberi teretanu', 'Pick a gym'],
    text: ['Pronađi teretanu na mapi — blizu kuće, posla ili fakulteta.', 'Find a gym on the map — near home, work or university.'],
  },
  {
    Icon: FiUser,
    title: ['Izaberi trenera', 'Pick a trainer'],
    text: ['Pogledaj profile, specijalnosti i cene trenera koji tu rade.', 'Browse the profiles, specialties and prices of the trainers who work there.'],
  },
  {
    Icon: FiCalendar,
    title: ['Zakaži termin', 'Book a session'],
    text: ['Klikni na slobodan termin i dođi — plaćaš na licu mesta.', 'Tap a free time slot and show up — you pay on site.'],
  },
];
const STEPS_TOTAL_MS = 7800; // mora da se slaže sa CSS-om koraka

export default function Intro() {
  const { user, profile } = useSession();
  const L = useT();
  const [phase, setPhase] = useState(null); // logo | welcome
  const [instant, setInstant] = useState(false); // već viđeno u ovoj sesiji → bez animacija
  // sekcija sa animacijama (2.): false = još nije na ekranu, true = animacije teku
  const [anim, setAnim] = useState(false);
  const [stepsDone, setStepsDone] = useState(false);
  const animRef = useRef(null);
  const mapRef = useRef(null);

  // prvi ulazak u sesiji = animacija logoa; posle toga odmah završni prikaz
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === '1';
      sessionStorage.setItem(SEEN_KEY, '1');
    } catch {}
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (seen || reduced) {
      setInstant(true);
      setPhase('welcome');
    } else {
      setPhase('logo');
    }
  }, []);

  useEffect(() => {
    if (phase !== 'logo') return;
    const t = setTimeout(() => setPhase('welcome'), LOGO_MS);
    return () => clearTimeout(t);
  }, [phase]);

  // dok se logo vrti, stranica ne može da se skroluje (prst, točkić, tastatura)
  useEffect(() => {
    if (phase !== 'logo') return;
    window.scrollTo(0, 0);
    const html = document.documentElement;
    const body = document.body;
    const prev = [html.style.overflow, body.style.overflow, html.style.overscrollBehavior];
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    const stop = (e) => e.preventDefault();
    const keys = (e) => ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key) && e.preventDefault();
    window.addEventListener('touchmove', stop, { passive: false });
    window.addEventListener('wheel', stop, { passive: false });
    window.addEventListener('keydown', keys);
    return () => {
      [html.style.overflow, body.style.overflow, html.style.overscrollBehavior] = prev;
      window.removeEventListener('touchmove', stop);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('keydown', keys);
    };
  }, [phase]);

  // tamna pozadina iza stranice (na iPhone-u se ispod Safari trake ne vidi bela traka)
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

  // chat dugme se ne prikazuje dok traje logo
  useEffect(() => {
    document.body.classList.toggle('intro-running', phase === 'logo');
    return () => document.body.classList.remove('intro-running');
  }, [phase]);

  // 2. sekcija: animacije kreću kad se do nje dođe
  const ready = phase !== null;
  useEffect(() => {
    const el = animRef.current;
    if (!ready || !el || anim) return;
    const start = () => setAnim(true);
    if (!('IntersectionObserver' in window)) return start();
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          start();
          io.disconnect();
        }
      },
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ready, anim]);

  const scrollToEl = (el) => {
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - HEADER_PX, behavior: 'smooth' });
  };
  // strelica dole vodi na sledeću sekciju — Uputstvo
  const goAnim = useCallback(() => scrollToEl(document.getElementById('uputstvo') || animRef.current), []);
  const goMap = useCallback(() => scrollToEl(mapRef.current), []);
  // gost klikne karticu „Za vežbače” / „Za trenere” → spusti se na uputstvo, na tu stranu
  const goGuide = useCallback(
    (a) => {
      window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: a }));
      goAnim();
    },
    [goAnim]
  );

  // zalepljen uvod: lepi se kad mu dno dođe do dna ekrana (visok uvod na telefonu se ceo vidi)
  const heroRef = useRef(null);
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return undefined;
    const fit = () => {
      const header = parseFloat(getComputedStyle(document.querySelector('.main') || document.body).paddingTop) || 0;
      el.style.top = `${Math.min(header, window.innerHeight - el.offsetHeight)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [phase]);

  if (!phase) return <div className="home" />;


  return (
    <div className={`home home4 ${instant ? 'instant' : ''}`}>
      {/* 1. UVOD: logo + „FitMapa” se zavrte na sredini (bez skrolovanja), pa kliznu gore na svoje mesto;
             zatim naslov, tekst, kartice za vežbače i trenere i „Registruj se” */}
      {/* uvod ostaje „zalepljen”, a uputstvo izlazi preko njega sa zaobljenim vrhom (kao zavesa) */}
      <div className="hs-stack">
      <section className="hs-hero" ref={heroRef} aria-label="FitMapa">
        <span className="hs-hero-shade" aria-hidden="true" />
        <div className={`hs-hero-content ${phase === 'logo' ? 'is-logo' : 'is-welcome'}`}>
          <Welcome phase={phase} instant={instant} user={user} profile={profile} onFind={goMap} onPick={goGuide} />
        </div>
        {phase === 'welcome' && (
          <div className="home-intro-foot">
            <button className="home-arrow" onClick={goAnim} aria-label={L('Nastavi dole', 'Scroll down')}>
              <FiChevronDown aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {/* 2. UPUTSTVO odmah ispod uvoda: Vežbači / Treneri (prevlačenje, sama se menja na 8 s) */}
      <Guide />
      </div>

      {/* 3. ANIMACIJE (računar: 2 kolone — levo 3 koraka, desno „Želiš da …” sa stickmanima u krug;
             telefon: jedno ispod drugog). Kreću kad se dođe do sekcije. */}
      <section className="home-intro hs-anim" ref={animRef} aria-label={L('Kako do prvog treninga', 'How to get your first session')}>
        <div className="hs-anim-inner">
          <header className="hs-anim-head">
            <h2 className="onb-title">
              {L('Put ka', 'The road to')} <span className="onb-accent">{L('preokretu', 'a turnaround')}</span>{' '}
              {L('nikad nije bio dostupniji.', 'has never been easier.')}
            </h2>
            <p className="onb-sub show">
              {L('Spojili smo teretane i personalne trenere na jednoj mapi.', 'We brought gyms and personal trainers together on one map.')}
              <br />
              {L('Ti samo izabereš —', 'You just choose —')}{' '}
              <strong>{L('prvi trening zakazuješ za 5 minuta.', 'your first session is booked in 5 minutes.')}</strong>
            </p>
          </header>

          {!anim ? (
            <div className="hs-anim-placeholder" aria-hidden="true" />
          ) : (
            <div className={`hs-anim-cols ${instant ? 'static' : ''}`}>
              <div className="hs-anim-steps">
                <Steps instant={instant} onDone={() => setStepsDone(true)} />
              </div>
              <div className="hs-anim-wish">
                <WishLoop />
              </div>
            </div>
          )}

          <div className={`onb-cta hs-anim-cta ${stepsDone ? 'show' : ''}`}>
            <button className="onb-cta-btn" onClick={goMap} tabIndex={stepsDone ? 0 : -1}>
              {L('Zakažite svoj prvi trening', 'Book your first session')} <FiArrowRight aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* 4. MAPA — učitava se odmah (u pozadini), da prelaz bude bez kašnjenja */}
      <section className="home-map" ref={mapRef} aria-label={L('Mapa teretana', 'Gym map')}>
        <MapExplorer embedded />
      </section>
      {/* telefon: pretraga i slajder teretana ispod mape */}
      <GymBrowse />

    </div>
  );
}

// gost: prelaz preko kartice boji logo, sjaj i naslov (zeleno = vežbači, plavo = treneri)
function setBrand(b) {
  const html = document.documentElement;
  if (b) html.dataset.brand = b;
  else delete html.dataset.brand;
}

/* Uvod posle logoa: dve kartice (vežbači i treneri) + Registruj se */

function Welcome({ phase, instant, user, profile, onFind, onPick }) {
  const L = useT();
  const isTrainer = profile?.role === 'trainer';
  const logo = phase === 'logo';
  // neprijavljeni: cela kartica je dugme ka uputstvu (na tu stranu)
  const pickable = !user && Boolean(onPick);
  const cardProps = (a) =>
    pickable
      ? {
          role: 'button',
          tabIndex: 0,
          onClick: (e) => {
            if (e.target.closest('a')) return;
            onPick(a);
          },
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onPick(a);
            }
          },
        }
      : {};
  const [aud, setAud] = useState('client'); // prekidač iznad ploče: vežbači | treneri (smenjuju se sami)
  const [hold, setHold] = useState(false); // miš na kartici → ta strana stoji
  // boja prati stranu: logo, naslov, sjaj i dugme su zeleni (vežbači) ili plavi (treneri)
  useEffect(() => {
    setBrand(phase === 'welcome' ? aud : null);
  }, [phase, aud]);
  useEffect(() => () => setBrand(null), []);
  const hover = (a) => ({
    onMouseEnter: () => {
      setAud(a);
      setHold(true);
    },
    onMouseLeave: () => setHold(false),
  });
  const brandRef = useRef(null);
  const [dy, setDy] = useState(null); // koliko je brend spušten na sredinu ekrana dok traje logo
  const [zoom, setZoom] = useState(1.25); // uvećanje loga na sredini — na uskom ekranu manje, da slogan ne izađe van

  // logo faza: izmeri gde je brend u završnom rasporedu i spusti ga na sredinu vidljivog dela ekrana
  useLayoutEffect(() => {
    if (!logo) return;
    const el = brandRef.current;
    const hero = el?.closest('.hs-hero');
    if (!el || !hero) return;
    const hr = hero.getBoundingClientRect();
    const br = el.getBoundingClientRect();
    const visible = Math.min(hr.height, window.innerHeight - Math.max(hr.top, 0));
    setDy(visible / 2 - (br.top - hr.top + br.height / 2));
    setZoom(Math.max(0.8, Math.min(1.25, (window.innerWidth - 32) / br.width)));
  }, [logo]);

  return (
    <div className={`hs-welcome ${instant ? 'instant' : ''} ${logo ? '' : 'go'}`}>
      <header className="hs-intro">
        {/* isti logo i natpis: na sredini se zavrte, pa kliznu gore (ne nestaju) */}
        <div
          ref={brandRef}
          className={`hs-brand ${logo ? 'centered' : ''}`}
          style={
            logo
              ? { transform: dy === null ? undefined : `translateY(${dy}px) scale(${zoom})`, opacity: dy === null ? 0 : 1 }
              : undefined
          }
          aria-label="FitMapa"
        >
          <LogoMark size={92} className="hs-brand-mark" />
          <span className="hs-brand-word">
            Fit<span className="logo-word-accent">Mapa</span>
          </span>
          <span className="hs-brand-tag">{L('Teretane i treneri Novog Sada na jednoj mapi', 'Novi Sad gyms and trainers on one map')}</span>
        </div>
      </header>

      {/* desno (telefon: odmah posle loga): iskošena ploča — pinovi teretana ili animacija za trenere */}
      <div className="hs-stage">
        <HeroMap start={phase === 'welcome'} aud={aud} onAud={setAud} hold={hold} />
      </div>

      {/* telefon: dugmad odmah ispod ploče, pre naslova (da se primete) */}
      <AudCta aud={aud} role={user ? (isTrainer ? 'trainer' : 'client') : null} onFind={onFind} login className="hs-cta-m" />

      {/* levo: naslov, dve kartice, „Registruj se” */}
      <div className="hs-copy">
      <div className="hs-headline">
        <h1 className="hs-intro-title">
          {aud === 'client' ? (
            <span key="c" className="hs-swap">
              {L('Pronađi trenera.', 'Find a trainer.')} <span className="onb-accent">{L('Zakaži trening.', 'Book a session.')}</span>
            </span>
          ) : (
            <span key="t" className="hs-swap">
              {L('Napravi raspored.', 'Set your schedule.')}{' '}
              <span className="onb-accent">{L('Klijenti zakazuju sami.', 'Clients book themselves.')}</span>
            </span>
          )}
        </h1>
        <p className="hs-intro-text">
          <span key={aud} className="hs-swap">
          {aud === 'client'
            ? L(
                'Klikni na teretanu, pogledaj trenere i rezerviši slobodan termin — bez poziva i dopisivanja.',
                'Pick a gym, see its trainers and book a free slot — no calls or messages.'
              )
            : L(
                'Tvoji termini i istorija svakog klijenta — sve na jednom mestu.',
                'Your slots and every client’s history — all in one place.'
              )}
          </span>
        </p>
      </div>

      <div className="hs-cards">
        <article
          className={`hs-card hs-card-client${pickable ? ' hs-card-link' : ''}${aud === 'client' ? ' is-on' : ''}`}
          {...hover('client')}
          {...cardProps('client')}
        >
          <span className="hs-card-eyebrow">
            <FiUser aria-hidden="true" /> {L('Za vežbače', 'For clients')}
          </span>
          <h2>
            {L('Tvoj trener je', 'Your trainer is')}{' '}
            <span className="onb-accent">{L('bliže nego što misliš', 'closer than you think')}</span>
          </h2>
          <p>
            {L('Uporedi trenere u svojoj teretani i zakaži u par klikova.', 'Compare the trainers at your gym and book in a few taps.')}
          </p>
        </article>

        <article
          className={`hs-card hs-card-trainer${pickable ? ' hs-card-link' : ''}${aud === 'trainer' ? ' is-on' : ''}`}
          {...hover('trainer')}
          {...cardProps('trainer')}
        >
          <span className="hs-card-eyebrow">
            <FiCalendar aria-hidden="true" /> {L('Za trenere', 'For trainers')}
          </span>
          <h2>
            {L('Manje dogovaranja,', 'Less arranging,')} <span className="onb-accent">{L('više treninga', 'more training')}</span>
          </h2>
          <p>
            {L('Raspored napraviš jednom — klijenti sami biraju termin.', 'Set your schedule once — clients pick a slot themselves.')}
          </p>
        </article>
      </div>

      <div className="hs-welcome-cta">
        {!user ? (
          <>
            <Link href="/prijava?registracija=1" className="onb-cta-btn">
              {L('Registruj se besplatno', 'Sign up for free')} <FiArrowRight aria-hidden="true" />
            </Link>
            <span className="hs-welcome-login">
              {L('Već imaš nalog?', 'Already have an account?')} <Link href="/prijava">{L('Prijavi se', 'Sign in')}</Link>
            </span>
          </>
        ) : isTrainer ? (
          <Link href="/panel" className="onb-cta-btn">
            {L('Otvori moj panel', 'Open my dashboard')} <FiArrowRight aria-hidden="true" />
          </Link>
        ) : (
          <button className="onb-cta-btn" onClick={onFind}>
            {L('Pronađi svog trenera', 'Find your trainer')} <FiArrowRight aria-hidden="true" />
          </button>
        )}
      </div>
      </div>
    </div>
  );
}

/* „Želiš da smršaš? / ojačaš? / konačno kreneš?” — kuca se u krug bez prestanka, stickman prati poruku */
function WishLoop() {
  const L = useT();
  const [msg, setMsg] = useState(0);
  const [word, setWord] = useState('');

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    const wait = (ms) => new Promise((r) => timers.push(setTimeout(r, ms)));
    (async () => {
      await wait(500);
      for (let m = 0; !cancelled; m = (m + 1) % MESSAGES.length) {
        setMsg(m);
        const text = tr(...MESSAGES[m].word); // jezik u trenutku kucanja
        for (let i = 1; i <= text.length; i++) {
          if (cancelled) return;
          setWord(text.slice(0, i));
          await wait(TYPE_MS);
        }
        await wait(HOLD_MS);
        for (let i = text.length - 1; i >= 0; i--) {
          if (cancelled) return;
          setWord(text.slice(0, i));
          await wait(DELETE_MS);
        }
        await wait(300);
      }
    })();
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className="hs-wish">
      <p className="onb-title hs-wish-title">
        <span className="onb-prefix">{L('Želiš da', 'Want to')}</span>{' '}
        <span className="onb-typed">
          {word}
          <span className="onb-caret" aria-hidden="true" />
        </span>
      </p>
      <div className="onb-stage" aria-hidden="true">
        {MESSAGES.map(({ Stick }, i) => (
          <div key={i} className={`onb-stick ${i === msg ? 'on' : ''}`}>
            {i === msg && <Stick />}
          </div>
        ))}
      </div>
    </div>
  );
}

/* Cik-cak koraci sa linijom koja se crta */
function bezierLength(p0, p1, p2, p3) {
  let len = 0;
  let prev = p0;
  for (let i = 1; i <= 40; i++) {
    const t = i / 40;
    const mt = 1 - t;
    const x = mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0];
    const y = mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1];
    len += Math.hypot(x - prev[0], y - prev[1]);
    prev = [x, y];
  }
  return len;
}

// koordinate se računaju bez transform-a (offset*), pa linija radi i kad je uvod smanjen
function box(el, wrap) {
  let x = 0;
  let y = 0;
  let n = el;
  while (n && n !== wrap) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent;
  }
  return { left: x, top: y, right: x + el.offsetWidth, bottom: y + el.offsetHeight, width: el.offsetWidth, height: el.offsetHeight };
}

function connector(a, b, wrap) {
  const r1 = box(a, wrap);
  const r2 = box(b, wrap);
  let pts;
  if (r2.left > r1.right - 4) {
    const p0 = [r1.right, r1.top + r1.height / 2];
    const p3 = [r2.left + r2.width / 2, r2.top];
    pts = [p0, [p3[0], p0[1]], [p3[0], p0[1]], p3];
  } else if (r1.left > r2.right - 4) {
    const p0 = [r1.left + r1.width / 2, r1.bottom];
    const p3 = [r2.right, r2.top + r2.height / 2];
    pts = [p0, [p0[0], p3[1]], [p0[0], p3[1]], p3];
  } else {
    const p0 = [r1.left + r1.width / 2, r1.bottom];
    const p3 = [r2.left + r2.width / 2, r2.top];
    const k = Math.max(20, (p3[1] - p0[1]) * 0.6);
    pts = [p0, [p0[0], p0[1] + k], [p3[0], p3[1] - k], p3];
  }
  const [p0, c1, c2, p3] = pts;
  return {
    d: `M${p0[0]},${p0[1]} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p3[0]},${p3[1]}`,
    len: Math.ceil(bezierLength(p0, c1, c2, p3)) + 2,
    end: p3,
  };
}

function Steps({ instant, onDone }) {
  const L = useT();
  const wrapRef = useRef(null);
  const c1 = useRef(null);
  const c2 = useRef(null);
  const c3 = useRef(null);
  const [segs, setSegs] = useState([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const id = useId().replace(/:/g, '');
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap || !c1.current || !c2.current || !c3.current) return;
    setSize({ w: wrap.offsetWidth, h: wrap.offsetHeight });
    setSegs([connector(c1.current, c2.current, wrap), connector(c2.current, c3.current, wrap)]);
  }, []);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [measure]);

  useEffect(() => {
    const t = setTimeout(() => doneRef.current(), instant ? 0 : STEPS_TOTAL_MS);
    return () => clearTimeout(t);
  }, [instant]);

  const refs = [c1, c2, c3];

  return (
    <div className="onb-steps" ref={wrapRef}>
      {size.w > 0 && (
        <svg className="onb-chain" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
          <defs>
            {segs.map((s, i) => (
              <mask key={i} id={`${id}-m${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width={size.w} height={size.h}>
                <path d={s.d} className={`onb-draw onb-draw-${i + 1}`} style={{ '--len': s.len }} />
              </mask>
            ))}
          </defs>
          {segs.map((s, i) => (
            <g key={i}>
              <path d={s.d} className="onb-line" mask={`url(#${id}-m${i})`} />
              <circle cx={s.end[0]} cy={s.end[1]} r="4.5" className={`onb-dot onb-dot-${i + 1}`} />
            </g>
          ))}
        </svg>
      )}

      {STEPS.map(({ Icon, title, text }, i) => (
        <article key={title[0]} ref={refs[i]} className={`onb-step onb-step-${i + 1}`}>
          <div className="onb-step-card">
            <span className="onb-step-icon">
              <Icon aria-hidden="true" />
            </span>
            <div>
              <span className="onb-step-num">
                {L('Korak', 'Step')} {i + 1}
              </span>
              <h3>{L(...title)}</h3>
              <p>{L(...text)}</p>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
