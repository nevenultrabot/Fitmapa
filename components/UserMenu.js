'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  FiCalendar,
  FiPlusCircle,
  FiUsers,
  FiUser,
  FiBookmark,
  FiLogOut,
  FiShield,
  FiHelpCircle,
  FiMessageCircle,
} from 'react-icons/fi';
import Avatar from './Avatar';
import LangSwitch from './LangSwitch';
import { useUnreadMessages } from '@/lib/chat';
import { getSupabase } from '@/lib/supabase';
import { useT } from '@/lib/i18n';

// Avatar gore desno → padajući meni naloga (trener ili vežbač)
export default function UserMenu({ user, profile, onLogout, onNavigate }) {
  const L = useT();
  const [open, setOpen] = useState(false);
  const [avatar, setAvatar] = useState(null);
  const [requests, setRequests] = useState(0);
  const [pending, setPending] = useState(0); // za administratora: treneri/teretane koji čekaju odobrenje
  const ref = useRef(null);
  const pathname = usePathname();
  const router = useRouter();
  const isTrainer = profile?.role === 'trainer';
  const unreadMsgs = useUnreadMessages(user.id);
  const name = profile?.full_name || user.email;

  // slika trenera + broj novih zahteva vežbača
  useEffect(() => {
    if (!isTrainer) return;
    const supabase = getSupabase();
    supabase.from('trainers').select('avatar_url').eq('id', user.id).maybeSingle().then(({ data }) => setAvatar(data?.avatar_url || null));
    supabase.rpc('my_client_requests').then(({ data }) => setRequests((data || []).length));
  }, [isTrainer, user.id, pathname]);

  useEffect(() => {
    if (!profile?.is_admin) return;
    getSupabase()
      .rpc('admin_pending_count')
      .then(({ data }) => setPending(data || 0));
  }, [profile?.is_admin, pathname]);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // "Moj profil": trener → javni profil (tamo su i Uredi profil i Istorija), vežbač → /profil
  const profileHref = isTrainer ? `/trener/${user.id}` : '/profil';
  const items = isTrainer
    ? [
        { href: '/panel', label: L('Moj panel', 'My dashboard'), icon: FiCalendar, hint: L('raspored', 'schedule') },
        { href: '/panel?tab=add', label: L('Pravljenje termina', 'Slot setup'), icon: FiPlusCircle },
        { href: '/panel?tab=clients', label: L('Vežbači', 'Clients'), icon: FiUsers, badge: requests },
        { href: profileHref, label: L('Moj profil', 'My profile'), icon: FiUser, hint: L('izmene i prethodni treninzi', 'edit and past sessions') },
      ]
    : [
        { href: profileHref, label: L('Moj profil', 'My profile'), icon: FiUser, hint: L('izmene i prethodni treninzi', 'edit and past sessions') },
        { href: '/?pogled=raspored', label: L('Moji termini', 'My sessions'), icon: FiBookmark },
      ];
  // uputstvo sa telefonom (za one koji ne znaju kako se koristi)
  items.push({ href: '/poruke', label: L('Poruke', 'Messages'), icon: FiMessageCircle, badge: unreadMsgs });
  items.push({ href: '/uputstvo', label: L('Uputstvo', 'Guide'), icon: FiHelpCircle, hint: L('kako se koristi', 'how it works') });
  if (profile?.is_admin) items.push({ href: '/admin', label: L('Administracija', 'Admin'), icon: FiShield, hint: L('odobravanje trenera', 'trainer approvals'), badge: pending });

  return (
    <div className={`user-menu ${open ? 'open' : ''}`} ref={ref}>
      <button
        type="button"
        className="user-menu-btn"
        onClick={() => {
          setOpen((o) => !o);
          onNavigate?.(); // na telefonu zatvori ☰ meni
        }}
        onDoubleClick={() => {
          setOpen(false);
          onNavigate?.();
          router.push(profileHref);
        }}
        title={L('Dvoklik — moj profil', 'Double-click — my profile')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={L('Moj nalog', 'My account')}
      >
        <Avatar url={avatar} name={name} size="sm" />
        {(pending > 0 || unreadMsgs > 0) && <span className="user-menu-dot" aria-hidden="true" />}
      </button>

      <div className="user-menu-list" role="menu">
        {/* klik na glavu menija: trener → javni profil kako ga drugi vide, vežbač → njegov profil */}
        <Link
          href={isTrainer ? `/trener/${user.id}?pregled=1` : '/profil'}
          className="user-menu-head"
          role="menuitem"
          onClick={() => {
            setOpen(false);
            onNavigate?.();
          }}
        >
          <Avatar url={avatar} name={name} size="md" />
          <span className="user-menu-head-text">
            <strong>{name}</strong>
            <span>{isTrainer ? L('Personalni trener', 'Personal trainer') : L('Vežbač', 'Client')}</span>
            <small>{isTrainer ? L('Pogledaj profil kako ga drugi vide →', 'See your profile as others do →') : L('Pogledaj svoj profil →', 'View your profile →')}</small>
          </span>
        </Link>
        {items.map(({ href, label, icon: Icon, hint, badge }) => (
          <Link
            key={href}
            href={href}
            className="user-menu-item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
          >
            <Icon aria-hidden="true" />
            <span>
              {label}
              {hint && <small>{hint}</small>}
            </span>
            {badge > 0 && <span className="tab-badge">{badge}</span>}
          </Link>
        ))}
        {/* samo u aplikaciji (tamo nema ☰ menija sa jezikom) */}
        <div className="user-menu-lang">
          <LangSwitch userId={user.id} />
        </div>
        <button type="button" className="user-menu-item user-menu-logout" role="menuitem" onClick={onLogout}>
          <FiLogOut aria-hidden="true" />
          <span>{L('Odjava', 'Sign out')}</span>
        </button>
      </div>
    </div>
  );
}
