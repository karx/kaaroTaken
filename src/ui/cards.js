/**
 * Exhibits and signal cards. Cards are created up front in a redacted
 * state, filled when their signal resolves, and "declassified" when they
 * scroll into view.
 */
import { h } from '../lib/util.js';
import { unredact } from './reveal.js';

export const level = (bits) => (bits >= 4.5 ? 'hi' : bits >= 2 ? 'mid' : 'lo');
const LEVEL_WORD = { hi: 'High', mid: 'Medium', lo: 'Low' };

function bitCells(bits) {
  const cells = h('span', { class: 'bits__cells', 'aria-hidden': 'true' });
  const n = Math.round(Math.min(8, bits));
  for (let i = 0; i < 8; i++) cells.append(h('span', { class: i < n ? 'on' : '' }));
  return cells;
}

export function buildExhibits(root, indexRoot, groups, signals) {
  const cards = new Map();
  const exhibitBits = new Map();
  const sections = new Map();
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.dataset.seen = '1'; io.unobserve(e.target); reveal(e.target); }
    }, { rootMargin: '0px 0px -8% 0px' })
    : null;

  // On narrow screens the explanation and tags fold behind "Why it matters";
  // wider screens keep them open and hide the toggle.
  const compact = matchMedia('(max-width: 720px)');
  const syncWhy = () => root.querySelectorAll('.card__why').forEach((d) => { d.open = !compact.matches; });
  compact.addEventListener('change', syncWhy);
  addEventListener('beforeprint', () => root.querySelectorAll('details').forEach((d) => { d.open = true; }));
  addEventListener('afterprint', syncWhy);

  for (const g of groups) {
    const list = signals.filter((s) => s.group === g.id);
    if (!list.length) continue;
    const bitsEl = h('span', { class: 'exhibit__bits k-mono' }, '— bits');
    exhibitBits.set(g.id, bitsEl);
    const grid = h('div', { class: 'cards', role: 'list' });
    const section = h('section', { class: 'exhibit', id: `ex-${g.id}`, 'aria-labelledby': `ex-${g.id}-t` },
      h('header', { class: 'exhibit__head' },
        h('p', { class: 'exhibit__no k-mono' }, `Exhibit ${g.no}`, h('span', { class: 'exhibit__state' })),
        h('h3', { class: 'exhibit__title', id: `ex-${g.id}-t` }, g.title),
        h('p', { class: 'exhibit__intro' }, g.intro),
        h('p', { class: 'exhibit__meta' }, h('span', { class: 'exhibit__swatch', dataset: { group: g.id } }), bitsEl)),
      grid);
    section.style.setProperty('--hue', g.hue);
    sections.set(g.id, section);
    root.append(section);

    const chip = h('a', { href: `#ex-${g.id}` }, h('span', { class: 'k-mono' }, g.no), ' ', h('span', { class: 'exhibit-index__t' }, g.title));
    chip.style.setProperty('--hue', g.hue);
    indexRoot.append(h('li', {}, chip));

    for (const s of list) {
      const valueEl = h('p', { class: 'card__value k-mono redact' }, '█'.repeat(10 + (s.label.length % 9)));
      const noteEl = h('p', { class: 'card__note' });
      const bitsWrap = h('span', { class: 'bits' }, h('span', { class: 'bits__n k-mono' }, '…'));
      const card = h('div', { class: 'card', role: 'listitem', id: `sig-${s.id.replace(/\./g, '-')}`, dataset: { state: 'pending' }, 'aria-busy': 'true' },
        h('header', { class: 'card__head' }, h('h4', { class: 'card__label' }, s.label), bitsWrap),
        valueEl,
        noteEl,
        h('details', { class: 'card__why', open: !compact.matches },
          h('summary', { class: 'card__why-sum' }, 'Why it matters'),
          h('div', { class: 'card__why-body' },
            h('p', { class: 'card__explain' }, s.explain),
            (s.enables || []).length ? h('p', { class: 'card__tags' }, h('span', { class: 'k-sr' }, 'Used for: '), s.enables.map((t) => h('span', { class: 'k-tag' }, t))) : null)));
      grid.append(card);
      cards.set(s.id, { el: card, valueEl, noteEl, bitsWrap, signal: s, text: null });
      io?.observe(card);
    }
  }

  function reveal(el) {
    const c = [...cards.values()].find((x) => x.el === el);
    if (!c || c.text == null || c.revealed) return;
    c.revealed = true;
    c.valueEl.classList.remove('redact');
    unredact(c.valueEl, c.text);
  }

  function fill(id, reading, bits) {
    const c = cards.get(id);
    if (!c) return;
    const absent = !reading || reading.value === undefined;
    const lv = level(bits);
    c.el.dataset.state = absent ? 'absent' : 'ready';
    c.el.dataset.level = absent ? 'none' : lv;
    c.el.removeAttribute('aria-busy');
    c.text = absent ? 'Not exposed by your browser' : String(reading.display ?? JSON.stringify(reading.value));
    c.valueEl.dataset.size = c.text.length > 72 ? 'long' : c.text.length > 26 ? 'mid' : 'short';
    c.noteEl.textContent = absent ? 'This API is missing, blocked or refused. Absence can be a signal too, but a weak one.' : (reading.note || '');
    c.bitsWrap.replaceChildren(
      h('span', { class: 'bits__n k-mono' }, `≈${bits.toFixed(1)} bits`),
      bitCells(bits),
      h('span', { class: 'k-sr' }, absent ? '' : `, ${LEVEL_WORD[lv]} identifying power`));
    if (reading?.raw !== undefined) {
      c.el.append(h('details', { class: 'card__raw' }, h('summary', {}, 'Raw value'), h('pre', { class: 'k-mono' }, JSON.stringify(reading.raw, null, 1))));
    }
    if (!io || c.el.dataset.seen) reveal(c.el);
  }

  function setExhibitBits(groupBits) {
    for (const [g, el] of exhibitBits) if (groupBits[g] != null) el.textContent = `≈${groupBits[g].toFixed(1)} bits from this exhibit`;
  }

  function setExhibitState(id, phase) {
    const sec = sections.get(id);
    if (!sec) return;
    sec.dataset.state = phase;
    sec.querySelector('.exhibit__state').textContent = phase === 'opening' ? ' · opening' : ' · filed';
  }

  return { fill, setExhibitBits, setExhibitState, cards };
}
