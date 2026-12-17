import Link from 'next/link';
import Avatar from './Avatar';
import { formatDayShort, formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

// variant: 'row' (lista u teretani) ili 'tile' (stranica Treneri)
export default function TrainerCard({ t, variant = 'row' }) {
  const L = useT();
  const next = t.nextSlot
    ? L(`Slobodno: ${formatDayShort(t.nextSlot)} u ${formatTime(t.nextSlot)}`, `Available: ${formatDayShort(t.nextSlot)} at ${formatTime(t.nextSlot)}`)
    : L('Nema slobodnih termina ove nedelje', 'No free slots this week');

  if (variant === 'tile') {
    return (
      <Link href={`/trener/${t.id}`} className="trainer-tile">
        <Avatar url={t.avatar_url} name={t.name} size="xl" />
        <strong className="trainer-tile-name">{t.name}</strong>
        {t.gyms?.length > 0 && <span className="small">{t.gyms.map((g) => g.name).join(', ')}</span>}
        <span className="trainer-tile-foot">
          <span className={`small ${t.nextSlot ? 'next-slot' : 'muted'}`}>{next}</span>
        </span>
      </Link>
    );
  }

  return (
    <Link href={`/trener/${t.id}`} className="trainer-card">
      <Avatar url={t.avatar_url} name={t.name} size="md" />
      <span className="trainer-card-text">
        <strong>{t.name}</strong>
        <span className={`small ${t.nextSlot ? 'next-slot' : 'muted'}`}>{next}</span>
      </span>
      <span className="chev" aria-hidden="true">›</span>
    </Link>
  );
}
