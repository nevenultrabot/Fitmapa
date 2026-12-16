'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { formatDateTime, formatTime, dayKey, whatsappLink, viberLink } from '@/lib/format';
import { useT } from '@/lib/i18n';
import WeekNav, { useWeekTitle } from '@/components/WeekNav';

export default function Schedule({ userId, week, weekOffset = 0, onWeekChange, onAddClick, mode = 'auto' }) {
  const L = useT();
  const weekTitle = useWeekTitle();
  const [slots, setSlots] = useState(null);
  const [message, setMessage] = useState(null);
  const [cancelling, setCancelling] = useState(null); // { booking, slot }
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    if (!week) return;
    const { data, error } = await getSupabase()
      .from('slots')
      .select(
        'id, starts_at, ends_at, status, gym_id, gyms(name), bookings(id, status, note, expires_at, gym_id, place:gyms(name), client:profiles!bookings_client_id_fkey(full_name, phone))'
      )
      .eq('trainer_id', userId)
      .gte('starts_at', week.start)
      .lt('starts_at', week.end)
      .order('starts_at');
    if (error) setMessage({ type: 'error', text: error.message });
    setSlots(data || []);
  }, [userId, week]);

  useEffect(() => {
    load();
    const supabase = getSupabase();
    const channel = supabase
      .channel(`panel-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'slots', filter: `trainer_id=eq.${userId}` }, () =>
        load()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, load]);

  async function run(id, fn, okText) {
    setBusyId(id);
    const { error } = await fn();
    setBusyId(null);
    setMessage(error ? { type: 'error', text: errorMessage(error) } : okText ? { type: 'ok', text: okText } : null);
    load();
  }

  const setSlot = (slot, status) =>
    run(slot.id, () => getSupabase().rpc('set_slot_status', { p_slot_id: slot.id, p_status: status }));

  const deleteSlot = (slot) => {
    if (!window.confirm(L(`Obrisati termin ${formatDateTime(slot.starts_at)}?`, `Delete the slot ${formatDateTime(slot.starts_at)}?`))) return;
    run(slot.id, () => getSupabase().from('slots').delete().eq('id', slot.id), L('Termin je obrisan.', 'Slot deleted.'));
  };

  const setDay = (key, status) =>
    run(key, () => getSupabase().rpc('set_day_status', { p_day: key, p_status: status }),
      status === 'blocked' ? L('Dan je blokiran — zakazani termini su ostali netaknuti.', 'Day blocked — booked sessions were left untouched.') : L('Dan je ponovo otvoren.', 'Day reopened.'));

  const respond = (booking, accept) =>
    run(booking.id, () => getSupabase().rpc('respond_booking', { p_booking_id: booking.id, p_accept: accept }),
      accept ? L('Zahtev je prihvaćen — trening je potvrđen.', 'Request accepted — session confirmed.') : L('Zahtev je odbijen, termin je ponovo slobodan.', 'Request declined, the slot is free again.'));

  function confirmCancel(reopen) {
    const { booking } = cancelling;
    setCancelling(null);
    run(booking.id, () => getSupabase().rpc('cancel_booking', { p_booking_id: booking.id, p_reopen: reopen }),
      L('Rezervacija je otkazana. Javi se klijentu da ga obavestiš.', 'Booking cancelled. Contact the client to let them know.'));
  }

  if (!week || slots === null) return <p className="muted">{L('Učitavam raspored…', 'Loading schedule…')}</p>;

  const now = Date.now();
  const future = slots.filter((s) => new Date(s.starts_at).getTime() > now);
  const booked = future.filter((s) => s.status === 'booked').length;
  const free = future.filter((s) => s.status === 'open').length;
  const activeBooking = (s) => (s.bookings || []).find((b) => b.status === 'confirmed' || b.status === 'pending');
  const requests = future.filter((s) => activeBooking(s)?.status === 'pending');

  return (
    <div>
      <div className="week-banner">
        <div>
          <strong>{L('Raspored', 'Schedule')}</strong>
          {onWeekChange ? (
            <WeekNav offset={weekOffset} onChange={onWeekChange} week={week} className="week-banner-nav" />
          ) : (
            <span className="week-banner-range">
              {weekTitle(weekOffset)} · {week.range}
            </span>
          )}
        </div>
        <p className="small">
          {mode === 'auto'
            ? L(
                'Automatski termini: aplikacija sama pravi sve termine svaki dan od 07 do 22h, mesec dana unapred. Blokiraj termine ili cele dane kad ne radiš — blokirani se ne vraćaju. Ručni režim uključuješ u kartici „Pravljenje termina”.',
                'Automatic slots: the app creates every slot each day from 07:00 to 22:00, a month ahead. Block slots or whole days when you don’t work — blocked ones stay blocked. Switch to manual in the “Slot setup” tab.'
              )
            : L(
                'Ručni režim: termine praviš sam u kartici „Pravljenje termina”, do mesec dana unapred. Obriši ili blokiraj termine kad ne radiš.',
                'Manual mode: you create slots yourself in the “Slot setup” tab, up to a month ahead. Delete or block slots when you don’t work.'
              )}
        </p>
      </div>

      {message && <p className={`alert alert-${message.type}`} onClick={() => setMessage(null)}>{message.text}</p>}

      {requests.length > 0 && (
        <div className="card requests-card">
          <strong>
            {requests.length === 1
              ? L('Imaš 1 zahtev za trening u drugoj teretani', 'You have 1 request for a session at another gym')
              : L(`Imaš ${requests.length} zahteva za trening u drugoj teretani`, `You have ${requests.length} requests for sessions at another gym`)}
          </strong>
          <ul>
            {requests.map((s) => {
              const b = activeBooking(s);
              return (
                <li key={b.id}>
                  <span>
                    <strong>{b.client?.full_name || L('Klijent', 'Client')}</strong> · {formatDateTime(s.starts_at)} · {b.place?.name}
                    <span className="small muted"> ({L('ističe', 'expires')} {formatDateTime(b.expires_at)})</span>
                  </span>
                  <span className="requests-actions">
                    <button className="btn btn-small btn-primary" disabled={busyId === b.id} onClick={() => respond(b, true)}>{L('Prihvati', 'Accept')}</button>
                    <button className="btn btn-small btn-danger btn-outline" disabled={busyId === b.id} onClick={() => respond(b, false)}>{L('Odbij', 'Decline')}</button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="stats">
        <div className="stat">
          <span className="stat-num">{booked}</span>
          <span className="small muted">{L('zakazano', 'booked')}</span>
        </div>
        <div className="stat">
          <span className="stat-num">{free}</span>
          <span className="small muted">{L('slobodno', 'free')}</span>
        </div>
        {mode === 'manual' && (
          <button className="btn btn-primary" onClick={() => onAddClick()}>+ {L('Dodaj termine', 'Add time slots')}</button>
        )}
      </div>

      {slots.length === 0 && (
        <div className="card empty-week">
          <strong>{L('Još nemaš termine za ovu nedelju.', 'You have no slots for this week yet.')}</strong>
          <p className="small muted">{L('Klikni „Dodaj termine”: izaberi dane i radno vreme, a termini se prave sami.', 'Click “Add time slots”: choose the days and working hours, and the slots are created automatically.')}</p>
        </div>
      )}

      <div className="week-list">
        {week.days.map((day) => {
          const items = slots.filter((s) => dayKey(s.starts_at) === day.key);
          const editable = items.filter((s) => s.status !== 'booked' && new Date(s.starts_at).getTime() > now);
          const allBlocked = editable.length > 0 && editable.every((s) => s.status === 'blocked');

          if (day.past) {
            const doneCount = items.filter((s) => s.status === 'booked').length;
            return (
              <div key={day.key} className="day-past">
                <span className="day-past-name">{day.label}</span>
                <span className="small muted">{doneCount > 0 ? L(`${doneCount} odrađenih`, `${doneCount} done`) : L('prošao', 'past')}</span>
              </div>
            );
          }

          return (
            <section key={day.key} className={`card day-card ${day.today ? 'is-today' : ''}`}>
              <div className="day-card-head">
                <h3>
                  {day.label}
                  {day.today && <span className="pill">{L('danas', 'today')}</span>}
                </h3>
                <div className="day-card-actions">
                  {editable.length > 0 && (
                    <button
                      className="btn btn-small"
                      disabled={busyId === day.key}
                      onClick={() => setDay(day.key, allBlocked ? 'open' : 'blocked')}
                    >
                      {allBlocked ? L('Otvori ceo dan', 'Open whole day') : L('Ne radim ovaj dan', 'Not working this day')}
                    </button>
                  )}
                  {mode === 'manual' && (
                    <button className="btn btn-small btn-ghost" onClick={() => onAddClick(day.iso)}>
                      + {L('Dodaj', 'Add')}
                    </button>
                  )}
                </div>
              </div>

              {items.length === 0 ? (
                <p className="small muted day-empty">{L('Nema termina — ovaj dan si nedostupan.', 'No slots — you are unavailable this day.')}</p>
              ) : (
                <ul className="slot-rows">
                  {items.map((s) => {
                    const booking = activeBooking(s);
                    const pending = booking?.status === 'pending';
                    const past = new Date(s.starts_at).getTime() <= now;
                    return (
                      <li key={s.id} className={`slot-row status-${s.status} ${pending ? 'is-pending' : ''} ${past ? 'past' : ''}`}>
                        <div className="slot-row-time">
                          <strong>{formatTime(s.starts_at)}</strong>
                          <span className="small muted">–{formatTime(s.ends_at)}</span>
                        </div>
                        <div className="slot-row-info">
                          {s.status === 'booked' && booking ? (
                            <div className="slot-row-who">
                              <span className="clients-initial sm" aria-hidden="true">
                                {(booking.client?.full_name || 'K').charAt(0).toUpperCase()}
                              </span>
                              <div>
                              <strong>
                                {booking.client?.full_name || L('Klijent', 'Client')}
                                {pending && <span className="pill pill-warn">{L('zahtev', 'request')}</span>}
                              </strong>
                              {booking.client?.phone && (
                                <span className="small">
                                  <a href={`tel:${booking.client.phone}`}>{booking.client.phone}</a>
                                  {' · '}
                                  <a href={whatsappLink(booking.client.phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                                  {' · '}
                                  <a href={viberLink(booking.client.phone)}>Viber</a>
                                </span>
                              )}
                              {booking.note && <span className="small muted">„{booking.note}”</span>}
                              </div>
                            </div>
                          ) : (
                            <span className={`status-label ${s.status}`}>
                              {s.status === 'open' ? L('Slobodan', 'Free') : s.status === 'blocked' ? L('Blokiran (klijenti ga ne vide)', 'Blocked (clients can’t see it)') : L('Zauzet', 'Booked')}
                            </span>
                          )}
                          <span className="small muted">
                            {booking && booking.gym_id && booking.gym_id !== s.gym_id ? (
                              <>
                                <b>{booking.place?.name}</b> ({L('termin je bio u', 'slot was at')} {s.gyms?.name})
                              </>
                            ) : (
                              s.gyms?.name
                            )}
                          </span>
                        </div>
                        {!past && (
                          <div className="slot-row-actions">
                            {pending && (
                              <>
                                <button className="btn btn-small btn-primary" disabled={busyId === booking.id} onClick={() => respond(booking, true)}>
                                  {L('Prihvati', 'Accept')}
                                </button>
                                <button className="btn btn-small btn-danger btn-outline" disabled={busyId === booking.id} onClick={() => respond(booking, false)}>
                                  {L('Odbij', 'Decline')}
                                </button>
                              </>
                            )}
                            {s.status === 'booked' && booking && !pending && (
                              <button
                                className="btn btn-small btn-danger"
                                disabled={busyId === booking.id}
                                onClick={() => setCancelling({ booking, slot: s })}
                              >
                                {L('Otkaži', 'Cancel')}
                              </button>
                            )}
                            {s.status === 'open' && (
                              <button className="btn btn-small" disabled={busyId === s.id} onClick={() => setSlot(s, 'blocked')}>
                                {L('Blokiraj', 'Block')}
                              </button>
                            )}
                            {s.status === 'blocked' && (
                              <button className="btn btn-small" disabled={busyId === s.id} onClick={() => setSlot(s, 'open')}>
                                {L('Otvori', 'Open')}
                              </button>
                            )}
                            {s.status !== 'booked' && mode === 'manual' && (
                              <button
                                className="btn btn-small btn-ghost"
                                disabled={busyId === s.id}
                                onClick={() => deleteSlot(s)}
                                aria-label={L('Obriši termin', 'Delete slot')}
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {cancelling && (
        <div className="modal-backdrop" onClick={() => setCancelling(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2 className="section-title">{L('Otkaži rezervaciju?', 'Cancel booking?')}</h2>
            <p>
              <strong>{cancelling.booking.client?.full_name}</strong>
              <br />
              {formatDateTime(cancelling.slot.starts_at)}
            </p>
            <p className="small muted">{L('Klijent će u aplikaciji videti da si otkazao. Preporuka: javi mu se i porukom.', 'The client will see in the app that you cancelled. Tip: send them a message too.')}</p>
            <div className="modal-actions column">
              <button className="btn btn-danger" onClick={() => confirmCancel(true)}>
                {L('Otkaži i oslobodi termin za druge', 'Cancel and free the slot for others')}
              </button>
              <button className="btn btn-danger btn-outline" onClick={() => confirmCancel(false)}>
                {L('Otkaži i blokiraj termin', 'Cancel and block the slot')}
              </button>
              <button className="btn" onClick={() => setCancelling(null)}>{L('Ne, vrati se', 'No, go back')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
