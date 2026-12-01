'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { FiArrowRight, FiChevronLeft, FiChevronRight, FiMapPin, FiSearch } from 'react-icons/fi';
import GymCover from './GymCover';
import { getSupabase } from '@/lib/supabase';
import { FOCUS_GYM_EVENT, withGymFields } from '@/lib/data';

const AUTO_MS = 4000; // slajder se sam pomera na sledeću teretanu
const PAUSE_MS = 6000; // posle dodira korisnika malo sačeka pa nastavi

/**
 * Telefon: deo ispod mape do kog vodi dugme „Teretane” na mapi.
 *  - pretraga + slajder teretana koji se sam vrti (strelice, tačkice, prevlačenje prstom)
 *  - dodir na teretanu → stranica se vrati na mapu, mapa priđe pinu teretane, pin postaje crven
 *    (MapExplorer sluša događaj FOCUS_GYM_EVENT)
 *  - link „Pogledaj sve teretane” vodi na stranicu /teretane
 * Na računaru se ne prikazuje (tamo je lista u panelu levo od mape).
 */
const focusOnMap = (id) => window.dispatchEvent(new CustomEvent(FOCUS_GYM_EVENT, { detail: id }));
export default function GymBrowse() {
  const [gyms, setGyms] = useState(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const trackRef = useRef(null);
  const pausedUntil = useRef(0);

  useEffect(() => {
    withGymFields((f) => getSupabase().from('gyms').select(`${f}, trainer_gyms(trainers(id))`).order('name')).then(({ data }) =>
      setGyms(
        (data || []).map((g) => ({ ...g, trainerCount: (g.trainer_gyms || []).filter((tg) => tg.trainers).length }))
      )
    );
  }, []);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (gyms || []).filter((g) => !q || `${g.name} ${g.address || ''}`.toLowerCase().includes(q));
  }, [gyms, query]);

  const go = useCallback(
    (n, smooth = true) => {
      const track = trackRef.current;
      if (!track || list.length === 0) return;
      const i = (n + list.length) % list.length;
      const slide = track.children[i];
      if (slide) track.scrollTo({ left: slide.offsetLeft - (track.clientWidth - slide.clientWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
      setIndex(i);
    },
    [list.length]
  );

  // nova pretraga → slajder na početak
  useEffect(() => {
    go(0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, gyms]);

  // automatsko vrtenje (pauza dok korisnik dira slajder)
  useEffect(() => {
    if (list.length < 2) return;
    const t = setInterval(() => {
      if (Date.now() < pausedUntil.current || document.hidden) return;
      go(index + 1);
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [go, index, list.length]);

  const pause = () => {
    pausedUntil.current = Date.now() + PAUSE_MS;
  };
  const step = (dir) => {
    pause();
    go(index + dir);
  };

  // prevlačenje prstom: tačkice prate slajd koji je na sredini
  function onScroll() {
    const track = trackRef.current;
    if (!track) return;
    const mid = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    [...track.children].forEach((el, i) => {
      const c = el.offsetLeft + el.clientWidth / 2;
      if (Math.abs(c - mid) < Math.abs(track.children[best].offsetLeft + track.children[best].clientWidth / 2 - mid)) best = i;
    });
    if (best !== index) setIndex(best);
  }

  return (
    <div className="gym-browse" id="teretane-lista">
      {/* Pretraga + slajder */}
      <section className="gym-browse-block">
        <h2 className="gym-browse-title">Teretane</h2>
        <label className="gym-browse-search">
          <FiSearch aria-hidden="true" />
          <input
            type="search"
            className="input"
            placeholder="Pretraži po nazivu ili adresi…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Pretraži teretane"
          />
        </label>

        {gyms === null ? (
          <p className="muted">Učitavam…</p>
        ) : list.length === 0 ? (
          <p className="muted">Nema teretana za „{query}”.</p>
        ) : (
          <div className="gym-slider">
            <div
              className="gym-slider-track"
              ref={trackRef}
              onScroll={onScroll}
              onTouchStart={pause}
              onPointerDown={pause}
            >
              {list.map((g) => (
                <div
                  key={g.id}
                  className="gym-slide"
                  role="button"
                  tabIndex={0}
                  onClick={() => focusOnMap(g.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), focusOnMap(g.id))}
                  aria-label={`Prikaži ${g.name} na mapi`}
                >
                  <span className="gym-slide-cover">
                    <GymCover gym={g.image_url || !g.photos?.[0] ? g : { ...g, image_url: g.photos[0] }} />
                    <span className="gym-slide-pill">
                      {g.trainerCount} {g.trainerCount === 1 ? 'trener' : 'trenera'}
                    </span>
                  </span>
                  <span className="gym-slide-body">
                    <strong>{g.name}</strong>
                    {g.address && <span className="small muted">{g.address}</span>}
                    <span className="gym-slide-actions">
                      <span className="gym-slide-cta">
                        <FiMapPin aria-hidden="true" /> Prikaži na mapi
                      </span>
                      <Link href={`/teretane/${g.id}`} className="gym-slide-page" onClick={(e) => e.stopPropagation()}>
                        Stranica <FiArrowRight aria-hidden="true" />
                      </Link>
                    </span>
                  </span>
                </div>
              ))}
            </div>
            {list.length > 1 && (
              <div className="gym-slider-nav">
                <button type="button" onClick={() => step(-1)} aria-label="Prethodna teretana">
                  <FiChevronLeft aria-hidden="true" />
                </button>
                <div className="gym-slider-dots" aria-hidden="true">
                  {list.map((g, i) => (
                    <span key={g.id} className={i === index ? 'on' : ''} />
                  ))}
                </div>
                <button type="button" onClick={() => step(1)} aria-label="Sledeća teretana">
                  <FiChevronRight aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <div className="gym-browse-block">
        <Link href="/teretane" className="gym-browse-all">
          Pogledaj sve teretane <FiArrowRight aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
