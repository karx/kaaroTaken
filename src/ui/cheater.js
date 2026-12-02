/**
 * The "Cheater" overlay: shown once per page load when something suggests the
 * visitor opened DevTools (src/devtools/detect.js), or when forced with
 * ?cheater=1 for testing. Motion is CSS only (styles/cheater.css); this file
 * toggles classes and data attributes, and never tweens. Under
 * prefers-reduced-motion the reveal is a designed slow fade (no flight,
 * no scale, no parallax) and the preference is honoured live.
 *
 * Rules kept: text nodes only (h()/s()), no storage ("once" is an in-memory flag,
 * so a reload can show it again), nothing sent anywhere. Accessible: role=dialog,
 * aria-modal, the page behind is made inert, focus is trapped and restored,
 * Esc or the button dismisses it (the leave animation plays first).
 */
import { h, s, reducedMotion } from '../lib/util.js';
import { log } from '../lib/log.js';

const HUES = ['#ff8a3d', '#d9b100', '#5fd18b', '#38c6c6', '#6aa8ff', '#9b8cff', '#d77bff']; // exhibit hues: data encoding only
const MQ = '(prefers-reduced-motion: reduce)';
const ENTER_MS = 2300; // last fly-mode resolve finishes ~1900+480ms; gleams start ~2.05s
const LEAVE_FLY_MS = 560;
const LEAVE_CALM_MS = 680;

let shown = false;
let open = null;

/** The unicorn: flat shapes, hard edges, exhibit hues for mane and tail. Classes only (CSP forbids style=""). */
function unicorn() {
  const svg = s('svg', { class: 'cu', viewBox: '-4 -14 276 176', 'aria-hidden': 'true', focusable: 'false' });
  const p = (cls, d) => s('path', { class: cls, d });
  const tail = s('g', { class: 'cu-tail' });
  HUES.slice(0, 5).forEach((_, i) => tail.append(p(`cu-s cu-h${i}`, `M66 ${70 + i * 3} C46 ${60 + i * 6} 28 ${66 + i * 8} 10 ${84 + i * 10}`)));
  const mane = s('g', { class: 'cu-mane' });
  HUES.slice(0, 5).forEach((_, i) => mane.append(p(`cu-s cu-h${i + 2}`, `M${150 - i * 5} ${60 + i * 2} C${158 - i * 5} ${46 + i * 2} ${168 - i * 5} ${34 + i * 3} ${178 - i * 5} ${24 + i * 4}`)));
  const wingBack = s('g', { class: 'cu-wing cu-wing--back' }, p('cu-f cu-feather', 'M128 56 C112 22 84 4 52 4 C68 16 80 30 86 48 C98 36 110 36 118 48 Z'));
  const wing = s('g', { class: 'cu-wing' }, p('cu-f cu-feather', 'M140 60 C128 18 96 -6 58 -8 C78 6 92 24 98 44 C112 30 126 32 134 46 Z'), p('cu-line', 'M132 52 C118 30 100 12 80 2'));
  svg.append(
    tail,
    wingBack,
    p('cu-f cu-leg', 'M80 88 L44 104 L38 97 L74 80 Z'),
    p('cu-f cu-leg', 'M142 92 L176 116 L183 111 L150 86 Z'),
    p('cu-f cu-body', 'M64 74 C62 56 88 48 118 50 C146 52 168 58 172 74 C174 90 154 98 126 98 C96 100 66 92 64 74 Z'),
    p('cu-f cu-leg', 'M92 92 L56 118 L50 111 L86 84 Z'),
    p('cu-f cu-leg', 'M150 90 L188 102 L192 95 L158 80 Z'),
    mane,
    p('cu-f cu-body', 'M154 62 C164 46 172 34 180 26 L200 38 C194 52 188 66 178 82 Z'),
    p('cu-f cu-body', 'M178 26 L200 16 C212 13 226 20 232 32 C234 39 228 43 221 43 L207 43 C199 45 191 40 186 36 Z'),
    p('cu-f cu-horn', 'M203 17 L226 -12 L212 21 Z'),
    s('circle', { class: 'cu-eye', cx: 213, cy: 28, r: 2.6 }),
    wing,
  );
  return svg;
}

const sparkle = (i) => h('span', { class: `cheater__spark cheater__spark--${i}` });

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

function applyChrome(calm) {
  const html = document.documentElement;
  html.classList.add('has-cheater');
  html.classList.toggle('has-cheater-calm', !!calm);
}

function clearChrome() {
  const html = document.documentElement;
  html.classList.remove('has-cheater', 'has-cheater-calm', 'has-cheater-leaving', 'cheater-animating');
}

export function showCheater({ state, getReport }) {
  if (shown) { log('cheater', 'already shown this page load, not showing again'); return false; }
  shown = true;
  const mq = typeof matchMedia === 'function' ? matchMedia(MQ) : { matches: reducedMotion(), addEventListener() {}, removeEventListener() {} };
  const { line, fired } = describeSignals(state);
  const returnTo = document.activeElement;

  const why = h('details', { class: 'cheater__why' },
    h('summary', {}, 'How we know'),
    h('p', { class: 'cheater__why-lede' }, 'Browsers don’t tell a page when DevTools opens, so this is inference, and each signal can be wrong. These are the ones that fired, with what they measured:'),
    h('ul', {}, fired.map((r) => h('li', {},
      h('span', { class: 'cheater__why-k k-mono' }, `${r.label}${r.confidence ? ` · ${r.confidence}` : ''}`),
      h('span', {}, r.why || ''),
      h('code', { class: 'cheater__why-m' }, JSON.stringify(r.measure))))),
    h('p', { class: 'cheater__why-fine' }, 'Nothing was sent. Dismissing this stores nothing, so a reload can show it again. Full method and false positives: docs/SPIKE-devtools.md.'));

  const close = h('button', { class: 'k-btn k-btn--accent', type: 'button', id: 'cheater-close' }, 'Fine. Carry on.');
  const copy = h('button', { class: 'k-btn', type: 'button', id: 'cheater-copy' }, 'Copy diagnostics');
  const status = h('span', { class: 'cheater__status', role: 'status', 'aria-live': 'polite' });
  const veil = h('div', { class: 'cheater__veil', 'aria-hidden': 'true' });
  const sweep = h('div', { class: 'cheater__sweep', 'aria-hidden': 'true' }, h('div', { class: 'cheater__sweep-bar' }));

  const root = h('div', { class: 'cheater', id: 'cheater', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cheater-title', 'aria-describedby': 'cheater-lede', dataset: { motion: mq.matches ? 'calm' : 'fly' } },
    veil,
    sweep,
    h('div', { class: 'cheater__scan', 'aria-hidden': 'true' }),
    [1, 2, 3, 4, 5, 6].map(sparkle),
    h('div', { class: 'cheater__stage' },
      h('div', { class: 'cheater__flyer', 'aria-hidden': 'true' },
        h('div', { class: 'cheater__trail' }, HUES.slice(0, 7).map((_, i) => h('span', { class: `cheater__band cu-h${i}` }))),
        h('div', { class: 'cheater__unicorn' }, unicorn())),
      h('div', { class: 'cheater__card' },
        h('p', { class: 'k-eyebrow' }, 'Case file · new entry'),
        h('h2', { class: 'cheater__title', id: 'cheater-title' }, 'Cheater.'),
        h('p', { class: 'cheater__lede', id: 'cheater-lede' }, 'We noticed you looking back. You opened DevTools to see what this page did with your browser. Fair. It’s the whole point of the page, and now the page knows you did.'),
        h('p', { class: 'cheater__signal k-mono', id: 'cheater-signal' }, line),
        why,
        h('div', { class: 'cheater__actions' }, close, copy, status))));

  const behind = [...document.body.children].filter((el) => el !== root && !el.matches('script, svg.k-sprite, .k-sprite'));
  const hadInert = new Map(behind.map((el) => [el, el.inert]));
  for (const el of behind) el.inert = true;
  applyChrome(mq.matches);
  document.documentElement.classList.add('cheater-animating');
  document.body.append(root);
  close.focus({ preventScroll: true });

  const enterDone = setTimeout(() => {
    root.dataset.settled = '1';
    document.documentElement.classList.remove('cheater-animating');
  }, ENTER_MS);

  let retuneTimer = 0;
  const setCalm = (calm, reason) => {
    const next = calm ? 'calm' : 'fly';
    if (root.dataset.motion === next && !root.dataset.retune) return;
    if (root.dataset.leaving) return;
    if (calm && !root.dataset.settled && root.dataset.motion === 'fly') {
      // Mid-flight: fade the flyer out, then park it, so it doesn't jump.
      root.dataset.retune = '1';
      clearTimeout(retuneTimer);
      retuneTimer = setTimeout(() => {
        delete root.dataset.retune;
        root.dataset.motion = 'calm';
        applyChrome(true);
        log('cheater', 'motion calm (after mid-flight fade)', { reason });
      }, 220);
      log('cheater', 'motion retune to calm', { reason });
      return;
    }
    root.dataset.motion = next;
    applyChrome(calm);
    log('cheater', `motion ${next}`, { reason, settled: !!root.dataset.settled });
  };
  const onMotion = () => setCalm(mq.matches, 'media-query');
  if (mq.addEventListener) mq.addEventListener('change', onMotion);
  else if (mq.addListener) mq.addListener(onMotion);

  const focusables = () => [...root.querySelectorAll('button, summary, a[href], [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.offsetParent !== null);
  let leaving = false;
  function dismiss(how) {
    if (!open || leaving) return;
    leaving = true;
    document.removeEventListener('keydown', onKey, true);
    if (mq.removeEventListener) mq.removeEventListener('change', onMotion);
    else if (mq.removeListener) mq.removeListener(onMotion);
    clearTimeout(enterDone);
    clearTimeout(retuneTimer);
    root.dataset.leaving = '1';
    document.documentElement.classList.add('has-cheater-leaving', 'cheater-animating');
    const ms = root.dataset.motion === 'calm' ? LEAVE_CALM_MS : LEAVE_FLY_MS;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      for (const el of behind) el.inert = hadInert.get(el);
      clearChrome();
      root.remove();
      open = null;
      if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
      log('cheater', `dismissed (${how})`);
    };
    const onEnd = (e) => { if (e.target === veil) finish(); };
    veil.addEventListener('animationend', onEnd);
    setTimeout(finish, ms);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss('Esc'); return; }
    if (e.key !== 'Tab' || leaving) return;
    const f = focusables();
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    const a = document.activeElement;
    if (!root.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKey, true);
  close.addEventListener('click', () => dismiss('button'));
  copy.addEventListener('click', async () => {
    try { await getReport(); status.textContent = 'Copied. It stays on your device until you paste it.'; } catch { status.textContent = 'Couldn’t copy. Run kaaroTaken.report() in the console.'; }
  });
  open = { dismiss };
  log('cheater', 'shown', { motion: root.dataset.motion, signals: fired.map((r) => r.id), score: state.score, line });
  return true;
}

export const cheaterOpen = () => !!open;
export const _resetCheater = () => { shown = false; open?.dismiss('reset'); };
