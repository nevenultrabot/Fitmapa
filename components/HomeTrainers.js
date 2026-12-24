'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FiArrowRight, FiClock, FiMapPin } from 'react-icons/fi';
import Avatar from './Avatar';
import { loadTrainers } from '@/lib/data';
import { formatDayShort, formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

/*
  Početna za goste, odmah posle uvoda: pravi treneri sa prvim slobodnim terminom (iz baze, ništa izmišljeno).
  Prvo oni koji imaju slobodan termin. Ako ih još nema, ostaje poziv trenerima da se prijave.
*/
const SHOWN = 3;

export default function HomeTrainers() {
  const L = useT();
  const [list, setList] = useState(null);

  useEffect(() => {
    let alive = true;
    loadTrainers()
      .then((t) => alive && setList(t))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, []);

  const free = (list || []).filter((t) => t.nextSlot).sort((a, b) => new Date(a.nextSlot) - new Date(b.nextSlot));
  const shown = (free.length ? free : list || []).slice(0, SHOWN);

  return (
    <section className="htr" aria-labelledby="htr-title">
      <span className="stack-shade" aria-hidden="true" />
      <div className="htr-in">
        <header className="htr-head">
          <h2 id="htr-title">
            {L('Izaberi trenera.', 'Pick a trainer.')} <span className="onb-accent">{L('Uzmi termin.', 'Take a slot.')}</span>
          </h2>
          {(list === null || free.length > 0) && <p>{L('Ovo su njihovi prvi slobodni termini.', 'These are their next free slots.')}</p>}
        </header>

        {list !== null && shown.length === 0 ? (
          <div className="htr-empty">
            <p>{L('Prvi treneri upravo otvaraju svoje termine.', 'The first trainers are opening their slots right now.')}</p>
            <Link href="/prijava?registracija=1&uloga=trener" className="htr-all">
              {L('Ti si trener? Otvori svoj raspored', 'Are you a trainer? Open your schedule')} <FiArrowRight aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            <ul className="htr-list">
              {list === null
                ? Array.from({ length: SHOWN }).map((_, i) => <li key={i} className="htr-card htr-skeleton" aria-hidden="true" />)
                : shown.map((t) => (
                    <li key={t.id}>
                      <Link href={`/trener/${t.id}`} className="htr-card">
                        <Avatar url={t.avatar_url} name={t.name} size="lg" />
                        <span className="htr-txt">
                          <strong>{t.name}</strong>
                          {t.gyms.length > 0 && (
                            <span className="htr-line">
                              <FiMapPin aria-hidden="true" /> {t.gyms[0].name}
                              {t.gyms.length > 1 ? ` +${t.gyms.length - 1}` : ''}
                            </span>
                          )}
                          <span className={`htr-line${t.nextSlot ? ' free' : ''}`}>
                            <FiClock aria-hidden="true" />{' '}
                            {t.nextSlot
                              ? L(`${formatDayShort(t.nextSlot)} u ${formatTime(t.nextSlot)}`, `${formatDayShort(t.nextSlot)} at ${formatTime(t.nextSlot)}`)
                              : L('Trenutno popunjen', 'Fully booked for now')}
                          </span>
                        </span>
                        <span className="htr-go">{t.nextSlot ? L('Zakaži', 'Book') : L('Profil', 'Profile')}</span>
                      </Link>
                    </li>
                  ))}
            </ul>
            <Link href="/treneri" className="htr-all">
              {L('Svi treneri', 'All trainers')} <FiArrowRight aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
