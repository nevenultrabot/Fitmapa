'use client';

import { useEffect, useMemo, useState } from 'react';
import { FiSearch } from 'react-icons/fi';
import TrainerCard from '@/components/TrainerCard';
import { loadTrainers } from '@/lib/data';
import { fold } from '@/lib/format';
import { useT } from '@/lib/i18n';

export default function TrainersPage() {
  const L = useT();
  const [trainers, setTrainers] = useState(null);
  const [query, setQuery] = useState('');
  const [onlyFree, setOnlyFree] = useState(false);

  useEffect(() => {
    loadTrainers().then(setTrainers);
  }, []);

  const list = useMemo(() => {
    const q = fold(query.trim());
    return (trainers || []).filter((t) => {
      const text = fold(`${t.name} ${t.gyms.map((g) => g.name).join(' ')}`);
      return (!q || text.includes(q)) && (!onlyFree || t.nextSlot);
    });
  }, [trainers, query, onlyFree]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>{L('Personalni treneri', 'Personal trainers')}</h1>
        <p className="muted">{L('Vidi ko je slobodan i zakaži.', 'See who is free and book.')}</p>
      </div>

      <label className="search-box">
        <FiSearch aria-hidden="true" />
        <input placeholder={L('Ime trenera ili teretana…', 'Trainer name or gym…')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      <div className="chips filter-chips">
        <button aria-pressed={onlyFree} className={onlyFree ? 'chip chip-btn active' : 'chip chip-btn'} onClick={() => setOnlyFree((v) => !v)}>
          {L('Samo slobodni', 'Free only')}
        </button>
      </div>

      {trainers === null ? (
        <p className="muted">{L('Učitavam…', 'Loading…')}</p>
      ) : list.length === 0 ? (
        <div className="empty-note-box">
          <p>{L('Nema trenera za ovu pretragu.', 'No trainers match this search.')}</p>
          <button type="button" className="btn btn-small" onClick={() => { setQuery(''); setOnlyFree(false); }}>
            {L('Prikaži sve trenere', 'Show all trainers')}
          </button>
        </div>
      ) : (
        <div className="trainer-grid">
          {list.map((t) => (
            <TrainerCard key={t.id} t={t} variant="tile" />
          ))}
        </div>
      )}
    </div>
  );
}
