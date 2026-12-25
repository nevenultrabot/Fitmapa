'use client';

import { useEffect, useRef, useState } from 'react';
import { tr, useT } from '@/lib/i18n';

export const NOVI_SAD = { lng: 19.8335, lat: 45.2551 };
// Ceo grad: Novo naselje – Petrovaradin, Liman – Klisa ([zapad, jug], [istok, sever])
const CITY_BOUNDS = [[19.778, 45.222], [19.886, 45.296]];
// Besplatne mape bez API ključa (OpenStreetMap podaci)
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

/**
 * Mapa sa pinovima teretana.
 * - gyms: [{ id, name, lat, lng }]
 * - selectedId, onSelect(id): izbor teretane
 * - onMapClick({lng, lat}) + pickedPoint: za biranje lokacije nove teretane
 * - onLocated({lng, lat}, { manual }): kad se pronađe lokacija korisnika (manual = klik na dugme)
 * - sheetFraction: deo visine mape koji pokriva donji panel na telefonu (0–1), centar mape se pomera iznad njega
 * - cityOnPhone: na telefonu se mapa otvara odzumirana, tako da se vidi ceo grad (mapa na Početnoj)
 * - hoverCards: na računaru prelaz mišem preko pina otvara mini profil teretane (klik otvara panel)
 */

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PIN_SVG =
  '<svg width="34" height="34" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4C20.4 4 11 13.2 11 24.6 11 39.5 32 60 32 60s21-20.5 21-35.4C53 13.2 43.6 4 32 4z" fill="var(--accent)"/><rect x="20" y="22.5" width="24" height="4" rx="2" fill="var(--on-accent)"/><rect x="18" y="17" width="5" height="15" rx="2" fill="var(--on-accent)"/><rect x="41" y="17" width="5" height="15" rx="2" fill="var(--on-accent)"/></svg>';

// mini profil teretane (HTML za popup na mapi)
function gymCardHTML(gym) {
  const img = gym.image_url || gym.photos?.[0];
  const n = gym.trainerCount;
  return `<div class="gym-hover-card">
    <div class="gym-hover-cover">${img ? `<img src="${esc(img)}" alt="" />` : `<span class="gym-hover-empty">${PIN_SVG}</span>`}
      ${typeof n === 'number' ? `<span class="gym-hover-pill">${n} ${n === 1 ? tr('trener', 'trainer') : tr('trenera', 'trainers')}</span>` : ''}</div>
    <div class="gym-hover-body">
      <strong>${esc(gym.name)}</strong>
      ${gym.address ? `<span class="gym-hover-line">${esc(gym.address)}</span>` : ''}
      ${gym.opening_hours ? `<span class="gym-hover-line muted">${esc(gym.opening_hours)}</span>` : ''}
      <span class="gym-hover-cta">${tr('Vidi trenere →', 'See trainers →')}</span>
    </div>
  </div>`;
}
export default function MapView({
  gyms = [],
  selectedId = null,
  onSelect,
  onMapClick,
  pickedPoint = null,
  onLocated,
  sheetFraction = 0,
  center = NOVI_SAD,
  zoom = 13,
  showLocate = true,
  autoLocate = false,
  ctrlZoom = false,
  hoverCards = false,
  cityOnPhone = false,
  className = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const libRef = useRef(null);
  const markersRef = useRef(new Map());
  const userMarkerRef = useRef(null);
  const pickMarkerRef = useRef(null);
  const callbacks = useRef({});
  callbacks.current = { onSelect, onMapClick, onLocated };
  const popupRef = useRef(null);
  const hideTimer = useRef(null);

  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const L = useT();

  const wholeCity = () => cityOnPhone && window.matchMedia('(max-width: 899px)').matches;

  // 1) Pravljenje mape (jednom)
  useEffect(() => {
    let cancelled = false;
    let resizeObs = null;
    (async () => {
      const maplibregl = (await import('maplibre-gl')).default;
      if (cancelled || !containerRef.current) return;
      libRef.current = maplibregl;
      const touch = window.matchMedia?.('(pointer: coarse)').matches;
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLE,
        ...(wholeCity() ? { bounds: CITY_BOUNDS } : { center: [center.lng, center.lat], zoom }),
        attributionControl: false,
        dragRotate: false,   // bez rotiranja mape
        pitchWithRotate: false,
        // na Početnoj (računar): točkić skroluje stranicu, mapa se zumira uz Ctrl + točkić.
        // Na telefonu svuda: jedan prst pomera mapu, dva prsta zumiraju (mapa na Početnoj je niža
        // od ekrana, pa se stranica skroluje prevlačenjem iznad ili ispod nje).
        cooperativeGestures: ctrlZoom && !touch,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': tr('Drži Ctrl i skroluj da zumiraš mapu', 'Hold Ctrl and scroll to zoom the map'),
          'CooperativeGesturesHandler.MacHelpText': tr('Drži ⌘ i skroluj da zumiraš mapu', 'Hold ⌘ and scroll to zoom the map'),
          'CooperativeGesturesHandler.MobileHelpText': tr('Koristi dva prsta za pomeranje mape', 'Use two fingers to move the map'),
        },
      });
      // Gestovi: točkić zumira direktno; na dodir — 1 prst pomera, 2 prsta zumiraju
      map.touchZoomRotate?.disableRotation();
      map.touchPitch?.disable();
      if (touch) map.doubleClickZoom?.disable();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
      // Navođenje izvora mape je obavezno (licenca OpenStreetMap), ali ga skupljamo
      // u malu ikonicu ⓘ — tekst se vidi tek na klik
      map.once('load', () => {
        const attrib = containerRef.current?.querySelector('.maplibregl-ctrl-attrib');
        attrib?.classList.remove('maplibregl-compact-show');
        attrib?.removeAttribute('open');
      });
      map.on('click', (e) => callbacks.current.onMapClick?.({ lng: e.lngLat.lng, lat: e.lngLat.lat }));
      mapRef.current = map;
      // kad kontejner promeni veličinu (npr. animacija na početnoj), mapa se prilagodi
      resizeObs = new ResizeObserver(() => map.resize());
      resizeObs.observe(containerRef.current);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      resizeObs?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      markersRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2) Pinovi teretana
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!ready || !map || !maplibregl) return;

    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current.clear();
    popupRef.current?.remove();

    // mini profil samo na uređajima sa mišem
    const canHover = hoverCards && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    function showCard(gym) {
      clearTimeout(hideTimer.current);
      popupRef.current?.remove();
      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 22, maxWidth: '280px', className: 'gym-hover-popup' })
        .setLngLat([gym.lng, gym.lat])
        .setHTML(gymCardHTML(gym))
        .addTo(map);
      // mini profil ostaje otvoren dok je miš na njemu; klik na njega = isto kao klik na pin
      const node = popup.getElement();
      node.addEventListener('mouseenter', () => clearTimeout(hideTimer.current));
      node.addEventListener('mouseleave', () => hideCard());
      node.addEventListener('click', () => {
        hideCard(true);
        callbacks.current.onSelect?.(gym.id);
      });
      popupRef.current = popup;
    }
    function hideCard(now = false) {
      clearTimeout(hideTimer.current);
      const close = () => {
        popupRef.current?.remove();
        popupRef.current = null;
      };
      if (now) close();
      else hideTimer.current = setTimeout(close, 160);
    }

    for (const gym of gyms) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'gym-pin';
      el.setAttribute('aria-label', gym.name);
      el.innerHTML = '<span class="gym-pin-dot"></span><span class="gym-pin-label"></span>';
      el.querySelector('.gym-pin-label').textContent = gym.name;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        hideCard(true);
        callbacks.current.onSelect?.(gym.id);
      });
      if (canHover) {
        el.addEventListener('mouseenter', () => showCard(gym));
        el.addEventListener('mouseleave', () => hideCard());
      }
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([gym.lng, gym.lat]).addTo(map);
      markersRef.current.set(gym.id, { marker, el });
    }
    return () => {
      clearTimeout(hideTimer.current);
      popupRef.current?.remove();
    };
  }, [ready, gyms, hoverCards]);

  // 3) Označena teretana
  useEffect(() => {
    markersRef.current.forEach(({ el }, id) => el.classList.toggle('selected', id === selectedId));
    const map = mapRef.current;
    const gym = gyms.find((g) => g.id === selectedId);
    if (map && gym) map.flyTo({ center: [gym.lng, gym.lat], zoom: Math.max(map.getZoom(), 14), speed: 1.4 });
  }, [selectedId, gyms, ready]);

  // 4) Izabrana tačka (za novu teretanu)
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!ready || !map || !maplibregl) return;
    pickMarkerRef.current?.remove();
    pickMarkerRef.current = null;
    if (pickedPoint) {
      pickMarkerRef.current = new maplibregl.Marker({ color: '#14161a' })
        .setLngLat([pickedPoint.lng, pickedPoint.lat])
        .addTo(map);
    }
  }, [ready, pickedPoint]);

  // 5) Automatska lokacija samo ako je korisnik ranije već dozvolio
  useEffect(() => {
    if (!ready || !autoLocate || typeof navigator === 'undefined' || !navigator.permissions) return;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((p) => {
        if (p.state === 'granted') locate();
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, autoLocate]);

  // 6) Na telefonu: kad je donji panel otvoren, centar mape (npr. tvoja lokacija) se pomera iznad njega
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const apply = () => {
      const h = containerRef.current?.clientHeight || 0;
      map.easeTo({ padding: { top: 0, left: 0, right: 0, bottom: Math.round(h * sheetFraction) }, duration: 450 });
    };
    if (map.isMoving()) {
      map.once('moveend', apply);
      return () => map.off('moveend', apply);
    }
    apply();
  }, [ready, sheetFraction]);

  function locate(manual = false) {
    if (!navigator.geolocation) {
      setNotice(tr('Tvoj pregledač ne podržava lokaciju. Prikazujem Novi Sad.', 'Your browser does not support location. Showing Novi Sad.'));
      return;
    }
    setLocating(true);
    setNotice('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const point = { lng: pos.coords.longitude, lat: pos.coords.latitude };
        const map = mapRef.current;
        const maplibregl = libRef.current;
        if (!map || !maplibregl) return;
        userMarkerRef.current?.remove();
        const el = document.createElement('div');
        el.className = 'user-dot';
        userMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([point.lng, point.lat]).addTo(map);
        map.flyTo({ center: [point.lng, point.lat], zoom: 14 });
        callbacks.current.onLocated?.(point, { manual });
      },
      (err) => {
        setLocating(false);
        setNotice(
          err.code === 1
            ? tr('Lokacija je isključena, pa prikazujem ceo Novi Sad.', 'Location is not allowed. Showing Novi Sad — you can turn it on in your browser settings.')
            : tr('Ne mogu da pronađem lokaciju (GPS isključen?). Prikazujem Novi Sad.', 'Cannot find your location (GPS off?). Showing Novi Sad.')
        );
        if (wholeCity()) mapRef.current?.fitBounds(CITY_BOUNDS);
        else mapRef.current?.flyTo({ center: [NOVI_SAD.lng, NOVI_SAD.lat], zoom: 13 });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  return (
    <div className={`map-wrap ${hoverCards ? 'has-hover-cards' : ''} ${className}`}>
      <div ref={containerRef} className="map" />
      {showLocate && (
        <button type="button" className="locate-btn" onClick={() => locate(true)} disabled={locating}>
          {locating ? L('Tražim…', 'Searching…') : L('◎ Teretane oko mene', '◎ Gyms near me')}
        </button>
      )}
      {notice && (
        <div className="map-notice" role="status" onClick={() => setNotice('')}>
          {notice}
        </div>
      )}
    </div>
  );
}
