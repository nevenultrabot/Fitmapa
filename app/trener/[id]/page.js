'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { FiEdit3, FiClock, FiEye } from 'react-icons/fi';
import Avatar from '@/components/Avatar';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { useWeek } from '@/lib/useWeek';
import ContactButtons from '@/components/ContactButtons';
import { useTrainerClients, AddTrainerButton, ClientsModal } from '@/components/TrainerClients';
import { dayKey, formatDateTime, formatPrice, formatTime } from '@/lib/format';

export default function TrainerProfilePage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile } = useSession();
  const week = useWeek();
  const clients = useTrainerClients(id, user);
  const [showClients, setShowClients] = useState(false);

  const [trainer, setTrainer] = useState(undefined);
  const [slots, setSlots] = useState([]);
  const [activeDay, setActiveDay] = useState(null);
  const [gymFilter, setGymFilter] = useState('all');
  const [picked, setPicked] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [previewNote, setPreviewNote] = useState(false);

  const loadSlots = useCallback(async () => {
    if (!week) return;
    const { data } = await getSupabase()
      .from('slots')
      .select('id, starts_at, ends_at, status, gym_id, gyms(name)')
      .eq('trainer_id', id)
      .neq('status', 'blocked')
      .gt('starts_at', new Date().toISOString())
      .lt('starts_at', week.end)
      .order('starts_at');
    setSlots(data || []);
  }, [id, week]);

  useEffect(() => {
    const supabase = getSupabase();
    supabase
      .from('trainers')
      .select('*, profiles!trainers_id_fkey(full_name), trainer_gyms(gyms(id, name, address))')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setTrainer(data || null));
  }, [id]);

  useEffect(() => {
    loadSlots();
    const supabase = getSupabase();
    // Realtime: čim neko zakaže ili trener promeni raspored, kalendar se osveži
    const channel = supabase
      .channel(`slots-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'slots', filter: `trainer_id=eq.${id}` }, () =>
        loadSlots()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, loadSlots]);

  const gyms = useMemo(() => (trainer?.trainer_gyms || []).map((tg) => tg.gyms).filter(Boolean), [trainer]);
  const filtered = useMemo(
    () => (gymFilter === 'all' ? slots : slots.filter((s) => s.gym_id === gymFilter)),
    [slots, gymFilter]
  );
  const byDay = useMemo(() => {
    const m = {};
    for (const s of filtered) (m[dayKey(s.starts_at)] ||= []).push(s);
    return m;
  }, [filtered]);

  const firstUseful =
    week?.days.find((d) => !d.past && (byDay[d.key] || []).some((s) => s.status === 'open')) ||
    week?.days.find((d) => !d.past);
  const currentKey = activeDay || firstUseful?.key;
  const currentDay = week?.days.find((d) => d.key === currentKey);
  const daySlots = byDay[currentKey] || [];
  // ?pregled=1 — trener vidi svoj profil tačno kako ga vide drugi (bez dugmića za uređivanje)
  const isOwner = user?.id === id;
  const preview = isOwner && searchParams?.get('pregled') === '1';
  const isOwn = isOwner && !preview;

  if (trainer === undefined) return <div className="page"><p className="muted">Učitavam…</p></div>;
  if (trainer === null)
    return (
      <div className="page">
        <p>Ovaj profil ne postoji ili još nije objavljen.</p>
        <Link href="/mapa" className="btn">Nazad na mapu</Link>
      </div>
    );

  const name = trainer.profiles?.full_name || 'Trener';
  function pickSlot(slot) {
    if (preview) {
      setPreviewNote(true);
      return;
    }
    if (!user) {
      router.push(`/prijava?next=/trener/${id}`);
      return;
    }
    setPicked(slot);
  }

  return (
    <div className="page profile-page">
      <Link href="/mapa" className="link-back">← Mapa</Link>

      {preview && (
        <div className="preview-bar">
          <FiEye aria-hidden="true" />
          <span>
            <strong>Ovako tvoj profil vide drugi.</strong>
            <span className="small"> Dugmad za uređivanje su sakrivena.</span>
          </span>
          <Link href={`/trener/${id}`} className="btn btn-small">Izađi iz pregleda</Link>
        </div>
      )}

      {isOwn && trainer.is_published && !trainer.is_approved && (
        <p className="alert alert-warn">
          Tvoj profil čeka odobrenje administratora. Do tada ga vidiš samo ti — klijenti ga ne vide.
        </p>
      )}
      {isOwn && !trainer.is_published && (
        <p className="alert alert-warn">
          Tvoj profil još nije javan. Uključi „Profil je javan” u <Link href="/panel">panelu</Link>.
        </p>
      )}

      {/* ZAGLAVLJE — kao profil na Instagramu */}
      <section className="card hero2">
        <div className="hero2-top">
          <Avatar url={trainer.avatar_url} name={name} size="xl" />
          <div className="hero2-info">
            <h1 className="profile-name">{name}</h1>
            {trainer.specialties?.length > 0 && (
              <div className="chips">
                {trainer.specialties.map((s) => (
                  <span key={s} className="chip">{s}</span>
                ))}
              </div>
            )}
            <ContactButtons trainer={trainer} />
            {isOwn && (
              <div className="owner-actions">
                <Link href="/panel?tab=profile" className="btn btn-small btn-primary">
                  <FiEdit3 aria-hidden="true" /> Uredi profil
                </Link>
                <Link href="/istorija" className="btn btn-small">
                  <FiClock aria-hidden="true" /> Istorija treninga
                </Link>
              </div>
            )}
            {!isOwn && profile?.role !== 'trainer' && (
              <AddTrainerButton
                trainerId={id}
                relation={clients.relation}
                onChange={clients.reload}
                onNeedLogin={user ? null : () => router.push(`/prijava?next=/trener/${id}`)}
              />
            )}
          </div>
        </div>

        {trainer.bio && <p className="hero2-bio">{trainer.bio}</p>}

        <div className="hero2-stats">
          <div>
            <strong>{formatPrice(trainer.price_per_session) || 'Dogovor'}</strong>
            <span>po treningu</span>
          </div>
          {trainer.years_experience !== null && (
            <div>
              <strong>{trainer.years_experience} god.</strong>
              <span>iskustva</span>
            </div>
          )}
          <div>
            <strong>{gyms.length}</strong>
            <span>{gyms.length === 1 ? 'teretana' : 'teretane'}</span>
          </div>
          <button type="button" className="hero2-stat-btn" onClick={() => setShowClients(true)}>
            <strong>{clients.list.length}</strong>
            <span>{clients.list.length === 1 ? 'vežbač' : 'vežbača'}</span>
          </button>
        </div>

        {(trainer.price_note || trainer.certificates) && (
          <div className="hero2-extra">
            {trainer.price_note && <p className="prewrap">{trainer.price_note}</p>}
            {trainer.certificates && (
              <p className="prewrap muted">
                <strong>Sertifikati:</strong> {trainer.certificates}
              </p>
            )}
          </div>
        )}
      </section>

      <div className="profile-grid">
        <div className="profile-main">
          {/* KALENDAR */}
          <section className="card">
            <div className="cal-head">
              {/* trener na svom profilu vidi raspored kao klijenti, ali bez zakazivanja */}
              <h2 className="section-title">{isOwn ? 'Moj raspored' : 'Zakaži termin'}</h2>
              {week && <span className="small muted">Ova nedelja · {week.range}</span>}
              {isOwn && (
                <Link href="/panel" className="btn btn-small cal-edit">
                  Uredi raspored →
                </Link>
              )}
            </div>

            {gyms.length > 1 && (
              <div className="chips">
                <button className={gymFilter === 'all' ? 'chip chip-btn active' : 'chip chip-btn'} onClick={() => setGymFilter('all')}>
                  Sve teretane
                </button>
                {gyms.map((g) => (
                  <button
                    key={g.id}
                    className={gymFilter === g.id ? 'chip chip-btn active' : 'chip chip-btn'}
                    onClick={() => setGymFilter(g.id)}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            )}

            {!week ? (
              <p className="muted">Učitavam raspored…</p>
            ) : (
              <>
                <div className="week-strip">
                  {week.days.map((d) => {
                    const items = byDay[d.key] || [];
                    const free = items.filter((s) => s.status === 'open').length;
                    const cls = [
                      'week-day',
                      d.key === currentKey && 'active',
                      d.past && 'past',
                      !d.past && free > 0 && 'has-free',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <button key={d.key} className={cls} disabled={d.past} onClick={() => setActiveDay(d.key)}>
                        <span className="week-day-name">{d.short}</span>
                        <span className="week-day-num">{d.num}</span>
                        <span className="week-day-count">{d.past ? '·' : free > 0 ? free : '–'}</span>
                      </button>
                    );
                  })}
                </div>

                {currentDay && <p className="day-title">{currentDay.label}</p>}

                {slots.length === 0 ? (
                  <p className="empty-note">
                    Trener još nije objavio raspored za ovu nedelju. Javi mu se direktno preko kontakta iznad.
                  </p>
                ) : daySlots.length === 0 ? (
                  <p className="empty-note">Nema termina ovog dana. Izaberi drugi dan.</p>
                ) : (
                  <div className="slot-grid">
                    {daySlots.map((s) =>
                      s.status === 'open' && !isOwn ? (
                        <button key={s.id} className="slot slot-open" onClick={() => pickSlot(s)}>
                          <strong>{formatTime(s.starts_at)}</strong>
                          {gyms.length > 1 && <span className="small">{s.gyms?.name}</span>}
                        </button>
                      ) : (
                        <div key={s.id} className={`slot ${s.status === 'open' ? 'slot-own' : 'slot-booked'}`}>
                          <strong>{formatTime(s.starts_at)}</strong>
                          <span className="small">{s.status === 'open' ? 'slobodan' : 'Zauzeto'}</span>
                        </div>
                      )
                    )}
                  </div>
                )}
                {preview && previewNote && (
                  <p className="small preview-note">U pregledu ne možeš da zakažeš svoj termin — vežbač ovde bira slobodan termin.</p>
                )}
                <p className="small muted">
                  {isOwn
                    ? 'Ovako klijenti vide tvoje termine. Menjaš ih u panelu.'
                    : 'Plaćanje je na licu mesta, po dogovoru sa trenerom.'}
                </p>
              </>
            )}
          </section>

          {trainer.photos?.length > 0 && (
            <section className="card">
              <h2 className="section-title">Galerija</h2>
              <div className="gallery">
                {trainer.photos.map((url) => (
                  <button key={url} className="gallery-item" onClick={() => setLightbox(url)}>
                    <img src={url} alt="" />
                  </button>
                ))}
              </div>
            </section>
          )}

        </div>

        <aside className="profile-side">
          {gyms.length > 0 && (
            <section className="card">
              <h2 className="section-title">Gde trenira</h2>
              <ul className="plain-list">
                {gyms.map((g) => (
                  <li key={g.id}>
                    <Link href={`/teretane/${g.id}`}>
                      <strong>{g.name}</strong>
                    </Link>
                    {g.address && <div className="small muted">{g.address}</div>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {showClients && <ClientsModal
          name={name}
          list={clients.list}
          canSeeNames={isOwn || Boolean(profile?.is_admin)}
          onClose={() => setShowClients(false)}
        />}

      {picked && (
        <BookingDialog slot={picked} gyms={gyms} trainerName={name} onClose={() => setPicked(null)} onBooked={() => loadSlots()} />
      )}

      {lightbox && (
        <div className="modal-backdrop" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" className="lightbox-img" />
        </div>
      )}
    </div>
  );
}

function BookingDialog({ slot, gyms, trainerName, onClose, onBooked }) {
  const [note, setNote] = useState('');
  const [gymId, setGymId] = useState(slot.gym_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // { status: 'confirmed' | 'pending' }

  const isRequest = gymId !== slot.gym_id;
  const gymName = (id) => gyms.find((g) => g.id === id)?.name || slot.gyms?.name;
  // zahtev za drugu teretanu mora najkasnije 2h (+15 min) pre treninga
  const requestTooLate = new Date(slot.starts_at).getTime() - Date.now() < (2 * 60 + 15) * 60 * 1000;

  async function confirm() {
    setBusy(true);
    setError('');
    const { data, error } = await getSupabase().rpc('book_slot', {
      p_slot_id: slot.id,
      p_note: note,
      p_gym_id: gymId,
    });
    setBusy(false);
    if (error) setError(errorMessage(error));
    else setResult(data || { status: 'confirmed' });
    onBooked();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {result ? (
          <>
            <h2 className="section-title">
              {result.status === 'pending' ? 'Zahtev je poslat ✓' : 'Termin je zakazan ✓'}
            </h2>
            <p>
              {trainerName} · {formatDateTime(slot.starts_at)}
              <br />
              <span className="muted">{gymName(gymId)}</span>
            </p>
            <p className="small muted">
              {result.status === 'pending'
                ? 'Trener treba da potvrdi trening u ovoj teretani. Odgovor stiže najkasnije za 12 sati (ili 2 sata pre treninga) — status pratiš u „Moji termini”.'
                : 'Plaćanje je na licu mesta. Ako trener otkaže, videćeš to u „Moji termini”.'}
            </p>
            <div className="modal-actions">
              <Link href="/moji-termini" className="btn btn-primary">Moji termini</Link>
              <button className="btn" onClick={onClose}>Zatvori</button>
            </div>
          </>
        ) : (
          <>
            <h2 className="section-title">{isRequest ? 'Pošalji zahtev' : 'Potvrdi rezervaciju'}</h2>
            <p>
              <strong>{trainerName}</strong>
              <br />
              {formatDateTime(slot.starts_at)} – {formatTime(slot.ends_at)}
            </p>

            {gyms.length > 1 ? (
              <fieldset className="gym-choice">
                <legend>Gde želiš trening?</legend>
                {[...gyms]
                  .sort((a, b) => Number(b.id === slot.gym_id) - Number(a.id === slot.gym_id))
                  .map((g) => {
                    const other = g.id !== slot.gym_id;
                    const disabled = other && requestTooLate;
                    return (
                      <label key={g.id} className={`gym-choice-opt ${gymId === g.id ? 'on' : ''} ${disabled ? 'disabled' : ''}`}>
                        <input
                          type="radio"
                          name="gym"
                          checked={gymId === g.id}
                          disabled={disabled}
                          onChange={() => setGymId(g.id)}
                        />
                        <span>
                          <strong>{g.name}</strong>
                          <span className="small muted">
                            {!other ? 'potvrđeno odmah' : disabled ? 'prekasno za zahtev (min. 2h ranije)' : 'trener potvrđuje'}
                          </span>
                        </span>
                      </label>
                    );
                  })}
              </fieldset>
            ) : (
              <p className="muted">{slot.gyms?.name}</p>
            )}

            {isRequest && (
              <p className="alert alert-warn small">
                Termin je predviđen u teretani {slot.gyms?.name}, pa trener mora da potvrdi da stiže u {gymName(gymId)}.
                Termin je do odgovora rezervisan za tebe.
              </p>
            )}

            <label className="field">
              <span>Poruka treneru (nije obavezno)</span>
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Npr. prvi trening, cilj mi je…"
              />
            </label>
            {error && <p className="alert alert-error">{error}</p>}
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={confirm} disabled={busy}>
                {busy ? 'Šaljem…' : isRequest ? 'Pošalji zahtev' : 'Zakaži'}
              </button>
              <button className="btn" onClick={onClose}>Odustani</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
