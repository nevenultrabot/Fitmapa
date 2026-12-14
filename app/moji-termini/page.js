'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/lib/i18n';

// „Moji termini” su sada „Moj raspored” na početnoj (nedelja po nedelja, otkazivanje klikom na trening).
// Stara adresa ostaje zbog starih linkova i push obaveštenja — samo preusmeri.
export default function MyBookingsRedirect() {
  const L = useT();
  const router = useRouter();
  useEffect(() => {
    router.replace('/?pogled=raspored');
  }, [router]);
  return (
    <div className="page">
      <p className="muted">{L('Otvaram tvoj raspored…', 'Opening your schedule…')}</p>
    </div>
  );
}
