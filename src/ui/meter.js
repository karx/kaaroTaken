/**
 * Topbar meter and the proportional strip (kaaro-design "proportional strip
 * UI": width = relative weight, colour = exhibit, minimum width so small
 * groups stay visible).
 */
import { bigWords, h } from '../lib/util.js';
import { countTo } from './decrypt.js';

export function createMeter(groups) {
  const $ = (id) => document.getElementById(id);
  const strip = $('strip');
  const segs = new Map();
  for (const g of groups) {
    const seg = h('span', { class: 'k-strip__seg', title: g.title });
    seg.style.setProperty('--hue', g.hue);
    seg.style.flexGrow = '0';
    segs.set(g.id, seg);
    strip.append(seg);
  }
  return {
    setTotal(n) { $('m-total').textContent = String(n); },
    update({ count, bits, oneIn, groups: gb }) {
      $('m-count').textContent = String(count);
      countTo($('m-bits'), +bits.toFixed(1), { fmt: (v) => v.toFixed(1) });
      $('m-crowd').textContent = oneIn < 1000 ? String(Math.round(oneIn)) : bigWords(oneIn);
      const total = Object.values(gb).reduce((a, b) => a + b, 0) || 1;
      for (const [g, seg] of segs) {
        const v = gb[g] || 0;
        seg.style.flexGrow = v ? String(Math.max(0.03, v / total)) : '0';
      }
    },
    tick(ms) {
      const s = Math.floor(ms / 1000);
      $('m-time').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    },
  };
}
