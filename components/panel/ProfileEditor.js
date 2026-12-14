'use client';

import { useEffect, useState } from 'react';
import { FaStar, FaRegStar } from 'react-icons/fa';
import Avatar from '@/components/Avatar';
import GymForm from '@/components/GymForm';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { uploadPhoto } from '@/lib/upload';
import { useT } from '@/lib/i18n';

const MAX_PHOTOS = 8;

export default function ProfileEditor({ userId, profile, trainer, myGyms, onSaved }) {
  const L = useT();
  const [form, setForm] = useState({
    full_name: profile.full_name || '',
    bio: trainer.bio || '',
    specialties: (trainer.specialties || []).join(', '),
    years_experience: trainer.years_experience ?? '',
    certificates: trainer.certificates || '',
    price_per_session: trainer.price_per_session ?? '',
    price_note: trainer.price_note || '',
    instagram: trainer.instagram || '',
    whatsapp: trainer.whatsapp || '',
    viber: trainer.viber || '',
    contact_phone: trainer.contact_phone || '',
    contact_email: trainer.contact_email || '',
    is_published: trainer.is_published,
  });
  const [avatarUrl, setAvatarUrl] = useState(trainer.avatar_url);
  const [photos, setPhotos] = useState(trainer.photos || []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const set = (key) => (e) =>
    setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function save(e) {
    e?.preventDefault();
    setSaving(true);
    setMessage(null);
    const supabase = getSupabase();
    const specialties = form.specialties
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    const toNum = (v) => (v === '' || v === null ? null : Number(v));

    const [p, t] = await Promise.all([
      supabase.from('profiles').update({ full_name: form.full_name.trim() }).eq('id', userId),
      supabase
        .from('trainers')
        .update({
          bio: form.bio.trim(),
          specialties,
          years_experience: toNum(form.years_experience),
          certificates: form.certificates.trim(),
          price_per_session: toNum(form.price_per_session),
          price_note: form.price_note.trim(),
          instagram: form.instagram.trim() || null,
          whatsapp: form.whatsapp.trim() || null,
          viber: form.viber.trim() || null,
          contact_phone: form.contact_phone.trim() || null,
          contact_email: form.contact_email.trim() || null,
          is_published: form.is_published,
          avatar_url: avatarUrl,
          photos,
        })
        .eq('id', userId),
    ]);
    setSaving(false);
    const error = p.error || t.error;
    if (error) setMessage({ type: 'error', text: errorMessage(error) });
    else {
      setMessage({ type: 'ok', text: L('Profil je sačuvan.', 'Profile saved.') });
      onSaved();
    }
  }

  async function onAvatar(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadPhoto(userId, file);
      setAvatarUrl(url);
      await getSupabase().from('trainers').update({ avatar_url: url }).eq('id', userId);
      setMessage({ type: 'ok', text: L('Profilna slika je postavljena.', 'Profile photo updated.') });
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err) });
    }
    setUploading(false);
    e.target.value = '';
  }

  async function onPhotos(e) {
    const files = [...(e.target.files || [])].slice(0, MAX_PHOTOS - photos.length);
    if (!files.length) return;
    setUploading(true);
    try {
      const urls = [];
      for (const f of files) urls.push(await uploadPhoto(userId, f));
      const next = [...photos, ...urls];
      setPhotos(next);
      await getSupabase().from('trainers').update({ photos: next }).eq('id', userId);
      setMessage({ type: 'ok', text: L('Slike su dodate.', 'Photos added.') });
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err) });
    }
    setUploading(false);
    e.target.value = '';
  }

  async function removePhoto(url) {
    const next = photos.filter((p) => p !== url);
    setPhotos(next);
    await getSupabase().from('trainers').update({ photos: next }).eq('id', userId);
    const marker = '/object/public/photos/';
    const i = url.indexOf(marker);
    if (i >= 0) await getSupabase().storage.from('photos').remove([decodeURIComponent(url.slice(i + marker.length))]);
  }

  return (
    <div className="profile-editor">
      {message && <p className={`alert alert-${message.type}`}>{message.text}</p>}

      <GymPicker userId={userId} myGyms={myGyms} isAdmin={Boolean(profile?.is_admin)} onChanged={onSaved} />

      <form className="card form" onSubmit={save}>
        <h2 className="section-title">{L('Javni profil', 'Public profile')}</h2>

        <div className="avatar-edit">
          <Avatar url={avatarUrl} name={form.full_name} size="lg" />
          <label className="btn btn-small">
            {uploading ? L('Otpremam…', 'Uploading…') : L('Promeni profilnu sliku', 'Change profile photo')}
            <input type="file" accept="image/*" hidden onChange={onAvatar} disabled={uploading} />
          </label>
        </div>

        <label className="field">
          <span>{L('Ime i prezime', 'Full name')}</span>
          <input className="input" value={form.full_name} onChange={set('full_name')} required />
        </label>
        <label className="field">
          <span>Bio</span>
          <textarea
            className="input"
            rows={3}
            maxLength={300}
            value={form.bio}
            onChange={set('bio')}
            placeholder={L('Kratko, kao na Instagramu. Npr: Treniram ljude 8 godina 💪 Snaga · gubitak kilograma · prvi koraci u teretani', 'Short, like on Instagram. E.g.: Training people for 8 years 💪 Strength · weight loss · first steps in the gym')}
          />
          <span className="small muted">{form.bio.length}/300 · prikazuje se odmah ispod tvog imena</span>
        </label>
        <p className="small muted optional-note">
          {L('Polja ispod su', 'The fields below are')} <strong>{L('opciona', 'optional')}</strong>{' '}
          {L(
            '— popuni samo ono što želiš da klijenti vide. Prazna polja se na tvom profilu ne prikazuju.',
            '— fill in only what you want clients to see. Empty fields are not shown on your profile.'
          )}
        </p>
        <label className="field">
          <span>{L('Specijalnosti (odvoji zarezom)', 'Specialties (comma separated)')} <span className="field-opt">{L('nije obavezno', 'optional')}</span></span>
          <input className="input" value={form.specialties} onChange={set('specialties')} placeholder={L('Snaga, Mršavljenje, Rehabilitacija', 'Strength, Weight loss, Rehabilitation')} />
        </label>
        <div className="row">
          <label className="field">
            <span>{L('Godine iskustva', 'Years of experience')} <span className="field-opt">{L('nije obavezno', 'optional')}</span></span>
            <input className="input" type="number" min="0" max="70" value={form.years_experience} onChange={set('years_experience')} />
          </label>
          <label className="field">
            <span>{L('Cena po treningu (RSD)', 'Price per session (RSD)')} <span className="field-opt">{L('nije obavezno', 'optional')}</span></span>
            <input className="input" type="number" min="0" step="100" value={form.price_per_session} onChange={set('price_per_session')} />
          </label>
        </div>
        <label className="field">
          <span>{L('Paketi i napomena o ceni', 'Packages and price note')} <span className="field-opt">{L('nije obavezno', 'optional')}</span></span>
          <textarea className="input" rows={2} value={form.price_note} onChange={set('price_note')} placeholder={L('Npr. paket 12 treninga — 30.000 RSD', 'E.g. 12-session package — 30,000 RSD')} />
        </label>
        <label className="field">
          <span>{L('Sertifikati', 'Certificates')} <span className="field-opt">{L('nije obavezno', 'optional')}</span></span>
          <textarea className="input" rows={2} value={form.certificates} onChange={set('certificates')} placeholder={L('Jedan po redu', 'One per line')} />
        </label>

        <h3 className="section-title">{L('Kontakt (prikazuje se kao dugmad na profilu)', 'Contact (shown as buttons on your profile)')}</h3>
        <div className="row">
          <label className="field">
            <span>{L('WhatsApp broj', 'WhatsApp number')}</span>
            <input className="input" type="tel" value={form.whatsapp} onChange={set('whatsapp')} placeholder="+381 6x xxx xxxx" />
          </label>
          <label className="field">
            <span>{L('Viber broj', 'Viber number')}</span>
            <input className="input" type="tel" value={form.viber} onChange={set('viber')} placeholder="+381 6x xxx xxxx" />
          </label>
        </div>
        <div className="row">
          <label className="field">
            <span>Instagram</span>
            <input className="input" value={form.instagram} onChange={set('instagram')} placeholder={L('@korisnicko_ime', '@username')} />
          </label>
          <label className="field">
            <span>{L('Telefon za pozive', 'Phone for calls')}</span>
            <input className="input" type="tel" value={form.contact_phone} onChange={set('contact_phone')} />
          </label>
        </div>
        <label className="field">
          <span>{L('Email (nije obavezno)', 'Email (optional)')}</span>
          <input className="input" type="email" value={form.contact_email} onChange={set('contact_email')} />
        </label>

        <label className="toggle">
          <input type="checkbox" checked={form.is_published} onChange={set('is_published')} />
          <span>
            <strong>{L('Profil je javan', 'Profile is public')}</strong>
            <span className="small muted">
              {' '}
              {L('— klijenti te vide na mapi i mogu da zakazuju.', '— clients see you on the map and can book.')}{' '}
              {trainer.is_approved
                ? ''
                : L('Novi profil prvo pregleda administrator; postaje vidljiv čim ga odobri.', 'A new profile is reviewed by an admin first; it becomes visible once approved.')}
            </span>
          </span>
        </label>
        {form.is_published && myGyms.length === 0 && (
          <p className="alert alert-warn">{L('Izaberi bar jednu teretanu iznad, inače te klijenti neće videti na mapi.', 'Choose at least one gym above, otherwise clients won’t see you on the map.')}</p>
        )}

        <button className="btn btn-primary btn-block" disabled={saving}>
          {saving ? L('Čuvam…', 'Saving…') : L('Sačuvaj profil', 'Save profile')}
        </button>
      </form>

      <section className="card">
        <h2 className="section-title">
          {L('Galerija', 'Gallery')} ({photos.length}/{MAX_PHOTOS})
        </h2>
        <div className="gallery">
          {photos.map((url) => (
            <div key={url} className="gallery-item">
              <img src={url} alt="" />
              <button className="gallery-remove" onClick={() => removePhoto(url)} aria-label={L('Ukloni sliku', 'Remove photo')}>✕</button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <label className="gallery-add">
              {uploading ? L('Otpremam…', 'Uploading…') : L('+ Dodaj slike', '+ Add photos')}
              <input type="file" accept="image/*" multiple hidden onChange={onPhotos} disabled={uploading} />
            </label>
          )}
        </div>
      </section>
    </div>
  );
}

function GymPicker({ userId, myGyms, isAdmin, onChanged }) {
  const L = useT();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [editing, setEditing] = useState(null); // null | 'new' | gym
  const [error, setError] = useState('');
  const myIds = new Set(myGyms.map((g) => g.id));

  // Pretraga teretana po nazivu ili adresi (sa malim zakašnjenjem dok kucaš)
  useEffect(() => {
    const q = query.trim().replace(/[,()%*]/g, ' ');
    if (q.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      const { data } = await getSupabase()
        .from('gyms')
        .select('id, name, address')
        .or(`name.ilike.%${q}%,address.ilike.%${q}%`)
        .order('name')
        .limit(8);
      setResults(data || []);
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  async function add(gymId) {
    setError('');
    // prva teretana je automatski primarna
    const { error } = await getSupabase()
      .from('trainer_gyms')
      .insert({ trainer_id: userId, gym_id: gymId, is_primary: myGyms.length === 0 });
    if (error) setError(errorMessage(error));
    setQuery('');
    onChanged();
  }

  async function remove(gymId) {
    setError('');
    const { error } = await getSupabase().from('trainer_gyms').delete().eq('trainer_id', userId).eq('gym_id', gymId);
    if (error) setError(errorMessage(error));
    onChanged();
  }

  async function makePrimary(gymId) {
    setError('');
    const { error } = await getSupabase().rpc('set_primary_gym', { p_gym_id: gymId });
    if (error) setError(errorMessage(error));
    onChanged();
  }

  // podatke o teretani (naziv, adresa, cene…) menja samo administrator
  const canEdit = () => isAdmin;
  const noPrimary = myGyms.length > 1 && !myGyms.some((g) => g.is_primary);

  return (
    <section className="card">
      <h2 className="section-title">{L('Teretane u kojima radim', 'Gyms where I work')}</h2>
      <p className="small muted">
        {L('Klijenti te pronalaze preko ovih teretana na mapi. Zvezdicom označi', 'Clients find you through these gyms on the map. Use the star to mark your')}{' '}
        <strong>{L('primarnu', 'primary')}</strong>
        {L(
          ': tamo ti se prave automatski termini, a treninge u ostalim teretanama klijenti šalju kao zahtev koji ti potvrđuješ.',
          ' gym: automatic slots are created there, and sessions at your other gyms are sent by clients as requests you confirm.'
        )}
      </p>
      {noPrimary && <p className="alert alert-warn">{L('Označi zvezdicom svoju primarnu teretanu.', 'Mark your primary gym with the star.')}</p>}

      {myGyms.length > 0 ? (
        <ul className="my-gyms">
          {myGyms.map((g) => (
            <li key={g.id} className={g.is_primary ? 'is-primary' : ''}>
              <button
                type="button"
                className={`gym-star ${g.is_primary ? 'on' : ''}`}
                onClick={() => !g.is_primary && makePrimary(g.id)}
                aria-label={
                    g.is_primary
                      ? L(`${g.name} je primarna teretana`, `${g.name} is your primary gym`)
                      : L(`Označi ${g.name} kao primarnu`, `Mark ${g.name} as primary`)
                  }
                title={g.is_primary ? L('Primarna teretana', 'Primary gym') : L('Označi kao primarnu', 'Mark as primary')}
              >
                {g.is_primary ? <FaStar aria-hidden="true" /> : <FaRegStar aria-hidden="true" />}
              </button>
              <span className="my-gyms-text">
                <strong>
                  {g.name}
                  {g.is_primary && <span className="pill pill-primary">primarna</span>}
                  {g.is_approved === false && <span className="pill pill-warn">{L('čeka odobrenje', 'awaiting approval')}</span>}
                </strong>
                {g.address && <span className="small muted">{g.address}</span>}
              </span>
              {canEdit(g) && (
                <button className="btn btn-small btn-ghost" onClick={() => setEditing(g)}>
                  {L('Uredi', 'Edit')}
                </button>
              )}
              <button className="btn btn-small btn-ghost" onClick={() => remove(g.id)} aria-label={`${L('Ukloni', 'Remove')} ${g.name}`}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="alert alert-warn">{L('Još nisi dodao nijednu teretanu — pronađi je ispod.', 'You haven’t added any gym yet — find it below.')}</p>
      )}

      <div className="gym-search">
        <input
          className="input"
          placeholder={L('Pronađi teretanu: upiši naziv ili ulicu…', 'Find a gym: type a name or street…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query.trim().length >= 2 && (
          <ul className="gym-search-results">
            {searching && results.length === 0 && <li className="muted small">{L('Tražim…', 'Searching…')}</li>}
            {!searching && results.length === 0 && <li className="muted small">{L('Nema teretane sa tim nazivom.', 'No gym with that name.')}</li>}
            {results.map((g) => (
              <li key={g.id}>
                <button type="button" disabled={myIds.has(g.id)} onClick={() => add(g.id)}>
                  <span>
                    <strong>{g.name}</strong>
                    {g.address && <span className="small muted"> · {g.address}</span>}
                  </span>
                  <span className="small">{myIds.has(g.id) ? L('Dodata ✓', 'Added ✓') : L('+ Dodaj', '+ Add')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p className="alert alert-error">{error}</p>}

      {/* nove teretane dodaje samo administrator */}
      {editing === null &&
        (isAdmin ? (
          <button className="link-btn" onClick={() => setEditing('new')}>
            {L('+ Dodaj novu teretanu', '+ Add a new gym')}
          </button>
        ) : (
          <p className="small muted gym-missing">
            {L(
              'Tvoje teretane nema na listi? Pošalji nam njen naziv i adresu preko chata dole desno — dodaćemo je.',
              'Your gym isn’t listed? Send us its name and address via the chat in the bottom right — we’ll add it.'
            )}
          </p>
        ))}
      {editing !== null && (
        <GymForm
          userId={userId}
          gym={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}
