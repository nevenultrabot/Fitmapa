'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { FiChevronLeft, FiChevronRight, FiX } from 'react-icons/fi';
import { useT } from '@/lib/i18n';

// Slika preko celog ekrana (npr. cenovnik). Zatvara se klikom pored, na X ili tasterom Esc.
// onPrev/onNext (opciono) = listanje galerije strelicama i tasterima ← →.
export default function Lightbox({ src, title, onClose, onPrev = null, onNext = null }) {
  const L = useT();
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onPrev?.();
      else if (e.key === 'ArrowRight') onNext?.();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose, onPrev, onNext]);

  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-head">
          <strong>{title}</strong>
          <button className="lightbox-close" onClick={onClose} aria-label={L('Zatvori', 'Close')}>
            <FiX aria-hidden="true" />
          </button>
        </div>
        <div className="lightbox-body">
          <img src={src} alt={title} />
          {onPrev && (
            <button className="lightbox-nav prev" onClick={onPrev} aria-label={L('Prethodna slika', 'Previous image')}>
              <FiChevronLeft aria-hidden="true" />
            </button>
          )}
          {onNext && (
            <button className="lightbox-nav next" onClick={onNext} aria-label={L('Sledeća slika', 'Next image')}>
              <FiChevronRight aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
