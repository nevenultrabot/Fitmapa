'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { MIN_PASSWORD, safeNext } from '@/lib/auth';
import { getSupabase, errorMessage, getRememberMe, setRememberMe } from '@/lib/supabase';
import { useT } from '@/lib/i18n';

export default function LoginPage() {
  const L = useT();
  const router = useRouter();
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'forgot' (zaboravljena lozinka)
  const [resetStep, setResetStep] = useState(1); // 1 = upis emaila, 2 = kod + nova lozinka
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false); // kod se koristi tek kad se poveže sopstveni SMTP
  const [role, setRole] = useState('client');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [next, setNext] = useState(null);
  const [remember, setRemember] = useState(true);
  const [showPass, setShowPass] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNext(safeNext(params.get('next')));
    // /prijava?registracija=1 (dugme „Registruj se” na početnoj) → odmah kartica Registracija
    if (params.get('registracija')) setMode('signup');
    if (params.get('uloga') === 'trener') setRole('trainer');
    setRemember(getRememberMe());
  }, []);

  // posle prijave: početna (vežbač i trener imaju svoju početnu), osim ako je tražena druga stranica (?next=)
  async function goAfterLogin() {
    router.push(next || '/');
  }

  function switchMode(m) {
    setMode(m);
    setError('');
    setInfo('');
    setResetStep(1);
    setShowCode(false);
    setCode('');
    setPassword('');
  }

  // Zaboravljena lozinka: 1) pošalji kod na email  2) proveri kod i postavi novu lozinku
  async function submitReset(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    const supabase = getSupabase();
    try {
      if (resetStep === 1) {
        // email sadrži link koji vodi na /nova-lozinka (i kod, ako je šablon podešen)
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/nova-lozinka`,
        });
        if (error) throw error;
        setResetStep(2);
        setInfo(
        L(
          `Ako nalog sa adresom ${email.trim()} postoji, poslali smo ti email. Proveri inbox (i spam).`,
          `If an account with ${email.trim()} exists, we have sent you an email. Check your inbox (and spam).`
        )
      );
      } else {
        const { data, error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: code.trim(),
          type: 'recovery',
        });
        if (error) throw new Error(L('Kod nije ispravan ili je istekao. Proveri ga ili zatraži novi.', 'The code is wrong or has expired. Check it or request a new one.'));
        const { error: upErr } = await supabase.auth.updateUser({ password });
        if (upErr) throw upErr;
        await goAfterLogin(data.user.id);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    const supabase = getSupabase();
    setRememberMe(remember); // pre prijave: odlučuje gde se čuva sesija
    try {
      if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await goAfterLogin(data.user.id);
      } else {
        if (fullName.trim().length < 2) throw new Error(L('Upiši ime i prezime.', 'Enter your full name.'));
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { role, full_name: fullName.trim(), phone: phone.trim() },
            emailRedirectTo: window.location.origin + '/prijava',
          },
        });
        if (error) throw error;
        if (data.session) {
          await goAfterLogin(data.user.id);
        } else {
          setInfo(L('Nalog je napravljen! Poslali smo ti email — klikni na link za potvrdu, pa se prijavi.', 'Account created! We sent you an email — click the confirmation link, then sign in.'));
          setMode('login');
        }
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // naslov prati zašto je čovek ovde: bira termin, registruje se kao trener ili se samo prijavljuje
  const picking = Boolean(next && next.startsWith('/trener/') && next.includes('termin='));
  const head =
    mode === 'signup'
      ? role === 'trainer'
        ? [L('Otvori svoj raspored', 'Open your schedule'), L('Vežbači zakazuju sami, a ti potvrđuješ samo izuzetke.', 'Clients book themselves. You only confirm the exceptions.')]
        : picking
          ? [L('Još nalog i termin je tvoj', 'One account and the slot is yours'), L('Vraćamo te pravo na izabrani termin.', 'We’ll take you straight back to your slot.')]
          : [L('Napravi nalog', 'Create an account'), L('Besplatno je i traje manje od minuta.', 'It’s free and takes less than a minute.')]
      : [L('Prijavi se', 'Sign in'), picking ? L('Vraćamo te pravo na izabrani termin.', 'We’ll take you straight back to your slot.') : L('Tvoji treninzi te čekaju.', 'Your sessions are waiting.')];

  return (
    <div className="page narrow auth-neutral">
      {mode !== 'forgot' && (
        <header className="auth-head">
          <h1>{head[0]}</h1>
          <p className="muted">{head[1]}</p>
        </header>
      )}
      <div className="card">
        <div className="tabs">
          <button className={mode !== 'signup' ? 'tab active' : 'tab'} onClick={() => switchMode('login')}>
            {L('Prijava', 'Sign in')}
          </button>
          <button className={mode === 'signup' ? 'tab active' : 'tab'} onClick={() => switchMode('signup')}>
            {L('Registracija', 'Sign up')}
          </button>
        </div>

        {info && <p className="alert alert-ok">{info}</p>}
        {error && <p className="alert alert-error">{error}</p>}

        {mode === 'forgot' ? (
          <form onSubmit={submitReset} className="form">
            <div>
              <h2 className="section-title">{L('Nova lozinka', 'New password')}</h2>
              <p className="small muted">
                {resetStep === 1
                  ? L('Upiši email sa kojim si se registrovao — poslaćemo ti link za promenu lozinke.', 'Enter the email you signed up with — we will send you a link to change your password.')
                  : L('Otvori email i klikni na link „Reset password". Otvoriće se stranica gde biraš novu lozinku.', 'Open the email and click the “Reset password” link. A page will open where you choose a new password.')}
              </p>
            </div>
            <label className="field">
              <span>Email</span>
              <input
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                disabled={resetStep === 2}
              />
            </label>
            {resetStep === 2 && !showCode && (
              <button type="button" className="link-btn" onClick={() => setShowCode(true)}>
                {L('U emailu imam kod umesto linka', 'My email has a code instead of a link')}
              </button>
            )}
            {resetStep === 2 && showCode && (
              <>
                <label className="field">
                  <span>{L('Kod iz emaila', 'Code from the email')}</span>
                  <input
                    className="input code-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6,10}"
                    maxLength={10}
                    placeholder="123456"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    required
                  />
                </label>
                <label className="field">
                  <span>{L('Nova lozinka', 'New password')}</span>
                  <input
                    className="input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={MIN_PASSWORD}
                    autoComplete="new-password"
                  />
                </label>
              </>
            )}
            {(resetStep === 1 || showCode) && (
              <button className="btn btn-primary btn-block" disabled={busy}>
                {busy
                ? L('Sačekaj…', 'Please wait…')
                : resetStep === 1
                  ? L('Pošalji email', 'Send email')
                  : L('Promeni lozinku i prijavi me', 'Change password and sign me in')}
              </button>
            )}
            <div className="form-links">
              {resetStep === 2 && (
                <button type="button" className="link-btn" onClick={() => { setResetStep(1); setCode(''); setInfo(''); setShowCode(false); }}>
                  {L('Nije stigao email? Pošalji ponovo', 'No email? Send again')}
                </button>
              )}
              <button type="button" className="link-btn" onClick={() => switchMode('login')}>
                ← {L('Nazad na prijavu', 'Back to sign in')}
              </button>
            </div>
          </form>
        ) : (
        <form onSubmit={submit} className="form">
          {mode === 'signup' && (
            <>
              <fieldset className="role-pick">
                <legend>{L('Ja sam', 'I am a')}</legend>
                <label className={role === 'client' ? 'role-option active' : 'role-option'}>
                  <input type="radio" name="role" checked={role === 'client'} onChange={() => setRole('client')} />
                  <strong>{L('Vežbač', 'Client')}</strong>
                </label>
                <label className={role === 'trainer' ? 'role-option active' : 'role-option'}>
                  <input type="radio" name="role" checked={role === 'trainer'} onChange={() => setRole('trainer')} />
                  <strong>{L('Personalni trener', 'Personal trainer')}</strong>
                </label>
              </fieldset>
              <label className="field">
                <span>{L('Ime i prezime', 'Full name')}</span>
                <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={80} autoComplete="name" />
              </label>
              <label className="field">
                <span>
                  {L('Telefon', 'Phone')} <span className="field-opt">{L('nije obavezno', 'optional')}</span>
                </span>
                <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="06x xxx xxxx" maxLength={30} autoComplete="tel" inputMode="tel" />
              </label>
            </>
          )}
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span>{L('Lozinka', 'Password')}</span>
            <span className="pass-wrap">
            <input
              className="input"
              type={showPass ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === 'login' ? undefined : MIN_PASSWORD}
              placeholder={mode === 'login' ? undefined : L(`Najmanje ${MIN_PASSWORD} znakova`, `At least ${MIN_PASSWORD} characters`)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            <button type="button" className="pass-eye" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? L('Sakrij lozinku', 'Hide password') : L('Prikaži lozinku', 'Show password')}>
              {showPass ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
            </button>
            </span>
          </label>
          <div className="login-extra">
            <label className="remember-me">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span>{L('Zapamti me na ovom uređaju', 'Remember me on this device')}</span>
            </label>
            {mode === 'login' && (
              <button type="button" className="link-btn forgot-link" onClick={() => switchMode('forgot')}>
                {L('Zaboravio si lozinku?', 'Forgot your password?')}
              </button>
            )}
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? L('Sačekaj…', 'Please wait…') : mode === 'login' ? L('Prijavi se', 'Sign in') : L('Napravi nalog', 'Create account')}
          </button>
        </form>
        )}
      </div>
    </div>
  );
}
