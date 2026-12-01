'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FiEdit2 } from 'react-icons/fi';
import GymDetails from '@/components/GymDetails';
import GymForm from '@/components/GymForm';
import GymGallery from '@/components/GymGallery';
import GymTrainers from '@/components/GymTrainers';
import MapView from '@/components/MapView';
import { getSupabase } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { withGymFields } from '@/lib/data';

export default function GymPage() {
  const { id } = useParams();
  const { user, profile } = useSession();
  const [gym, setGym] = useState(undefined);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    withGymFields((f) => getSupabase().from('gyms').select(f).eq('id', id).maybeSingle()).then(({ data }) =>
      setGym(data || null)
    );
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (gym === undefined) return <div className="page"><p className="muted">Učitavam…</p></div>;
  if (gym === null)
    return (
      <div className="page">
        <p>Teretana nije pronađena.</p>
        <Link href="/teretane" className="btn">Sve teretane</Link>
      </div>
    );

  // administrator i trener koji je dodao teretanu mogu da je urede (cenovnik, slika, radno vreme…)
  const canEdit = Boolean(user && profile?.is_admin); // samo administrator menja teretanu

  return (
    <div className="page page-wide">
      <Link href="/teretane" className="link-back">← Sve teretane</Link>
      <div className="gym-page">
        <div className="gym-page-main">
          <div className="card">
            {editing ? (
              <GymForm
                userId={user.id}
                gym={gym}
                linkTrainer={false}
                onCancel={() => setEditing(false)}
                onSaved={() => {
                  setEditing(false);
                  load();
                }}
              />
            ) : (
              <GymDetails
                gym={gym}
                showTrainers={false}
                actions={
                  canEdit && (
                    <button className="btn" onClick={() => setEditing(true)}>
                      <FiEdit2 aria-hidden="true" /> Uredi teretanu
                    </button>
                  )
                }
              />
            )}
          </div>

          {!editing && (
            <section className="card">
              <h2 className="section-title section-title-lg">
                Galerija {gym.photos?.length ? <span className="muted small">· {gym.photos.length}</span> : null}
              </h2>
              {gym.photos?.length ? (
                <GymGallery photos={gym.photos} name={gym.name} />
              ) : (
                <p className="muted">
                  {canEdit ? 'Galerija je prazna — dodaj slike preko „Uredi teretanu”.' : 'Teretana još nije dodala slike.'}
                </p>
              )}
            </section>
          )}

          <section className="card">
            <h2 className="section-title section-title-lg">Treneri</h2>
            <GymTrainers gymId={gym.id} />
          </section>
        </div>

        <aside className="gym-page-side">
          <div className="card gym-page-map">
            <MapView
              gyms={[gym]}
              selectedId={gym.id}
              center={{ lng: gym.lng, lat: gym.lat }}
              zoom={15}
              showLocate={false}
              className="map-tall"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
