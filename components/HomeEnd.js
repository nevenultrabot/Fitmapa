'use client';

import Link from 'next/link';
import { FiArrowRight } from 'react-icons/fi';
import { useT } from '@/lib/i18n';

// Kraj početne za goste: poslednji poziv na akciju, posle mape
export default function HomeEnd() {
  const L = useT();
  return (
    <section className="hend" aria-labelledby="hend-title">
      <h2 id="hend-title">
        {L('Termin te čeka.', 'Your slot is waiting.')} <span className="onb-accent">{L('Treba ti samo nalog.', 'All you need is an account.')}</span>
      </h2>
      <div className="hend-btns">
        <Link href="/prijava?registracija=1" className="hend-main">
          {L('Registruj se besplatno', 'Sign up for free')} <FiArrowRight aria-hidden="true" />
        </Link>
        <Link href="/prijava?registracija=1&uloga=trener" className="hend-alt">
          {L('Ja sam trener', 'I’m a trainer')}
        </Link>
      </div>
    </section>
  );
}
