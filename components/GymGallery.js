'use client';

import { useState } from 'react';
import Lightbox from './Lightbox';
import { useT } from '@/lib/i18n';

// Galerija teretane: mreža slika, klik otvara sliku preko celog ekrana sa listanjem (strelice, ← → na tastaturi).
// compact = traka do 4 slike (panel na mapi); "+N" otvara ostale.
export default function GymGallery({ photos = [], name = '', compact = false }) {
  const [open, setOpen] = useState(null); // indeks otvorene slike
  const L = useT();
  if (!photos.length) return null;

  const shown = compact ? photos.slice(0, 4) : photos;
  const more = photos.length - shown.length;
  const n = photos.length;

  return (
    <>
      <div className={`gym-gallery ${compact ? 'compact' : ''}`}>
        {shown.map((url, i) => (
          <button key={url} type="button" className="gym-gallery-item" onClick={() => setOpen(i)} aria-label={L(`Slika ${i + 1} od ${n}`, `Image ${i + 1} of ${n}`)}>
            <img src={url} alt="" loading="lazy" />
            {compact && i === shown.length - 1 && more > 0 && <span className="gym-gallery-more">+{more}</span>}
          </button>
        ))}
      </div>
      {open !== null && (
        <Lightbox
          src={photos[open]}
          title={`${name} · ${open + 1}/${n}`}
          onClose={() => setOpen(null)}
          onPrev={n > 1 ? () => setOpen((i) => (i - 1 + n) % n) : null}
          onNext={n > 1 ? () => setOpen((i) => (i + 1) % n) : null}
        />
      )}
    </>
  );
}
