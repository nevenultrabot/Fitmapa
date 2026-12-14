'use client';

import { Suspense } from 'react';
import Intro from '@/components/Intro';
import ClientHome from '@/components/ClientHome';
import TrainerHome from '@/components/TrainerHome';
import { useSession } from '@/lib/useSession';

// Početna:
//  - gost: uvod (logo → kartice → uputstvo → animacije → mapa)
//  - prijavljen vežbač: njegova strana (pozdrav, moji termini, treneri, teretane, prethodni treninzi, uputstvo, mapa)
//  - prijavljen trener: isto, u plavoj boji, sa „Moji vežbači”
export default function HomePage() {
  const { loading, user, profile } = useSession();
  if (loading) return <div className="home-wait" aria-hidden="true" />;
  if (user && profile && profile.role === 'client')
    return (
      <Suspense fallback={<div className="home-wait" aria-hidden="true" />}>
        <ClientHome user={user} profile={profile} />
      </Suspense>
    );
  if (user && profile && profile.role === 'trainer')
    return (
      <Suspense fallback={<div className="home-wait" aria-hidden="true" />}>
        <TrainerHome user={user} profile={profile} />
      </Suspense>
    );
  return <Intro />;
}
