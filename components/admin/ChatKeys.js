'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import { useT } from '@/lib/i18n';

// Administracija: reset ključa za poruke (korisnik izgubio i uređaj i kod za oporavak).
// Reset NE otključava ničije poruke — korisnik samo može da napravi nov ključ.
export default function ChatKeys() {
  const L = useT();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [sure, setSure] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await getSupabase().rpc('admin_chat_keys');
    if (error) setMessage({ type: 'error', text: errorMessage(error) });
    setList(data || []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function reset(k) {
    setBusy(true);
    const { error } = await getSupabase().rpc('admin_reset_chat_key', { p_user: k.user_id });
    setBusy(false);
    setSure(null);
    setMessage(
      error
        ? { type: 'error', text: errorMessage(error) }
        : { type: 'ok', text: L(`Ključ je resetovan: ${k.full_name}. Neka ponovo otvori Poruke i napravi nov.`, `Key reset: ${k.full_name}. Ask them to open Messages again and create a new one.`) }
    );
    load();
  }

  const term = q.trim().toLowerCase();
  const requests = (list || []).filter((k) => k.reset_requested_at);
  const shown = term ? (list || []).filter((k) => `${k.full_name} ${k.email}`.toLowerCase().includes(term)) : requests;

  return (
    <section>
      <h2 className="section-title admin-gyms-title">
        {L('Ključevi za poruke', 'Message keys')} {requests.length > 0 && <span className="tab-badge">{requests.length}</span>}
      </h2>
      <p className="small muted">
        {L('Resetuj samo ako je korisnik izgubio i uređaj i kod. Pravi nov ključ i nastavlja da se dopisuje, a stare poruke mu ostaju zaključane. Ni ti ne možeš da ih pročitaš.', 'Reset only if the user lost both the device and the code. They create a new key and keep chatting, but old messages stay locked for them. You cannot read them either.')}
      </p>
      {message && <p className={`alert alert-${message.type}`} onClick={() => setMessage(null)}>{message.text}</p>}
      <label className="field">
        <span>{L('Nađi korisnika', 'Find a user')}</span>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Ime ili email', 'Name or email')} />
      </label>
      {list === null ? (
        <p className="muted">{L('Učitavam…', 'Loading…')}</p>
      ) : shown.length === 0 ? (
        <p className="muted">{term ? L('Nema korisnika sa uključenim porukama pod tim imenom.', 'No user with messages turned on under that name.') : L('Nema zahteva za reset.', 'No reset requests.')}</p>
      ) : (
        <ul className="admin-list">
          {shown.map((k) => (
            <li key={k.user_id} className="card admin-trainer">
              <div className="admin-trainer-info">
                <strong>{k.full_name || L('Bez imena', 'No name')}</strong>
                <span className="small muted">{k.email} · {k.role === 'trainer' ? L('trener', 'trainer') : L('vežbač', 'client')}</span>
                <span className="small muted">
                  {k.reset_requested_at ? `${L('Traži reset', 'Asked for a reset')} ${formatDate(k.reset_requested_at)}` : `${L('Ključ od', 'Key since')} ${formatDate(k.key_created_at)}`}
                </span>
              </div>
              <div className="admin-actions">
                {sure === k.user_id ? (
                  <>
                    <button type="button" className="btn btn-small" onClick={() => setSure(null)}>{L('Odustani', 'Cancel')}</button>
                    <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => reset(k)}>{L('Da, resetuj', 'Yes, reset')}</button>
                  </>
                ) : (
                  <button type="button" className="btn btn-small btn-outline" onClick={() => setSure(k.user_id)}>{L('Resetuj ključ', 'Reset key')}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
