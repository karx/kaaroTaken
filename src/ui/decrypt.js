/**
 * "Declassify" text: scrambles through glyphs before settling on the real
 * value. Instant under reduced motion. Writes textContent only.
 */
import { reducedMotion } from '../lib/util.js';

const GLYPHS = '█▓▒░#%&@$01ABCDEFabcdef<>/\\';

export function decrypt(el, text, ms = 520) {
  text = String(text);
  if (reducedMotion() || text.length > 400) { el.textContent = text; return Promise.resolve(); }
  return new Promise((resolve) => {
    const start = performance.now();
    const n = text.length;
    const step = (now) => {
      const p = Math.min(1, (now - start) / ms);
      const fixed = Math.floor(p * n);
      let out = text.slice(0, fixed);
      for (let i = fixed; i < Math.min(n, fixed + 24); i++) out += text[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      el.textContent = out;
      if (p < 1) requestAnimationFrame(step); else { el.textContent = text; resolve(); }
    };
    requestAnimationFrame(step);
  });
}

/** Count a number up from its current value. */
export function countTo(el, to, { ms = 600, fmt = (v) => v.toFixed(0) } = {}) {
  const from = Number(el.dataset.v || 0);
  el.dataset.v = String(to);
  if (reducedMotion() || from === to) { el.textContent = fmt(to); return; }
  const start = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - start) / ms);
    const e = 1 - (1 - p) ** 3;
    el.textContent = fmt(from + (to - from) * e);
    if (p < 1 && el.dataset.v === String(to)) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
