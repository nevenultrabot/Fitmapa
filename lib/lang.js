// Trenutni jezik sajta (bez React-a, da ga mogu koristiti i obične funkcije: datumi, poruke o greškama).
// Postavlja ga LanguageProvider iz lib/i18n.js.
let current = 'sr';

export function getLang() {
  return current;
}

export function setCurrentLang(l) {
  current = l === 'en' ? 'en' : 'sr';
}

// tr('srpski', 'English') — za kod van komponenti
export function tr(sr, en) {
  return current === 'en' && en != null ? en : sr;
}
