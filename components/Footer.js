'use client';

import Link from 'next/link';
import { FaInstagram, FaTiktok, FaWhatsapp } from 'react-icons/fa6';
import { FiMail } from 'react-icons/fi';
import Logo from './Logo';
import { useT } from '@/lib/i18n';

// Footer na svim stranicama: levo logo, u sredini društvene mreže i kontakt, desno meni jedan ispod drugog;
// ispod linije, na sredini, autorska prava.
// Linkovi su za sada opšti — kad otvorimo naloge i dobijemo broj i email, ovde se upišu pravi.
const CONTACT_WHATSAPP = ''; // npr. '381601234567' (bez + i razmaka)
const CONTACT_EMAIL = ''; // npr. 'kontakt@fitmapa.rs'
const LINKS = [
  { href: '/', label: ['Početna', 'Home'] },
  { href: '/mapa', label: ['Mapa', 'Map'] },
  { href: '/treneri', label: ['Treneri', 'Trainers'] },
  { href: '/teretane', label: ['Teretane', 'Gyms'] },
  { href: '/uputstvo', label: ['Uputstvo', 'Guide'] },
];

const SOCIAL = [
  { href: 'https://www.instagram.com/', label: ['FitMapa na Instagramu', 'FitMapa on Instagram'], icon: FaInstagram },
  { href: 'https://www.tiktok.com/', label: ['FitMapa na TikToku', 'FitMapa on TikTok'], icon: FaTiktok },
  { href: `https://wa.me/${CONTACT_WHATSAPP}`, label: ['Pitajte nas na WhatsApp-u', 'Ask us on WhatsApp'], icon: FaWhatsapp },
  { href: `mailto:${CONTACT_EMAIL}`, label: ['Pišite nam na email', 'Email us'], icon: FiMail },
];

export default function Footer() {
  const L = useT();
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Link href="/" className="logo" aria-label={L('FitMapa — početna', 'FitMapa — home')}>
            <Logo size={28} />
          </Link>
        </div>

        <div className="footer-social">
          {SOCIAL.map(({ href, label, icon: Icon }) => (
            <a
              key={href}
              href={href}
              target={href.startsWith('mailto:') ? undefined : '_blank'}
              rel="noopener noreferrer"
              aria-label={L(...label)}
              title={L(...label)}
            >
              <Icon aria-hidden="true" />
            </a>
          ))}
        </div>

        <nav className="footer-nav" aria-label="Footer">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href}>
              {L(...l.label)}
            </Link>
          ))}
        </nav>
      </div>

      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} FitMapa. {L('Sva prava zadržana.', 'All rights reserved.')}</span>
      </div>
    </footer>
  );
}
