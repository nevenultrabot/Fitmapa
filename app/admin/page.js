'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FiCheck, FiX, FiExternalLink, FiMail, FiPhone } from 'react-icons/fi';
import Avatar from '@/components/Avatar';
import ChatKeys from '@/components/admin/ChatKeys';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { formatDate } from '@/lib/format';
import { useT } from '@/lib/i18n';

// Administracija: odobravanje novih trenera i teretana (vidi je samo administrator)
export default function AdminPage() {
  const L = useT();
  const router = useRouter();
  const { loading, user, profile } = useSession();
  const [trainers, setTrainers] = useState(null);
  const [filter, setFilter] = useState('pending');
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const t = await supabase.rpc('admin_trainers');
    if (t.error) setMessage({ type: 'error', text: errorMessage(t.error) });
    setTrainers(t.data || []);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) router.push('/prijava?next=/admin');
    else if (profile?.is_admin) load();
  }, [loading, user, profile, router, load]);

  async function run(id, fn, ok) {
    setBusy(id);
    const { error } = await fn();
    setBusy(null);
    setMessage(error ? { type: 'error', text: errorMessage(error) } : { type: 'ok', text: ok });
    load();
  }

  const approveTrainer = (t, yes) =>
    run(t.id, () => getSupabase().rpc('approve_trainer', { p_trainer_id: t.id, p_approve: yes }),
      yes
        ? L(`${t.full_name || 'Trener'} je odobren i sada je vidljiv klijentima.`, `${t.full_name || 'Trainer'} is approved and now visible to clients.`)
        : L(`${t.full_name || 'Trener'} više nije vidljiv klijentima.`, `${t.full_name || 'Trainer'} is no longer visible to clients.`));

  if (loading || !user || !profile) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;
  if (!profile.is_admin) {
    return (
      <div className="page narrow">
        <p>{L('Ova stranica je samo za administratora.', 'This page is for the administrator only.')}</p>
        <Link href="/" className="btn">{L('Početna', 'Home')}</Link>
      </div>
    );
  }
  if (trainers === null) return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;

  const pending = trainers.filter((t) => !t.is_approved && t.is_published);
  const drafts = trainers.filter((t) => !t.is_approved && !t.is_published);
  const approved = trainers.filter((t) => t.is_approved);
  const shown = filter === 'pending' ? pending : filter === 'drafts' ? drafts : approved;

  return (
    <div className="page admin-page">
      <h1>{L('Administracija', 'Admin')}</h1>
      <p className="small muted">
        {L('Novi treneri su vidljivi klijentima tek kad ih odobriš.', 'New trainers become visible to clients only once you approve them.')}
      </p>
      {message && <p className={`alert alert-${message.type}`} onClick={() => setMessage(null)}>{message.text}</p>}

      <div className="tabs tabs-wide">
        <button className={filter === 'pending' ? 'tab active' : 'tab'} onClick={() => setFilter('pending')}>
          {L('Čekaju odobrenje', 'Awaiting approval')}
          {pending.length > 0 && <span className="tab-badge">{pending.length}</span>}
        </button>
        <button className={filter === 'drafts' ? 'tab active' : 'tab'} onClick={() => setFilter('drafts')}>
          {L('U pripremi', 'Drafts')} · {drafts.length}
        </button>
        <button className={filter === 'approved' ? 'tab active' : 'tab'} onClick={() => setFilter('approved')}>
          {L('Odobreni', 'Approved')} · {approved.length}
        </button>
      </div>

      {filter === 'drafts' && (
        <p className="small muted">{L('Treneri koji još sređuju profil i nisu uključili „Profil je javan”. Možeš ih odobriti i unapred.', 'Trainers still setting up their profile who haven’t turned on “Profile is public”. You can approve them in advance.')}</p>
      )}

      {shown.length === 0 ? (
        <p className="muted">{filter === 'pending' ? L('Nema trenera koji čekaju odobrenje. 🎉', 'No trainers awaiting approval. 🎉') : L('Nema nikoga ovde.', 'Nobody here.')}</p>
      ) : (
        <ul className="admin-list">
          {shown.map((t) => (
            <li key={t.id} className="card admin-trainer">
              <Avatar url={t.avatar_url} name={t.full_name} size="md" />
              <div className="admin-trainer-info">
                <strong>{t.full_name || L('Bez imena', 'No name')}</strong>
                <span className="small muted">
                  {L('Registrovan', 'Registered')} {formatDate(t.created_at)}
                  {t.gyms?.length > 0 ? ` · ${t.gyms.join(', ')}` : ` · ${L('nije izabrao teretanu', 'no gym selected')}`}
                </span>
                <span className="admin-contact small">
                  {t.email && (
                    <a href={`mailto:${t.email}`}><FiMail aria-hidden="true" /> {t.email}</a>
                  )}
                  {t.phone && (
                    <a href={`tel:${t.phone}`}><FiPhone aria-hidden="true" /> {t.phone}</a>
                  )}
                </span>
                {t.bio && <p className="small admin-bio">„{t.bio}”</p>}
              </div>
              <div className="admin-actions">
                <Link href={`/trener/${t.id}`} className="btn btn-small" target="_blank">
                  <FiExternalLink aria-hidden="true" /> {L('Profil', 'Profile')}
                </Link>
                {t.is_approved ? (
                  <button className="btn btn-small btn-danger btn-outline" disabled={busy === t.id} onClick={() => approveTrainer(t, false)}>
                    <FiX aria-hidden="true" /> {L('Skloni', 'Hide')}
                  </button>
                ) : (
                  <button className="btn btn-small btn-primary" disabled={busy === t.id} onClick={() => approveTrainer(t, true)}>
                    <FiCheck aria-hidden="true" /> {L('Odobri', 'Approve')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ChatKeys />

      <h2 className="section-title admin-gyms-title">{L('Teretane', 'Gyms')}</h2>
      <p className="small muted">
        {L('Teretane dodaješ samo ti:', 'Only you add gyms:')}{' '}
        <Link href="/teretane">{L('Teretane → „Dodaj teretanu”', 'Gyms → “Add gym”')}</Link>.{' '}
        {L('Izmene radiš na stranici svake teretane, dugmetom „Uredi teretanu”.', 'Edit them on each gym’s page with the “Edit gym” button.')}
      </p>
    </div>
  );
}
