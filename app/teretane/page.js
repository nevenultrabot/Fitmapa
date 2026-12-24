'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FiClock, FiCreditCard, FiMapPin, FiPlus, FiSearch } from 'react-icons/fi';
import GymCover from '@/components/GymCover';
import GymForm from '@/components/GymForm';
import { useSession } from '@/lib/useSession';
import { getSupabase } from '@/lib/supabase';
import { withGymFields } from '@/lib/data';
import { fold } from '@/lib/format';
import { useT } from '@/lib/i18n';

export default function GymsPage() {
  const L = useT();
  const [gyms, setGyms] = useState(null);
  const [query, setQuery] = useState('');
  const [withTrainers, setWithTrainers] = useState(false);
  const [adding, setAdding] = useState(false);
  const [reload, setReload] = useState(0);
  const { user, profile } = useSession();
  const isAdmin = Boolean(profile?.is_admin);

  useEffect(() => {
    withGymFields((f) => getSupabase().from('gyms').select(`${f}, trainer_gyms(trainers(id))`).order('name'))
      .then(({ data }) =>
        setGyms(
          (data || [])
            .map((g) => ({ ...g, trainerCount: (g.trainer_gyms || []).filter((tg) => tg.trainers).length }))
            // prvo teretane u kojima može odmah da se zakaže
            .sort((a, b) => (b.trainerCount > 0) - (a.trainerCount > 0) || a.name.localeCompare(b.name, 'sr'))
        )
      );
  }, [reload]);

  const list = useMemo(() => {
    const q = fold(query.trim());
    return (gyms || []).filter((g) => (!q || fold(`${g.name} ${g.address || ''}`).includes(q)) && (!withTrainers || g.trainerCount > 0));
  }, [gyms, query, withTrainers]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>{L('Teretane u Novom Sadu', 'Gyms in Novi Sad')}</h1>
        <p className="muted">{L('Nađi svoju teretanu i vidi ko u njoj trenira.', 'Find your gym and see who trains there.')}</p>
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
        <input placeholder={L('Naziv ili ulica…', 'Name or street…')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      <div className="chips filter-chips">
        <button aria-pressed={withTrainers} className={withTrainers ? 'chip chip-btn active' : 'chip chip-btn'} onClick={() => setWithTrainers((v) => !v)}>
          {L('Sa trenerima', 'With trainers')}
        </button>
      </div>

      {gyms === null ? (
        <p className="muted">{L('Učitavam…', 'Loading…')}</p>
      ) : list.length === 0 ? (
        <div className="empty-note-box">
          <p>{L('Nema teretana za ovu pretragu.', 'No gyms match this search.')}</p>
          <button type="button" className="btn btn-small" onClick={() => { setQuery(''); setWithTrainers(false); }}>
            {L('Prikaži sve teretane', 'Show all gyms')}
          </button>
        </div>
      ) : (
        <div className="gym-grid">
          {list.map((g) => (
            <Link key={g.id} href={`/teretane/${g.id}`} className={`gym-card${g.image_url ? '' : ' no-img'}`}>
              <GymCover gym={g} className="gym-card-cover" />
              <div className="gym-card-body">
                <div className="gym-card-title">
                  <strong>{g.name}</strong>
                  {g.trainerCount > 0 && (
                    <span className="pill">
                      {g.trainerCount} {g.trainerCount === 1 ? L('trener', 'trainer') : L('trenera', 'trainers')}
                    </span>
                  )}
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
