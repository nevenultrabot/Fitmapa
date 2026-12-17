'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { FiUsers, FiMap, FiCalendar, FiMessageCircle, FiUserCheck } from 'react-icons/fi';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/useSession';
import { useUnreadMessages } from '@/lib/chat';

// teg (bučica) za Teretane — u Feather ikonama ga nema
function GymIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
    </svg>
  );
}

// Donja traka — samo kad je FitMapa otvorena
// kao aplikacija (sa ikonice na početnom ekranu). Vežbač i gost: Treneri / Mapa / Teretane / Termini / Poruke;
// trener: Raspored / Vežbači / Poruke. Umesto ☰ menija gore koristi se ova traka,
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
    const root = document.documentElement;
    root.classList.toggle('is-standalone', standalone); // strelica „Nazad” gore levo (i za goste)
    if (!standalone) root.classList.remove('is-app');
  }, [standalone]);

  return standalone ? (
    <Suspense fallback={null}>
      <AppTabs />
    </Suspense>
  ) : null;
}

// kartice (sesija se učitava samo u aplikaciji)
function AppTabs() {
  const L = useT();
  const pathname = usePathname() || '/';
  const { loading, user, profile } = useSession();
  const params = useSearchParams();
  const unread = useUnreadMessages(user?.id);

  // traka postoji samo za prijavljene; gost u aplikaciji ima ☰ meni gore, kao na telefonu u pregledaču
  // (klasa is-app sakriva ☰ i ostavlja mesto za traku; dok se sesija učitava, pretpostavi da je prijavljen)
  const show = loading || Boolean(user);
  useEffect(() => {
    document.documentElement.classList.toggle('is-app', show);
    return () => document.documentElement.classList.remove('is-app');
  }, [show]);

  const isTrainer = profile?.role === 'trainer';
  const poruke = {
    href: user || loading ? '/poruke' : '/prijava?next=/poruke',
    label: L('Poruke', 'Messages'),
    Icon: FiMessageCircle,
    on: pathname.startsWith('/poruke'),
    badge: unread,
  };

  const tabs = isTrainer
    ? [
        { href: '/panel', label: L('Raspored', 'Schedule'), Icon: FiCalendar, on: pathname.startsWith('/panel') && params.get('tab') !== 'clients' },
        { href: '/panel?tab=clients', label: L('Vežbači', 'Clients'), Icon: FiUserCheck, on: pathname.startsWith('/panel') && params.get('tab') === 'clients' },
        poruke,
      ]
    : [
        { href: '/treneri', label: L('Treneri', 'Trainers'), Icon: FiUsers, on: pathname.startsWith('/trener') },
        { href: '/mapa', label: L('Mapa', 'Map'), Icon: FiMap, on: pathname.startsWith('/mapa') },
        { href: '/teretane', label: L('Teretane', 'Gyms'), Icon: GymIcon, on: pathname.startsWith('/teretane') },
        {
          href: loading ? '/' : !user ? '/prijava' : '/?pogled=raspored',
          label: L('Termini', 'Sessions'),
          Icon: FiCalendar,
          on: pathname === '/' && params.get('pogled') === 'raspored',
        },
        poruke,
      ];

  if (!user) return null;

  return (
    <nav className="appbar" aria-label={L('Glavni meni aplikacije', 'App navigation')}>
      {tabs.map(({ href, label, Icon, on, badge }) => (
        <Link key={label} href={href} className={`appbar-tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
          <span className="appbar-ico">
            <Icon aria-hidden="true" />
            {badge > 0 && <span className="appbar-badge">{badge > 99 ? '99+' : badge}</span>}
          </span>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
