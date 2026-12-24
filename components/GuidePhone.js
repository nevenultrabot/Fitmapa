'use client';

import {
  FiAlertCircle,
  FiBell,
  FiCalendar,
  FiCheck,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
  FiImage,
  FiList,
  FiLock,
  FiMap,
  FiMessageCircle,
  FiSearch,
  FiSend,
  FiUserCheck,
  FiUserPlus,
  FiUsers,
  FiX,
} from 'react-icons/fi';
import { FaInstagram, FaPhoneAlt, FaRegStar, FaStar, FaWhatsapp } from 'react-icons/fa';
import { MdTouchApp } from 'react-icons/md';
import { LogoMark } from './Logo';
import { useT } from '@/lib/i18n';

/* ---------------------------------------------------------------------
   Telefon u uputstvu: ekrani izgledaju kao prava aplikacija.
   Crta se na širini od 390 px (iste mere, boje i tekstovi kao u aplikaciji), pa se ceo ekran smanji
   (--k u globals.css). KAD SE PROMENI IZGLED APLIKACIJE, PROMENI I OVDE.
   Prst (Tap) pokazuje šta treba da se dodirne. Imena i teretane su izmišljeni.
   Pravilo za animacije: bez animacije se vidi KRAJNJE stanje (neaktivni ekrani i „smanji pokrete”).
   --------------------------------------------------------------------- */

// teg za Teretane — isti kao u donjoj traci (AppNavBar)
function GymIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
    </svg>
  );
}

// prst koji dodiruje; at = kada (t1 odmah, t2 posle otvaranja sledećeg prozora)
function Tap({ at = 't1' }) {
  return (
    <span className={`gp-tap ${at}`}>
      <i />
      <MdTouchApp />
    </span>
  );
}

export default function GuidePhone({ aud, steps, active }) {
  return (
    <div className="guide-phone" aria-hidden="true">
      <div className="gp-view">
        <div className="gp-app">
          {steps.map((s, i) => (
            <div key={s.screen} className={`gp-screen${i === active ? ' on' : ''}`}>
              {/* svi ekrani su iscrtani, pa novi prelazi preko starog (telefon nikad nije prazan);
                  aktivni se iznova postavi (key), da mu animacija krene ispočetka */}
              <Screen key={i === active ? 'on' : 'off'} name={s.screen} aud={aud} />
            </div>
          ))}
          <div className="gp-status">
            <span>9:41</span>
            <span className="gp-island" />
            <span className="gp-status-r">
              <i /><i /><i /><i />
              <em />
            </span>
          </div>
          <span className="gp-home" />
        </div>
      </div>
    </div>
  );
}

/* zaglavlje + sadržaj + donja traka, kao u aplikaciji */
function Frame({ aud, tab, back, bell, bellOn, tapBell, tapTab, unread = 1, overlay, children }) {
  const L = useT();
  const tabs =
    aud === 'trainer'
      ? [
          ['schedule', L('Raspored', 'Schedule'), FiCalendar],
          ['clients', L('Vežbači', 'Clients'), FiUserCheck],
          ['chat', L('Poruke', 'Messages'), FiMessageCircle],
        ]
      : [
          ['trainers', L('Treneri', 'Trainers'), FiUsers],
          ['map', L('Mapa', 'Map'), FiMap],
          ['gyms', L('Teretane', 'Gyms'), GymIcon],
          ['mine', L('Termini', 'Sessions'), FiCalendar],
          ['chat', L('Poruke', 'Messages'), FiMessageCircle],
        ];
  return (
    <>
      <div className="gp-top">
        {back && <FiChevronLeft className="gp-back" />}
        <LogoMark size={30} />
        <span className="gp-word">
          Fit<b>Mapa</b>
        </span>
        <span className={`gp-bell${bellOn ? ' on' : ''}`}>
          <FiBell />
          {bell && <em>{bell}</em>}
          {tapBell && <Tap />}
        </span>
        <span className="gp-me-av">{aud === 'trainer' ? 'MP' : 'AJ'}</span>
      </div>
      <div className="gp-body">{children}</div>
      <div className="gp-bar">
        {tabs.map(([id, label, Icon]) => (
          <span key={id} className={`gp-tab${id === tab ? ' on' : ''}`}>
            <span className="gp-tab-ico">
              <Icon />
              {id === 'chat' && unread > 0 && <em>{unread}</em>}
            </span>
            {label}
            {tapTab && id === tab && <Tap />}
          </span>
        ))}
      </div>
      {overlay}
    </>
  );
}

function WeekNav({ className = '' }) {
  const L = useT();
  return (
    <div className={`gp-weeknav ${className}`}>
      <span className="gp-round dim"><FiChevronLeft /></span>
      <span>
        <b>{L('Ova nedelja', 'This week')}</b>
        <small>{L('14. decembar – 20. decembar', '14 December – 20 December')}</small>
      </span>
      <span className="gp-round"><FiChevronRight /></span>
    </div>
  );
}

/* mapa: iste boje kao u aplikaciji (svetla mapa grada) */
function CityMap() {
  return (
    <svg className="gp-city" viewBox="0 0 350 590" preserveAspectRatio="xMidYMid slice">
      <rect width="350" height="590" fill="#f3f1ea" />
      <g fill="#e6e2d8">
        <path d="M18 60h70v46H18zM104 48h64v50h-64zM30 128h74v52H30zM122 118h60v58h-60zM204 78h66v44h-66zM206 146h54v50h-54zM30 214h64v54H30zM116 206h70v48h-70zM206 226h52v46h-52zM40 298h60v48H40zM120 286h62v52h-62z" />
      </g>
      <path d="M262 20c30-8 60 2 98 22v80c-40 6-74-4-92-26-16-22-22-64-6-76z" fill="#cfe6bf" />
      <path d="M-10 366c54-10 92 6 120 34 18 20 6 46-22 52-34 8-66 2-98-6z" fill="#cfe6bf" />
      <path d="M360 214c-44 34-70 74-84 130-16 66-60 96-128 112-60 14-110 30-160 66v80h372z" fill="#a9cdea" />
      <path d="M360 330c-30 30-34 70-62 104-34 42-84 60-136 84-30 14-50 40-60 84h258z" fill="#eef0e2" />
      <g fill="none" stroke="#fff" strokeLinecap="round">
        <g strokeWidth="5">
          <path d="M-10 36l280 26M-10 112l290 20M-10 198l280 14M-10 278l262 0M24 -10l14 380M104 -10l8 400M192 -10l6 350M270 100l-10 160M-10 430l80-40M200 560l80-120M260 590l60-160" />
        </g>
      </g>
      <g fill="none" strokeLinecap="round">
        <path d="M62 -10c6 120 20 250 70 380" stroke="#f2c66b" strokeWidth="11" />
        <path d="M62 -10c6 120 20 250 70 380" stroke="#fde3a2" strokeWidth="8" />
        <path d="M-10 156c110-6 200 6 300 34" stroke="#f2c66b" strokeWidth="11" />
        <path d="M-10 156c110-6 200 6 300 34" stroke="#fde3a2" strokeWidth="8" />
        <path d="M232 60c-6 120 10 210 46 330 14 50 30 110 34 210" stroke="#f2c66b" strokeWidth="9" />
        <path d="M232 60c-6 120 10 210 46 330 14 50 30 110 34 210" stroke="#fde3a2" strokeWidth="6" />
      </g>
      <g fill="#5d6470" fontWeight="700" textAnchor="middle" style={{ paintOrder: 'stroke' }} stroke="#fff" strokeWidth="3" strokeLinejoin="round">
        <text x="172" y="190" fontSize="21">Novi Sad</text>
        <text x="66" y="250" fontSize="12">Grbavica</text>
        <text x="156" y="330" fontSize="12">Liman</text>
        <text x="286" y="520" fontSize="12">Petrovaradin</text>
      </g>
    </svg>
  );
}

function Screen({ name, aud }) {
  const L = useT();
  const M = 'Marko Petrović';
  const days = L('Pon Uto Sre Čet Pet Sub Ned', 'Mon Tue Wed Thu Fri Sat Sun').split(' ');

  switch (name) {
    /* ---------- vežbači ---------- */
    case 'map': // Mapa → „Teretane oko mene” → panel sa najbližim teretanama
      return (
        <Frame aud={aud} tab="map">
          <div className="gp-mapcard">
            <CityMap />
            {[[27, 20], [70, 27], [45, 33], [20, 41]].map(([x, y]) => (
              <span key={x} className="gp-pin" style={{ left: `${x}%`, top: `${y}%` }} />
            ))}
            <span className="gp-user" />
            <span className="gp-list-open">
              <FiList /> {L('Teretane', 'Gyms')} <em>4</em>
            </span>
            <span className="gp-locate">
              {L('◎ Teretane oko mene', '◎ Gyms near me')}
              <Tap />
            </span>
            <div className="gp-sheet">
              <span className="gp-handle" />
              <span className="gp-sheet-x"><FiChevronDown /></span>
              <b className="gp-h1">{L('Teretane', 'Gyms')}</b>
              {[
                ['Teretana Centar', 'Jevrejska 12', '0.6', 3],
                ['Liman Fit', 'Fruškogorska 5', '1.4', 2],
                ['Grbavica Gym', 'Gogoljeva 14', '1.9', 4],
              ].map(([n, a, km, c]) => (
                <div key={n} className="gp-gymrow">
                  <span className="gp-thumb"><LogoMark size={26} /></span>
                  <span className="gp-txt">
                    <b>{n}</b>
                    <small>{a} · {km} km</small>
                  </span>
                  <span className="gp-pill">{c} {L('trenera', 'trainers')}</span>
                </div>
              ))}
            </div>
          </div>
          <b className="gp-below">{L('Teretane', 'Gyms')}</b>
        </Frame>
      );

    case 'trainer': // Treneri → dodir na trenera → profil
      return (
        <>
          <Frame aud={aud} tab="trainers" back>
            <div className="gp-scroll">
              <span className="gp-link">← {L('Treneri', 'Trainers')}</span>
              <div className="gp-card gp-profile">
                <span className="gp-av xl">MP</span>
                <div className="gp-profile-r">
                  <b className="gp-h1">{M}</b>
                  <span className="gp-btn big"><FiMessageCircle /> {L('Pošalji poruku', 'Send a message')}</span>
                  <span className="gp-socials">
                    <i><FaWhatsapp /></i><i><FaInstagram /></i><i><FaPhoneAlt /></i>
                  </span>
                  <span className="gp-btn"><FiUserPlus /> {L('Dodaj trenera', 'Add trainer')}</span>
                </div>
                <p>{L('Treniram ljude 5 godina 💪 Snaga · ishrana · rutina.', 'Training people for 5 years 💪 Strength · nutrition · routine.')}<br />{L('Prvi trening je besplatan.', 'The first session is free.')}</p>
              </div>
              <BookCard days={days} />
            </div>
          </Frame>
          <div className="gp-first">
            <Frame aud={aud} tab="trainers">
              <div className="gp-scroll">
                <b className="gp-title">{L('Personalni treneri', 'Personal trainers')}</b>
                <p className="gp-lead">{L('Izaberi trenera i zakaži termin za ovu nedelju.', 'Pick a trainer and book a session for this week.')}</p>
                <span className="gp-search"><FiSearch /> {L('Ime trenera ili teretana…', 'Trainer name or gym…')}</span>
                {[['MP', M, L('Slobodno: pon, 14. 12. u 18:00', 'Available: Mon, 14 Dec at 18:00')], ['JS', 'Jelena Savić', L('Slobodno: uto, 15. 12. u 09:00', 'Available: Tue, 15 Dec at 09:00')]].map(([i, n, f], x) => (
                  <div key={i} className="gp-card gp-tile">
                    <span className="gp-av xl">{i}</span>
                    <b>{n}</b>
                    <span>Teretana Centar</span>
                    <small>{f}</small>
                    {x === 0 && <Tap />}
                  </div>
                ))}
              </div>
            </Frame>
          </div>
        </>
      );

    case 'book': // slobodan termin → potvrda → Zakaži
      return (
        <Frame
          aud={aud}
          tab="trainers"
          back
          overlay={
            <div className="gp-modal-bg">
              <div className="gp-modal">
                <b className="gp-h2">{L('Potvrdi rezervaciju', 'Confirm booking')}</b>
                <p><b>{M}</b><br />{L('ponedeljak, 14. decembar, 18:00 – 19:00', 'Monday, 14 December, 18:00 – 19:00')}</p>
                <b className="gp-label">{L('Gde želiš trening?', 'Where do you want to train?')}</b>
                <span className="gp-choice on"><i /><span><b>Teretana Centar</b><small>{L('potvrđeno odmah', 'confirmed instantly')}</small></span></span>
                <span className="gp-choice"><i /><span><b>Liman Fit</b><small>{L('trener potvrđuje', 'trainer confirms')}</small></span></span>
                <div className="gp-actions">
                  <span className="gp-btn big">{L('Zakaži', 'Book')}<Tap at="t2" /></span>
                  <span className="gp-btn big ghost">{L('Odustani', 'Cancel')}</span>
                </div>
              </div>
            </div>
          }
        >
          <div className="gp-scroll">
            <BookCard days={days} tap />
            <div className="gp-card">
              <b className="gp-h2">{L('Gde trenira', 'Where they train')}</b>
              {[['Teretana Centar', 'Jevrejska 12'], ['Liman Fit', 'Fruškogorska 5']].map(([n, a]) => (
                <div key={n} className="gp-gymrow box">
                  <span className="gp-thumb"><LogoMark size={26} /></span>
                  <span className="gp-txt"><b>{n}</b><small>{a}</small></span>
                  <FiChevronRight />
                </div>
              ))}
            </div>
          </div>
        </Frame>
      );

    case 'mine': // Termini u donjoj traci
      return (
        <Frame aud={aud} tab="mine" tapTab>
          <div className="gp-scroll">
            <div className="gp-week">
              <b className="gp-week-h"><FiCalendar /> {L('Moji termini', 'My sessions')}</b>
              <WeekNav className="wide" />
              <span className="gp-count">{L('2 treninga', '2 sessions')}</span>
              {days.map((d, i) => {
                const t = { 0: ['18:00–19:00', 'Teretana Centar'], 3: ['17:00–18:00', 'Liman Fit'] }[i];
                return (
                  <div key={d} className={`gp-day${t ? ' has' : ''}`}>
                    <span className="gp-day-l">
                      <small>{d}</small>
                      <b>{14 + i}</b>
                      {i === 0 && <em>{L('danas', 'today')}</em>}
                    </span>
                    {t ? (
                      <span className={`gp-session${i === 3 ? ' wait' : ''}`}>
                        <b>{t[0]}</b>
                        <strong>{M}</strong>
                        <small>{t[1]}</small>
                        {i === 3 && <em>{L('čeka potvrdu', 'awaiting confirmation')}</em>}
                      </span>
                    ) : (
                      <span className="gp-free">{L('slobodan dan', 'free day')}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </Frame>
      );

    case 'chat':
      return (
        <Chat
          aud={aud}
          who={M}
          initials="MP"
          sub={L('Profil trenera i termini →', 'Trainer profile and slots →')}
          msgs={[
            [1, L('Ćao Marko! Jel mogu da dođem u 18h?', 'Hi Marko! Can I come at 18:00?'), '09:36'],
            [0, L('Naravno, termin je slobodan. Zakaži u aplikaciji 👍', 'Sure, the slot is free. Book it in the app 👍'), '09:38'],
            [1, L('Zakazala sam, vidimo se!', 'Booked, see you!'), '09:40'],
          ]}
        />
      );

    /* ---------- treneri ---------- */
    case 't-profile': // kartica Profil: teretane, pa slika i bio
      return (
        <Frame aud={aud} tab="schedule" back>
          <div className="gp-scroll gp-go" style={{ '--go': '-396px' }}>
            <PanelHead on={3} />
            <div className="gp-card">
              <b className="gp-h2">{L('Teretane u kojima radim', 'Gyms where I work')}</b>
              <p className="gp-small">{L('Klijenti te pronalaze preko ovih teretana na mapi. Zvezdicom označi primarnu: tamo ti se prave automatski termini.', 'Clients find you through these gyms on the map. Star your primary one: that is where automatic slots are created.')}</p>
              {[['Teretana Centar', 'Jevrejska 12', 1], ['Liman Fit', 'Fruškogorska 5', 0]].map(([n, a, st]) => (
                <div key={n} className="gp-gymrow box sel">
                  <span className={`gp-star${st ? ' on' : ''}`}>{st ? <FaStar /> : <FaRegStar />}</span>
                  <span className="gp-txt"><b>{n}</b><small>{a}</small></span>
                  <FiX />
                </div>
              ))}
              <span className="gp-input">{L('Pronađi teretanu: upiši naziv ili ulicu…', 'Find a gym: type its name or street…')}</span>
            </div>
            <div className="gp-card">
              <b className="gp-h2">{L('Javni profil', 'Public profile')}</b>
              <div className="gp-photo">
                <span className="gp-av lg">MP</span>
                <span className="gp-btn ghost">{L('Promeni profilnu sliku', 'Change profile photo')}<Tap at="t2" /></span>
              </div>
              <b className="gp-label">{L('Ime i prezime', 'Full name')}</b>
              <span className="gp-input val">{M}</span>
              <b className="gp-label">Bio</b>
              <span className="gp-input val area">{L('Treniram ljude 5 godina 💪 Snaga · ishrana · rutina. Prvi trening je besplatan.', 'Training people for 5 years 💪 Strength · nutrition · routine. The first session is free.')}</span>
              <small className="gp-small">{L('ovde napiši iskustvo, čime se baviš i cene', 'write your experience, what you do and your prices here')}</small>
              <span className="gp-btn big">{L('Sačuvaj profil', 'Save profile')}</span>
            </div>
          </div>
        </Frame>
      );

    case 't-schedule': // Raspored: blokiranje termina
      return (
        <Frame aud={aud} tab="schedule">
          <div className="gp-scroll gp-go" style={{ '--go': '-346px' }}>
            <PanelHead on={0} />
            <div className="gp-banner">
              <b className="gp-h2">{L('Raspored', 'Schedule')}</b>
              <WeekNav className="right" />
              <p>{L('Automatski termini: aplikacija sama pravi sve termine svaki dan od 07 do 22h, mesec dana unapred. Blokiraj termine ili cele dane kad ne radiš.', 'Automatic slots: the app creates every slot each day from 07:00 to 22:00, a month ahead. Block slots or whole days when you don’t work.')}</p>
            </div>
            <div className="gp-stats">
              <span><b>1</b>{L('zakazano', 'booked')}</span>
              <span><b>9</b>{L('slobodno', 'free')}</span>
            </div>
            <DayCard label={L('Ponedeljak, 14. decembar', 'Monday, 14 December')} today>
              <SlotRow t="10:00" e="11:00" />
              <SlotRow t="12:00" e="13:00" tap />
              <SlotRow t="18:00" e="19:00" who="Ana Jović" />
            </DayCard>
            <DayCard label={L('Utorak, 15. decembar', 'Tuesday, 15 December')}>
              <SlotRow t="08:00" e="09:00" />
              <SlotRow t="09:00" e="10:00" />
            </DayCard>
          </div>
        </Frame>
      );

    case 't-notify': // zvonce → lista obaveštenja
      return (
        <Frame
          aud={aud}
          tab="schedule"
          bell="2"
          bellOn
          tapBell
          overlay={
            <div className="gp-pop">
              <div className="gp-pop-h"><b>{L('Obaveštenja', 'Notifications')}</b><u>{L('Raspored →', 'Schedule →')}</u></div>
              {[
                [L('Novi trening: Ana Jović', 'New session: Ana Jović'), L('Pon, 14. 12. u 18:00', 'Mon, 14 Dec at 18:00'), 1],
                [L('1 vežbač želi da te doda', '1 client wants to add you'), L('Prihvati ili odbij u kartici Vežbači', 'Accept or decline in the Clients tab'), 1],
                [L('Novi trening: Mila Kos', 'New session: Mila Kos'), L('Čet, 17. 12. u 17:00', 'Thu, 17 Dec at 17:00'), 0],
                [L('Otkazao trening: Nikola Ilić', 'Cancelled the session: Nikola Ilić'), L('Pet, 18. 12. u 09:00', 'Fri, 18 Dec at 09:00'), 2],
                [L('Novi trening: Ana Jović', 'New session: Ana Jović'), L('Sub, 19. 12. u 10:00', 'Sat, 19 Dec at 10:00'), 0],
              ].map(([t, s, k]) => (
                <div key={t + s} className={`gp-note${k === 1 ? ' new' : ''}${k === 2 ? ' bad' : ''}`}>
                  <i /><span><b>{t}</b><small>{s}</small></span>
                </div>
              ))}
              <div className="gp-pop-f"><FiCheck /> {L('Push obaveštenja uključena na ovom uređaju', 'Push notifications on for this device')}</div>
            </div>
          }
        >
          <div className="gp-scroll">
            <PanelHead on={0} />
            <div className="gp-banner"><b className="gp-h2">{L('Raspored', 'Schedule')}</b><WeekNav className="right" /></div>
            <div className="gp-stats">
              <span><b>4</b>{L('zakazano', 'booked')}</span>
              <span><b>9</b>{L('slobodno', 'free')}</span>
            </div>
            <DayCard label={L('Ponedeljak, 14. decembar', 'Monday, 14 December')} today>
              <SlotRow t="10:00" e="11:00" />
              <SlotRow t="12:00" e="13:00" />
              <SlotRow t="18:00" e="19:00" who="Ana Jović" />
            </DayCard>
          </div>
        </Frame>
      );

    case 't-clients': // Vežbači: zahtev, pa plaćanje
      return (
        <Frame aud={aud} tab="clients">
          <div className="gp-scroll gp-go" style={{ '--go': '-330px' }}>
            <PanelHead on={2} badge />
            <div className="gp-card">
              <b className="gp-h2">{L('Zahtevi', 'Requests')} <em className="gp-pill">1</em></b>
              <div className="gp-person">
                <span className="gp-av sm">J</span>
                <span className="gp-txt"><b>Jovan Simić</b><small>{L('želi da te doda', 'wants to add you')}</small></span>
                <span className="gp-btn">{L('Prihvati', 'Accept')}</span>
                <span className="gp-btn no">{L('Odbij', 'Decline')}</span>
              </div>
            </div>
            <div className="gp-card">
              <b className="gp-h2">{L('Moji vežbači', 'My clients')} · 2</b>
              {[['A', 'Ana Jović', L('3 treninga', '3 sessions')], ['M', 'Mila Kos', L('2 treninga', '2 sessions')]].map(([i, n, s]) => (
                <div key={n} className="gp-person line">
                  <span className="gp-av sm">{i}</span>
                  <span className="gp-txt"><b>{n}</b><small>{s}</small></span>
                  <FiChevronDown />
                </div>
              ))}
            </div>
            <div className="gp-card">
              <b className="gp-h2">{L('Prethodni treninzi', 'Past sessions')} · 4</b>
              <small className="gp-month">{L('decembar 2026.', 'December 2026')}</small>
              {[
                ['A', 'Ana Jović', L('Sub, 12. 12.', 'Sat, 12 Dec'), '18:00–19:00', 'pick'],
                ['M', 'Mila Kos', L('Čet, 10. 12.', 'Thu, 10 Dec'), '17:00–18:00', 'paid'],
                ['N', 'Nikola Ilić', L('Uto, 8. 12.', 'Tue, 8 Dec'), '07:30–08:30', 'owes'],
                ['A', 'Ana Jović', L('Pon, 7. 12.', 'Mon, 7 Dec'), '18:00–19:00', 'paid'],
              ].map(([i, n, d, t, st]) => (
                <div key={n + d} className={`gp-pay${st === 'pick' ? ' sel' : ''}`}>
                  <span className="gp-pay-d"><b>{d}</b><small>{t}</small></span>
                  <span className="gp-av sm">{i}</span>
                  <span className="gp-txt"><b>{n}</b><small>Teretana Centar</small></span>
                  <span className={`gp-paid ${st}`}>{st === 'owes' ? <FiAlertCircle /> : <FiCheck />}</span>
                  {st === 'pick' && (
                    <span className="gp-opts">
                      <i className="ok"><FiCheck /> {L('Plaćeno', 'Paid')}<Tap at="t2" /></i>
                      <i className="bad"><FiAlertCircle /> {L('Duguje', 'Owes')}</i>
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Frame>
      );

    case 't-chat':
      return (
        <Chat
          aud={aud}
          who="Ana Jović"
          initials="AJ"
          sub={L('Vežbač', 'Client')}
          msgs={[
            [0, L('Ćao Marko! Jel mogu da dođem u 18h?', 'Hi Marko! Can I come at 18:00?'), '09:36'],
            [1, L('Naravno, termin je slobodan. Zakaži u aplikaciji 👍', 'Sure, the slot is free. Book it in the app 👍'), '09:38'],
            [0, L('Zakazala sam, vidimo se!', 'Booked, see you!'), '09:40'],
            [1, L('Vidimo se, ponesi peškir 💪', 'See you, bring a towel 💪'), '09:41'],
          ]}
        />
      );
    default:
      return null;
  }
}

function BookCard({ days, tap }) {
  const L = useT();
  return (
    <div className="gp-card gp-book">
      <b className="gp-h2">{L('Zakaži termin', 'Book a session')}</b>
      <WeekNav />
      <div className="gp-chips">
        <span className="on">{L('Sve teretane', 'All gyms')}</span>
        <span>Liman Fit</span>
      </div>
      <div className="gp-days">
        {days.map((d, i) => (
          <span key={d} className={i === 0 ? 'on' : ''}>
            <small>{d}</small>
            <b>{14 + i}</b>
            <em>{[3, 1, 3, 1, 1, '–', 1][i]}</em>
          </span>
        ))}
      </div>
      <b className="gp-daytitle">{L('Ponedeljak, 14. decembar', 'Monday, 14 December')}</b>
      <div className="gp-slots">
        {['10:00', '12:00', '18:00'].map((t, i) => (
          <span key={t}>
            <b>{t}</b>
            <small>{i === 1 ? 'Liman Fit' : 'Teretana Ce…'}</small>
            {tap && i === 2 && <Tap />}
          </span>
        ))}
      </div>
      <small className="gp-small">{L('Plaćanje je na licu mesta, po dogovoru sa trenerom.', 'Payment is on site, as agreed with the trainer.')}</small>
    </div>
  );
}

function PanelHead({ on, badge }) {
  const L = useT();
  return (
    <>
      <b className="gp-h1">Marko Petrović</b>
      <p className="gp-small">{L('Profil je javan', 'Profile is public')} · <u>{L('Pogledaj kako ga drugi vide →', 'See how others see it →')}</u></p>
      <div className={`gp-tabs at-${on}`}>
        {[L('Raspored', 'Schedule'), L('Pravljenje termina', 'Slot setup'), L('Vežbači', 'Clients'), L('Profil', 'Profile')].map((t, i) => (
          <span key={t} className={i === on ? 'on' : ''}>
            {t}
            {badge && i === 2 && <em>1</em>}
          </span>
        ))}
      </div>
    </>
  );
}

function DayCard({ label, today, children }) {
  const L = useT();
  return (
    <div className={`gp-card gp-daycard${today ? ' today' : ''}`}>
      <b>{label}{today && <em className="gp-pill">{L('danas', 'today')}</em>}</b>
      <span className="gp-btn ghost">{L('Ne radim ovaj dan', 'Not working this day')}</span>
      {children}
    </div>
  );
}

function SlotRow({ t, e, who, tap }) {
  const L = useT();
  return (
    <div className={`gp-slotrow${who ? ' booked' : ''}${tap ? ' tapped' : ''}`}>
      <span className="gp-slot-t"><b>{t}</b><small>–{e}</small></span>
      {who ? (
        <>
          <span className="gp-av sm">{who[0]}</span>
          <span className="gp-txt"><b>{who}</b><small><u>WhatsApp</u> · <u>Viber</u></small><small>Teretana Centar</small></span>
          <span className="gp-btn cancel">{L('Otkaži', 'Cancel')}</span>
        </>
      ) : (
        <>
          <span className="gp-txt">
            {tap ? (
              <span className="gp-swap">
                <b className="after">{L('Blokiran', 'Blocked')}</b>
                <b className="before free">{L('Slobodan', 'Free')}</b>
              </span>
            ) : (
              <b className="free">{L('Slobodan', 'Free')}</b>
            )}
            <small>Teretana Centar</small>
          </span>
          {tap ? (
            <span className="gp-btn ghost">
              <span className="gp-swap">
                <span className="after">{L('Otvori', 'Open')}</span>
                <span className="before">{L('Blokiraj', 'Block')}</span>
              </span>
              <Tap at="t2" />
            </span>
          ) : (
            <span className="gp-btn ghost">{L('Blokiraj', 'Block')}</span>
          )}
        </>
      )}
    </div>
  );
}

function Chat({ aud, who, initials, sub, msgs }) {
  const L = useT();
  return (
    <Frame aud={aud} tab="chat" tapTab unread={0}>
      <div className="gp-chat">
        <div className="gp-chat-h">
          <FiChevronLeft className="gp-chat-back" />
          <span className="gp-av sm">{initials}</span>
          <span className="gp-txt"><b>{who}</b><small className={aud === 'client' ? 'acc' : ''}>{sub}</small></span>
          <FiSearch />
        </div>
        <div className="gp-msgs">
          <p className="gp-lock"><FiLock /> {L('Poruke su zaključane. Čitate ih samo vas dvoje, ne i FitMapa.', 'Messages are locked. Only the two of you can read them, not FitMapa.')}</p>
          <span className="gp-chatday">{L('Danas', 'Today')}</span>
          {msgs.map(([mine, text, time], i) => (
            <span key={time} className={`gp-msg${mine ? ' mine' : ''}`} style={{ '--i': i }}>
              {text}
              <small>{time}</small>
            </span>
          ))}
          {msgs[msgs.length - 1][0] ? <small className="gp-seen">{L('Pročitano', 'Read')}</small> : null}
        </div>
        <div className="gp-compose">
          <FiImage />
          <span>{L('Poruka…', 'Message…')}</span>
          <i><FiSend /></i>
        </div>
      </div>
    </Frame>
  );
}
