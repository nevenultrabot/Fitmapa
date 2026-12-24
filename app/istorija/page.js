'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FiDownload, FiLock } from 'react-icons/fi';
import Avatar from '@/components/Avatar';
import { getSupabase } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { dayKey, formatDayShort, formatTime, monthKey, monthLabel } from '@/lib/format';
import { useT } from '@/lib/i18n';

// Istorija odrađenih treninga — vidi je samo trener ili vežbač čija je.
export default function HistoryPage() {
  const L = useT();
  const router = useRouter();
  const { loading, user, profile } = useSession();
  const [rows, setRows] = useState(null);
  const [myTrainers, setMyTrainers] = useState([]);
  const [person, setPerson] = useState('all');
  const [month, setMonth] = useState('all');

  const isTrainer = profile?.role === 'trainer';

  useEffect(() => {
    if (!loading && !user) router.push('/prijava?next=/istorija');
  }, [loading, user, router]);

  useEffect(() => {
    if (!user || !profile) return;
    const supabase = getSupabase();
    supabase
      .from('bookings')
      .select(
        'id, trainer_id, client_id, place:gyms(name), slots!inner(starts_at, ends_at, gyms(name)), client:profiles!bookings_client_id_fkey(full_name), trainers(avatar_url, profiles!trainers_id_fkey(full_name))'
      )
      .eq(isTrainer ? 'trainer_id' : 'client_id', user.id)
      .eq('status', 'confirmed')
      .lt('slots.ends_at', new Date().toISOString())
      .then(({ data }) => {
        const list = (data || [])
          .filter((b) => b.slots)
          .map((b) => ({
            id: b.id,
            start: b.slots.starts_at,
            end: b.slots.ends_at,
            gym: b.place?.name || b.slots.gyms?.name || '',
            personId: isTrainer ? b.client_id : b.trainer_id,
            personName: (isTrainer ? b.client?.full_name : b.trainers?.profiles?.full_name) || (isTrainer ? L('Vežbač', 'Client') : L('Trener', 'Trainer')),
            personAvatar: isTrainer ? null : b.trainers?.avatar_url || null,
          }))
          .sort((a, b) => new Date(b.start) - new Date(a.start));
        setRows(list);
      });

    if (!isTrainer) {
      supabase
        .from('trainer_clients')
        .select('trainer_id, status, trainers(avatar_url, profiles!trainers_id_fkey(full_name))')
        .eq('client_id', user.id)
        .then(({ data }) => setMyTrainers(data || []));
    }
  }, [user, profile, isTrainer]);

  const people = useMemo(() => {
    const map = new Map();
    for (const r of rows || []) map.set(r.personId, r.personName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'sr'));
  }, [rows]);

  const months = useMemo(() => [...new Set((rows || []).map((r) => monthKey(r.start)))], [rows]);

  const filtered = useMemo(
    () => (rows || []).filter((r) => (person === 'all' || r.personId === person) && (month === 'all' || monthKey(r.start) === month)),
    [rows, person, month]
  );

  const byMonth = useMemo(() => {
    const map = new Map();
    for (const r of filtered) {
      const k = monthKey(r.start);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return [...map.entries()];
  }, [filtered]);

  function downloadCsv() {
    const head = [
      L('Datum', 'Date'),
      L('Početak', 'Start'),
      L('Kraj', 'End'),
      isTrainer ? L('Vežbač', 'Client') : L('Trener', 'Trainer'),
      L('Teretana', 'Gym'),
    ];
    const lines = [...filtered]
      .reverse()
      .map((r) => [dayKey(r.start), formatTime(r.start), formatTime(r.end), r.personName, r.gym]);
    // ime koje počinje sa = + - @ Excel bi pročitao kao formulu → apostrof ispred ga pretvara u običan tekst
    const cell = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const csv = [head, ...lines].map((l) => l.map(cell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `fitmapa-istorija${month !== 'all' ? '-' + month : ''}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading || !user || rows === null) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;

  const thisMonth = monthKey(new Date());
  const thisMonthCount = rows.filter((r) => monthKey(r.start) === thisMonth).length;
  const personWord = isTrainer ? 'vežbač' : 'trener';

  return (
    <div className="page narrow history-page">
      <h1>{L('Prethodni treninzi', 'Past sessions')}</h1>
      <p className="small muted history-private">
        <FiLock aria-hidden="true" />{' '}
        {L('Svi odrađeni treninzi. Vidiš ih samo ti.', 'All your completed sessions. Only you can see them.')}
      </p>

      {!isTrainer && myTrainers.length > 0 && (
        <section className="card my-trainers">
          <h2 className="section-title">{L('Moji treneri', 'My trainers')}</h2>
          <ul>
            {myTrainers.map((t) => {
              const n = t.trainers?.profiles?.full_name || L('Trener', 'Trainer');
              return (
                <li key={t.trainer_id}>
                  <Link href={`/trener/${t.trainer_id}`}>
                    <Avatar url={t.trainers?.avatar_url} name={n} size="sm" />
                    <span>{n}</span>
                    {t.status === 'pending' && <span className="pill pill-warn">{L('čeka potvrdu', 'awaiting confirmation')}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="history-stats">
        <div className="stat">
          <span className="stat-num">{rows.length}</span>
          <span className="small muted">{L('ukupno treninga', 'total sessions')}</span>
        </div>
        <div className="stat">
          <span className="stat-num">{thisMonthCount}</span>
          <span className="small muted">{L('ovog meseca', 'this month')}</span>
        </div>
        <div className="stat">
          <span className="stat-num">{people.length}</span>
          <span className="small muted">{isTrainer
            ? people.length === 1
              ? L('vežbač', 'client')
              : L('vežbača', 'clients')
            : people.length === 1
              ? L('trener', 'trainer')
              : L('trenera', 'trainers')}</span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card empty-week">
          <strong>{L('Još nema odrađenih treninga.', 'No completed sessions yet.')}</strong>
          <p className="small muted">
            {L('Treninzi se ovde pojavljuju automatski čim prođu.', 'Sessions appear here automatically once they’re over.')}{' '}
            {!isTrainer && <Link href="/mapa">{L('Pronađi trenera →', 'Find a trainer →')}</Link>}
          </p>
        </div>
      ) : (
        <>
          <div className="history-filters">
            <label className="field">
              <span>{isTrainer ? L('Vežbač', 'Client') : L('Trener', 'Trainer')}</span>
              <select className="input" value={person} onChange={(e) => setPerson(e.target.value)}>
                <option value="all">{L('Svi', 'All')}</option>
                {people.map(([id, n]) => (
                  <option key={id} value={id}>{n}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{L('Mesec', 'Month')}</span>
              <select className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
                <option value="all">{L('Svi meseci', 'All months')}</option>
                {months.map((m) => (
                  <option key={m} value={m}>{monthLabel(m)}</option>
                ))}
              </select>
            </label>
            <button className="btn history-csv" onClick={downloadCsv} disabled={filtered.length === 0}>
              <FiDownload aria-hidden="true" /> {L('Preuzmi tabelu', 'Download table')}
            </button>
          </div>

          {byMonth.length === 0 && <p className="muted">{L('Nema treninga za izabrani filter.', 'No sessions for the selected filter.')}</p>}

          {byMonth.map(([m, items]) => {
            const counts = new Map();
            for (const r of items) counts.set(r.personName, (counts.get(r.personName) || 0) + 1);
            return (
              <section key={m} className="card history-month">
                <div className="history-month-head">
                  <h2>{monthLabel(m)}</h2>
                  <span className="pill">{items.length} {items.length === 1 ? L('trening', 'session') : L('treninga', 'sessions')}</span>
                </div>
                {person === 'all' && counts.size > 1 && (
                  <div className="history-counts">
                    {[...counts.entries()]
                      .sort((a, b) => b[1] - a[1])
                      .map(([n, c]) => (
                        <span key={n} className="chip">
                          {n} <b>×{c}</b>
                        </span>
                      ))}
                  </div>
                )}
                <ul className="history-rows">
                  {items.map((r) => (
                    <li key={r.id}>
                      <span className="history-date">
                        <strong>{formatDayShort(r.start)}</strong>
                        <span className="small muted">
                          {formatTime(r.start)}–{formatTime(r.end)}
                        </span>
                      </span>
                      <span className="history-who-row">
                        <Avatar url={r.personAvatar} name={r.personName} size="sm" />
                        <span className="history-who">
                          <strong>{r.personName}</strong>
                          <span className="small muted">{r.gym}</span>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <p className="small muted">
            {L(
              `„Preuzmi tabelu” pravi fajl koji se otvara u Excel-u ili Google Sheets-u (prikazani ${personWord === 'vežbač' ? 'vežbači' : 'treneri'} i meseci).`,
              `“Download table” creates a file that opens in Excel or Google Sheets (the ${isTrainer ? 'clients' : 'trainers'} and months shown).`
            )}
          </p>
        </>
      )}
    </div>
  );
}
