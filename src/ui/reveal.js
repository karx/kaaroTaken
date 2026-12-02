/**
 * "Declassify" text with a redaction swipe: the final value is written at
 * once (so a still frame never shows junk), covered by a marker bar in the
 * text's own colour, and the bar peels away left to right. Instant under
 * reduced motion. Writes textContent only.
 */
import { reducedMotion } from '../lib/util.js';

export function unredact(el, text, ms = 560) {
  const ink = document.createElement('span');
  ink.className = 'ink';
  ink.textContent = String(text);
  el.replaceChildren(ink);
  if (reducedMotion()) return Promise.resolve();
  ink.style.setProperty('--swipe-ms', `${ms}ms`);
  ink.classList.add('is-swiping');
  return new Promise((resolve) => {
    let done = false;
    const end = () => { if (done) return; done = true; ink.classList.remove('is-swiping'); resolve(); };
    ink.addEventListener('animationend', end, { once: true });
    setTimeout(end, ms + 250);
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
