'use client';

import { useLang } from '@/lib/i18n';
import { getSupabase } from '@/lib/supabase';

// Prekidač jezika SR | EN (zaglavlje; na telefonu u ☰ meniju).
// Prijavljenom korisniku jezik se upisuje i u bazu, da mu obaveštenja stižu na tom jeziku.
export default function LangSwitch({ userId, onChange }) {
  const { lang, setLang } = useLang();

  function pick(l) {
    if (l === lang) return;
    setLang(l);
    onChange?.(l);
    if (userId) {
      getSupabase()
        .rpc('set_my_language', { p_lang: l })
        .then(() => {}, () => {});
    }
  }

  return (
    <div className="lang-switch" role="group" aria-label={lang === 'en' ? 'Language' : 'Jezik'}>
      {[
        ['sr', 'SR', 'Srpski'],
        ['en', 'EN', 'English'],
      ].map(([code, short, name]) => (
        <button
          key={code}
          type="button"
          className={lang === code ? 'on' : ''}
          aria-pressed={lang === code}
          title={name}
          onClick={() => pick(code)}
        >
          {short}
        </button>
      ))}
    </div>
  );
}
