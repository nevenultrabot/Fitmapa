// Zaštitna zaglavlja: uputstva pregledaču šta sme da radi sa FitMapom.
// Ako se dodaje nov spoljni servis (mapa, analitika, video…), njegova adresa mora i ovde, inače ga pregledač blokira.
const dev = process.env.NODE_ENV === 'development';
const supabase = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://hrafyliyiwzfybutucwx.supabase.co').origin;
const mapa = 'https://tiles.openfreemap.org';

const csp = [
  "default-src 'self'",
  // 'unsafe-inline' traži sam Next.js (početni podaci stranice); kod sa tuđih adresa se ne učitava
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase} ${mapa}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabase.replace('https:', 'wss:')} ${mapa}${dev ? ' ws:' : ''}`,
  "worker-src 'self' blob:", // mapa (MapLibre) i service worker aplikacije
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'", // niko ne može da prikaže FitMapu unutar svog sajta
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'DENY' }, // isto kao frame-ancestors, za starije pregledače
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' }, // drugi sajt ne može da drži vezu sa otvorenom FitMapom
          { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
