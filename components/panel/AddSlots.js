'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import WeekNav from '@/components/WeekNav';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useT } from '@/lib/i18n';

function toMinutes(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export default function AddSlots(props) {
  const { gyms, mode = 'auto', onMode, modeBusy, modeMsg, onDone } = props;
  const L = useT();
  if (gyms.length === 0) return <ManualSlots {...props} />;
  return (
    <>
      {/* način pravljenja termina: automatski (podrazumevano) ili ručno */}
      <div className="card slot-mode">
        <h2 className="section-title">{L('Kako se prave termini?', 'How are slots created?')}</h2>
        <div className="slot-mode-switch" role="radiogroup" aria-label={L('Način pravljenja termina', 'Slot mode')}>
          {[
            ['auto', L('Automatski', 'Automatic'), L('preporučeno', 'recommended')],
            ['manual', L('Ručno', 'Manual'), L('praviš sam', 'you create them')],
          ].map(([id, label, sub]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              className={mode === id ? 'active' : ''}
              disabled={modeBusy}
              onClick={() => mode !== id && onMode?.(id)}
            >
              <strong>{label}</strong>
              <span>{sub}</span>
            </button>
          ))}
        </div>
        {mode === 'auto' ? (
          <>
            <p className="small">
              {L(
                'Svaki dan od 07 do 22h, po sat vremena, mesec dana unapred, u tvojoj primarnoj teretani. Kad ne radiš, blokiraš termin ili ceo dan u Rasporedu.',
                'Every day from 07:00 to 22:00, one hour each, a month ahead, at your primary gym. When you’re off, block a slot or a whole day in Schedule.'
              )}
            </p>
            <button type="button" className="btn btn-primary" onClick={onDone}>
              {L('Otvori raspored', 'Open schedule')}
            </button>
          </>
        ) : (
          <p className="small">
            {L('Termine dodaješ sam, ispod.', 'You add the slots yourself, below.')}
          </p>
        )}
        {modeMsg && <p className={`alert alert-${modeMsg.type}`}>{modeMsg.text}</p>}
      </div>
      {mode === 'manual' && <ManualSlots {...props} />}
    </>
  );
}

function ManualSlots({ gyms, week, weekOffset = 0, onWeekChange, presetDay, onDone, onNeedGym }) {
  const L = useT();
  const openDays = (week?.days || []).filter((d) => !d.past).map((d) => d.iso);
  const [gymId, setGymId] = useState(gyms[0]?.id || '');
  const [weekdays, setWeekdays] = useState(() =>
    presetDay ? [presetDay] : openDays.filter((n) => n <= 5).length ? openDays.filter((n) => n <= 5) : openDays
  );
  const [start, setStart] = useState('17:00');
  const [end, setEnd] = useState('21:00');
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  // druga nedelja → podrazumevano radni dani (u tekućoj samo dani koji nisu prošli)
  const firstOffset = useRef(weekOffset);
  useEffect(() => {
    if (weekOffset === firstOffset.current) return;
    firstOffset.current = null;
    const open = (week?.days || []).filter((d) => !d.past).map((d) => d.iso);
    const work = open.filter((n) => n <= 5);
    setWeekdays(work.length ? work : open);
    setMessage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekOffset]);

  const perDay = useMemo(() => {
    const diff = toMinutes(end) - toMinutes(start);
    return diff > 0 ? Math.floor(diff / minutes) : 0;
  }, [start, end, minutes]);

  if (gyms.length === 0) {
    return (
      <div className="card">
        <p>{L('Pre pravljenja termina izaberi bar jednu teretanu u kojoj radiš.', 'Before creating slots, choose at least one gym where you work.')}</p>
        <button className="btn btn-primary" onClick={onNeedGym}>{L('Idi na profil', 'Go to profile')}</button>
      </div>
    );
  }
  if (!week) return <p className="muted">{L('Učitavam…', 'Loading…')}</p>;

  const selected = weekdays.filter((n) => openDays.includes(n));
  const estimate = selected.length * perDay;

  function toggleDay(n) {
    setWeekdays((w) => (w.includes(n) ? w.filter((x) => x !== n) : [...w, n].sort()));
  }
  const preset = (list) => setWeekdays(list.filter((n) => openDays.includes(n)));

  async function submit(e) {
    e.preventDefault();
    setMessage(null);
    if (selected.length === 0) {
      setMessage({ type: 'error', text: L('Izaberi bar jedan dan.', 'Choose at least one day.') });
      return;
    }
    setBusy(true);
    const { data, error } = await getSupabase().rpc('create_slots', {
      p_gym_id: gymId,
      p_weekdays: selected,
      p_start: start,
      p_end: end,
      p_minutes: Number(minutes),
      p_week_offset: weekOffset,
    });
    setBusy(false);
    if (error) {
      setMessage({ type: 'error', text: errorMessage(error) });
    } else if (data === 0) {
      setMessage({ type: 'warn', text: L('Nema novih termina. Već postoje ili je to vreme prošlo.', 'No new slots. They already exist or the time has passed.') });
    } else {
      setMessage({ type: 'ok', text: L(`Napravljeno ${data} termina. Vežbači ih već vide.`, `Created ${data} slots. Clients can already see them.`) });
      setTimeout(onDone, 1200);
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <div>
        <h2 className="section-title">{L('Dodaj termine', 'Add time slots')}</h2>
        {onWeekChange && <WeekNav offset={weekOffset} onChange={onWeekChange} week={week} className="addslots-week" />}
        <p className="small muted">
          {L(
            'Izaberi nedelju, dane i vreme. Za drugačije vreme subotom dodaj termine još jednom.',
            'Choose the week, days and hours. For different Saturday hours, just add slots again.'
          )}
        </p>
      </div>

      <label className="field">
        <span>{L('Teretana', 'Gym')}</span>
        <select className="input" value={gymId} onChange={(e) => setGymId(e.target.value)}>
          {gyms.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      </label>

      <fieldset className="field">
        <legend>{L('Dani', 'Days')}</legend>
        <div className="week-pick">
          {week.days.map((d) => (
            <button
              type="button"
              key={d.key}
              disabled={d.past}
              className={selected.includes(d.iso) ? 'week-day active' : 'week-day'}
              onClick={() => toggleDay(d.iso)}
            >
              <span className="week-day-name">{d.short}</span>
              <span className="week-day-num">{d.num}</span>
            </button>
          ))}
        </div>
        <div className="preset-row">
          <button type="button" className="link-btn" onClick={() => preset([1, 2, 3, 4, 5])}>{L('Radni dani', 'Weekdays')}</button>
          <button type="button" className="link-btn" onClick={() => preset([6, 7])}>{L('Vikend', 'Weekend')}</button>
          <button type="button" className="link-btn" onClick={() => preset([1, 2, 3, 4, 5, 6, 7])}>{L('Svi preostali', 'All remaining')}</button>
          <button type="button" className="link-btn" onClick={() => setWeekdays([])}>{L('Poništi', 'Clear')}</button>
        </div>
      </fieldset>

      <div className="row">
        <label className="field">
          <span>{L('Od', 'From')}</span>
          <input className="input" type="time" step="900" value={start} onChange={(e) => setStart(e.target.value)} required />
        </label>
        <label className="field">
          <span>{L('Do', 'To')}</span>
          <input className="input" type="time" step="900" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </label>
        <label className="field">
          <span>{L('Trajanje', 'Duration')}</span>
          <select className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {[30, 45, 60, 75, 90, 120].map((m) => (
              <option key={m} value={m}>{m} min</option>
            ))}
          </select>
        </label>
      </div>

      <p className="estimate">
        {L('Biće napravljeno do', 'Up to')} <strong>{estimate}</strong> {L('termina', 'slots will be created')} · {perDay}{' '}
        {L('dnevno', 'per day')} × {selected.length} {selected.length === 1 ? L('dan', 'day') : L('dana', 'days')}
      </p>

      {message && <p className={`alert alert-${message.type}`}>{message.text}</p>}

      <button className="btn btn-primary btn-block" disabled={busy || estimate === 0}>
        {busy ? L('Pravim…', 'Creating…') : L('Napravi termine', 'Create slots')}
      </button>
    </form>
  );
}
