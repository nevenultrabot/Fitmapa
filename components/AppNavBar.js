'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FiUsers, FiMap, FiCalendar } from 'react-icons/fi';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/useSession';

// teg (bučica) za Teretane — u Feather ikonama ga nema
function GymIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
    </svg>
  );
}

// Donja traka sa karticama Treneri / Mapa / Teretane / Termini — samo kad je FitMapa otvorena
// kao aplikacija (sa ikonice na početnom ekranu). Tada umesto ☰ menija gore koristi se ova traka,
// a gore desno ostaje avatar (Moj profil, Odjava). Nazad radi pokretom prsta od leve ivice.
export default function AppNavBar() {
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const check = () => setStandalone(Boolean(mq?.matches) || window.navigator.standalone === true);
    check();
    mq?.addEventListener?.('change', check);
    return () => mq?.removeEventListener?.('change', check);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('is-app', standalone);
  }, [standalone]);

  return standalone ? <AppTabs /> : null;
}

// kartice (sesija se učitava samo u aplikaciji)
function AppTabs() {
  const L = useT();
  const pathname = usePathname() || '/';
  const { loading, user, profile } = useSession();
  const [search, setSearch] = useState('');

  // ?pogled=raspored (Moji termini na početnoj) — čita se posle promene stranice
  useEffect(() => {
    setSearch(window.location.search || '');
  }, [pathname]);

  const isTrainer = profile?.role === 'trainer';
  const terminiHref = loading ? '/' : !user ? '/prijava' : isTrainer ? '/panel' : '/?pogled=raspored';
  const terminiOn = isTrainer ? pathname.startsWith('/panel') : pathname === '/' && search.includes('pogled=raspored');

  const tabs = [
    { href: '/treneri', label: L('Treneri', 'Trainers'), Icon: FiUsers, on: pathname.startsWith('/trener') },
    { href: '/mapa', label: L('Mapa', 'Map'), Icon: FiMap, on: pathname.startsWith('/mapa') },
    { href: '/teretane', label: L('Teretane', 'Gyms'), Icon: GymIcon, on: pathname.startsWith('/teretane') },
    { href: terminiHref, label: L('Termini', 'Sessions'), Icon: FiCalendar, on: terminiOn },
  ];

  return (
    <nav className="appbar" aria-label={L('Glavni meni aplikacije', 'App navigation')}>
      {tabs.map(({ href, label, Icon, on }) => (
        <Link key={label} href={href} className={`appbar-tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
