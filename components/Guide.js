'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FiCalendar, FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight, FiUsers } from 'react-icons/fi';
import { MdSwipe } from 'react-icons/md';
import GuidePhone from './GuidePhone';
import AudCta from './AudCta';
import { useSession } from '@/lib/useSession';
import { useT } from '@/lib/i18n';

/* ---------------------------------------------------------------------
   Uputstvo: levo koraci, desno telefon sa ekranom za izabrani korak.
   - Neprijavljeni: dve strane, Vežbači (levo, zelena) i Treneri (desno, plava).
     Menjaju se prevlačenjem (sadržaj ili prekidač), klikom na prekidač,
     a ako niko ništa ne dira, same posle poslednjeg koraka.
   - Prijavljen vežbač vidi samo uputstvo za vežbače, trener samo za trenere.
   --------------------------------------------------------------------- */

const STEP_MS = 3200; // gosti: koliko traje jedan korak (da stigne da se vidi šta se dodiruje)
const LOCKED_STEP_MS = 4000; // prijavljeni: koliko traje jedan korak
const RESUME_MS = 10000; // posle dodira/klika, auto smena se vraća posle 10 s mirovanja

export const GUIDES = {
  client: {
    label: ['Vežbači', 'Clients'],
    steps: [
      {
        title: ['Pronađite teretanu', 'Find a gym'],
        text: ['Otvorite Mapu i dodirnite „Teretane oko mene”. Dobijate spisak najbližih teretana, koliko su udaljene i koliko trenera imaju.', 'Open the Map and tap “Gyms near me”. You get a list of the closest gyms, how far they are and how many trainers they have.'],
        screen: 'map',
      },
      {
        title: ['Izaberite trenera', 'Choose a trainer'],
        text: ['Dodirnite trenera u teretani ili na stranici Treneri. Na profilu su opis, kontakt i slobodni termini.', 'Tap a trainer at the gym or on the Trainers page. The profile has the bio, contact and free slots.'],
        screen: 'trainer',
      },
      {
        title: ['Zakažite termin', 'Book a session'],
        text: ['Izaberite dan, dodirnite slobodan termin i potvrdite na „Zakaži”. Plaćate treneru na licu mesta.', 'Pick a day, tap a free slot and confirm with “Book”. You pay the trainer in person.'],
        screen: 'book',
      },
      {
        title: ['Pratite svoje termine', 'Track your sessions'],
        text: ['Svi treninzi su u kartici Termini, u donjoj traci aplikacije. Na sajtu je to kalendar gore, pored zvonceta.', 'All your sessions are in the Sessions tab at the bottom of the app. On the website it is the calendar at the top, next to the bell.'],
        screen: 'mine',
      },
      {
        title: ['Pišite treneru', 'Message your trainer'],
        text: ['Dodirnite „Pošalji poruku” na profilu trenera ili otvorite Poruke. Razgovor vidite samo vas dvoje.', 'Tap “Send a message” on the trainer’s profile or open Messages. Only the two of you can see the chat.'],
        screen: 'chat',
      },
    ],
  },
  trainer: {
    label: ['Treneri', 'Trainers'],
    steps: [
      {
        title: ['Napravite profil', 'Create your profile'],
        text: ['U kartici Profil dodajte teretane u kojima radite, sliku i opis. Kad admin odobri profil, vide vas svi vežbači.', 'In the Profile tab add the gyms where you work, a photo and a bio. Once an admin approves your profile, all clients can see you.'],
        screen: 't-profile',
      },
      {
        title: ['Sredite raspored', 'Set your schedule'],
        text: ['Aplikacija sama pravi termine do 22h, mesec dana unapred. Vi samo dodirnete „Blokiraj” ili „Ne radim ovaj dan” kad ne radite.', 'The app creates your slots until 22:00, a month ahead. You just tap “Block” or “Not working this day” when you don’t work.'],
        screen: 't-schedule',
      },
      {
        title: ['Vežbači zakazuju sami', 'Clients book themselves'],
        text: ['Dodirnite zvonce i uključite obaveštenja. Za svaki novi ili otkazan trening stiže vam poruka na telefon.', 'Tap the bell and turn on notifications. Every new or cancelled session then reaches your phone.'],
        screen: 't-notify',
      },
      {
        title: ['Pratite vežbače i uplate', 'Track clients and payments'],
        text: ['U kartici Vežbači prihvatate nove vežbače i dodirom na trening označite da li je plaćen ili vam neko duguje.', 'In the Clients tab you accept new clients, and tapping a session marks it as paid or still owed.'],
        screen: 't-clients',
      },
      {
        title: ['Dopisujte se', 'Message your clients'],
        text: ['Svi razgovori su u kartici Poruke. Kad vam vežbač piše, stiže obaveštenje sa njegovim imenom.', 'All your chats are in the Messages tab. When a client writes, you get a notification with their name.'],
        screen: 't-chat',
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
  const stepMs = locked ? LOCKED_STEP_MS : STEP_MS;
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
              {L('pet koraka.', 'five steps.')}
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
                    <GuidePhone aud={a} steps={list} active={active} />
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
