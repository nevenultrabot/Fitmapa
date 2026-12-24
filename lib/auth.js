export const MIN_PASSWORD = 8;

// ?next= posle prijave: samo stranica na FitMapi. Link kao „//tudji-sajt.com” ili „/\tudji-sajt.com”
// pregledač čita kao drugi sajt, pa se odbacuje (inače bi neko pravim FitMapa linkom odveo ljude na lažni sajt).
export function safeNext(value) {
  if (!value || !value.startsWith('/')) return null;
  try {
    const url = new URL(value, window.location.origin);
    const path = url.pathname + url.search + url.hash;
    return url.origin === window.location.origin && !path.startsWith('//') ? path : null;
  } catch {
    return null;
  }
}
