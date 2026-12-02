/**
 * Pure helpers for the Cheater reveals. No DOM, so they unit-test under node.
 *
 *   pickReveal('?reveal=flip')   -> { reveal: 'flip', forced: true }
 *   pickReveal('')               -> { reveal: 'redact'|'flip', forced: false }  50/50, in memory only
 *   mergeLines(rects)            -> one rect per visual line (neighbouring text boxes joined)
 *   planBars(lines, opts)        -> [{ x, y, w, h, dx, dy, gs, gy, i, c }] what the redaction bars need
 *                                   to peel off and then gather onto the stamp bar
 *
 * The bars are laid out once (these numbers go into CSS custom properties) and
 * then animated with transform and opacity only.
 */
export const REVEALS = ['redact', 'flip'];
export const MAX_BARS = 56;
const MIN_W = 18;
const MIN_H = 8;
const STRIP_H = 8;

/**
 * Choose which reveal to play.
 *   ?reveal=redact|flip  forces that one (`forced: true`).
 *   no param, or an unknown value, picks redact or flip at random (`forced: false`).
 * The choice is in memory only (no storage). `rng` is a 0..1 function, injected in tests;
 * in the page we use crypto.getRandomValues, or Math.random if that isn't there.
 */
export function pickReveal(search = '', rng) {
  let v = '';
  try { v = new URLSearchParams(search).get('reveal') || ''; } catch { /* not a query string */ }
  v = String(v).toLowerCase();
  if (REVEALS.includes(v)) return { reveal: v, forced: true };
  const r = typeof rng === 'function' ? rng() : random01();
  return { reveal: r < 0.5 ? 'redact' : 'flip', forced: false };
}

function random01() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

/** Join boxes that sit on the same line (same top ±3px, touching or overlapping horizontally). */
export function mergeLines(rects) {
  const sorted = rects
    .filter((r) => r && r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const out = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - r.y) <= 3 && r.x <= last.x + last.w + 6) {
      const right = Math.max(last.x + last.w, r.x + r.w);
      last.w = right - last.x;
      last.h = Math.max(last.h, r.h);
    } else out.push({ ...r });
  }
  return out;
}

/**
 * Keep boxes that are on screen and big enough to read as a bar, cap the count,
 * and work out where each bar goes to gather on the stamp bar.
 * Bars scale about their right edge (the site's own redaction swipe peels that way),
 * so the destination is computed from the right edge and the final scale `gs`.
 */
export function planBars(lines, { vw, vh, target, max = MAX_BARS }) {
  const visible = lines
    .map((l) => {
      const x = Math.max(0, l.x);
      const right = Math.min(vw, l.x + l.w);
      return { ...l, x, w: right - x };
    })
    .filter((l) => l.w >= MIN_W && l.h >= MIN_H && l.y + l.h > 0 && l.y < vh);
  const kept = visible.length > max ? visible.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, max).sort((a, b) => a.y - b.y || a.x - b.x) : visible;
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  return kept.map((l, i) => {
    const gs = Math.min(1, (target.w * 0.7) / l.w);
    const gy = Math.min(1, STRIP_H / l.h); // tall headline bars gather as thin strips
    const right = l.x + l.w;
    const dx = cx - (right - (l.w * gs) / 2);
    const dy = cy - (l.y + l.h / 2) + ((i % 5) - 2) * 4; // a little spread so the strips read as one layered bar
    return { i, x: round(l.x), y: round(l.y), w: round(l.w), h: round(l.h), dx: round(dx), dy: round(dy), gs: +gs.toFixed(3), gy: +gy.toFixed(3), c: l.c };
  });
}

const round = (n) => Math.round(n * 10) / 10;
