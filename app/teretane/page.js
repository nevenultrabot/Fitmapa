'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FiClock, FiCreditCard, FiMapPin, FiPlus, FiSearch } from 'react-icons/fi';
import GymCover from '@/components/GymCover';
import GymForm from '@/components/GymForm';
import { useSession } from '@/lib/useSession';
import { getSupabase } from '@/lib/supabase';
import { withGymFields } from '@/lib/data';
import { useT } from '@/lib/i18n';

export default function GymsPage() {
  const L = useT();
  const [gyms, setGyms] = useState(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [reload, setReload] = useState(0);
  const { user, profile } = useSession();
  const isAdmin = Boolean(profile?.is_admin);

  useEffect(() => {
    withGymFields((f) => getSupabase().from('gyms').select(`${f}, trainer_gyms(trainers(id))`).order('name'))
      .then(({ data }) =>
        setGyms(
          (data || []).map((g) => ({ ...g, trainerCount: (g.trainer_gyms || []).filter((tg) => tg.trainers).length }))
        )
      );
  }, [reload]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (gyms || []).filter((g) => !q || `${g.name} ${g.address || ''}`.toLowerCase().includes(q));
  }, [gyms, query]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>{L('Teretane u Novom Sadu', 'Gyms in Novi Sad')}</h1>
        <p className="muted">{L('Radno vreme, članarine i personalni treneri na jednom mestu.', 'Opening hours, memberships and personal trainers in one place.')}</p>
        {isAdmin && !adding && (
          <button className="btn btn-primary btn-small admin-add-gym" onClick={() => setAdding(true)}>
            <FiPlus aria-hidden="true" /> {L('Dodaj teretanu', 'Add gym')}
          </button>
        )}
      </div>

      {isAdmin && adding && (
        <section className="card">
          <GymForm
            userId={user.id}
            gym={null}
            linkTrainer={false}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              setReload((r) => r + 1);
            }}
          />
        </section>
      )}

      <label className="search-box">
        <FiSearch aria-hidden="true" />
        <input placeholder={L('Pretraži teretane po nazivu ili adresi…', 'Search gyms by name or address…')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      {gyms === null ? (
        <p className="muted">{L('Učitavam…', 'Loading…')}</p>
      ) : list.length === 0 ? (
        <p className="muted">{L('Nema teretana za ovu pretragu.', 'No gyms match this search.')}</p>
      ) : (
        <div className="gym-grid">
          {list.map((g) => (
            <Link key={g.id} href={`/teretane/${g.id}`} className="gym-card">
              <GymCover gym={g} className="gym-card-cover" />
              <div className="gym-card-body">
                <div className="gym-card-title">
                  <strong>{g.name}</strong>
                  <span className="pill">
                    {g.trainerCount} {g.trainerCount === 1 ? 'trener' : 'trenera'}
                  </span>
                </div>
                {g.address && (
                  <span className="gym-card-line">
                    <FiMapPin aria-hidden="true" /> {g.address}
                  </span>
                )}
                {g.opening_hours && (
                  <span className="gym-card-line">
                    <FiClock aria-hidden="true" /> {g.opening_hours}
                  </span>
                )}
                {g.membership && (
                  <span className="gym-card-line">
                    <FiCreditCard aria-hidden="true" /> {g.membership}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
