/**
 * The "Cheater" overlay: shown once per page load when something suggests the
 * visitor opened DevTools (src/devtools/detect.js), or when forced with
 * ?cheater=1 for testing. Two full-page reveals. With no ?reveal param (or an
 * unknown value) one of them is picked at random, 50/50, in memory only; ?reveal=redact|flip
 * forces that one (see docs/SPIKE-devtools.md):
 *
 *   redact  every redaction bar on the page peels off at once, then they gather
 *           into ONE bar stamped "Subject is inspecting the file."; the card resolves under it.
 *   flip    the dossier turns over like a folder handed back; the back is
 *           "Exhibit 0: You, looking", with the signals that caught you.
 *
 * Motion is CSS only (styles/cheater.css). This file measures the page once, builds
 * nodes, toggles classes / data attributes and sets custom properties through the CSSOM
 * (CSP forbids style="" attributes); it never tweens. Under prefers-reduced-motion each
 * reveal is a designed slow crossfade (no travel, no rotation), honoured live.
 *
 * Rules kept: text nodes only (h()), no storage ("once" is an in-memory flag, so a reload
 * can show it again), nothing sent anywhere. Accessible: role=dialog, aria-modal, the page
 * behind is made inert, focus is trapped and restored, Esc or the button dismisses it
 * (the leave animation plays first), a polite live region announces the reveal.
 */
import { h, reducedMotion } from '../lib/util.js';
import { log } from '../lib/log.js';
import { mergeLines, planBars, pickReveal } from './reveal-plan.js';

const MQ = '(prefers-reduced-motion: reduce)';
// When each reveal has finished moving (ms from mount) and how long its leave animation runs. Mirrors the tables in docs/SPIKE-devtools.md.
const ENTER_MS = { redact: { full: 3100, calm: 2900 }, flip: { full: 2000, calm: 1600 } };
const LEAVE_MS = { redact: { full: 520, calm: 640 }, flip: { full: 900, calm: 640 } };
// Text that gets a bar: the places the page redacts or headlines.
const BAR_SEL = '.hero__title, .hero__fact-v, .card__value, .card__label, .exhibit__title, .section-title, .verdict__crowd';

let shown = false;
let open = null;

/** Turn the detector's fired results into the subtle "Signal:" line and the longer explanation. */
export function describeSignals(state) {
  const fired = state.results.filter((r) => r.fired);
  const primary = fired.slice().sort((a, b) => b.weight - a.weight)[0];
  const extra = fired.length - 1;
  const line = primary
    ? `Signal: ${primary.line || primary.label.toLowerCase()}${primary.confidence ? ` · confidence ${primary.confidence}` : ''}${extra > 0 ? ` · +${extra} more` : ''}`
    : 'Signal: none left standing (it went away before we looked twice)';
  return { line, fired };
}

/** Give the nodes an order so their fades stagger (CSS: .cheater__beat, --n). */
function beats(nodes) {
  nodes.filter(Boolean).forEach((el, i) => { el.classList.add('cheater__beat'); el.style.setProperty('--n', String(Math.min(i, 7))); });
}

/** One-time read of every line of redactable text that is on screen. */
function measureLines() {
  const vh = innerHeight;
  const out = [];
  const range = document.createRange();
  for (const el of document.querySelectorAll(BAR_SEL)) {
    if (el.closest('.cheater')) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || b.bottom < 0 || b.top > vh) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    const rects = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      range.selectNodeContents(n);
      rects.push(...range.getClientRects());
    }
    for (const l of mergeLines(rects)) out.push({ ...l, c: cs.color });
  }
  return out;
}

/** The bars: laid exactly over the text they cover, one span each; positions are custom properties. */
function buildBars(root, stamp) {
  const layer = h('div', { class: 'cheater__bars', 'aria-hidden': 'true' });
  const t = stamp.getBoundingClientRect();
  const plan = planBars(measureLines(), { vw: document.documentElement.clientWidth, vh: innerHeight, target: { x: t.left, y: t.top, w: t.width, h: t.height } });
  const frag = document.createDocumentFragment();
  for (const b of plan) {
    const bar = h('span', { class: 'rbar' });
    const st = bar.style;
    st.setProperty('--x', `${b.x}px`); st.setProperty('--y', `${b.y}px`); st.setProperty('--w', `${b.w}px`); st.setProperty('--h', `${b.h}px`);
    st.setProperty('--dx', `${b.dx}px`); st.setProperty('--dy', `${b.dy}px`); st.setProperty('--gs', String(b.gs)); st.setProperty('--gy', String(b.gy)); st.setProperty('--c', b.c);
    frag.append(bar);
  }
  layer.append(frag);
  root.insertBefore(layer, stamp.parentNode);
  return plan.length;
}

/** A static copy of the dossier for the front of the leaf: no ids, no animation, same width and scroll offset. */
function clonePage(sources) {
  const body = h('div', { class: 'cheater__pagebody' });
  for (const src of sources) {
    const copy = src.cloneNode(true);
    // Carry over the custom properties set through the CSSOM (e.g. each exhibit's --hue); a cloned style="" attribute may be refused by CSP.
    const from = [src, ...src.querySelectorAll('*')];
    const to = [copy, ...copy.querySelectorAll('*')];
    from.forEach((a, i) => {
      const b = to[i];
      if (!b) return;
      b.removeAttribute('id');
      b.removeAttribute('autofocus');
      if (a.hasAttribute('style')) {
        b.removeAttribute('style');
        for (const name of a.style) b.style.setProperty(name, a.style.getPropertyValue(name), a.style.getPropertyPriority(name));
      }
    });
    body.append(copy);
  }
  return body;
}

let lastPick = null; // { reveal, forced, motion } — for report(); in memory only

export function showCheater({ state, getReport, reveal, forced }) {
  if (shown) { log('cheater', 'already shown this page load, not showing again'); return false; }
  shown = true;
  const picked = (reveal === 'redact' || reveal === 'flip')
    ? { reveal, forced: forced === true || forced === false ? !!forced : true }
    : pickReveal(typeof location !== 'undefined' ? location.search : '');
  const kind = picked.reveal;
  const wasForced = picked.forced;
  const mq = typeof matchMedia === 'function' ? matchMedia(MQ) : { matches: reducedMotion(), addEventListener() {}, removeEventListener() {} };
  const { line, fired } = describeSignals(state);
  const returnTo = document.activeElement;
  const isFlip = kind === 'flip';

  const detailsWhy = (withList) => h('details', { class: 'cheater__why' },
    h('summary', {}, 'How we know'),
    h('p', { class: 'cheater__why-lede' }, 'Browsers don’t tell a page when DevTools opens, so this is inference, and each signal can be wrong.' + (withList ? ' These are the ones that fired, with what they measured:' : ' The cards above are the ones that fired, with what they measured.')),
    withList ? h('ul', {}, fired.map((r) => h('li', {},
      h('span', { class: 'cheater__why-k k-mono' }, `${r.label}${r.confidence ? ` · ${r.confidence}` : ''}`),
      h('span', {}, r.why || ''),
      h('code', { class: 'cheater__why-m' }, JSON.stringify(r.measure))))) : null,
    h('p', { class: 'cheater__why-fine' }, 'Nothing was sent. Dismissing this stores nothing, so a reload can show it again. Full method and false positives: docs/SPIKE-devtools.md.'));

  const close = h('button', { class: 'k-btn k-btn--accent', type: 'button', id: 'cheater-close' }, isFlip ? 'Flip it back' : 'Fine. Carry on.');
  const copy = h('button', { class: 'k-btn', type: 'button', id: 'cheater-copy' }, 'Copy diagnostics');
  const status = h('span', { class: 'cheater__status', role: 'status', 'aria-live': 'polite' });
  const announce = h('p', { class: 'k-sr', role: 'status', 'aria-live': 'polite', id: 'cheater-announce' });
  const signalEl = h('p', { class: 'cheater__signal k-mono', id: 'cheater-signal' }, line);
  const actions = h('div', { class: 'cheater__actions' }, close, copy, status);
  const motion = mq.matches ? 'calm' : 'full';

  const sources = isFlip ? [...document.body.children].filter((el) => !el.matches('script, .k-sprite, .cheater')) : [];
  const pageCopy = isFlip ? clonePage(sources) : null; // before anything is made inert

  let stamp = null;
  let kids;
  const root = h('div', { class: 'cheater', id: 'cheater', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cheater-title', 'aria-describedby': 'cheater-lede', dataset: { reveal: kind, motion } });
  if (isFlip) {
    const cards = h('div', { class: 'cards', role: 'list' }, fired.map((r) => h('div', { class: 'card', role: 'listitem', dataset: { level: r.weight >= 0.7 ? 'hi' : r.weight >= 0.4 ? 'mid' : 'lo' } },
      h('header', { class: 'card__head' }, h('h3', { class: 'card__label' }, r.label), r.confidence ? h('span', { class: 'k-tag' }, `${r.confidence} confidence`) : null),
      h('p', { class: 'card__value k-mono', dataset: { size: 'long' } }, r.line || r.label),
      h('p', { class: 'card__note' }, r.why || ''),
      h('details', { class: 'card__raw', open: true }, h('summary', {}, 'Raw measurement'), h('pre', {}, JSON.stringify(r.measure, null, 1))))));
    const head = [
      h('p', { class: 'exhibit__no k-mono' }, 'Exhibit 0'),
      h('h2', { class: 'exhibit__title', id: 'cheater-title' }, 'You, looking.'),
      h('p', { class: 'exhibit__intro', id: 'cheater-lede' }, 'Every other exhibit is what your browser gave away. This one is what you gave away: you opened DevTools to see what this page did. Fair. It’s the whole point of the page, and now the page knows you did.'),
    ];
    kids = [...head, fired.length ? cards : null, signalEl, detailsWhy(false), actions];
    const back = h('div', { class: 'cheater__back' }, h('div', { class: 'cheater__back-head' }, head), kids.slice(3));
    const front = h('div', { class: 'cheater__face cheater__face--front', 'aria-hidden': 'true', inert: true }, h('div', { class: 'cheater__page' }, pageCopy));
    root.append(
      h('div', { class: 'cheater__desk', 'aria-hidden': 'true' }),
      h('div', { class: 'cheater__leaf' }, front, h('div', { class: 'cheater__face cheater__face--back' }, back)),
      announce);
    beats(kids);
  } else {
    stamp = h('p', { class: 'cheater__stamp', id: 'cheater-stamp' }, 'Subject is inspecting the file.');
    const card = h('div', { class: 'cheater__card' },
      h('p', { class: 'k-eyebrow' }, 'Case file · new entry'),
      h('h2', { class: 'cheater__title', id: 'cheater-title' }, 'Cheater.'),
      h('p', { class: 'cheater__lede', id: 'cheater-lede' }, 'We noticed you looking back. You opened DevTools to see what this page did with your browser. Fair. It’s the whole point of the page, and now the page knows you did.'),
      signalEl, detailsWhy(true), actions);
    beats([...card.children]);
    root.append(h('div', { class: 'cheater__veil', 'aria-hidden': 'true' }), h('div', { class: 'cheater__stage' }, stamp, card), announce);
  }

  const behind = [...document.body.children].filter((el) => el !== root && !el.matches('script, .k-sprite'));
  const hadInert = new Map(behind.map((el) => [el, el.inert]));
  const scrollY = window.scrollY;
  for (const el of behind) el.inert = true;
  const html = document.documentElement;
  html.classList.add('has-cheater', 'cheater-animating');
  if (isFlip) root.style.setProperty('--cheater-w', `${html.clientWidth}px`);
  document.body.append(root);
  let bars = 0;
  if (isFlip) root.querySelector('.cheater__page').scrollTop = scrollY;
  else bars = buildBars(root, stamp);
  close.focus({ preventScroll: true });
  setTimeout(() => { announce.textContent = isFlip ? 'DevTools detected. The file turned over: Exhibit 0, you, looking.' : 'DevTools detected. Subject is inspecting the file.'; }, 150);

  let enterDone = 0;
  const armSettle = () => {
    clearTimeout(enterDone);
    enterDone = setTimeout(() => { root.dataset.settled = '1'; html.classList.remove('cheater-animating'); }, ENTER_MS[kind][root.dataset.motion]);
  };
  armSettle();

  let retuneTimer = 0;
  const setCalm = (calm, reason) => {
    const next = calm ? 'calm' : 'full';
    if (root.dataset.leaving || (root.dataset.motion === next && !root.dataset.retune)) return;
    // A preference change while open: fade the overlay out (200ms), switch the motion set, and replay it.
    root.dataset.retune = '1';
    clearTimeout(retuneTimer);
    retuneTimer = setTimeout(() => {
      delete root.dataset.retune;
      delete root.dataset.settled;
      root.dataset.motion = next;
      html.classList.add('cheater-animating');
      armSettle();
      log('cheater', `motion ${next} (after retune fade)`, { reason });
    }, 220);
    log('cheater', `motion retune to ${next}`, { reason });
  };
  const onMotion = () => setCalm(mq.matches, 'media-query');
  if (mq.addEventListener) mq.addEventListener('change', onMotion);
  else if (mq.addListener) mq.addListener(onMotion);

  const focusables = () => [...root.querySelectorAll('button, summary, a[href], [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && !el.closest('[inert]') && el.offsetParent !== null);
  let leaving = false;
  function dismiss(how) {
    if (!open || leaving) return;
    leaving = true;
    document.removeEventListener('keydown', onKey, true);
    if (mq.removeEventListener) mq.removeEventListener('change', onMotion);
    else if (mq.removeListener) mq.removeListener(onMotion);
    clearTimeout(enterDone);
    clearTimeout(retuneTimer);
    delete root.dataset.retune;
    root.dataset.leaving = '1';
    html.classList.add('cheater-animating');
    const ms = LEAVE_MS[kind][root.dataset.motion];
    setTimeout(() => {
      for (const el of behind) el.inert = hadInert.get(el);
      html.classList.remove('has-cheater', 'cheater-animating');
      root.remove();
      open = null;
      if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
      log('cheater', `dismissed (${how})`, { reveal: kind });
    }, ms + 40);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss('Esc'); return; }
    if (e.key !== 'Tab' || leaving) return;
    const f = focusables();
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    const a = document.activeElement;
    if (!root.contains(a)) { e.preventDefault(); first.focus({ preventScroll: true }); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus({ preventScroll: true }); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus({ preventScroll: true }); }
  }
  document.addEventListener('keydown', onKey, true);
  close.addEventListener('click', () => dismiss('button'));
  copy.addEventListener('click', async () => {
    try { await getReport(); status.textContent = 'Copied. It stays on your device until you paste it.'; } catch { status.textContent = 'Couldn’t copy. Run kaaroTaken.report() in the console.'; }
  });
  open = { dismiss };
  lastPick = { reveal: kind, forced: wasForced, motion: root.dataset.motion };
  log('cheater', 'shown', { reveal: kind, forced: wasForced, motion: root.dataset.motion, bars, signals: fired.map((r) => r.id), score: state.score, line });
  return true;
}

export const cheaterOpen = () => !!open;
export const lastCheater = () => lastPick;
export const _resetCheater = () => { shown = false; lastPick = null; open?.dismiss('reset'); };
