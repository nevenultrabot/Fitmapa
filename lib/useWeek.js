'use client';

import { useEffect, useMemo, useState } from 'react';
import { getSupabase } from './supabase';
import { TZ, locale, dayKey } from './format';
import { getLang } from './lang';
import { useLang } from './i18n';

const SHORT = {
  sr: ['Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub', 'Ned'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

function addDaysKey(key, n) {
  const d = new Date(key + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function labelFor(key, opts) {
  return new Intl.DateTimeFormat(locale(), { timeZone: TZ, ...opts }).format(new Date(key + 'T12:00:00Z'));
}

// Aktivna nedelja (pon–ned). Od nedelje u 22h baza već vraća sledeću nedelju.
export function buildWeek(row) {
  const today = dayKey(new Date());
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = addDaysKey(row.first_day, i);
    return {
      key,
      iso: i + 1,
      short: SHORT[getLang()][i],
      num: labelFor(key, { day: 'numeric' }).replace('.', ''),
      label: labelFor(key, { weekday: 'long', day: 'numeric', month: 'long' }),
      past: key < today,
      today: key === today,
    };
  });
  const range = `${labelFor(days[0].key, { day: 'numeric', month: 'long' })} – ${labelFor(days[6].key, {
    day: 'numeric',
    month: 'long',
  })}`;
  return { start: row.week_start, end: row.week_end, days, range };
}

export function useWeek() {
  const { lang } = useLang();
  const [row, setRow] = useState(null);
  useEffect(() => {
    getSupabase()
      .rpc('active_week')
      .then(({ data, error }) => {
        const r = Array.isArray(data) ? data[0] : data;
        if (!error && r) setRow(r);
      });
  }, []);
  // nazivi dana se preračunaju kad se promeni jezik
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (row ? buildWeek(row) : null), [row, lang]);
}
