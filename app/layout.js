import { Manrope } from 'next/font/google';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import AppNavBar from '@/components/AppNavBar';
import Cursor from '@/components/Cursor';
import { LanguageProvider } from '@/lib/i18n';

const manrope = Manrope({ subsets: ['latin', 'latin-ext'], display: 'swap' });

export const metadata = {
  metadataBase: new URL('https://fitmapa.vercel.app'),
  title: 'FitMapa | Personalni treneri u Novom Sadu',
  description: 'Vidi koji je trener slobodan u tvojoj teretani i zakaži trening za minut. Bez zvanja i dogovaranja.',
  // kako izgleda link kad ga neko pošalje na WhatsApp, Viber ili Instagram
  openGraph: {
    type: 'website',
    siteName: 'FitMapa',
    locale: 'sr_RS',
    title: 'Nađi trenera. Zakaži trening.',
    description: 'Vidi koji je trener slobodan u tvojoj teretani u Novom Sadu i zakaži za minut.',
    images: [{ url: '/icon-192.png', width: 192, height: 192, alt: 'FitMapa' }],
  },
  twitter: { card: 'summary' },
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'FitMapa', statusBarStyle: 'black-translucent' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#14161a',
};

export default function RootLayout({ children }) {
  return (
    <html lang="sr" suppressHydrationWarning>
      <head>
        {/* boja pre prvog iscrtavanja: trener = plava, vežbač = zelena, gost = neutralno (Header posle potvrdi) */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('fitmapa-tema'),c=document.documentElement.classList;if(t==='trener')c.add('theme-trainer');else if(t!=='vezbac')c.add('theme-guest')}catch(e){document.documentElement.classList.add('theme-guest')}",
          }}
        />
      </head>
      <body className={manrope.className}>
        <LanguageProvider>
          <Header />
          <main className="main">{children}</main>
          <Footer />
          <AppNavBar />
          <Cursor />
        </LanguageProvider>
      </body>
    </html>
  );
}
