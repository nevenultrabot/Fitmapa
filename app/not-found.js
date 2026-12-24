'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n';

export default function NotFound() {
  const L = useT();
  return (
    <div className="page narrow nf">
      <span className="nf-num" aria-hidden="true">404</span>
      <h1>{L('Ova stranica ne postoji', 'This page does not exist')}</h1>
      <p className="muted">{L('Link je možda star ili pogrešno upisan.', 'The link may be old or mistyped.')}</p>
      <div className="nf-btns">
        <Link href="/treneri" className="btn btn-primary">{L('Nađi trenera', 'Find a trainer')}</Link>
        <Link href="/" className="btn">{L('Početna', 'Home')}</Link>
      </div>
    </div>
  );
}
