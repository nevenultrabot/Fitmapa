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

// Termini se prave i zakazuju do mesec dana unapred: tekuća nedelja + još 4 (SQL 016)
export const WEEKS_AHEAD = 4;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Aktivna nedelja (pon–ned) pomerena za `offset` nedelja. Od nedelje u 22h baza već vraća sledeću nedelju.
export function buildWeek(row, offset = 0) {
  const today = dayKey(new Date());
  const first = addDaysKey(row.first_day, offset * 7);
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = addDaysKey(first, i);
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
  const shift = (iso) => (offset ? new Date(new Date(iso).getTime() + offset * WEEK_MS).toISOString() : iso);
  return { start: shift(row.week_start), end: shift(row.week_end), days, range, offset };
}

// offset: 0 = ova nedelja, 1 = sledeća … WEEKS_AHEAD
export function useWeek(offset = 0) {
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
  return useMemo(() => (row ? buildWeek(row, offset) : null), [row, lang, offset]);
}
