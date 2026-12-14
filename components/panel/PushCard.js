'use client';

import { useEffect, useState } from 'react';
import { FiBell, FiBellOff, FiShare } from 'react-icons/fi';
import { pushState, enablePush, accountHasPush, PUSH_EVENT } from '@/lib/push';
import { useT } from '@/lib/i18n';

// Kartica u Panelu: trener uključi obaveštenja na telefonu/računaru za nove treninge i zahteve.
export default function PushCard() {
  const L = useT();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const check = async () => {
      const st = await pushState().catch(() => 'unsupported');
      // uključeno na nekom drugom uređaju (npr. telefonu) → kartica ne treba; na ovom se uključuje preko zvona
      if (st !== 'on' && (await accountHasPush().catch(() => false))) return setState('elsewhere');
      setState(st);
    };
    check();
    window.addEventListener(PUSH_EVENT, check);
    return () => window.removeEventListener(PUSH_EVENT, check);
  }, []);

  async function turnOn() {
    setBusy(true);
    setError('');
    try {
      await enablePush();
      setState('on');
    } catch (e) {
      if (e.message === 'denied') setState('denied');
      else if (e.message !== 'dismissed')
        setError(
          /permission|NotAllowed/i.test(`${e.name} ${e.message}`)
            ? L('Pregledač nije dozvolio obaveštenja. Proveri dozvole za ovaj sajt (ikonica pored adrese) i pokušaj ponovo.', 'The browser did not allow notifications. Check this site’s permissions (icon next to the address) and try again.')
            : L('Uključivanje nije uspelo. Proveri internet i pokušaj ponovo.', 'Could not turn on. Check your connection and try again.')
        );
    }
    setBusy(false);
  }

  // kad su obaveštenja uključena (na ovom ili drugom uređaju), kartica nestaje —
  // status, uključivanje na ovom uređaju i isključivanje su na zvonu gore desno, skroz dole
  if (!state || state === 'unsupported' || state === 'on' || state === 'elsewhere') return null;

  return (
    <div className="push-card">
      <span className="push-card-icon">
        <FiBell aria-hidden="true" />
      </span>
      <div className="push-card-text">
        <strong>{L('Uključi obaveštenja na telefonu', 'Turn on notifications on your phone')}</strong>
        {state === 'ios-install' ? (
          <span className="small">
            {L('Na iPhone-u obaveštenja rade kad FitMapu dodaš na početni ekran: u Safariju dodirni', 'On iPhone, notifications work once you add FitMapa to your Home Screen: in Safari tap')}{' '}
            <FiShare aria-label={L('Podeli', 'Share')} /> <b>{L('Podeli', 'Share')}</b> → <b>{L('Dodaj na početni ekran', 'Add to Home Screen')}</b>,{' '}
            {L('otvori FitMapu sa ikonice i uključi ih ovde.', 'open FitMapa from the icon and turn them on here.')}
          </span>
        ) : state === 'denied' ? (
          <span className="small">
            <FiBellOff aria-hidden="true" />{' '}
            {L(
              'Obaveštenja su blokirana u pregledaču. Dozvoli ih u podešavanjima sajta (ikonica pored adrese), pa osveži stranicu.',
              'Notifications are blocked in the browser. Allow them in the site settings (icon next to the address), then refresh the page.'
            )}
          </span>
        ) : (
          <span className="small muted">{L('Da odmah saznaš kad neko zakaže trening ili pošalje zahtev za drugu teretanu.', 'So you know right away when someone books a session or requests another gym.')}</span>
        )}
        {error && <span className="small push-card-error">{error}</span>}
      </div>
      {state === 'off' && (
        <button className="btn btn-primary btn-small" onClick={turnOn} disabled={busy}>
          {busy ? L('Uključujem…', 'Turning on…') : L('Uključi', 'Turn on')}
        </button>
      )}
    </div>
  );
}
