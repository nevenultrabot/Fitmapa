'use client';

import { Suspense } from 'react';
import Intro from '@/components/Intro';
import ClientHome from '@/components/ClientHome';
import { useSession } from '@/lib/useSession';

// Početna:
//  - gost i trener: uvod (logo → kartice → uputstvo → animacije → mapa)
//  - prijavljen vežbač: njegova strana (pozdrav, raspored, treneri, teretane, istorija, mapa, uputstvo)
export default function HomePage() {
  const { loading, user, profile } = useSession();
  if (loading) return <div className="home-wait" aria-hidden="true" />;
  if (user && profile && profile.role === 'client')
    return (
      <Suspense fallback={<div className="home-wait" aria-hidden="true" />}>
        <ClientHome user={user} profile={profile} />
      </Suspense>
    );
  return <Intro />;
}
