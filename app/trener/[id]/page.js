'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { FiEdit3, FiClock, FiEye, FiChevronRight } from 'react-icons/fi';
import GymCover from '@/components/GymCover';
import Avatar from '@/components/Avatar';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { useWeek } from '@/lib/useWeek';
import WeekNav from '@/components/WeekNav';
import ContactButtons from '@/components/ContactButtons';
import { useTrainerClients, AddTrainerButton, ClientsModal } from '@/components/TrainerClients';
import { dayKey, formatDateTime, formatPrice, formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

export default function TrainerProfilePage() {
  const L = useT();
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile } = useSession();
  // vežbač može da zakaže do mesec dana unapred: 0 = ova nedelja … 4
  const [weekOffset, setWeekOffset] = useState(0);
  const week = useWeek(weekOffset);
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
      .gt('starts_at', new Date(Math.max(Date.now(), new Date(week.start).getTime())).toISOString())
      .lt('starts_at', week.end)
      .order('starts_at');
    setSlots(data || []);
  }, [id, week]);

  useEffect(() => {
    const supabase = getSupabase();
    supabase
      .from('trainers')
      .select('*, profiles!trainers_id_fkey(full_name), trainer_gyms(gyms(id, name, address, image_url))')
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

  if (trainer === undefined) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;
  if (trainer === null)
    return (
      <div className="page">
        <p>{L('Ovaj profil ne postoji ili još nije objavljen.', 'This profile does not exist or is not published yet.')}</p>
        <Link href="/mapa" className="btn">{L('Nazad na mapu', 'Back to map')}</Link>
      </div>
    );

  const name = trainer.profiles?.full_name || L('Trener', 'Trainer');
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
      <Link href="/mapa" className="link-back">← {L('Mapa', 'Map')}</Link>

      {preview && (
        <div className="preview-bar">
          <FiEye aria-hidden="true" />
          <span>
            <strong>{L('Ovako tvoj profil vide drugi.', 'This is how others see your profile.')}</strong>
            <span className="small"> {L('Ovde se ništa ne menja — za izmene klikni „Uredi profil”.', 'Nothing changes here — to make changes, click “Edit profile”.')}</span>
          </span>
          <span className="preview-actions">
            <Link href="/panel?tab=profile" className="btn btn-small">
              <FiEdit3 aria-hidden="true" /> {L('Uredi profil', 'Edit profile')}
            </Link>
            <Link href={`/trener/${id}`} className="btn btn-small preview-exit">
              {L('Izađi iz pregleda', 'Exit preview')}
            </Link>
          </span>
        </div>
      )}

      {isOwn && trainer.is_published && !trainer.is_approved && (
        <p className="alert alert-warn">
          {L(
            'Tvoj profil čeka odobrenje administratora. Do tada ga vidiš samo ti — klijenti ga ne vide.',
            'Your profile is waiting for admin approval. Until then only you can see it — clients cannot.'
          )}
        </p>
      )}
      {isOwn && !trainer.is_published && (
        <p className="alert alert-warn">
          {L('Tvoj profil još nije javan. Uključi „Profil je javan” u', 'Your profile is not public yet. Turn on “Profile is public” in the')}{' '}
          <Link href="/panel">{L('panelu', 'dashboard')}</Link>.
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
            {/* Poruka treneru — uvek dostupna (gost se prvo prijavi); trener je ne vidi na svom profilu */}
            <ContactButtons
              trainer={trainer}
              messageHref={isOwn ? null : user ? `/poruke?t=${trainer.id}` : `/prijava?next=${encodeURIComponent(`/poruke?t=${trainer.id}`)}`}
            />
            {isOwn && (
              <div className="owner-actions">
                <Link href="/panel?tab=profile" className="btn btn-small btn-primary">
                  <FiEdit3 aria-hidden="true" /> {L('Uredi profil', 'Edit profile')}
                </Link>
                <Link href="/istorija" className="btn btn-small">
                  <FiClock aria-hidden="true" /> {L('Prethodni treninzi', 'Past sessions')}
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
            <strong>{formatPrice(trainer.price_per_session) || L('Dogovor', 'On request')}</strong>
            <span>{L('po treningu', 'per session')}</span>
          </div>
          {trainer.years_experience !== null && (
            <div>
              <strong>
                {trainer.years_experience} {L('god.', 'yrs')}
              </strong>
              <span>{L('iskustva', 'experience')}</span>
            </div>
          )}
          <div>
            <strong>{gyms.length}</strong>
            <span>{gyms.length === 1 ? L('teretana', 'gym') : L('teretane', 'gyms')}</span>
          </div>
          <button type="button" className="hero2-stat-btn" onClick={() => setShowClients(true)}>
            <strong>{clients.list.length}</strong>
            <span>{clients.list.length === 1 ? L('vežbač', 'client') : L('vežbača', 'clients')}</span>
          </button>
        </div>

        {(trainer.price_note || trainer.certificates) && (
          <div className="hero2-extra">
            {trainer.price_note && <p className="prewrap">{trainer.price_note}</p>}
            {trainer.certificates && (
              <p className="prewrap muted">
                <strong>{L('Sertifikati:', 'Certificates:')}</strong> {trainer.certificates}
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
              <h2 className="section-title">{isOwn ? L('Moj raspored', 'My schedule') : L('Zakaži termin', 'Book a session')}</h2>
              {week && (
                <WeekNav
                  offset={weekOffset}
                  onChange={(o) => {
                    setWeekOffset(o);
                    setActiveDay(null);
                  }}
                  week={week}
                  className="cal-week-nav"
                />
              )}
              {isOwn && (
                <Link href="/panel" className="btn btn-small cal-edit">
                  {L('Uredi raspored →', 'Edit schedule →')}
                </Link>
              )}
            </div>

            {gyms.length > 1 && (
              <div className="chips">
                <button className={gymFilter === 'all' ? 'chip chip-btn active' : 'chip chip-btn'} onClick={() => setGymFilter('all')}>
                  {L('Sve teretane', 'All gyms')}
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
              <p className="muted">{L('Učitavam raspored…', 'Loading schedule…')}</p>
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
                    {weekOffset === 0
                      ? L(
                          'Trener još nije objavio raspored za ovu nedelju. Javi mu se direktno preko kontakta iznad.',
                          'The trainer has not posted a schedule for this week yet. Contact them directly using the buttons above.'
                        )
                      : L(
                          'Za ovu nedelju trener još nije otvorio termine. Raspored se pravi najkasnije u nedelju uveče pred tu nedelju.',
                          'The trainer has not opened slots for this week yet. The schedule is made by Sunday evening before that week at the latest.'
                        )}
                  </p>
                ) : daySlots.length === 0 ? (
                  <p className="empty-note">{L('Nema termina ovog dana. Izaberi drugi dan.', 'No sessions this day. Pick another day.')}</p>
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
                          <span className="small">{s.status === 'open' ? L('slobodan', 'free') : L('Zauzeto', 'Taken')}</span>
                        </div>
                      )
                    )}
                  </div>
                )}
                {preview && previewNote && (
                  <p className="small preview-note">
                    {L(
                      'U pregledu ne možeš da zakažeš svoj termin — vežbač ovde bira slobodan termin.',
                      'You cannot book your own slot in preview — this is where clients pick a free slot.'
                    )}
                  </p>
                )}
                <p className="small muted">
                  {isOwn
                    ? L('Ovako klijenti vide tvoje termine. Menjaš ih u panelu.', 'This is how clients see your slots. You change them in the dashboard.')
                    : L('Plaćanje je na licu mesta, po dogovoru sa trenerom.', 'Payment is on site, as agreed with the trainer.')}
                </p>
              </>
            )}
          </section>

          {trainer.photos?.length > 0 && (
            <section className="card">
              <h2 className="section-title">{L('Galerija', 'Gallery')}</h2>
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
              <h2 className="section-title">{L('Gde trenira', 'Where they train')}</h2>
              <ul className="where-gyms">
                {gyms.map((g) => (
                  <li key={g.id}>
                    <Link href={`/teretane/${g.id}`} className="where-gym">
                      <span className="where-gym-cover">
                        <GymCover gym={g} />
                      </span>
                      <span className="where-gym-text">
                        <strong>{g.name}</strong>
                        {g.address && <span>{g.address}</span>}
                      </span>
                      <FiChevronRight className="where-gym-go" aria-hidden="true" />
                    </Link>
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
  const L = useT();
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
              {result.status === 'pending' ? L('Zahtev je poslat ✓', 'Request sent ✓') : L('Termin je zakazan ✓', 'Session booked ✓')}
            </h2>
            <p>
              {trainerName} · {formatDateTime(slot.starts_at)}
              <br />
              <span className="muted">{gymName(gymId)}</span>
            </p>
            <p className="small muted">
              {result.status === 'pending'
                ? L(
                    'Trener treba da potvrdi trening u ovoj teretani. Odgovor stiže najkasnije za 12 sati (ili 2 sata pre treninga) — status pratiš u „Moji termini”.',
                    'The trainer needs to confirm the session at this gym. You will get an answer within 12 hours (or 2 hours before the session) — track the status in “My sessions”.'
                  )
                : L('Plaćanje je na licu mesta. Ako trener otkaže, videćeš to u „Moji termini”.', 'Payment is on site. If the trainer cancels, you will see it in “My sessions”.')}
            </p>
            <div className="modal-actions">
              <Link href="/?pogled=raspored" className="btn btn-primary">{L('Moji termini', 'My sessions')}</Link>
              <button className="btn" onClick={onClose}>{L('Zatvori', 'Close')}</button>
            </div>
          </>
        ) : (
          <>
            <h2 className="section-title">{isRequest ? L('Pošalji zahtev', 'Send request') : L('Potvrdi rezervaciju', 'Confirm booking')}</h2>
            <p>
              <strong>{trainerName}</strong>
              <br />
              {formatDateTime(slot.starts_at)} – {formatTime(slot.ends_at)}
            </p>

            {gyms.length > 1 ? (
              <fieldset className="gym-choice">
                <legend>{L('Gde želiš trening?', 'Where do you want to train?')}</legend>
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
                            {!other
                              ? L('potvrđeno odmah', 'confirmed instantly')
                              : disabled
                                ? L('prekasno za zahtev (min. 2h ranije)', 'too late to request (min. 2h ahead)')
                                : L('trener potvrđuje', 'trainer confirms')}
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
                {L(
                  `Termin je predviđen u teretani ${slot.gyms?.name}, pa trener mora da potvrdi da stiže u ${gymName(gymId)}. Termin je do odgovora rezervisan za tebe.`,
                  `This slot is planned at ${slot.gyms?.name}, so the trainer must confirm they can come to ${gymName(gymId)}. The slot is held for you until they reply.`
                )}
              </p>
            )}

            <label className="field">
              <span>{L('Poruka treneru (nije obavezno)', 'Message to the trainer (optional)')}</span>
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={L('Npr. prvi trening, cilj mi je…', 'E.g. first session, my goal is…')}
              />
            </label>
            {error && <p className="alert alert-error">{error}</p>}
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={confirm} disabled={busy}>
                {busy ? L('Šaljem…', 'Sending…') : isRequest ? L('Pošalji zahtev', 'Send request') : L('Zakaži', 'Book')}
              </button>
              <button className="btn" onClick={onClose}>{L('Odustani', 'Cancel')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
