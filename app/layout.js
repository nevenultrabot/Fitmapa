import { Manrope } from 'next/font/google';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import AppNavBar from '@/components/AppNavBar';
import ChatLauncher from '@/components/ChatLauncher';
import Cursor from '@/components/Cursor';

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
        {/* trener: plava tema pre prvog iscrtavanja (Header je posle potvrdi ili skine) */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{if(localStorage.getItem('fitmapa-tema')==='trener')document.documentElement.classList.add('theme-trainer')}catch(e){}",
          }}
        />
      </head>
      <body className={manrope.className}>
        <Header />
        <main className="main">{children}</main>
        <Footer />
        <AppNavBar />
        <ChatLauncher />
        <Cursor />
      </body>
    </html>
  );
}
