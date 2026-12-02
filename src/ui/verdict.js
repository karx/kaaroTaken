/**
 * The closing dossier: combined hash, bits, one in N, the per-exhibit
 * breakdown as a proportional strip, and the most identifying answers.
 *
 * When the verdict first scrolls into view, "one in N" counts down from
 * everyone on the internet to the crowd you actually hide in, while the
 * exhibit strip fills; then the file gets stamped closed. The animated
 * figures are aria-hidden; screen readers get the final values only.
 * Under reduced motion everything is shown in its final state.
 */
import { bigWords, h, reducedMotion } from '../lib/util.js';
import { INTERNET_USERS } from '../lib/entropy.js';

const COUNT_MS = 2400;
const crowdWords = (n) => (n < 1000 ? String(Math.round(n)) : bigWords(n));

export function renderVerdict({ hash, est, entries, groups, onReveal = () => {} }) {
  const body = document.getElementById('verdict-body');
  const crowd = est.capped ? 'Nobody else. Probably.' : `one in ${crowdWords(est.oneIn)}`;
  const bitsTxt = est.bits.toFixed(1);
  const top = entries.filter((e) => e.reading && e.signal.countable !== false).sort((a, b) => b.bits - a.bits).slice(0, 5);
  const total = Object.values(est.groups).reduce((a, b) => a + b, 0) || 1;
  const instant = reducedMotion();

  const strip = h('div', { class: 'verdict__strip', role: 'img', 'aria-label': 'Share of identifying bits by exhibit' });
  const legend = h('ul', { class: 'verdict__legend' });
  const segs = [];
  for (const g of groups) {
    const v = est.groups[g.id];
    if (!v) continue;
    const seg = h('span', { class: 'verdict__seg' }, h('span', { class: 'verdict__seg-t k-mono' }, g.no));
    seg.style.setProperty('--hue', g.hue);
    const grow = String(Math.max(0.04, v / total));
    seg.style.flexGrow = instant ? grow : '0';
    segs.push([seg, grow]);
    strip.append(seg);
    const li = h('li', {}, h('span', { class: 'verdict__sw', 'aria-hidden': 'true' }), `${g.no} ${g.title} — ${v.toFixed(1)} bits`);
    li.style.setProperty('--hue', g.hue);
    legend.append(li);
  }

  const crowdV = h('span', { class: 'verdict__crowd-v', 'aria-hidden': 'true' }, instant || est.capped ? crowd : `one in ${bigWords(INTERNET_USERS)}`);
  const bitsV = h('span', { 'aria-hidden': 'true' }, instant ? bitsTxt : '0.0');
  const closedAt = new Date();
  const stamp = h('p', { class: 'verdict__stamp k-mono', dataset: { on: instant ? '1' : '0' } },
    h('span', { class: 'verdict__stamp-k' }, 'File closed'),
    h('time', { class: 'verdict__stamp-t', datetime: closedAt.toISOString() },
      closedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' })));

  body.replaceChildren(
    h('div', { class: 'verdict__grid' },
      h('div', { class: 'verdict__stat verdict__stat--crowd' },
        h('p', { class: 'k-eyebrow' }, 'Your browser looks like'),
        h('p', { class: 'verdict__crowd' }, crowdV, h('span', { class: 'k-sr' }, crowd)),
        h('p', { class: 'verdict__sub' }, est.capped
          ? `The estimate hit the ceiling of ${bigWords(INTERNET_USERS)} internet users. In plain terms: this combination likely picks you out on its own.`
          : `Out of ${bigWords(INTERNET_USERS)} people online. An estimate of how many browsers share this exact combination. Read the method before you believe it.`),
        stamp),
      h('div', { class: 'verdict__stat' },
        h('p', { class: 'k-eyebrow' }, 'What it adds up to'),
        h('p', { class: 'verdict__bits' }, bitsV, h('span', { class: 'verdict__unit' }, ' bits'), h('span', { class: 'k-sr' }, `${bitsTxt} bits of identifying information`)),
        h('p', { class: 'verdict__of', 'aria-hidden': 'true' }, 'of identifying information'),
        h('p', { class: 'verdict__sub' }, `Each bit halves the crowd you hide in. ${entries.filter((e) => e.reading).length} answers, after discounting the ones that predict each other.`)),
      h('div', { class: 'verdict__stat' },
        h('p', { class: 'k-eyebrow' }, 'Combined fingerprint'),
        h('p', { class: 'verdict__hash k-mono' }, hash.slice(0, 32), h('br'), hash.slice(32)),
        h('p', { class: 'verdict__sub' }, 'SHA-256 of every stable answer. Open this page in a private window or tomorrow and, on most browsers, it will be the same. Test it below.'))),
    strip, legend,
    h('div', { class: 'verdict__top', id: 'gave-away', tabindex: '-1' },
      h('p', { class: 'k-eyebrow' }, 'What gave you away most'),
      h('ol', {}, top.map((e) => h('li', {}, h('a', { href: `#sig-${e.signal.id.replace(/\./g, '-')}` }, e.signal.label), h('span', { class: 'k-mono' }, ` ≈${e.bits.toFixed(1)} bits`))))),
  );
  if (instant) {
    // No countdown: reveal the crowd in the top bar when the verdict is first seen.
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); onReveal(); } }, { threshold: 0.35 });
      io.observe(body);
    } else onReveal();
    return;
  }

  let played = false;
  const play = () => {
    if (played) return;
    played = true;
    body.classList.add('is-counting');
    for (const [seg, grow] of segs) seg.style.flexGrow = grow;
    const from = Math.log(INTERNET_USERS);
    const to = Math.log(Math.max(1, est.oneIn));
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / COUNT_MS);
      const e = 1 - (1 - p) ** 4; // fast start, long reluctant finish
      bitsV.textContent = (est.bits * e).toFixed(1);
      if (!est.capped) crowdV.textContent = p < 1 ? `one in ${crowdWords(Math.exp(from + (to - from) * e))}` : crowd;
      if (p < 1) requestAnimationFrame(step);
      else { body.classList.remove('is-counting'); stamp.dataset.on = '1'; onReveal(); }
    };
    requestAnimationFrame(step);
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); play(); } }, { threshold: 0.35 });
    io.observe(body);
  } else { play(); }
}
