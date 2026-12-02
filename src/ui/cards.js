/**
 * Exhibits and signal cards. Cards are created up front in a redacted
 * state, filled when their signal resolves, and "declassified" when they
 * scroll into view.
 */
import { h, s as svg, withTimeout, reducedMotion } from '../lib/util.js';
import { stableStringify } from '../lib/hash.js';
import { unredact } from './reveal.js';

export const level = (bits) => (bits >= 4.5 ? 'hi' : bits >= 2 ? 'mid' : 'lo');
const LEVEL_WORD = { hi: 'High', mid: 'Medium', lo: 'Low' };

function bitCells(bits) {
  const cells = h('span', { class: 'bits__cells', 'aria-hidden': 'true' });
  const n = Math.round(Math.min(8, bits));
  for (let i = 0; i < 8; i++) cells.append(h('span', { class: i < n ? 'on' : '' }));
  return cells;
}

const REREAD_MS = 450; // long enough for the "Re-reading…" state to be seen
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const refreshIcon = () => svg('svg', { class: 'k-i', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, svg('path', { d: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7' }));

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
      // Re-measure: only for signals that declare `how` (local, prompt-free, repeatable). The rest stay static.
      let probe = null;
      if (s.rerun) {
        const btn = h('button', { class: 'k-btn card__reread', type: 'button', 'aria-label': `Re-measure ${s.label}` }, refreshIcon(), h('span', {}, 'Re-measure'));
        const out = h('p', { class: 'card__reread-out k-mono' });
        const live = h('span', { class: 'k-sr', 'aria-live': 'polite', 'aria-atomic': 'true' });
        probe = { el: h('div', { class: 'card__probe', hidden: true }, btn, out, live), btn, out, live };
      }
      const card = h('div', { class: 'card', role: 'listitem', id: `sig-${s.id.replace(/\./g, '-')}`, dataset: { state: 'pending' }, 'aria-busy': 'true' },
        h('header', { class: 'card__head' }, h('h4', { class: 'card__label' }, s.label), bitsWrap),
        valueEl,
        noteEl,
        probe?.el,
        h('details', { class: 'card__why', open: !compact.matches },
          h('summary', { class: 'card__why-sum' }, 'Why it matters'),
          h('div', { class: 'card__why-body' },
            h('p', { class: 'card__explain' }, s.explain),
            (s.enables || []).length ? h('p', { class: 'card__tags' }, h('span', { class: 'k-sr' }, 'Used for: '), s.enables.map((t) => h('span', { class: 'k-tag' }, t))) : null)));
      grid.append(card);
      const rec = { el: card, valueEl, noteEl, bitsWrap, signal: s, text: null, reading: undefined, probe };
      cards.set(s.id, rec);
      probe?.btn.addEventListener('click', () => reprobe(rec));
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
    c.reading = absent ? undefined : reading;
    c.text = absent ? 'Not exposed by your browser' : String(reading.display ?? JSON.stringify(reading.value));
    c.valueEl.dataset.size = c.text.length > 72 ? 'long' : c.text.length > 26 ? 'mid' : 'short';
    c.noteEl.textContent = absent ? 'This API is missing, blocked or refused. Absence can be a signal too, but a weak one.' : (reading.note || '');
    c.bitsWrap.replaceChildren(
      h('span', { class: 'bits__n k-mono' }, `≈${bits.toFixed(1)} bits`),
      bitCells(bits),
      h('span', { class: 'k-sr' }, absent ? '' : `, ${LEVEL_WORD[lv]} identifying power`));
    if (reading?.raw !== undefined) {
      c.rawPre = h('pre', { class: 'k-mono' }, JSON.stringify(reading.raw, null, 1));
      c.el.append(h('details', { class: 'card__raw' }, h('summary', {}, 'Raw value'), c.rawPre));
    }
    if (!io || c.el.dataset.seen) reveal(c.el);
  }

  /**
   * Re-run one signal's own probe and show what it read now: the fresh value, whether it
   * matches the last read, and the API that was called. Local only: no network, no prompt,
   * nothing stored. The verdict, the drift code and the share card keep the original file.
   */
  async function reprobe(c) {
    const { btn, out, live } = c.probe;
    if (c.busy) return;
    c.busy = true;
    c.revealed = true; c.valueEl.classList.remove('redact');
    btn.setAttribute('aria-disabled', 'true');
    btn.querySelector('span').textContent = 'Re-reading…';
    c.el.dataset.reread = 'busy';
    out.replaceChildren();
    const [reading] = await Promise.all([withTimeout(Promise.resolve().then(() => c.signal.rerun()), 6000, undefined), sleep(reducedMotion() ? 200 : REREAD_MS)]);
    const how = typeof c.signal.how === 'function' ? c.signal.how(reading) : c.signal.how;
    const got = reading && reading.value !== undefined;
    let tag;
    if (!got) {
      tag = h('span', { class: 'k-tag', dataset: { result: 'none' } }, 'No reading this time');
    } else {
      const same = !c.reading || stableStringify(reading.value) === stableStringify(c.reading.value);
      c.reading = reading;
      c.text = String(reading.display ?? JSON.stringify(reading.value));
      c.valueEl.textContent = c.text;
      c.valueEl.dataset.size = c.text.length > 72 ? 'long' : c.text.length > 26 ? 'mid' : 'short';
      c.noteEl.textContent = reading.note || '';
      if (c.rawPre && reading.raw !== undefined) c.rawPre.textContent = JSON.stringify(reading.raw, null, 1);
      live.textContent = c.text; // announced politely: the fresh value only
      tag = h('span', { class: 'k-tag', dataset: { result: same ? 'same' : 'changed' } }, same ? 'Same as before' : 'Changed');
    }
    out.replaceChildren(tag, ' ', h('span', { class: 'card__how' }, h('span', { class: 'k-eyebrow' }, 'How:'), ' ', how));
    delete c.el.dataset.reread;
    btn.removeAttribute('aria-disabled');
    btn.querySelector('span').textContent = 'Re-measure';
    c.busy = false;
  }

  /** Offer "Re-measure" on every exposed, re-probeable card. Called once the file has closed. */
  function enableReprobe() {
    for (const c of cards.values()) if (c.probe && c.reading) c.probe.el.hidden = false;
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

  return { fill, setExhibitBits, setExhibitState, enableReprobe, cards };
}
