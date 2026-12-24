'use client';

import Link from 'next/link';
import { FiCalendar, FiPlusCircle, FiUserPlus } from 'react-icons/fi';
import { useT } from '@/lib/i18n';

/*
  Jedno dugme ispod ploče u uvodu / ispod teksta koraka u uputstvu (za sada samo na telefonu):
  - neprijavljen → „Registruj se” (na strani za trenere: registracija trenera)
  - prijavljen vežbač → „Zakaži termin” (mapa)
  - prijavljen trener → „Napravi raspored” (panel → Dodaj termine)
  Boja dolazi od roditelja preko --cta (uvod: --accent, uputstvo: --p).
*/
export default function AudCta({ aud = 'client', role = null, onFind, login = false, className = '' }) {
  const L = useT();
  let btn;
  if (role === 'trainer') {
    btn = (
      <Link href="/panel?tab=add" className="aud-cta-main">
        <FiPlusCircle aria-hidden="true" /> {L('Napravi raspored', 'Set your schedule')}
      </Link>
    );
  } else if (role === 'client') {
    btn = onFind ? (
      <button type="button" className="aud-cta-main" onClick={onFind}>
        <FiCalendar aria-hidden="true" /> {L('Zakaži termin', 'Book a session')}
      </button>
    ) : (
      <Link href="/mapa" className="aud-cta-main">
        <FiCalendar aria-hidden="true" /> {L('Zakaži termin', 'Book a session')}
      </Link>
    );
  } else {
    btn = (
      <Link href={aud === 'trainer' ? '/prijava?registracija=1&uloga=trener' : '/prijava?registracija=1'} className="aud-cta-main">
        <FiUserPlus aria-hidden="true" /> {L('Registruj se besplatno', 'Sign up for free')}
      </Link>
    );
  }
  return (
    <div className={`aud-cta ${className}`}>
      {btn}
      {/* gost u uvodu: prvo može da razgleda, bez naloga */}
      {login && !role && aud === 'client' && (
        <Link href="/treneri" className="aud-cta-alt">
          {L('Pogledaj ko je slobodan', 'See who is free')}
        </Link>
      )}
      {login && !role && (
        <span className="aud-cta-login">
          {L('Već imaš nalog?', 'Already have an account?')} <Link href="/prijava">{L('Prijavi se', 'Sign in')}</Link>
        </span>
      )}
    </div>
  );
}
