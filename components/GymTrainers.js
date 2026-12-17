'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Avatar from './Avatar';
import { loadTrainers } from '@/lib/data';
import { useT } from '@/lib/i18n';

// Blok "Treneri" na stranici teretane: slika i ime (detalji su na profilu trenera)
export default function GymTrainers({ gymId }) {
  const [trainers, setTrainers] = useState(null);
  const L = useT();

  useEffect(() => {
    let active = true;
    (async () => {
      const list = await loadTrainers({ gymId });
      if (active) setTrainers(list);
    })();
    return () => {
      active = false;
    };
  }, [gymId]);

  if (trainers === null) return <p className="muted">{L('Učitavam…', 'Loading…')}</p>;
  if (trainers.length === 0) return <p className="muted">{L('U ovoj teretani još nema registrovanih trenera.', 'No trainers are registered at this gym yet.')}</p>;

  return (
    <ul className="tsc-list">
      {trainers.map((t) => (
        <li key={t.id}>
          <Link href={`/trener/${t.id}`} className="tsc">
            <Avatar url={t.avatar_url} name={t.name} size="xl" />
            <div className="tsc-body">
              <h3 className="tsc-name">{t.name}</h3>
            </div>
            <span className="tsc-cta">
              {L('Profil i termini', 'Profile & times')} <span aria-hidden="true">›</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
