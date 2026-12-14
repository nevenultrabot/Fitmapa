'use client';

import { useState } from 'react';
import { FiImage, FiType } from 'react-icons/fi';
import MapView from '@/components/MapView';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { uploadPhoto } from '@/lib/upload';
import { useT } from '@/lib/i18n';

const MAX_PHOTOS = 10; // najviše slika u galeriji jedne teretane (isto pravilo je i u bazi, SQL 012)

/**
 * Dodavanje nove ili izmena postojeće teretane (naziv, adresa, radno vreme,
 * članarina, slika, cenovnik, lokacija na mapi).
 * linkTrainer: novu teretanu odmah poveži sa trenerom koji ju je dodao.
 */
export default function GymForm({ userId, gym, onCancel, onSaved, linkTrainer = true }) {
  const L = useT();
  const [f, setF] = useState({
    name: gym?.name || '',
    address: gym?.address || '',
    opening_hours: gym?.opening_hours || '',
    membership: gym?.membership || '',
  });
  const [image, setImage] = useState(gym?.image_url || null);
  const [photos, setPhotos] = useState(gym?.photos || []); // galerija (SQL 012)
  const [priceList, setPriceList] = useState(gym?.price_list_url || null);
  // kako se prikazuju cene: 'text' (kratak opis) ili 'image' (slika cenovnika); null = još nije izabrano
  const [priceMode, setPriceMode] = useState(
    gym ? (gym.price_list_url ? 'image' : gym.membership ? 'text' : null) : null
  );
  const [point, setPoint] = useState(gym ? { lat: gym.lat, lng: gym.lng } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function onFile(e, setter, opts) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      setter(await uploadPhoto(userId, file, opts));
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
    e.target.value = '';
  }

  // galerija: više slika odjednom, najviše MAX_PHOTOS
  async function onGalleryFiles(e) {
    const files = [...(e.target.files || [])].slice(0, MAX_PHOTOS - photos.length);
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    setError('');
    try {
      const urls = [];
      for (const file of files) urls.push(await uploadPhoto(userId, file));
      setPhotos((p) => [...p, ...urls]);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!point) {
      setError(L('Klikni na mapu da označiš gde se teretana nalazi.', 'Click the map to mark where the gym is.'));
      return;
    }
    if (priceMode === 'image' && !priceList) {
      setError(L('Otpremi sliku cenovnika ili izaberi da cene upišeš kao tekst.', 'Upload a price list image or choose to enter prices as text.'));
      return;
    }
    setBusy(true);
    const supabase = getSupabase();
    const values = {
      name: f.name.trim(),
      address: f.address.trim() || null,
      opening_hours: f.opening_hours.trim(),
      // čuva se samo jedan način prikaza cena
      membership: priceMode === 'text' ? f.membership.trim() : '',
      image_url: image,
      price_list_url: priceMode === 'image' ? priceList : null,
      // galerija se šalje samo ako kolona postoji (stara teretana je ima) ili ima slika
      ...(gym?.photos !== undefined || photos.length > 0 ? { photos } : {}),
      lat: point.lat,
      lng: point.lng,
    };
    let err;
    let saved = null;
    if (gym) {
      ({ data: saved, error: err } = await supabase.from('gyms').update(values).eq('id', gym.id).select().maybeSingle());
      if (!err && !saved) err = new Error(L('Nemaš pravo da menjaš ovu teretanu.', 'You don’t have permission to edit this gym.'));
    } else {
      ({ data: saved, error: err } = await supabase.from('gyms').insert({ ...values, created_by: userId }).select().single());
      if (!err && linkTrainer) ({ error: err } = await supabase.from('trainer_gyms').insert({ trainer_id: userId, gym_id: saved.id }));
    }
    setBusy(false);
    if (err) setError(errorMessage(err));
    else {
      if (!gym && saved && saved.is_approved === false)
        window.alert(L('Teretana je dodata. Biće vidljiva na mapi čim je administrator odobri.', 'Gym added. It will appear on the map once an admin approves it.'));
      onSaved(saved);
    }
  }

  return (
    <form className="form add-gym" onSubmit={submit}>
      <h3 className="sub-title">{gym ? `${L('Uredi', 'Edit')}: ${gym.name}` : L('Nova teretana', 'New gym')}</h3>

      <div className="field">
        <span className="field-label">{L('Slika teretane', 'Gym photo')}</span>
        <div className="gym-form-image">
          {image ? <img src={image} alt="" /> : <span className="gym-form-empty">{L('Bez slike', 'No photo')}</span>}
          <label className="btn btn-small">
            {image ? L('Promeni sliku', 'Change photo') : L('Dodaj sliku', 'Add photo')}
            <input type="file" accept="image/*" hidden onChange={(e) => onFile(e, setImage)} disabled={busy} />
          </label>
        </div>
      </div>

      <div className="field">
        <span className="field-label">
          {L('Galerija', 'Gallery')} ({photos.length}/{MAX_PHOTOS}){' '}
          <span className="muted small">{L('— prostor, sprave, svlačionice…', '— space, equipment, locker rooms…')}</span>
        </span>
        <div className="gallery">
          {photos.map((url) => (
            <div key={url} className="gallery-item">
              <img src={url} alt="" />
              <button
                type="button"
                className="gallery-remove"
                onClick={() => setPhotos((p) => p.filter((x) => x !== url))}
                aria-label={L('Ukloni sliku', 'Remove photo')}
              >
                ✕
              </button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <label className="gallery-add">
              {busy ? L('Otpremam…', 'Uploading…') : L('+ Dodaj slike', '+ Add photos')}
              <input type="file" accept="image/*" multiple hidden onChange={onGalleryFiles} disabled={busy} />
            </label>
          )}
        </div>
        {photos.length > 0 && <span className="small muted">{L('Promene galerije se čuvaju klikom na „Sačuvaj teretanu”.', 'Gallery changes are saved when you click “Save gym”.')}</span>}
      </div>

      <div className="row">
        <label className="field">
          <span>{L('Naziv teretane', 'Gym name')}</span>
          <input className="input" value={f.name} onChange={set('name')} required />
        </label>
        <label className="field">
          <span>{L('Tačna adresa', 'Exact address')}</span>
          <input className="input" value={f.address} onChange={set('address')} placeholder={L('Ulica i broj, Novi Sad', 'Street and number, Novi Sad')} />
        </label>
      </div>
      <label className="field">
        <span>{L('Radno vreme', 'Opening hours')}</span>
        <input className="input" value={f.opening_hours} onChange={set('opening_hours')} placeholder={L('Pon–Pet 07–23h · Sub 09–21h · Ned 10–18h', 'Mon–Fri 07–23h · Sat 09–21h · Sun 10–18h')} />
      </label>

      {/* Cene: tekst ILI slika cenovnika */}
      <fieldset className="field price-mode">
        <legend>{L('Kako želiš da prikažeš cene?', 'How do you want to show prices?')}</legend>
        <div className="price-mode-options">
          <button
            type="button"
            className={priceMode === 'text' ? 'price-option active' : 'price-option'}
            onClick={() => setPriceMode('text')}
          >
            <FiType aria-hidden="true" />
            <strong>{L('Tekst', 'Text')}</strong>
            <span>{L('Kratko, npr. „Mesečna 4.000 RSD"', 'Short, e.g. “Monthly 4,000 RSD”')}</span>
          </button>
          <button
            type="button"
            className={priceMode === 'image' ? 'price-option active' : 'price-option'}
            onClick={() => setPriceMode('image')}
          >
            <FiImage aria-hidden="true" />
            <strong>{L('Slika cenovnika', 'Price list image')}</strong>
            <span>{L('Screenshot ili fotografija cenovnika', 'Screenshot or photo of the price list')}</span>
          </button>
        </div>

        {priceMode === 'text' && (
          <input
            className="input"
            value={f.membership}
            onChange={set('membership')}
            placeholder={L('Mesečna 4.000 RSD · Dnevna 500 RSD', 'Monthly 4,000 RSD · Day pass 500 RSD')}
            autoFocus
          />
        )}
        {priceMode === 'image' && (
          <div className="gym-form-image">
            {priceList ? <img src={priceList} alt="" /> : <span className="gym-form-empty">{L('Još nije otpremljen', 'Not uploaded yet')}</span>}
            <label className="btn btn-small">
              {priceList ? L('Promeni cenovnik', 'Change price list') : L('Otpremi cenovnik', 'Upload price list')}
              {/* veća rezolucija da bi se tekst na cenovniku lepo čitao */}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => onFile(e, setPriceList, { maxSize: 2400, quality: 0.9 })}
                disabled={busy}
              />
            </label>
          </div>
        )}
      </fieldset>

      <p className="small">{point ? L('✓ Lokacija označena (klikni ponovo da je pomeriš)', '✓ Location marked (click again to move it)') : L('Klikni na mapu tačno gde je teretana:', 'Click the map exactly where the gym is:')}</p>
      <MapView
        gyms={[]}
        onMapClick={setPoint}
        pickedPoint={point}
        center={point || undefined}
        showLocate={false}
        zoom={gym ? 15 : 13}
        className="map-small"
      />
      {error && <p className="alert alert-error">{error}</p>}
      <div className="modal-actions">
        <button className="btn btn-primary" disabled={busy}>{busy ? L('Čuvam…', 'Saving…') : gym ? L('Sačuvaj teretanu', 'Save gym') : L('Dodaj teretanu', 'Add gym')}</button>
        <button type="button" className="btn" onClick={onCancel}>{L('Odustani', 'Cancel')}</button>
      </div>
    </form>
  );
}
