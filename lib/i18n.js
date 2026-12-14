'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getLang, setCurrentLang, tr } from './lang';

export { getLang, tr };

/*
 * Jezik sajta: srpski (podrazumevano) ili engleski.
 * - Izbor se pamti na uređaju (localStorage 'fitmapa-jezik').
 * - U komponentama: const L = useT();  pa  L('Mapa', 'Map')  — oba prevoda stoje jedan pored drugog.
 * - Van komponenti (poruke o greškama, datumi): tr('…', '…') i getLang().
 * - Prijavljenom korisniku se jezik upisuje i u bazu, da mu i obaveštenja stižu na tom jeziku.
 */

export const LANG_KEY = 'fitmapa-jezik';
export const LANGS = ['sr', 'en'];

const LangContext = createContext({ lang: 'sr', setLang: () => {} });

function readSaved() {
  try {
    const l = localStorage.getItem(LANG_KEY);
    return LANGS.includes(l) ? l : null;
  } catch {
    return null;
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState('sr');

  const apply = useCallback((l) => {
    setCurrentLang(l);
    document.documentElement.lang = l;
    setLangState(l);
  }, []);

  // sačuvan izbor (server uvek iscrta srpski, pa se ovde prebaci)
  useEffect(() => {
    const saved = readSaved();
    if (saved && saved !== 'sr') apply(saved);
  }, [apply]);

  const setLang = useCallback(
    (l) => {
      if (!LANGS.includes(l)) return;
      try {
        localStorage.setItem(LANG_KEY, l);
      } catch {}
      apply(l);
      window.dispatchEvent(new CustomEvent('fitmapa-lang', { detail: l }));
    },
    [apply]
  );

  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

// L('srpski tekst', 'English text')
export function useT() {
  const { lang } = useContext(LangContext);
  return useCallback((sr, en) => (lang === 'en' && en != null ? en : sr), [lang]);
}
