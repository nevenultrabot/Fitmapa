import { Manrope } from 'next/font/google';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import AppNavBar from '@/components/AppNavBar';
import ChatLauncher from '@/components/ChatLauncher';
import Cursor from '@/components/Cursor';
import { LanguageProvider } from '@/lib/i18n';

const manrope = Manrope({ subsets: ['latin', 'latin-ext'], display: 'swap' });

export const metadata = {
  title: 'FitMapa — personalni treneri u Novom Sadu',
  description: 'Pronađi teretanu na mapi, izaberi personalnog trenera i zakaži termin.',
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
          <ChatLauncher />
          <Cursor />
        </LanguageProvider>
      </body>
    </html>
  );
}
