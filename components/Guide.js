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
import AudCta from './AudCta';
import { useSession } from '@/lib/useSession';
import { useT } from '@/lib/i18n';

/* ---------------------------------------------------------------------
   Uputstvo: levo koraci, desno telefon sa ekranom za izabrani korak.
   - Neprijavljeni: dve strane, Vežbači (levo, zelena) i Treneri (desno, plava).
     Menjaju se prevlačenjem (sadržaj ili prekidač), klikom na prekidač,
     a ako niko ništa ne dira, same na svakih 8 sekundi.
   - Prijavljen vežbač vidi samo uputstvo za vežbače, trener samo za trenere.
   --------------------------------------------------------------------- */

const AUD_MS = 8000; // smena Vežbači ↔ Treneri
const LOCKED_STEP_MS = 4000; // prijavljeni: koliko traje jedan korak
const RESUME_MS = 10000; // posle dodira/klika, auto smena se vraća posle 10 s mirovanja

export const GUIDES = {
  client: {
    label: ['Vežbači', 'Clients'],
    steps: [
      {
        title: ['Izaberite svoju teretanu', 'Choose your gym'],
        text: ['Ako ste potpuno novi, kliknite „Teretane oko mene” na mapi. Videćete koliko je svaka teretana udaljena i put do nje preko Google mapa. Ako već imate personalnog trenera, samo ga pronađite po imenu na stranici Treneri.', 'If you are completely new, tap “Gyms near me” on the map. You will see how far each gym is and the route there in Google Maps. If you already have a personal trainer, just find them by name on the Trainers page.'],
        screen: 'map',
      },
      {
        title: ['Izaberite trenera', 'Choose a trainer'],
        text: ['U teretani izaberite trenera sa kojim želite da trenirate. Svaki trener ima svoj profil kao na društvenoj mreži: slike, opis, cenu i iskustvo.', 'At the gym, choose the trainer you want to train with. Every trainer has a profile like on a social network: photos, bio, price and experience.'],
        screen: 'trainer',
      },
      {
        title: ['Zakažite termin', 'Book a session'],
        text: ['Izaberite dan i termin koji vam odgovara. Trener je raspored već napravio, vi samo uskočite gde vam najviše odgovara.', 'Choose the day and time that suit you. The trainer has already made the schedule — you just jump in where it fits you best.'],
        screen: 'book',
      },
      {
        title: ['Pratite svoje termine', 'Track your sessions'],
        text: ['Svoje termine proverite jednim klikom na kalendar pored obaveštenja. Tu su i svi vaši prethodni treninzi.', 'Check your sessions with one tap on the calendar next to notifications. All your past sessions are there too.'],
        screen: 'mine',
      },
    ],
  },
  // PRIVREMENI TEKST — zameniti tekstom koji pošalje Neven
  trainer: {
    label: ['Treneri', 'Trainers'],
    steps: [
      {
        title: ['Napravite profil', 'Create your profile'],
        text: ['Dodajte sliku, opis, specijalnosti, cenu i teretane u kojima radite. Kad admin odobri profil, vide vas svi vežbači.', 'Add a photo, bio, specialties, price and the gyms where you work. Once an admin approves your profile, all clients can see you.'],
        screen: 't-profile',
      },
      {
        title: ['Postavite raspored', 'Set your schedule'],
        text: ['Aplikacija sama napravi sve termine do 22h, mesec dana unapred — vi samo blokirate pojedinačne termine ili cele dane kad ne radite. Ako želite, termine možete da pravite i ručno.', 'The app creates all your slots until 22:00, a month ahead — you just block single slots or whole days when you don’t work. If you prefer, you can create slots manually.'],
        screen: 't-schedule',
      },
      {
        title: ['Vežbači zakazuju sami', 'Clients book themselves'],
        text: ['Vežbači biraju slobodne termine, a vama stiže obaveštenje za svaki novi ili otkazan trening.', 'Clients pick free slots, and you get a notification for every new or cancelled session.'],
        screen: 't-notify',
      },
      {
        title: ['Pratite vežbače', 'Track your clients'],
        text: ['Svi vežbači i prethodni treninzi su na jednom mestu. Označite koji je trening plaćen, a ko vam još duguje.', 'All your clients and past sessions in one place. Mark which sessions are paid and who still owes you.'],
        screen: 't-clients',
      },
    ],
  },
};

const AUDS = ['client', 'trainer'];

// Drugi delovi stranice (kartice u uvodu) traže stranu uputstva: window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: 'trainer' }))
export const GUIDE_EVENT = 'fitmapa-guide';

export default function Guide({ id = 'uputstvo' }) {
  const { loading, user, profile } = useSession();
  const L = useT();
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

  // skrol: kako sekcija ulazi u ekran, --rv ide 0 → 1; u uvodu: zaobljen vrh se ispravlja, a uvod ispod tamni (--guide-rv)
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.style.setProperty('--rv', '1');
      return undefined;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.85)));
      el.style.setProperty('--rv', p.toFixed(3));
      document.documentElement.style.setProperty('--guide-rv', p.toFixed(3));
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
      document.documentElement.style.removeProperty('--guide-rv');
    };
  }, []);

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

  // klik na karticu „Za vežbače” / „Za trenere” u uvodu → ova strana uputstva, od prvog koraka
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  useEffect(() => {
    const on = (e) => {
      const a = e.detail;
      if (a === 'client' || a === 'trainer') {
        goToRef.current(a);
        setStep(0);
      }
    };
    window.addEventListener(GUIDE_EVENT, on);
    return () => window.removeEventListener(GUIDE_EVENT, on);
  }, []);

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
    <section className={`guide aud-${current}`} id={id} ref={rootRef} aria-label={L('Uputstvo', 'Guide')}>
      <span className="stack-shade" aria-hidden="true" />
      <div className="guide-inner">
        <header className="guide-head">
          <span className="guide-eyebrow">{L('Uputstvo', 'Guide')}</span>
          <h2>
            {L('Kako se koristi', 'How to use')} Fit<span className="guide-brand">Mapa</span>
          </h2>
          {locked ? (
            <p className="guide-sub">
              {locked === 'trainer' ? L('Uputstvo za trenere', 'Guide for trainers') : L('Uputstvo za vežbače', 'Guide for clients')} —{' '}
              {L('četiri koraka.', 'four steps.')}
            </p>
          ) : (
            <>
              <div className={`guide-switch on-${aud}`} role="tablist" aria-label={L('Izaberi uputstvo', 'Choose a guide')}>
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
                    {L(...GUIDES[a].label)}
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
                  {L(...GUIDES[aud].label)}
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
                      <li key={s.title[0]}>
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
                            <span className="guide-step-title">{L(...s.title)}</span>
                            <span className="guide-step-text">{L(...s.text)}</span>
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
                            {/* svi ekrani su iscrtani, pa se stari i novi pretapaju (telefon nikad nije prazan);
                                aktivni se iznova postavi (key), da mu animacija krene ispočetka */}
                            <Screen key={i === active ? 'on' : 'off'} name={s.screen} />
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
                      aria-label={L('Prethodni korak', 'Previous step')}
                    >
                      <FiChevronLeft aria-hidden="true" />
                    </button>
                    <div className="guide-dots" role="tablist" aria-label={L('Koraci uputstva', 'Guide steps')}>
                      {list.map((s, i) => (
                        <button
                          key={s.title[0]}
                          type="button"
                          role="tab"
                          aria-selected={i === active}
                          aria-label={`${L('Korak', 'Step')} ${i + 1}: ${L(...s.title)}`}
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
                      aria-label={L('Sledeći korak', 'Next step')}
                    >
                      <FiChevronRight aria-hidden="true" />
                    </button>
                    {!swiped && <MdSwipe className="guide-swipe-hint" aria-hidden="true" />}
                    </div>
                  </div>
                  {/* telefon: dugme ispod teksta koraka (gost: Registruj se; vežbač: Zakaži termin; trener: Napravi raspored) */}
                  {!loading && (!user || locked) && <AudCta aud={a} role={locked} className="guide-cta" />}
                  </div>
                </div>
              );
            })}
          </div>
      </div>

    </section>
  );
}

/* ---------------- Ekrani u telefonu (ilustracija, nisu prava aplikacija) ---------------- */

function Screen({ name }) {
  const L = useT();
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
            <FiNavigation /> {L('Teretane oko mene', 'Gyms near me')}
          </span>
          <div className="gp-sheet gp-in d2">
            <span className="gp-sheet-handle" />
            <div className="gp-row">
              <span className="gp-gym">T</span>
              <span className="gp-row-t">
                <b>Teretana Centar</b>
                <small>{L('0,6 km · 3 trenera', '0.6 km · 3 trainers')}</small>
              </span>
              <span className="gp-dir">
                <FiMapPin /> {L('Put', 'Route')}
              </span>
            </div>
            <div className="gp-row">
              <span className="gp-gym alt">L</span>
              <span className="gp-row-t">
                <b>Teretana Liman</b>
                <small>{L('1,4 km · 2 trenera', '1.4 km · 2 trainers')}</small>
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
              <small>{L('Snaga · Mršavljenje', 'Strength · Weight loss')}</small>
            </span>
          </div>
          <div className="gp-stats gp-in d1">
            <span><b>1.500</b><small>{L('po treningu', 'per session')}</small></span>
            <span><b>{L('6 god.', '6 yrs')}</b><small>{L('iskustva', 'experience')}</small></span>
            <span><b>24</b><small>{L('vežbača', 'clients')}</small></span>
          </div>
          <span className="gp-btn gp-in d1 gp-tap">
            <FiUserPlus /> {L('Dodaj trenera', 'Add trainer')}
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
          <b className="gp-h gp-in">{L('Zakaži termin', 'Book a session')}</b>
          <div className="gp-days gp-in d1">
            {(L('PON UTO SRE ČET PET SUB NED', 'MON TUE WED THU FRI SAT SUN')).split(' ').map((d, i) => (
              <span key={d} className={i === 3 ? 'on' : i < 2 ? 'off' : ''}>
                {d}
                <b>{8 + i}</b>
              </span>
            ))}
          </div>
          <div className="gp-slots gp-in d2">
            <span>08:00</span>
            <span>09:30</span>
            <span className="taken">{L('Zauzeto', 'Taken')}</span>
            <span className="gp-tap pick">16:30</span>
            <span>18:00</span>
            <span>19:30</span>
          </div>
          <div className="gp-toast">
            <FiCheck /> {L('Termin je zakazan', 'Session booked')}
          </div>
        </div>
      );
    case 'mine':
      return (
        <div className="gp-page">
          <b className="gp-h gp-in">{L('Moji termini', 'My sessions')}</b>
          <div className="gp-card gp-in d1">
            <small>{L('Sledeći trening', 'Next session')}</small>
            <b>{L('Čet, 10. 12. · 16:30', 'Thu, 10 Dec · 16:30')}</b>
            <small>Marko Petrović · Teretana Centar</small>
          </div>
          <b className="gp-h2 gp-in d2">{L('Prethodni treninzi', 'Past sessions')}</b>
          <div className="gp-list gp-in d2">
            {[
              [L('Pon, 7. 12.', 'Mon, 7 Dec'), '18:00'],
              [L('Čet, 3. 12.', 'Thu, 3 Dec'), '16:30'],
              [L('Pon, 30. 11.', 'Mon, 30 Nov'), '18:00'],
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
              <b>{L('Moj profil', 'My profile')}</b>
              <small>{L('Dodaj sliku', 'Add photo')}</small>
            </span>
          </div>
          <div className="gp-field gp-in d1"><small>{L('Ime', 'Name')}</small><b>Marko Petrović</b></div>
          <div className="gp-field gp-in d1"><small>{L('Cena po treningu', 'Price per session')}</small><b>1.500 RSD</b></div>
          <div className="gp-chips gp-in d2">
            <span className="on">Teretana Centar</span>
            <span className="on">Liman</span>
            <span>{L('+ dodaj', '+ add')}</span>
          </div>
          <span className="gp-btn gp-in d2 gp-tap">{L('Sačuvaj profil', 'Save profile')}</span>
        </div>
      );
    case 't-schedule':
      return (
        <div className="gp-page">
          <b className="gp-h gp-in">{L('Dodaj termine', 'Add time slots')}</b>
          <div className="gp-chips days gp-in d1">
            {(L('P U S Č P S N', 'M T W T F S S')).split(' ').map((d, i) => (
              <span key={i} className={i < 5 ? 'on' : ''}>{d}</span>
            ))}
          </div>
          <div className="gp-field gp-in d1"><small>{L('Od – do', 'From – to')}</small><b>08:00 – 20:00</b></div>
          <div className="gp-field gp-in d1"><small>{L('Trajanje', 'Duration')}</small><b>60 min</b></div>
          <div className="gp-week gp-in d2">
            {Array.from({ length: 35 }).map((_, i) => (
              <i key={i} className={i % 7 < 5 ? (i % 4 === 1 ? 'b' : 'f') : ''} />
            ))}
          </div>
          <span className="gp-btn gp-in d2 gp-tap">{L('Napravi termine', 'Create slots')}</span>
        </div>
      );
    case 't-notify':
      return (
        <div className="gp-page gp-lock">
          <b className="gp-clock gp-in">9:41</b>
          <div className="gp-push gp-in d1">
            <span className="gp-push-ico"><LogoMark size={14} /></span>
            <span className="gp-row-t">
              <b>{L('Novi termin', 'New booking')}</b>
              <small>{L('Ana Jović zakazala je trening sutra u 18:00.', 'Ana Jović booked a session tomorrow at 18:00.')}</small>
            </span>
          </div>
          <div className="gp-push gp-in d2">
            <span className="gp-push-ico"><LogoMark size={14} /></span>
            <span className="gp-row-t">
              <b>{L('Otkazan termin', 'Cancelled session')}</b>
              <small>{L('Nikola otkazao je trening u petak u 9:30.', 'Nikola cancelled the session on Friday at 9:30.')}</small>
            </span>
          </div>
        </div>
      );
    case 't-clients':
      return (
        <div className="gp-page">
          <b className="gp-h gp-in">
            {L('Prethodni treninzi', 'Past sessions')} <em className="gp-owes">{L('duguje 1', '1 owes')}</em>
          </b>
          <div className="gp-list pay gp-in d1">
            {[
              ['Ana Jović', L('Pon, 7. 12.', 'Mon, 7 Dec'), 'paid'],
              ['Nikola Ilić', L('Sub, 5. 12.', 'Sat, 5 Dec'), 'unpaid'],
              ['Ana Jović', L('Čet, 3. 12.', 'Thu, 3 Dec'), 'paid'],
              ['Mila Kos', L('Sre, 2. 12.', 'Wed, 2 Dec'), 'paid'],
            ].map(([n, d, st]) => (
              <span key={n + d}>
                <b>{n}</b>
                <small>{d}</small>
                <em className={`gp-pay ${st}`}>
                  {st === 'paid' ? <FiCheck /> : <FiAlertCircle />}
                  {st === 'paid' ? L('Plaćeno', 'Paid') : L('Duguje', 'Owes')}
                </em>
              </span>
            ))}
          </div>
          <span className="gp-note gp-in d2">
            <FiClock /> {L('Dodirni trening da ga označiš', 'Tap a session to mark it')}
          </span>
        </div>
      );
    default:
      return null;
  }
}
