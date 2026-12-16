'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { useSession } from '@/lib/useSession';
import { useWeek } from '@/lib/useWeek';
import Schedule from '@/components/panel/Schedule';
import AddSlots from '@/components/panel/AddSlots';
import ProfileEditor from '@/components/panel/ProfileEditor';
import PushCard from '@/components/panel/PushCard';
import Clients from '@/components/panel/Clients';
import { useT } from '@/lib/i18n';

const TABS = [
  { id: 'schedule', label: ['Raspored', 'Schedule'] },
  { id: 'add', label: ['Pravljenje termina', 'Slot setup'] },
  { id: 'clients', label: ['Vežbači', 'Clients'] },
  { id: 'profile', label: ['Profil', 'Profile'] },
];

export default function TrainerPanelPage() {
  const L = useT();
  return (
    <Suspense fallback={<div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>}>
      <TrainerPanel />
    </Suspense>
  );
}

const TAB_IDS = ['schedule', 'add', 'clients', 'profile'];

function TrainerPanel() {
  const L = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { loading, user, profile } = useSession();
  // nedelja koju trener gleda/puni: 0 = ova … 4 (mesec dana unapred)
  const [weekOffset, setWeekOffset] = useState(0);
  const week = useWeek(weekOffset);
  // kartica se čita iz adrese (/panel?tab=add), da meni gore desno može da otvori tačnu karticu
  const urlTab = params.get('tab');
  const tab = TAB_IDS.includes(urlTab) ? urlTab : 'schedule';
  const setTab = useCallback(
    (id) => router.replace(id === 'schedule' ? '/panel' : `/panel?tab=${id}`, { scroll: false }),
    [router]
  );
  const [presetDay, setPresetDay] = useState(null);
  const [trainer, setTrainer] = useState(null);
  const [myGyms, setMyGyms] = useState([]);
  const [requestCount, setRequestCount] = useState(0);
  const [modeBusy, setModeBusy] = useState(false);
  const [modeMsg, setModeMsg] = useState(null);

  // automatski (aplikacija pravi sve termine do 22h, trener blokira) ili ručno (trener pravi sam)
  const changeMode = useCallback(
    async (mode) => {
      setModeBusy(true);
      setModeMsg(null);
      const { data, error } = await getSupabase().rpc('set_slot_mode', { p_mode: mode });
      setModeBusy(false);
      if (error) setModeMsg({ type: 'error', text: errorMessage(error) });
      else {
        setTrainer((t) => (t ? { ...t, slot_mode: mode } : t));
        if (mode === 'auto')
          setModeMsg({ type: 'ok', text: data > 0 ? L(`Napravljeno ${data} novih termina.`, `${data} new slots created.`) : L('Automatski termini su uključeni.', 'Automatic slots are on.') });
        else setModeMsg({ type: 'ok', text: L('Ručni režim: termine praviš sam ispod.', 'Manual mode: create your slots below.') });
      }
    },
    [L]
  );

  const loadTrainer = useCallback(async () => {
    if (!user) return;
    const { data } = await getSupabase()
      .from('trainers')
      .select('*, trainer_gyms(is_primary, gyms(id, name, address, lat, lng, image_url, opening_hours, membership, created_by, is_approved))')
      .eq('id', user.id)
      .maybeSingle();
    setTrainer(data);
    setMyGyms(
      (data?.trainer_gyms || [])
        .filter((tg) => tg.gyms)
        .map((tg) => ({ ...tg.gyms, is_primary: tg.is_primary }))
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    );
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.push('/prijava?next=/panel');
    loadTrainer();
  }, [loading, user, router, loadTrainer]);

  // broj novih zahteva vežbača (za značku na kartici "Vežbači")
  useEffect(() => {
    if (!user) return;
    getSupabase()
      .rpc('my_client_requests')
      .then(({ data }) => setRequestCount((data || []).length));
  }, [user]);

  // Novi trener: prvo ga pošalji na profil
  useEffect(() => {
    if (trainer && myGyms.length === 0 && tab !== 'profile') setTab('profile');
  }, [trainer, myGyms.length, tab, setTab]);

  if (loading || (user && !trainer && profile?.role === 'trainer')) {
    return <div className="page"><p className="muted">{L('Učitavam…', 'Loading…')}</p></div>;
  }
  if (!user) return null;
  if (profile?.role !== 'trainer') {
    return (
      <div className="page narrow">
        <p>{L('Ovaj panel je samo za personalne trenere.', 'This dashboard is only for personal trainers.')}</p>
        <Link href="/mapa" className="btn">{L('Nazad na mapu', 'Back to map')}</Link>
      </div>
    );
  }

  const checklist = [
    { ok: myGyms.length > 0, text: L('Izaberi teretanu u kojoj radiš', 'Choose the gym where you work') },
    { ok: Boolean(trainer.bio), text: L('Napiši nešto o sebi', 'Write something about yourself') },
    { ok: trainer.is_published, text: L('Uključi „Profil je javan”', 'Turn on “Profile is public”') },
    { ok: trainer.is_approved, text: L('Sačekaj da administrator odobri profil', 'Wait for an admin to approve your profile') },
  ];
  const incomplete = checklist.some((c) => !c.ok);

  return (
    <div className="page">
      <div className="panel-head">
        <div>
          <h1>{profile.full_name || L('Moj profil', 'My profile')}</h1>
          <p className="muted small">
            {trainer.is_published && !trainer.is_approved ? (
              <span className="approval-wait">
                ⏳ {L('Profil čeka odobrenje administratora — klijenti ga još ne vide.', 'Profile awaiting admin approval — clients can’t see it yet.')} ·{' '}
                <Link href={`/trener/${user.id}`}>{L('Pregledaj profil →', 'Preview profile →')}</Link>
              </span>
            ) : trainer.is_published ? (
              <>
                {L('Profil je javan', 'Profile is public')} · <Link href={`/trener/${user.id}`}>{L('Pogledaj kako ga drugi vide →', 'See it as others do →')}</Link>
              </>
            ) : (
              L('Profil još nije javan — klijenti ga ne vide.', 'Profile is not public yet — clients can’t see it.')
            )}
          </p>
        </div>
      </div>

      {incomplete && (
        <div className="card checklist">
          <strong>{L('Da bi te klijenti pronašli:', 'So clients can find you:')}</strong>
          <ul>
            {checklist.map((c) => (
              <li key={c.text} className={c.ok ? 'done' : ''}>
                {c.ok ? '✓' : '○'} {c.text}
              </li>
            ))}
          </ul>
        </div>
      )}

      <PushCard />

      <div className="tabs tabs-wide">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => {
              setPresetDay(null);
              setTab(t.id);
            }}>
            {L(...t.label)}
            {t.id === 'clients' && requestCount > 0 && <span className="tab-badge">{requestCount}</span>}
          </button>
        ))}
      </div>

      {tab === 'schedule' && (
        <Schedule
          userId={user.id}
          week={week}
          weekOffset={weekOffset}
          onWeekChange={setWeekOffset}
          mode={trainer.slot_mode || 'auto'}
          onAddClick={(iso) => {
            setPresetDay(iso || null);
            setTab('add');
          }}
        />
      )}
      {tab === 'add' && !week && <p className="muted">{L('Učitavam…', 'Loading…')}</p>}
      {tab === 'add' && week && (
        <AddSlots
          gyms={myGyms}
          week={week}
          weekOffset={weekOffset}
          onWeekChange={setWeekOffset}
          presetDay={presetDay}
          onDone={() => setTab('schedule')}
          onNeedGym={() => setTab('profile')}
          mode={trainer.slot_mode || 'auto'}
          onMode={changeMode}
          modeBusy={modeBusy}
          modeMsg={modeMsg}
        />
      )}
      {tab === 'clients' && <Clients userId={user.id} onCountChange={setRequestCount} />}
      {tab === 'profile' && (
        <ProfileEditor userId={user.id} profile={profile} trainer={trainer} myGyms={myGyms} onSaved={loadTrainer} />
      )}
    </div>
  );
}
