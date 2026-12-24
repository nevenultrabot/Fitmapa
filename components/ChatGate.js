'use client';

import { useState } from 'react';
import { FiCheck, FiCopy, FiKey, FiLock, FiX } from 'react-icons/fi';
import { getSupabase, errorMessage } from '@/lib/supabase';
import { createKey, formatCode, isFullCode, unlock } from '@/lib/e2e';
import { useT } from '@/lib/i18n';

// Ulaz u Poruke dok ovaj uređaj nema ključ: prvo uključivanje (pravi ključ i pokazuje kod)
// ili nov uređaj (traži kod za oporavak). info = rezultat keyState().
export default function ChatGate({ userId, info, onReady }) {
  const L = useT();
  const [code, setCode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function start() {
    setBusy(true);
    setErr('');
    try {
      setCode(await createKey(userId));
    } catch (e) {
      if (String(e?.message).includes('key_exists')) onReady(); // napravljen u međuvremenu na drugom uređaju
      else setErr(errorMessage(e));
    }
    setBusy(false);
  }

  if (info.state === 'unsupported')
    return (
      <Shell title={L('Poruke ne rade u ovom pregledaču', 'Messages do not work in this browser')}>
        <p className="muted">{L('Ažuriraj pregledač ili otvori FitMapu u Chrome-u ili Safari-ju (ne u privatnom prozoru).', 'Update your browser or open FitMapa in Chrome or Safari (not in a private window).')}</p>
      </Shell>
    );

  if (code)
    return (
      <Shell title={L('Sačuvaj kod za oporavak', 'Save your recovery code')}>
        <p className="muted">
          {L('Treba ti samo kad pređeš na nov telefon ili računar. Bez njega se stare poruke ne mogu vratiti, a mi kod nemamo i ne možemo da ti ga pošaljemo.', 'You need it only when you move to a new phone or computer. Without it old messages cannot be restored, and we do not have the code, so we cannot send it to you.')}
        </p>
        <CodeBox code={code} />
        <button type="button" className="btn btn-accent btn-block" onClick={onReady}>
          {L('Sačuvao sam, otvori poruke', 'I saved it, open messages')}
        </button>
      </Shell>
    );

  if (info.state === 'locked')
    return (
      <Shell title={L('Otključaj poruke na ovom uređaju', 'Unlock messages on this device')}>
        <p className="muted">
          {L('Upiši kod za oporavak. Ako imaš stari uređaj, na njemu otvori Poruke i dodirni ključ pored naslova da ga vidiš.', 'Enter your recovery code. If you have your old device, open Messages there and tap the key next to the title to see it.')}
        </p>
        <CodeForm userId={userId} onUnlocked={onReady} />
        <ResetRequest requested={info.resetRequested} />
      </Shell>
    );

  return (
    <Shell title={L('Poruke koje niko drugi ne čita', 'Messages nobody else can read')}>
      <p className="muted">
        {info.wasReset
          ? L('Tvoj ključ za poruke je resetovan. Napravi nov i nastavi da se dopisuješ. Poruke od pre reseta na ovom uređaju ostaju zaključane.', 'Your message key was reset. Create a new one and keep chatting. Messages from before the reset stay locked on this device.')
          : L('Poruke i slike se zaključavaju na tvom telefonu i otključavaju samo kod osobe kojoj pišeš. Ne može da ih pročita ni FitMapa.', 'Messages and photos are locked on your device and unlocked only by the person you write to. Not even FitMapa can read them.')}
      </p>
      {err && <p className="form-error">{err}</p>}
      <button type="button" className="btn btn-accent btn-block" onClick={start} disabled={busy}>
        {busy ? L('Pravim ključ…', 'Creating key…') : info.wasReset ? L('Napravi nov ključ', 'Create a new key') : L('Uključi poruke', 'Turn on messages')}
      </button>
    </Shell>
  );
}

function Shell({ title, children }) {
  return (
    <div className="page narrow">
      <div className="card chat-gate">
        <span className="chat-gate-ico"><FiLock aria-hidden="true" /></span>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function CodeBox({ code }) {
  const L = useT();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(formatCode(code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // pregledač ne dozvoljava kopiranje: kod ostaje na ekranu za prepisivanje
    }
  }
  return (
    <div className="chat-code">
      <output>{formatCode(code)}</output>
      <button type="button" className="btn btn-small" onClick={copy}>
        {copied ? <FiCheck aria-hidden="true" /> : <FiCopy aria-hidden="true" />} {copied ? L('Kopirano', 'Copied') : L('Kopiraj', 'Copy')}
      </button>
    </div>
  );
}

export function CodeForm({ userId, onUnlocked }) {
  const L = useT();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      if (await unlock(userId, value)) return onUnlocked();
      setErr(L('Kod nije tačan. Proveri da li su svi znakovi prepisani.', 'That code is not right. Check that every character is copied.'));
    } catch (error) {
      setErr(errorMessage(error));
    }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="chat-code-form">
      <label className="field">
        <span>{L('Kod za oporavak (28 znakova)', 'Recovery code (28 characters)')}</span>
        <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </label>
      {err && <p className="form-error">{err}</p>}
      <button type="submit" className="btn btn-accent btn-block" disabled={busy || !isFullCode(value)}>
        {busy ? L('Otključavam…', 'Unlocking…') : L('Otključaj', 'Unlock')}
      </button>
    </form>
  );
}

function ResetRequest({ requested }) {
  const L = useT();
  const [sent, setSent] = useState(requested);
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState('');
  async function request() {
    const { error } = await getSupabase().rpc('request_chat_key_reset');
    if (error) return setErr(errorMessage(error));
    setSent(true);
  }
  if (sent)
    return <p className="small muted chat-reset">{L('Zahtev za reset je poslat. Kad ga administrator odobri, ovde ćeš moći da napraviš nov ključ. Ako u međuvremenu nađeš kod, samo ga upiši.', 'Reset request sent. Once the administrator approves it, you can create a new key here. If you find your code in the meantime, just enter it.')}</p>;
  if (!ask)
    return (
      <button type="button" className="link-btn chat-reset" onClick={() => setAsk(true)}>
        {L('Nemam kod', 'I do not have the code')}
      </button>
    );
  return (
    <div className="chat-reset">
      <p className="small muted">{L('Administrator može da ti resetuje ključ. Posle toga normalno pišeš i primaš poruke, ali stare više ne možeš da otvoriš na ovom uređaju.', 'The administrator can reset your key. After that you can write and receive messages as usual, but you will not be able to open the old ones on this device.')}</p>
      {err && <p className="form-error">{err}</p>}
      <button type="button" className="btn btn-block" onClick={request}>{L('Zatraži reset', 'Request a reset')}</button>
    </div>
  );
}

// prozor „Kod za oporavak” (ključ pored naslova Poruke)
export function CodeModal({ userId, code, oldLocked, onClose, onUnlocked }) {
  const L = useT();
  return (
    <div className="chat-picker-bg" onClick={onClose}>
      <div className="chat-picker chat-code-modal" role="dialog" aria-modal="true" aria-label={L('Kod za oporavak', 'Recovery code')} onClick={(e) => e.stopPropagation()}>
        <div className="chat-picker-head">
          <strong><FiKey aria-hidden="true" /> {L('Kod za oporavak', 'Recovery code')}</strong>
          <button type="button" className="chat-icon-btn" onClick={onClose} aria-label={L('Zatvori', 'Close')}>
            <FiX aria-hidden="true" />
          </button>
        </div>
        <p className="small muted">{L('Upiši ga na novom telefonu ili računaru da vidiš stare poruke. Ne šalji ga nikome: ko ima kod i tvoju prijavu, može da čita tvoje poruke.', 'Enter it on a new phone or computer to see your old messages. Do not send it to anyone: whoever has the code and your sign-in can read your messages.')}</p>
        {code && <CodeBox code={code} />}
        {oldLocked && (
          <>
            <p className="small muted">{L('Imaš li kod od pre reseta? Upiši ga da otključaš i te poruke.', 'Do you have the code from before the reset? Enter it to unlock those messages too.')}</p>
            <CodeForm userId={userId} onUnlocked={onUnlocked} />
          </>
        )}
      </div>
    </div>
  );
}
