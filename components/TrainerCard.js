import Link from 'next/link';
import { FiClock } from 'react-icons/fi';
import Avatar from './Avatar';
import { formatDayShort, formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n';

// variant: 'row' (lista u teretani) ili 'tile' (stranica Treneri)
export default function TrainerCard({ t, variant = 'row' }) {
  const L = useT();
  const when = t.nextSlot && L(`${formatDayShort(t.nextSlot)} u ${formatTime(t.nextSlot)}`, `${formatDayShort(t.nextSlot)} at ${formatTime(t.nextSlot)}`);
  const next = t.nextSlot
    ? L(`Slobodno: ${formatDayShort(t.nextSlot)} u ${formatTime(t.nextSlot)}`, `Available: ${formatDayShort(t.nextSlot)} at ${formatTime(t.nextSlot)}`)
    : L('Trenutno popunjen', 'Fully booked for now');

  if (variant === 'tile') {
    return (
      <Link href={`/trener/${t.id}`} className="trainer-tile">
        <Avatar url={t.avatar_url} name={t.name} size="xl" />
        <span className="trainer-tile-main">
          <strong className="trainer-tile-name">{t.name}</strong>
          {t.gyms?.length > 0 && <span className="small muted">{t.gyms.map((g) => g.name).join(', ')}</span>}
          <span className={`small trainer-tile-next ${t.nextSlot ? 'next-slot' : 'muted'}`}>
            {when ? <><FiClock aria-hidden="true" /> {when}</> : next}
          </span>
        </span>
        <span className={`trainer-tile-go${t.nextSlot ? '' : ' quiet'}`}>{t.nextSlot ? L('Zakaži', 'Book') : L('Profil', 'Profile')}</span>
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
