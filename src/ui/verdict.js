/**
 * The closing dossier: combined hash, bits, one in N, the per-exhibit
 * breakdown as a proportional strip, and the most identifying answers.
 */
import { bigWords, h } from '../lib/util.js';
import { INTERNET_USERS } from '../lib/entropy.js';
import { countTo } from './decrypt.js';

export function renderVerdict({ hash, est, entries, groups }) {
  const body = document.getElementById('verdict-body');
  const crowd = est.capped
    ? 'Nobody else. Probably.'
    : `one in ${est.oneIn < 1000 ? Math.round(est.oneIn) : bigWords(est.oneIn)}`;
  const bitsEl = h('span', { class: 'verdict__bits-n' }, '0.0');
  const top = entries.filter((e) => e.reading && e.signal.countable !== false).sort((a, b) => b.bits - a.bits).slice(0, 5);
  const total = Object.values(est.groups).reduce((a, b) => a + b, 0) || 1;

  const strip = h('div', { class: 'verdict__strip', role: 'img', 'aria-label': 'Share of identifying bits by exhibit' });
  const legend = h('ul', { class: 'verdict__legend' });
  for (const g of groups) {
    const v = est.groups[g.id];
    if (!v) continue;
    const seg = h('span', { class: 'verdict__seg' }, h('span', { class: 'verdict__seg-t k-mono' }, g.no));
    seg.style.setProperty('--hue', g.hue);
    seg.style.flexGrow = String(Math.max(0.04, v / total));
    strip.append(seg);
    const li = h('li', {}, h('span', { class: 'verdict__sw', 'aria-hidden': 'true' }), `${g.no} ${g.title} — ${v.toFixed(1)} bits`);
    li.style.setProperty('--hue', g.hue);
    legend.append(li);
  }

  body.replaceChildren(
    h('div', { class: 'verdict__grid' },
      h('div', { class: 'verdict__stat verdict__stat--crowd' },
        h('p', { class: 'k-eyebrow' }, 'Your browser looks like'),
        h('p', { class: 'verdict__crowd' }, crowd),
        h('p', { class: 'verdict__sub' }, est.capped
          ? `The estimate hit the ceiling of ${bigWords(INTERNET_USERS)} internet users. In plain terms: this combination likely picks you out on its own.`
          : 'An estimate of how many browsers share this exact combination. Read the method before you believe it.')),
      h('div', { class: 'verdict__stat' },
        h('p', { class: 'k-eyebrow' }, 'Identifying information'),
        h('p', { class: 'verdict__bits' }, bitsEl, h('span', { class: 'verdict__unit' }, ' bits')),
        h('p', { class: 'verdict__sub' }, `${entries.filter((e) => e.reading).length} answers, after discounting the ones that predict each other.`)),
      h('div', { class: 'verdict__stat' },
        h('p', { class: 'k-eyebrow' }, 'Combined fingerprint'),
        h('p', { class: 'verdict__hash k-mono' }, hash.slice(0, 32), h('br'), hash.slice(32)),
        h('p', { class: 'verdict__sub' }, 'SHA-256 of every stable answer. Open this page tomorrow, in a private window, after clearing cookies: on most browsers it will be the same.'))),
    strip, legend,
    h('div', { class: 'verdict__top' },
      h('p', { class: 'k-eyebrow' }, 'What gave you away most'),
      h('ol', {}, top.map((e) => h('li', {}, h('a', { href: `#sig-${e.signal.id.replace(/\./g, '-')}` }, e.signal.label), h('span', { class: 'k-mono' }, ` ≈${e.bits.toFixed(1)} bits`))))),
  );
  countTo(bitsEl, +est.bits.toFixed(1), { ms: 1200, fmt: (v) => v.toFixed(1) });
}
