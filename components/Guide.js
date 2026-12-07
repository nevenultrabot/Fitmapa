'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FiAlertCircle,
  FiBell,
  FiCalendar,
  FiCheck,
  FiChevronLeft,
  FiChevronRight,
  FiChevronsLeft,
  FiChevronsRight,
  FiClock,
  FiMapPin,
  FiNavigation,
  FiPlus,
  FiUserPlus,
  FiUsers,
} from 'react-icons/fi';
import { MdSwipe } from 'react-icons/md';
import { LogoMark } from './Logo';
import { useSession } from '@/lib/useSession';

/* ---------------------------------------------------------------------
   Uputstvo: levo koraci, desno telefon sa ekranom za izabrani korak.
   - Neprijavljeni: dve strane, Vežbači (levo, zelena) i Treneri (desno, plava).
     Menjaju se prevlačenjem (sadržaj ili prekidač), klikom na prekidač,
     a ako niko ništa ne dira, same na svakih 8 sekundi.
   - Prijavljen vežbač vidi samo uputstvo za vežbače, trener samo za trenere.
   --------------------------------------------------------------------- */

const AUD_MS = 8000; // smena Vežbači ↔ Treneri
const LOCKED_STEP_MS = 4000; // prijavljeni: koliko traje jedan korak
const RESUME_MS = 20000; // posle dodira, auto smena se vraća za 20 s

export const GUIDES = {
  client: {
    label: 'Vežbači',
    steps: [
      {
        title: 'Izaberite svoju teretanu',
        text: 'Ako ste potpuno novi, kliknite „Teretane oko mene” na mapi. Videćete koliko je svaka teretana udaljena i put do nje preko Google mapa. Ako već imate personalnog trenera, samo ga pronađite po imenu na stranici Treneri.',
        screen: 'map',
      },
      {
        title: 'Izaberite trenera',
        text: 'U teretani izaberite trenera sa kojim želite da trenirate. Svaki trener ima svoj profil kao na društvenoj mreži: slike, opis, cenu i iskustvo.',
        screen: 'trainer',
      },
      {
        title: 'Zakažite termin',
        text: 'Izaberite dan i termin koji vam odgovara. Trener je raspored već napravio, vi samo uskočite gde vam najviše odgovara.',
        screen: 'book',
      },
      {
        title: 'Pratite svoje termine',
        text: 'Svoje termine proverite jednim klikom na kalendar pored obaveštenja. Tu je i istorija svih vaših treninga.',
        screen: 'mine',
      },
    ],
  },
  // PRIVREMENI TEKST — zameniti tekstom koji pošalje Neven
  trainer: {
    label: 'Treneri',
    steps: [
      {
        title: 'Napravite profil',
        text: 'Dodajte sliku, opis, specijalnosti, cenu i teretane u kojima radite. Kad admin odobri profil, vide vas svi vežbači.',
        screen: 't-profile',
      },
      {
        title: 'Postavite raspored',
        text: 'Napravite termine za celu nedelju odjednom. Pojedinačne termine ili cele dane možete da blokirate jednim klikom.',
        screen: 't-schedule',
      },
      {
        title: 'Vežbači zakazuju sami',
        text: 'Vežbači biraju slobodne termine, a vama stiže obaveštenje za svaki novi ili otkazan trening.',
        screen: 't-notify',
      },
      {
        title: 'Pratite vežbače',
        text: 'Svi vežbači i istorija treninga su na jednom mestu. Označite koji je trening plaćen, a ko vam još duguje.',
        screen: 't-clients',
      },
    ],
  },
};

const AUDS = ['client', 'trainer'];

export default function Guide({ id = 'uputstvo' }) {
  const { loading, user, profile } = useSession();
  const locked = !loading && user && profile ? (profile.role === 'trainer' ? 'trainer' : 'client') : null;

  const [aud, setAud] = useState('client');
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [knobX, setKnobX] = useState(0);
  const [mobile, setMobile] = useState(false); // telefon: prevlačenje menja korake, ne stranu
  const [swiped, setSwiped] = useState(false); // ruka-nagoveštaj nestaje posle prvog prevlačenja

  const rootRef = useRef(null);
  const resumeRef = useRef(null);
  const swipeRef = useRef(null);
  const knobRef = useRef(null);
  const suppressClick = useRef(false);

  const current = locked || aud;
  const steps = GUIDES[current].steps;
  const stepMs = locked ? LOCKED_STEP_MS : AUD_MS / steps.length;
  const running = visible && !paused && !reduced;

  // prijavljeni: uvek svoja strana
  useEffect(() => {
    if (locked) {
      setAud(locked);
      setStep(0);
    }
  }, [locked]);

  // auto smena počinje tek kad se sekcija vidi
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  useEffect(() => () => clearTimeout(resumeRef.current), []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 899px)');
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  // gost: dok se uputstvo vidi, „Mapa” u logou prati stranu (zelena = vežbači, plava = treneri)
  useEffect(() => {
    if (locked || !visible) return undefined;
    const html = document.documentElement;
    html.dataset.brand = aud;
    return () => {
      delete html.dataset.brand;
    };
  }, [aud, locked, visible]);

  // koraci idu jedan za drugim; posle poslednjeg (neprijavljeni) — druga strana
  useEffect(() => {
    if (!running) return undefined;
    const t = setTimeout(() => {
      if (step < steps.length - 1) setStep(step + 1);
      else {
        if (!locked) setAud((a) => (a === 'client' ? 'trainer' : 'client'));
        setStep(0);
      }
    }, stepMs);
    return () => clearTimeout(t);
  }, [running, step, steps.length, stepMs, locked, current]);

  const interact = useCallback(() => {
    setPaused(true);
    clearTimeout(resumeRef.current);
    resumeRef.current = setTimeout(() => setPaused(false), RESUME_MS);
  }, []);

  const goTo = useCallback(
    (a) => {
      interact();
      if (a !== aud) {
        setAud(a);
        setStep(0);
      }
    },
    [interact, aud]
  );

  const pickStep = (i) => {
    if (suppressClick.current) return;
    interact();
    setStep(i);
  };

  // sledeći / prethodni korak (strelice i prevlačenje na telefonu)
  const stepBy = (d) => {
    interact();
    setSwiped(true);
    setStep((s) => Math.max(0, Math.min(steps.length - 1, s + d)));
  };

  /* ---- prevlačenje sadržaja: levo → Treneri, desno → Vežbači ---- */
  function onSwipeDown(e) {
    if ((locked && !mobile) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    swipeRef.current = { x: e.clientX, y: e.clientY, active: false };
    suppressClick.current = false;
  }
  function onSwipeMove(e) {
    const s = swipeRef.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.active) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        s.active = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        interact();
      } else if (Math.abs(dy) > 12) {
        swipeRef.current = null; // korisnik skroluje stranicu
        return;
      } else return;
    }
    s.dx = dx;
    if (mobile) return; // telefon: klizač stoji, prevlačenje menja korak kad se pusti
    const atEdge = (aud === 'client' && dx > 0) || (aud === 'trainer' && dx < 0);
    setDragX(atEdge ? dx * 0.25 : dx);
  }
  function onSwipeUp() {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s?.active) return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    if (mobile) {
      if (s.dx < -45) stepBy(1);
      else if (s.dx > 45) stepBy(-1);
      return;
    }
    if (dragX < -60) goTo('trainer');
    else if (dragX > 60) goTo('client');
    setDragX(0);
  }

  /* ---- prekidač: dugme se prevlači desno (Treneri) ili levo (Vežbači) ---- */
  function onKnobDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    knobRef.current = { x: e.clientX, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function onKnobMove(e) {
    const k = knobRef.current;
    if (!k) return;
    const dx = e.clientX - k.x;
    if (Math.abs(dx) > 4) k.moved = true;
    const max = e.currentTarget.parentElement.offsetWidth / 2 - 6;
    const base = aud === 'trainer' ? max : 0;
    setKnobX(Math.max(-base, Math.min(max - base, dx)));
  }
  function onKnobUp(e) {
    const k = knobRef.current;
    knobRef.current = null;
    if (!k) return;
    const max = e.currentTarget.parentElement.offsetWidth / 2 - 6;
    if (!k.moved) goTo(aud === 'client' ? 'trainer' : 'client');
    else if (aud === 'client' && knobX > max * 0.35) goTo('trainer');
    else if (aud === 'trainer' && knobX < -max * 0.35) goTo('client');
    else interact();
    setKnobX(0);
  }

  const panels = locked ? [locked] : AUDS;

  return (
    <section className={`guide aud-${current}`} id={id} ref={rootRef} aria-label="Uputstvo">
      <div className="guide-inner">
        <header className="guide-head">
          <span className="guide-eyebrow">Uputstvo</span>
          <h2>
            Kako se koristi Fit<span className="guide-brand">Mapa</span>
          </h2>
          {locked ? (
            <p className="guide-sub">
              {locked === 'trainer' ? 'Uputstvo za trenere' : 'Uputstvo za vežbače'} — četiri koraka.
            </p>
          ) : (
            <>
              <div className={`guide-switch on-${aud}`} role="tablist" aria-label="Izaberi uputstvo">
                {AUDS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    role="tab"
                    aria-selected={aud === a}
                    className={`guide-switch-side side-${a}`}
                    onClick={() => goTo(a)}
                  >
                    {a === 'trainer' && aud === 'client' && <FiChevronsRight className="guide-switch-arrow" aria-hidden="true" />}
                    {a === 'client' && aud === 'trainer' && <FiChevronsLeft className="guide-switch-arrow" aria-hidden="true" />}
                    {GUIDES[a].label}
                  </button>
                ))}
                <span
                  className={`guide-switch-knob${knobX ? ' dragging' : ''}`}
                  style={{ '--kx': `${knobX}px` }}
                  onPointerDown={onKnobDown}
                  onPointerMove={onKnobMove}
                  onPointerUp={onKnobUp}
                  onPointerCancel={onKnobUp}
                  aria-hidden="true"
                >
                  {aud === 'client' ? <FiUsers /> : <FiCalendar />}
                  {GUIDES[aud].label}
                </span>
              </div>
            </>
          )}
        </header>
      </div>

      <div
          className={`guide-viewport${dragX ? ' dragging' : ''}`}
          onPointerDown={onSwipeDown}
          onPointerMove={onSwipeMove}
          onPointerUp={onSwipeUp}
          onPointerCancel={onSwipeUp}
        >
          <div
            className={`guide-track${locked ? ' single' : ''}`}
            style={locked ? undefined : { transform: `translateX(calc(${aud === 'trainer' ? -50 : 0}% + ${dragX}px))` }}
          >
            {panels.map((a) => {
              const isCur = a === current;
              const list = GUIDES[a].steps;
              const active = isCur ? step : 0;
              return (
                <div key={a} className={`guide-panel panel-${a}`} aria-hidden={!isCur}>
                  <div className="guide-panel-in">
                  <ol className="guide-steps">
                    {list.map((s, i) => (
                      <li key={s.title}>
                        <button
                          type="button"
                          className={`guide-step${i === active ? ' on' : ''}`}
                          onClick={() => pickStep(i)}
                          tabIndex={isCur ? 0 : -1}
                        >
                          <span className="guide-step-mark" aria-hidden="true" />
                          <span className="guide-step-n">{String(i + 1).padStart(2, '0')}</span>
                          {/* telefon: „2/4” ispod tačkica */}
                          <span className="guide-step-count">
                            {i + 1}/{list.length}
                          </span>
                          {/* na računaru „display: contents” (kolone ostaju), na telefonu blok sa uspravnom linijom */}
                          <span className="guide-step-body">
                            <span className="guide-step-title">{s.title}</span>
                            <span className="guide-step-text">{s.text}</span>
                          </span>
                          <span className="guide-step-line">
                            {i === active && isCur && running && (
                              <span key={`${a}-${i}-${step}`} className="guide-step-bar" style={{ animationDuration: `${stepMs}ms` }} />
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>

                  <div className="guide-phone-wrap">
                    <div className="guide-phone">
                      <div className="gp-status">
                        <span>9:41</span>
                        <span className="gp-island" />
                        <span className="gp-status-r">
                          <i /><i /><i />
                        </span>
                      </div>
                      <div className="gp-appbar">
                        <span className="gp-logo">
                          <LogoMark size={16} /> Fit<b>Mapa</b>
                        </span>
                        <span className="gp-appbar-r">
                          {a === 'client' && (
                            <span className={`gp-ico${list[active].screen === 'mine' ? ' hot' : ''}`}>
                              <FiCalendar />
                            </span>
                          )}
                          <span className={`gp-ico${list[active].screen === 't-notify' ? ' hot' : ''}`}>
                            <FiBell />
                            {a === 'trainer' && <em>2</em>}
                          </span>
                        </span>
                      </div>
                      <div className="gp-screens">
                        {list.map((s, i) => (
                          <div key={s.screen} className={`gp-screen${i === active ? ' on' : ''}`}>
                            {i === active && <Screen name={s.screen} />}
                          </div>
                        ))}
                      </div>
                      <span className="gp-home" />
                    </div>
                    <div className="guide-nav">
                    <button
                      type="button"
                      className="guide-arrow"
                      onClick={() => stepBy(-1)}
                      disabled={active === 0}
                      tabIndex={isCur ? 0 : -1}
                      aria-label="Prethodni korak"
                    >
                      <FiChevronLeft aria-hidden="true" />
                    </button>
                    <div className="guide-dots" role="tablist" aria-label="Koraci uputstva">
                      {list.map((s, i) => (
                        <button
                          key={s.title}
                          type="button"
                          role="tab"
                          aria-selected={i === active}
                          aria-label={`Korak ${i + 1}: ${s.title}`}
                          tabIndex={isCur ? 0 : -1}
                          className={`guide-dot${i === active ? ' on' : ''}${i < active ? ' done' : ''}`}
                          onClick={() => pickStep(i)}
                        >
                          {i === active && isCur && running && (
                            <span key={`${a}-${i}-${step}`} className="guide-dot-fill" style={{ animationDuration: `${stepMs}ms` }} />
                          )}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="guide-arrow"
                      onClick={() => stepBy(1)}
                      disabled={active === list.length - 1}
                      tabIndex={isCur ? 0 : -1}
                      aria-label="Sledeći korak"
                    >
                      <FiChevronRight aria-hidden="true" />
                    </button>
                    {!swiped && <MdSwipe className="guide-swipe-hint" aria-hidden="true" />}
                    </div>
                  </div>
                  </div>
                </div>
              );
            })}
          </div>
      </div>

      {/* računar: velike strelice levo i desno za prebacivanje koraka */}
      <div className="guide-side-nav" aria-label="Koraci uputstva">
        <button type="button" className="guide-side-arrow prev" onClick={() => stepBy(-1)} disabled={step === 0} aria-label="Prethodni korak">
          <FiChevronLeft aria-hidden="true" />
        </button>
        <button
          type="button"
          className="guide-side-arrow next"
          onClick={() => stepBy(1)}
          disabled={step === steps.length - 1}
          aria-label="Sledeći korak"
        >
          <FiChevronRight aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

/* ---------------- Ekrani u telefonu (ilustracija, nisu prava aplikacija) ---------------- */

function Screen({ name }) {
  switch (name) {
    case 'map':
      return (
        <div className="gp-map">
          <svg className="gp-streets" viewBox="0 0 260 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path d="M-10 300 C 60 270, 120 330, 280 250 L 280 300 C 130 370, 70 320, -10 350 Z" fill="#cfe3f1" />
            <g stroke="#fff" strokeWidth="9" fill="none" strokeLinecap="round">
              <path d="M-10 90 L 280 150" />
              <path d="M70 -10 L 120 430" />
              <path d="M200 -10 L 160 430" />
              <path d="M-10 210 L 280 200" />
            </g>
            <g stroke="#fff" strokeWidth="4" fill="none" opacity="0.8">
              <path d="M-10 40 L 280 60" />
              <path d="M20 -10 L 40 430" />
              <path d="M250 -10 L 235 430" />
              <path d="M-10 150 L 120 160" />
            </g>
          </svg>
          <span className="gp-pin" style={{ left: '30%', top: '24%' }} />
          <span className="gp-pin sel" style={{ left: '56%', top: '38%' }} />
          <span className="gp-pin" style={{ left: '74%', top: '22%' }} />
          <span className="gp-pin" style={{ left: '22%', top: '52%' }} />
          <span className="gp-me" style={{ left: '48%', top: '47%' }} />
          <span className="gp-chip gp-tap">
            <FiNavigation /> Teretane oko mene
          </span>
          <div className="gp-sheet gp-in d2">
            <span className="gp-sheet-handle" />
            <div className="gp-row">
              <span className="gp-gym">T</span>
              <span className="gp-row-t">
                <b>Teretana Centar</b>
                <small>0,6 km · 3 trenera</small>
              </span>
              <span className="gp-dir">
                <FiMapPin /> Put
              </span>
            </div>
            <div className="gp-row">
              <span className="gp-gym alt">L</span>
              <span className="gp-row-t">
                <b>Teretana Liman</b>
                <small>1,4 km · 2 trenera</small>
              </span>
            </div>
          </div>
        </div>
      );
    case 'trainer':
      return (
        <div className="gp-page">
          <div className="gp-prof gp-in">
            <span className="gp-avatar">MP</span>
            <span className="gp-row-t">
              <b>Marko Petrović</b>
              <small>Snaga · Mršavljenje</small>
            </span>
          </div>
          <div className="gp-stats gp-in d1">
            <span><b>1.500</b><small>po treningu</small></span>
            <span><b>6 god.</b><small>iskustva</small></span>
            <span><b>24</b><small>vežbača</small></span>
          </div>
          <span className="gp-btn gp-in d1 gp-tap">
            <FiUserPlus /> Dodaj trenera
          </span>
          <div className="gp-gallery gp-in d2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i key={i} />
            ))}
          </div>
        </div>
      );
    case 'book':
      return (
        <div className="gp-page">
          <b className="gp-h gp-in">Zakaži termin</b>
          <div className="gp-days gp-in d1">
            {['PON', 'UTO', 'SRE', 'ČET', 'PET', 'SUB', 'NED'].map((d, i) => (
              <span key={d} className={i === 3 ? 'on' : i < 2 ? 'off' : ''}>
                {d}
                <b>{8 + i}</b>
              </span>
            ))}
          </div>
          <div className="gp-slots gp-in d2">
            <span>08:00</span>
            <span>09:30</span>
            <span className="taken">Zauzeto</span>
            <span className="gp-tap pick">16:30</span>
            <span>18:00</span>
            <span>19:30</span>
          </div>
          <div className="gp-toast">
            <FiCheck /> Termin je zakazan
          </div>
        </div>
      );
    case 'mine':
      return (
        <div className="gp-page">
          <b className="gp-h gp-in">Moji termini</b>
          <div className="gp-card gp-in d1">
            <small>Sledeći trening</small>
            <b>Čet, 10. 12. · 16:30</b>
            <small>Marko Petrović · Teretana Centar</small>
          </div>
          <b className="gp-h2 gp-in d2">Istorija treninga</b>
          <div className="gp-list gp-in d2">
            {[
              ['Pon, 7. 12.', '18:00'],
              ['Čet, 3. 12.', '16:30'],
              ['Pon, 30. 11.', '18:00'],
            ].map(([d, t]) => (
              <span key={d}>
                <b>{d}</b>
                <small>{t} · Marko Petrović</small>
                <FiCheck />
              </span>
            ))}
          </div>
        </div>
      );
    case 't-profile':
      return (
        <div className="gp-page">
          <div className="gp-prof gp-in">
            <span className="gp-avatar t">
              <FiPlus />
            </span>
            <span className="gp-row-t">
              <b>Moj profil</b>
              <small>Dodaj sliku</small>
            </span>
          </div>
          <div className="gp-field gp-in d1"><small>Ime</small><b>Marko Petrović</b></div>
          <div className="gp-field gp-in d1"><small>Cena po treningu</small><b>1.500 RSD</b></div>
          <div className="gp-chips gp-in d2">
            <span className="on">Teretana Centar</span>
            <span className="on">Liman</span>
            <span>+ dodaj</span>
          </div>
          <span className="gp-btn gp-in d2 gp-tap">Sačuvaj profil</span>
        </div>
      );
    case 't-schedule':
      return (
        <div className="gp-page">
          <b className="gp-h gp-in">Dodaj termine</b>
          <div className="gp-chips days gp-in d1">
            {['P', 'U', 'S', 'Č', 'P', 'S', 'N'].map((d, i) => (
              <span key={i} className={i < 5 ? 'on' : ''}>{d}</span>
            ))}
          </div>
          <div className="gp-field gp-in d1"><small>Od – do</small><b>08:00 – 20:00</b></div>
          <div className="gp-field gp-in d1"><small>Trajanje</small><b>60 min</b></div>
          <div className="gp-week gp-in d2">
            {Array.from({ length: 35 }).map((_, i) => (
              <i key={i} className={i % 7 < 5 ? (i % 4 === 1 ? 'b' : 'f') : ''} />
            ))}
          </div>
          <span className="gp-btn gp-in d2 gp-tap">Napravi termine</span>
        </div>
      );
    case 't-notify':
      return (
        <div className="gp-page gp-lock">
          <b className="gp-clock gp-in">9:41</b>
          <div className="gp-push gp-in d1">
            <span className="gp-push-ico"><LogoMark size={14} /></span>
            <span className="gp-row-t">
              <b>Novi termin</b>
              <small>Ana Jović zakazala je trening sutra u 18:00.</small>
            </span>
          </div>
          <div className="gp-push gp-in d2">
            <span className="gp-push-ico"><LogoMark size={14} /></span>
            <span className="gp-row-t">
              <b>Otkazan termin</b>
              <small>Nikola otkazao je trening u petak u 9:30.</small>
            </span>
          </div>
        </div>
      );
    case 't-clients':
      return (
        <div className="gp-page">
          <b className="gp-h gp-in">
            Istorija treninga <em className="gp-owes">duguje 1</em>
          </b>
          <div className="gp-list pay gp-in d1">
            {[
              ['Ana Jović', 'Pon, 7. 12.', 'paid'],
              ['Nikola Ilić', 'Sub, 5. 12.', 'unpaid'],
              ['Ana Jović', 'Čet, 3. 12.', 'paid'],
              ['Mila Kos', 'Sre, 2. 12.', 'paid'],
            ].map(([n, d, st]) => (
              <span key={n + d}>
                <b>{n}</b>
                <small>{d}</small>
                <em className={`gp-pay ${st}`}>
                  {st === 'paid' ? <FiCheck /> : <FiAlertCircle />}
                  {st === 'paid' ? 'Plaćeno' : 'Duguje'}
                </em>
              </span>
            ))}
          </div>
          <span className="gp-note gp-in d2">
            <FiClock /> Dodirni trening da ga označiš
          </span>
        </div>
      );
    default:
      return null;
  }
}
