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
import HomeGyms from './HomeGyms';
import HomeTrainers from './HomeTrainers';
import HomeEnd from './HomeEnd';
import Guide, { GUIDE_EVENT } from './Guide';
import { useSession } from '@/lib/useSession';
import { tr, useT } from '@/lib/i18n';

/* ---------------------------------------------------------------------
   Početna stranica
   1. UVOD: logo se zavrti (stranica se ne skroluje dok traje) → veliki logo i kratak uvod, pa brzo
      jedna za drugom dve kartice (za vežbače i za trenere) + „Registruj se”
   2. TRENERI sa prvim slobodnim terminom (components/HomeTrainers.js)
   3. UPUTSTVO (components/Guide.js)   4. TERETANE (components/HomeGyms.js)   5. MAPA   6. POZIV (components/HomeEnd.js)
   Redosled je namerno: šta je ovo → ima li koga → kako radi → gde je → napravi nalog.
   (Sekcija „Put ka preokretu…” sa koracima i stickmanima je skinuta 15.12. — sačuvana na Desktop-u
    u folderu „fitmapa stvari van upotrebe”.)
   Animacije se puštaju jednom po sesiji; posle toga sve odmah u završnom stanju.
   --------------------------------------------------------------------- */

const SEEN_KEY = 'fitmapa-intro';
const LOGO_MS = 2500; // logo se zavrti, pa brend klizne gore
const HEADER_PX = 56;


export default function Intro() {
  const { user, profile } = useSession();
  const L = useT();
  const [phase, setPhase] = useState(null); // logo | welcome
  const [instant, setInstant] = useState(false); // već viđeno u ovoj sesiji → bez animacija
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

  const scrollToEl = (el) => {
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - HEADER_PX, behavior: 'smooth' });
  };
  const goAnim = useCallback(() => scrollToEl(document.getElementById('uputstvo')), []);
  // strelica dole vodi na sledeću sekciju
  const goNext = useCallback(() => scrollToEl(document.querySelector('.htr')), []);
  const goMap = useCallback(() => scrollToEl(mapRef.current), []);
  // gost klikne karticu „Za vežbače” / „Za trenere” → spusti se na uputstvo, na tu stranu
  const goGuide = useCallback(
    (a) => {
      window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: a }));
      goAnim();
    },
    [goAnim]
  );

  // ZAVESA: svaka sekcija (osim poslednje) se lepi kad joj dno dođe do dna ekrana (visoka se prvo cela vidi);
  // sledeća izlazi preko nje: --rv (0 → 1) ispravlja njen zaobljen vrh, --cover (0 → 1) tamni prethodnu.
  // Zaobljen vrh samo unapred: kad se jednom ispravi, skrol nagore ga ne vraća — dok sekcija ne ode
  // skroz ispod ekrana (tada se prethodna opet vidi cela) i ponovo krene nadole.
  const stackRef = useRef(null);
  useEffect(() => {
    const stack = stackRef.current;
    if (!stack) return undefined;
    const kids = () => [...stack.children].filter((el) => !el.classList.contains('hs-dwell'));
    const fit = () => {
      const header = parseFloat(getComputedStyle(document.querySelector('.main') || document.body).paddingTop) || 0;
      const list = kids();
      list.forEach((el, i) => {
        el.style.top = i < list.length - 1 ? `${Math.min(header, window.innerHeight - el.offsetHeight)}px` : '';
      });
    };
    let raf = 0;
    const done = new WeakSet(); // sekcija je jednom skroz izašla
    const back = new WeakSet(); // posle toga se skroluje nagore → prethodna se odmah vidi (bez tamnjenja)
    let lastY = window.scrollY;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight || 1;
      const up = window.scrollY < lastY;
      lastY = window.scrollY;
      const list = kids();
      list.forEach((el, i) => {
        if (i === 0) return;
        const p = Math.min(1, Math.max(0, (vh - el.getBoundingClientRect().top) / (vh * 0.85)));
        const dwell = el.previousElementSibling?.classList.contains('hs-dwell') ? el.previousElementSibling : null;
        if (p <= 0) {
          done.delete(el);
          back.delete(el);
          // sekcija je skroz ispod ekrana → produžetak se vraća (ispod ekrana, ništa se ne pomera)
          dwell?.classList.remove('collapsed');
        } else if (p >= 1) done.add(el);
        if (up && done.has(el) && !back.has(el)) {
          back.add(el);
          // nagore: produžetak (prazan prostor ispod uputstva) se skupi, a skrol pomeri za isto toliko —
          // ništa ne skoči, a uputstvo je odmah zakačeno za ivicu sledeće sekcije
          if (dwell && !dwell.classList.contains('collapsed')) {
            const before = el.getBoundingClientRect().top;
            dwell.classList.add('collapsed');
            const after = el.getBoundingClientRect().top;
            if (after !== before) window.scrollBy({ top: after - before, behavior: 'instant' });
            lastY = window.scrollY;
          }
        }
        el.style.setProperty('--rv', (done.has(el) ? 1 : p).toFixed(3));
        list[i - 1].style.setProperty('--cover', (back.has(el) ? 0 : p).toFixed(3));
        // nagore posle završenog prelaza: prethodna se otkači (nema zaključavanja), skrol je običan;
        // ponovo se lepi tek kad sledeća ode skroz ispod ekrana (tada nema skoka)
        list[i - 1].classList.toggle('unpin', back.has(el));
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    fit();
    update();
    const ro = new ResizeObserver(() => {
      fit();
      onScroll();
    });
    kids().forEach((el) => ro.observe(el));
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [phase]);

  if (!phase) return <div className="home" />;


  return (
    <div className={`home home4 ${instant ? 'instant' : ''}`}>
      {/* 1. UVOD: logo + „FitMapa” se zavrte na sredini (bez skrolovanja), pa kliznu gore na svoje mesto;
             zatim naslov, tekst, kartice za vežbače i trenere i „Registruj se” */}
      {/* ZAVESA: svaka sekcija ostaje „zalepljena”, a sledeća izlazi preko nje sa zaobljenim vrhom */}
      <div className="hs-stack" ref={stackRef}>
      <section className="hs-hero" aria-label="FitMapa">
        <span className="hs-hero-shade" aria-hidden="true" />
        <div className={`hs-hero-content ${phase === 'logo' ? 'is-logo' : 'is-welcome'}`}>
          <Welcome phase={phase} instant={instant} user={user} profile={profile} onFind={goMap} onPick={goGuide} />
        </div>
        {phase === 'welcome' && (
          <div className="home-intro-foot">
            <button className="home-arrow" onClick={goNext} aria-label={L('Nastavi dole', 'Scroll down')}>
              <FiChevronDown aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {/* 2. TRENERI sa prvim slobodnim terminom (dokaz da ovde ima koga da se zakaže) */}
      <HomeTrainers />

      {/* 3. UPUTSTVO: Vežbači / Treneri (prevlačenje, strane se menjaju same) */}
      <Guide />

      {/* „produžetak”: uputstvo ostaje na mestu još pola ekrana skrolovanja, da se ne preskoči odmah */}
      <div className="hs-dwell" aria-hidden="true" />

      {/* 4. TERETANE: slajder na 3D ploči + stikman na konopcu */}
      <HomeGyms />

      </div>

      {/* 5. MAPA (obična, bez zavese) — učitava se odmah (u pozadini), da prelaz bude bez kašnjenja */}
      <section className="home-map" ref={mapRef} aria-label={L('Mapa teretana', 'Gym map')}>
        <MapExplorer embedded />
      </section>
      {/* 6. poslednji poziv: registracija */}
      <HomeEnd />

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
  // okvir kartice „Za vežbače” / „Za trenere” se puni ukrug dok traje animacija te strane (druga je prazna)
  const ringRefs = useRef({ client: null, trainer: null });
  const onProg = useCallback((p, side) => {
    ['client', 'trainer'].forEach((s) => {
      const el = ringRefs.current[s];
      if (!el) return;
      const v = s === side ? p : 0;
      el.style.transition = v === 0 ? 'none' : '';
      el.style.strokeDashoffset = String(1 - v);
    });
  }, []);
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
        <HeroMap start={phase === 'welcome'} aud={aud} onAud={setAud} hold={hold} onProg={onProg} />
      </div>

      {/* telefon: dugmad odmah ispod ploče, pre naslova (da se primete) */}
      <AudCta aud={aud} role={user ? (isTrainer ? 'trainer' : 'client') : null} onFind={onFind} login className="hs-cta-m" />

      {/* levo: naslov, dve kartice, „Registruj se” */}
      <div className="hs-copy">
      <div className="hs-headline">
        <h1 className="hs-intro-title">
          {aud === 'client' ? (
            <span key="c" className="hs-swap">
              {L('Nađi trenera.', 'Find a trainer.')} <span className="onb-accent">{L('Zakaži trening.', 'Book a session.')}</span>
            </span>
          ) : (
            <span key="t" className="hs-swap">
              {L('Ti treniraš.', 'You train.')}{' '}
              <span className="onb-accent">{L('Vežbači zakazuju sami.', 'Clients book themselves.')}</span>
            </span>
          )}
        </h1>
        <p className="hs-intro-text">
          <span key={aud} className="hs-swap">
          {aud === 'client'
            ? L(
                'Vidiš ko je slobodan i uzmeš termin. Bez zvanja i dogovaranja.',
                'See who is free and take a slot. No calls, no back-and-forth.'
              )
            : L(
                'Raspored, vežbači i uplate na jednom mestu.',
                'Schedule, clients and payments in one place.'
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
          <svg className="hs-card-ring" aria-hidden="true">
            <rect ref={(el) => { ringRefs.current.client = el; }} x="0" y="0" width="100%" height="100%" rx="20.5" ry="20.5" pathLength="1" />
          </svg>
          <span className="hs-card-eyebrow">
            <FiUser aria-hidden="true" /> {L('Za vežbače', 'For clients')}
          </span>
          <h2>
            {L('Treneri u tvojoj teretani,', 'Trainers at your gym,')}{' '}
            <span className="onb-accent">{L('termini na dlanu', 'slots at a glance')}</span>
          </h2>
          <p>
            {L('Uporedi ih, izaberi dan i zakaži za minut.', 'Compare them, pick a day and book in a minute.')}
          </p>
        </article>

        <article
          className={`hs-card hs-card-trainer${pickable ? ' hs-card-link' : ''}${aud === 'trainer' ? ' is-on' : ''}`}
          {...hover('trainer')}
          {...cardProps('trainer')}
        >
          <svg className="hs-card-ring" aria-hidden="true">
            <rect ref={(el) => { ringRefs.current.trainer = el; }} x="0" y="0" width="100%" height="100%" rx="20.5" ry="20.5" pathLength="1" />
          </svg>
          <span className="hs-card-eyebrow">
            <FiCalendar aria-hidden="true" /> {L('Za trenere', 'For trainers')}
          </span>
          <h2>
            {L('Manje dopisivanja,', 'Less texting,')} <span className="onb-accent">{L('više treninga', 'more training')}</span>
          </h2>
          <p>
            {L('Termini se prave sami. Ti samo blokiraš kad ne radiš.', 'Slots are created for you. You just block the times you’re off.')}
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
