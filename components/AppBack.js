'use client';

import { Suspense, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { FiChevronLeft } from 'react-icons/fi';
import { useT } from '@/lib/i18n';

// Strelica „Nazad” gore levo — samo u aplikaciji (sa početnog ekrana), gde pregledač nema svoje dugme.
// Ne prikazuje se na glavnim stranicama (početna i kartice iz donje trake).
const ROOTS = ['/', '/?pogled=raspored', '/treneri', '/mapa', '/teretane', '/poruke', '/panel', '/panel?tab=clients'];
const KEY = 'fitmapa-istorija';

// kuda „Nazad” kad u aplikaciji nema prethodne stranice (npr. otvoreno iz obaveštenja)
function parentOf(pathname) {
  if (pathname.startsWith('/trener/')) return '/treneri';
  if (pathname.startsWith('/teretane/')) return '/teretane';
  if (pathname.startsWith('/poruke')) return '/poruke';
  if (pathname.startsWith('/panel')) return '/panel';
  return '/';
}

function readStack() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

function Arrow() {
  const L = useT();
  const router = useRouter();
  const pathname = usePathname() || '/';
  const params = useSearchParams();
  const query = params.toString();
  const here = query ? `${pathname}?${query}` : pathname;
  const [depth, setDepth] = useState(0);

  // mala istorija stranica u ovoj sesiji aplikacije: da li „Nazad” ima gde da ode
  useEffect(() => {
    const stack = readStack();
    if (stack[stack.length - 1] === here) {
      // ista stranica (osvežavanje) — ništa
    } else if (stack[stack.length - 2] === here) {
      stack.pop(); // vratili smo se unazad
    } else {
      stack.push(here);
    }
    const trimmed = stack.slice(-50);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(trimmed));
    } catch {}
    setDepth(trimmed.length);
  }, [here]);

  if (ROOTS.includes(here)) return null;

  const goBack = () => {
    if (depth > 1) router.back();
    else router.push(parentOf(pathname));
  };

  return (
    <button type="button" className="app-back" onClick={goBack} aria-label={L('Nazad', 'Back')} title={L('Nazad', 'Back')}>
      <FiChevronLeft aria-hidden="true" />
    </button>
  );
}

export default function AppBack() {
  return (
    <Suspense fallback={null}>
      <Arrow />
    </Suspense>
  );
}
