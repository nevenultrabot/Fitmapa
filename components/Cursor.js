'use client';

import { useEffect } from 'react';

// Animirani kursor (tačka + prsten koji je prati) — samo na računaru sa mišem.
// Iznad dugmadi i linkova prsten se poveća, na klik "otkuca" i pusti talas.
// U poljima za kucanje ostaje običan kursor.
// Boja: vežbač = zelena, trener = plava (preko --accent). Gost (neutralan sajt): kursor gleda
// podlogu ispod sebe — na tamnoj površini je beo, na svetloj crn.

// pozadina ispod kursora: 'dark' ili 'light' (prvi roditelj sa pravom bojom pozadine)
const toneCache = new WeakMap();
function surfaceTone(el) {
  if (!el) return 'dark';
  if (toneCache.has(el)) return toneCache.get(el);
  let tone = 'light';
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n.matches('canvas, .maplibregl-canvas-container')) { tone = 'light'; break; } // mapa je svetla
    if (n.matches('img, video, svg')) continue;
    const m = getComputedStyle(n).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) continue;
    const [r, g, b, a = 1] = m[1].split(',').map(Number);
    if (a < 0.5) continue;
    tone = 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? 'light' : 'dark';
    break;
  }
  toneCache.set(el, tone);
  return tone;
}

const TONES = {
  dark: { cur: '#f2f2ec', rgb: '242, 242, 236', edge: 'rgba(20, 22, 26, 0.85)' }, // beo na tamnom
  light: { cur: '#14161a', rgb: '20, 22, 26', edge: 'rgba(255, 255, 255, 0.9)' }, // crn na svetlom
};
const HOVER = 'a, button, [role="button"], label, select, summary, .gym-pin, .slot-btn, .chip';
const TEXT = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]';

export default function Cursor() {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!fine || reduced) return;

    const root = document.documentElement;
    const dot = document.createElement('div');
    dot.className = 'cursor-dot';
    const ring = document.createElement('div');
    ring.className = 'cursor-ring';
    ring.appendChild(document.createElement('span'));
    document.body.append(dot, ring);
    root.classList.add('has-cursor');

    let x = -100, y = -100, rx = -100, ry = -100, raf = 0, ready = false, lastTone = null;

    // gost: boja kursora prema podlozi; prijavljeni: boja uloge (bez ručnih promenljivih)
    const applyTone = (target) => {
      const tone = root.classList.contains('theme-guest') ? surfaceTone(target) : null;
      if (tone === lastTone) return;
      lastTone = tone;
      for (const el of [dot, ring]) {
        if (!tone) {
          el.style.removeProperty('--cur');
          el.style.removeProperty('--cur-rgb');
          el.style.removeProperty('--cur-edge');
        } else {
          el.style.setProperty('--cur', TONES[tone].cur);
          el.style.setProperty('--cur-rgb', TONES[tone].rgb);
          el.style.setProperty('--cur-edge', TONES[tone].edge);
        }
      }
    };

    const loop = () => {
      rx += (x - rx) * 0.2;
      ry += (y - ry) * 0.2;
      dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      raf = Math.abs(x - rx) + Math.abs(y - ry) > 0.1 ? requestAnimationFrame(loop) : 0;
    };

    const onMove = (e) => {
      x = e.clientX;
      y = e.clientY;
      if (!ready) {
        rx = x;
        ry = y;
        ready = true;
        root.classList.add('cursor-ready');
      }
      const t = e.target instanceof Element ? e.target : null;
      root.classList.toggle('cursor-hidden', Boolean(t?.closest(TEXT)));
      ring.classList.toggle('is-hover', Boolean(t?.closest(HOVER)));
      applyTone(t);
      if (!raf) raf = requestAnimationFrame(loop);
    };

    const onDown = () => {
      ring.classList.remove('is-click');
      void ring.offsetWidth; // ponovo pokreni animaciju
      ring.classList.add('is-click');
      const p = document.createElement('div');
      p.className = 'cursor-pulse';
      p.style.cssText = ring.style.cssText.replace(/transform:[^;]*;?/, '');
      p.style.left = `${x}px`;
      p.style.top = `${y}px`;
      document.body.appendChild(p);
      p.addEventListener('animationend', () => p.remove());
    };

    const onOut = (e) => {
      if (!e.relatedTarget) root.classList.add('cursor-hidden'); // miš je izašao iz prozora (ili u chat)
    };
    const onOver = () => root.classList.remove('cursor-hidden');

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mousedown', onDown);
    document.addEventListener('mouseout', onOut);
    document.addEventListener('mouseover', onOver);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      document.removeEventListener('mouseout', onOut);
      document.removeEventListener('mouseover', onOver);
      dot.remove();
      ring.remove();
      root.classList.remove('has-cursor', 'cursor-ready', 'cursor-hidden');
    };
  }, []);

  return null;
}
