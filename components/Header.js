'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FiCalendar, FiMenu, FiMessageCircle, FiX } from 'react-icons/fi';
import Logo from './Logo';
import AppBack from './AppBack';
import UserMenu from './UserMenu';
import NotificationsBell from './NotificationsBell';
import LangSwitch from './LangSwitch';
import { LANG_KEY, useLang, useT } from '@/lib/i18n';
import { useSession } from '@/lib/useSession';
import { useUnreadMessages } from '@/lib/chat';
import { getSupabase } from '@/lib/supabase';

export default function Header() {
  const { loading, user, profile } = useSession();
  const router = useRouter();
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const unreadMsgs = useUnreadMessages(user?.id);
  const L = useT();
  const { lang, setLang } = useLang();

  // Jezik i nalog: ako je na ovom uređaju već izabran jezik, upiše se u nalog
  // (po njemu stižu push obaveštenja). Ako nije, preuzme se jezik iz naloga (npr. novi telefon).
  useEffect(() => {
    if (!user || !profile?.language) return;
    let local = null;
    try {
      local = localStorage.getItem(LANG_KEY);
    } catch {}
    if (local && local !== profile.language) {
      getSupabase().rpc('set_my_language', { p_lang: local }).then(() => {}, () => {});
    } else if (!local && profile.language !== lang) {
      setLang(profile.language);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, profile?.language]);

  // Boja sajta po ulozi: gost = neutralno (bez boje), vežbač = zelena, trener = plava.
  // Pamti se na uređaju da ne bljesne pogrešna boja pri učitavanju (vidi app/layout.js).
  useEffect(() => {
    if (loading || (user && !profile)) return;
    const tema = !user ? 'gost' : profile.role === 'trainer' ? 'trener' : 'vezbac';
    const html = document.documentElement;
    html.classList.toggle('theme-trainer', tema === 'trener');
    html.classList.toggle('theme-guest', tema === 'gost');
    try {
      if (tema === 'gost') localStorage.removeItem('fitmapa-tema');
      else localStorage.setItem('fitmapa-tema', tema);
    } catch {}
  }, [loading, user, profile]);

  const navRef = useRef(null);
  const toggleRef = useRef(null);

  useEffect(() => setOpen(false), [pathname]);

  // ☰ meni se sam zatvara na klik/dodir bilo gde van njega (logo, dugme na stranici, prazno) i na Esc
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (navRef.current?.contains(e.target) || toggleRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function logout() {
    setOpen(false);
    await getSupabase().auth.signOut();
    router.push('/');
  }

  const isActive = (href) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const links = [
    // Početna nije u meniju — na nju se ide klikom na logo
    { href: '/mapa', label: L('Mapa', 'Map') },
    { href: '/treneri', label: L('Treneri', 'Trainers') },
    { href: '/teretane', label: L('Teretane', 'Gyms') },
  ];

  return (
    <header className="header">
      <AppBack />
      <Link href="/" className="logo" aria-label={L('FitMapa — početna', 'FitMapa — home')}>
        <Logo size={30} />
      </Link>

      <nav className={`nav ${open ? 'open' : ''}`} ref={navRef}>
        <div className="nav-pages">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`nav-link ${isActive(l.href) ? 'active' : ''}`}
              onClick={() => setOpen(false) /* zatvori i kad je to stranica na kojoj već jesi */}
            >
              {l.label}
            </Link>
          ))}
        </div>
        <div className="nav-account">
          <LangSwitch userId={user?.id} />
          {loading ? null : !user ? (
            <Link href="/prijava" className="nav-link nav-login" onClick={() => setOpen(false)}>
              {L('Prijavi se', 'Sign in')}
            </Link>
          ) : null}
        </div>
      </nav>

      {/* vežbač: „Moji termini” jednim klikom, pored obaveštenja (početna, osvetljen raspored) */}
      {!loading && user && profile && profile.role !== 'trainer' && (
        <Link
          href="/?pogled=raspored"
          className="bell-btn hdr-cal"
          aria-label={L('Moji termini', 'My sessions')}
          title={L('Moji termini', 'My sessions')}
          onClick={() => setOpen(false)}
        >
          <FiCalendar aria-hidden="true" />
        </Link>
      )}
      {/* Poruke (chat) sa brojem nepročitanih — u aplikaciji su u donjoj traci */}
      {!loading && user && (
        <Link
          href="/poruke"
          className={`bell-btn hdr-msg${pathname.startsWith('/poruke') ? ' active' : ''}`}
          aria-label={unreadMsgs > 0 ? L(`Poruke (${unreadMsgs} nepročitanih)`, `Messages (${unreadMsgs} unread)`) : L('Poruke', 'Messages')}
          title={L('Poruke', 'Messages')}
          onClick={() => setOpen(false)}
        >
          <FiMessageCircle aria-hidden="true" />
          {unreadMsgs > 0 && <span className="bell-count">{unreadMsgs > 99 ? '99+' : unreadMsgs}</span>}
        </Link>
      )}
      {!loading && user && profile && <NotificationsBell userId={user.id} role={profile.role} />}
      {!loading && user && (
        <UserMenu user={user} profile={profile} onLogout={logout} onNavigate={() => setOpen(false)} />
      )}

      {/* gost: registracija je uvek na dohvat ruke (i na telefonu, pored ☰) */}
      {!loading && !user && !pathname.startsWith('/prijava') && (
        <Link href="/prijava?registracija=1" className="btn btn-small btn-accent hdr-join" onClick={() => setOpen(false)}>
          {L('Registruj se', 'Sign up')}
        </Link>
      )}

      <button ref={toggleRef} className="nav-toggle" onClick={() => setOpen((o) => !o)} aria-label={open ? L('Zatvori meni', 'Close menu') : L('Otvori meni', 'Open menu')}>
        {open ? <FiX size={24} /> : <FiMenu size={24} />}
      </button>
    </header>
  );
}
