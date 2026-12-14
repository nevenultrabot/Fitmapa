'use client';

import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { WEEKS_AHEAD } from '@/lib/useWeek';
import { useT } from '@/lib/i18n';

// Naziv nedelje po udaljenosti od tekuće
export function useWeekTitle() {
  const L = useT();
  return (offset) =>
    offset === 0
      ? L('Ova nedelja', 'This week')
      : offset === 1
        ? L('Sledeća nedelja', 'Next week')
        : L(`Za ${offset} nedelje`, `In ${offset} weeks`);
}

// ‹ Ova nedelja · 14. decembar – 20. decembar ›   (od tekuće do mesec dana unapred)
export default function WeekNav({ offset, onChange, week, dark = false, className = '' }) {
  const L = useT();
  const title = useWeekTitle();
  return (
    <div className={`week-nav${dark ? ' week-nav-dark' : ''} ${className}`}>
      <button
        type="button"
        className="week-nav-btn"
        onClick={() => onChange(Math.max(0, offset - 1))}
        disabled={offset <= 0}
        aria-label={L('Prethodna nedelja', 'Previous week')}
      >
        <FiChevronLeft aria-hidden="true" />
      </button>
      <span className="week-nav-label">
        <strong>{title(offset)}</strong>
        {week && <span>{week.range}</span>}
      </span>
      <button
        type="button"
        className="week-nav-btn"
        onClick={() => onChange(Math.min(WEEKS_AHEAD, offset + 1))}
        disabled={offset >= WEEKS_AHEAD}
        aria-label={L('Sledeća nedelja', 'Next week')}
      >
        <FiChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}
