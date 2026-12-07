'use client';

import Link from 'next/link';
import { FaInstagram, FaTiktok, FaWhatsapp } from 'react-icons/fa6';
import { FiMail } from 'react-icons/fi';
import Logo from './Logo';

// Footer na svim stranicama: levo logo, u sredini društvene mreže i kontakt, desno meni jedan ispod drugog;
// ispod linije, na sredini, autorska prava.
// Linkovi su za sada opšti — kad otvorimo naloge i dobijemo broj i email, ovde se upišu pravi.
const CONTACT_WHATSAPP = ''; // npr. '381601234567' (bez + i razmaka)
const CONTACT_EMAIL = ''; // npr. 'kontakt@fitmapa.rs'
const LINKS = [
  { href: '/', label: 'Početna' },
  { href: '/mapa', label: 'Mapa' },
  { href: '/treneri', label: 'Treneri' },
  { href: '/teretane', label: 'Teretane' },
  { href: '/uputstvo', label: 'Uputstvo' },
];

const SOCIAL = [
  { href: 'https://www.instagram.com/', label: 'FitMapa na Instagramu', icon: FaInstagram },
  { href: 'https://www.tiktok.com/', label: 'FitMapa na TikToku', icon: FaTiktok },
  { href: `https://wa.me/${CONTACT_WHATSAPP}`, label: 'Pitajte nas na WhatsApp-u', icon: FaWhatsapp },
  { href: `mailto:${CONTACT_EMAIL}`, label: 'Pišite nam na email', icon: FiMail },
];

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Link href="/" className="logo" aria-label="FitMapa — početna">
            <Logo size={28} />
          </Link>
        </div>

        <div className="footer-social">
          {SOCIAL.map(({ href, label, icon: Icon }) => (
            <a
              key={label}
              href={href}
              target={href.startsWith('mailto:') ? undefined : '_blank'}
              rel="noopener noreferrer"
              aria-label={label}
              title={label}
            >
              <Icon aria-hidden="true" />
            </a>
          ))}
        </div>

        <nav className="footer-nav" aria-label="Footer">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} FitMapa. Sva prava zadržana.</span>
      </div>
    </footer>
  );
}
