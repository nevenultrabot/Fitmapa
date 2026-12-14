'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { formatDateTime, formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

const STATUS_LABEL = {
  confirmed: ['Potvrđen', 'Confirmed'],
  cancelled_by_client: ['Otkazao si', 'You cancelled'],
  cancelled_by_trainer: ['Trener je otkazao', 'Trainer cancelled'],
  pending: ['Čeka potvrdu', 'Awaiting confirmation'],
  declined: ['Trener je odbio zahtev', 'Trainer declined the request'],
  expired: ['Trener nije odgovorio na vreme', 'Trainer did not reply in time'],
};

export default function MyBookingsPage() {
  const L = useT();
  const router = useRouter();
  const { loading, user } = useSession();
  const [bookings, setBookings] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    if (!user) return;
    const supabase = getSupabase();
    const { data } = await supabase
      .from('bookings')
      .select('id, status, note, created_at, expires_at, trainer_id, place:gyms(name), slots(starts_at, ends_at, gyms(name)), trainers(profiles!trainers_id_fkey(full_name))')
      .eq('client_id', user.id)
      .order('created_at', { ascending: false });
    const list = (data || []).sort((x, y) => new Date(y.slots?.starts_at) - new Date(x.slots?.starts_at));
    setBookings(list);
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.push('/prijava?next=/moji-termini');
    load();
  }, [loading, user, load, router]);

  async function cancel(id, pending) {
    if (!window.confirm(pending ? L('Sigurno želiš da povučeš zahtev?', 'Withdraw this request?') : L('Sigurno želiš da otkažeš ovaj termin?', 'Cancel this session?'))) return;
    const { error } = await getSupabase().rpc('cancel_booking', { p_booking_id: id });
    setMessage(
      error ? { type: 'error', text: errorMessage(error) } : { type: 'ok', text: pending ? L('Zahtev je povučen.', 'Request withdrawn.') : L('Termin je otkazan.', 'Session cancelled.') }
    );
    load();
  }

  if (loading || bookings === null) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;

  const now = Date.now();
  const upcoming = bookings.filter(
    (b) => (b.status === 'confirmed' || b.status === 'pending') && new Date(b.slots?.starts_at).getTime() > now
  );
  const placeOf = (b) => b.place?.name || b.slots?.gyms?.name;
  const past = bookings.filter((b) => !upcoming.includes(b));

  return (
    <div className="page narrow">
      <h1>{L('Moji termini', 'My sessions')}</h1>
      {message && <p className={`alert alert-${message.type}`}>{message.text}</p>}

      <h2 className="section-title">{L('Predstojeći', 'Upcoming')}</h2>
      {upcoming.length === 0 ? (
        <p className="muted">
          {L('Nemaš zakazanih termina.', 'You have no booked sessions.')}{' '}
          <Link href="/mapa">{L('Pronađi trenera na mapi →', 'Find a trainer on the map →')}</Link>
        </p>
      ) : (
        <ul className="booking-list">
          {upcoming.map((b) => (
            <li key={b.id} className="card booking-card">
              <div>
                <strong>{formatDateTime(b.slots.starts_at)} – {formatTime(b.slots.ends_at)}</strong>
                <div>
                  <Link href={`/trener/${b.trainer_id}`}>{b.trainers?.profiles?.full_name || L('Trener', 'Trainer')}</Link>
                  <span className="muted"> · {placeOf(b)}</span>
                </div>
                {b.status === 'pending' && (
                  <p className="small">
                    <span className="pill pill-warn">{L('Čeka potvrdu trenera', 'Awaiting trainer confirmation')}</span>{' '}
                    <span className="muted">
                      {L('odgovor najkasnije', 'reply by')} {formatDateTime(b.expires_at)}
                    </span>
                  </p>
                )}
                {b.note && <p className="small muted">„{b.note}”</p>}
              </div>
              <button className="btn btn-danger btn-small" onClick={() => cancel(b.id, b.status === 'pending')}>
                {b.status === 'pending' ? L('Povuci zahtev', 'Withdraw request') : L('Otkaži', 'Cancel')}
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2 className="section-title">{L('Istorija treninga', 'Session history')}</h2>
      {past.length === 0 ? (
        <p className="muted">{L('Ništa još.', 'Nothing yet.')}</p>
      ) : (
        <ul className="booking-list">
          {past.map((b) => {
            return (
              <li key={b.id} className="card booking-card column">
                <div className="booking-card-top">
                  <div>
                    <strong>{b.slots ? formatDateTime(b.slots.starts_at) : ''}</strong>
                    <div>
                      <Link href={`/trener/${b.trainer_id}`}>{b.trainers?.profiles?.full_name || L('Trener', 'Trainer')}</Link>
                      <span className="muted"> · {placeOf(b)}</span>
                    </div>
                  </div>
                  <span className={`pill ${b.status === 'confirmed' ? '' : 'pill-muted'}`}>
                    {b.status === 'confirmed' ? L('Odrađen', 'Done') : STATUS_LABEL[b.status] ? L(...STATUS_LABEL[b.status]) : ''}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
