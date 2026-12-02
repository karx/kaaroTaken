/**
 * "Did the visitor open DevTools?" — several independent heuristics, each
 * reported separately with a confidence and its raw measurements, then
 * combined. No heuristic is trusted alone: browsers expose no DevTools API on
 * purpose, so every one of these is an inference, and each has documented
 * false positives and negatives (docs/SPIKE-devtools.md).
 *
 *   id               what it looks at                         weight
 *   window-delta     outer − inner window size (docked)       0.6 (grew since load) / 0.4 (large at load) / 0.2 (zoomed)
 *   resize-jump      inner shrank, outer window did not       0.5
 *   console-getter   a console read a getter twice (Error.name) 0.7 (0 under automation)
 *   console-table    console.table took > 2 ms (opt-in)       0.6 (OFF unless ?detect=table)
 *   shortcut         F12, Ctrl+Shift+I/J/C, ⌘⌥I/J/C …         0.25 (intent, not outcome)
 *   debugger-timing  a worker's `debugger` statement paused   0.85 (OFF unless ?detect=debugger)
 *
 * Combined with noisy-OR: score = 1 − Π(1 − weight of each fired heuristic).
 * "Opened" means score ≥ OPEN_AT. Nothing here talks to a server or stores anything.
 *
 * Pure parts (windowDelta, ResizeTracker, matchShortcut, combine) take plain
 * numbers so they unit-test under node; createDetector wires them to a window.
 */
import { log } from '../lib/log.js';

export const OPEN_AT = 0.55;
export const DELTA_ABS = 160;   // px of outer−inner that no browser chrome alone usually exceeds
export const DELTA_GROWTH = 120; // px of growth since load that no window drag produces by itself
export const TABLE_MS = 2;
export const JUMP_MIN = 150;    // px the viewport shrinks while the outer window does not

const level = (w) => (w >= 0.7 ? 'high' : w >= 0.4 ? 'medium' : 'low');

/** Window outer−inner delta, with a baseline taken at load and a zoom guard. */
export function windowDelta(s) {
  const base = { id: 'window-delta', label: 'Window size delta', fired: false, weight: 0 };
  if (s.touch || s.innerW < 500) return { ...base, skipped: 'touch device or very small window: browsers report no chrome to compare', measure: pick(s) };
  const zoom = s.baseline.dpr ? s.dpr / s.baseline.dpr : 1;
  const zoomed = Math.abs(zoom - 1) > 0.02;
  // outerWidth is in device-independent pixels; innerWidth shrinks and grows with zoom. Undo the zoom change since load.
  const innerW = s.innerW * zoom;
  const innerH = s.innerH * zoom;
  const dw = Math.round(s.outerW - innerW);
  const dh = Math.round(s.outerH - innerH);
  const grewW = dw - s.baseline.dw;
  const grewH = dh - s.baseline.dh;
  const growth = Math.max(grewW, grewH);
  const size = Math.max(dw, dh);
  const measure = { ...pick(s), dw, dh, baseDw: s.baseline.dw, baseDh: s.baseline.dh, growth: Math.round(growth), zoomSinceLoad: +zoom.toFixed(2) };
  let weight = 0;
  let why = '';
  if (growth >= DELTA_GROWTH) { weight = 0.6; why = `the gap grew ${Math.round(growth)} px since load`; }
  else if (dw >= DELTA_ABS || dh >= DELTA_ABS + 130) { weight = 0.4; why = `the gap is ${size} px`; }
  if (weight && zoomed) { weight = 0.2; why += ' (browser zoom changed since load, so this is approximate)'; }
  if (!weight) return { ...base, measure };
  const axis = dw - s.baseline.dw >= dh - s.baseline.dh ? 'width' : 'height';
  return { ...base, fired: true, weight, confidence: level(weight), measure, line: `window size delta ${Math.round(Math.max(growth, 0) || size)} px (${axis})`, why };
}

const pick = (s) => ({ outerW: s.outerW, outerH: s.outerH, innerW: s.innerW, innerH: s.innerH, dpr: s.dpr });

/** Tracks "the viewport shrank but the window didn't": what docking DevTools does. */
export class ResizeTracker {
  constructor(s) { this.prev = s; this.netW = 0; this.netH = 0; }
  update(s) {
    const sameOuter = Math.abs(s.outerW - this.prev.outerW) <= 2 && Math.abs(s.outerH - this.prev.outerH) <= 2;
    const sameZoom = Math.abs(s.dpr - this.prev.dpr) < 0.01;
    if (sameOuter && sameZoom) {
      this.netW += this.prev.innerW - s.innerW;
      this.netH += this.prev.innerH - s.innerH;
    } else if (!sameOuter) { // the window itself moved or resized: start over
      this.netW = 0; this.netH = 0;
    }
    this.prev = s;
    return this.result();
  }
  result() {
    const w = Math.max(this.netW, 0);
    const h = Math.max(this.netH, 0);
    const size = Math.max(w, h);
    const base = { id: 'resize-jump', label: 'Viewport shrank, window did not', fired: false, weight: 0, measure: { shrinkW: Math.round(this.netW), shrinkH: Math.round(this.netH) } };
    if (size < JUMP_MIN) return base;
    return { ...base, fired: true, weight: 0.5, confidence: 'medium', line: `viewport shrank ${Math.round(size)} px, the window didn’t`, why: `the page area lost ${Math.round(size)} px (${w >= h ? 'width' : 'height'}) while the browser window kept its size` };
  }
}

/** F12, Ctrl+Shift+I/J/C/K/E/M (Windows/Linux, Chrome, Edge, Firefox), ⌘⌥I/J/C/K (macOS). */
export function matchShortcut(e) {
  const k = String(e.key || '').toLowerCase();
  if (e.key === 'F12') return 'F12';
  if (e.ctrlKey && e.shiftKey && !e.altKey && ['i', 'j', 'c', 'k', 'e', 'm'].includes(k)) return `Ctrl+Shift+${k.toUpperCase()}`;
  if (e.metaKey && e.altKey && !e.ctrlKey && ['i', 'j', 'c', 'k'].includes(k)) return `⌘⌥${k.toUpperCase()}`;
  // macOS reports ⌥-modified letters as other characters via e.key; fall back on the physical key.
  if (e.metaKey && e.altKey && !e.ctrlKey && ['KeyI', 'KeyJ', 'KeyC', 'KeyK'].includes(e.code)) return `⌘⌥${e.code.slice(3)}`;
  return '';
}

/** Noisy-OR over the fired heuristics. */
export function combine(results) {
  const fired = results.filter((r) => r.fired && r.weight > 0);
  const score = 1 - fired.reduce((p, r) => p * (1 - r.weight), 1);
  return { score: +score.toFixed(3), opened: score >= OPEN_AT, fired: fired.map((r) => r.id) };
}

// ── browser wiring ──────────────────────────────────────────────────────

const readWindow = () => ({
  outerW: window.outerWidth, outerH: window.outerHeight, innerW: window.innerWidth, innerH: window.innerHeight,
  dpr: window.devicePixelRatio || 1,
  touch: (navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches,
});

/**
 * @param {object} [o]
 * @param {(state) => void} [o.onChange]     called when the set of fired heuristics changes
 * @param {number} [o.intervalMs=1000]
 * @param {boolean} [o.debuggerProbe=false]  opt-in: worker `debugger` timing (pauses the DevTools user's worker thread)
 * @param {boolean} [o.tableProbe=false]     opt-in: console.table timing (prints a table into an open console)
 * @param {() => object} [o.read]            test hook replacing window measurements
 * @param {boolean} [o.automation]           test hook; default navigator.webdriver
 */
export function createDetector(o = {}) {
  const read = o.read || readWindow;
  const automation = o.automation ?? (typeof navigator !== 'undefined' && navigator.webdriver === true);
  const intervalMs = o.intervalMs ?? 1000;
  const start0 = read();
  const baseline = { dw: Math.round(start0.outerW - start0.innerW), dh: Math.round(start0.outerH - start0.innerH), dpr: start0.dpr };
  const tracker = new ResizeTracker(start0);
  const probes = { calls: 0, reads: 0, firstAt: null };
  const table = { enabled: !!o.tableProbe, ms: null, fired: false };
  const keys = { last: '', at: null };
  const dbg = { enabled: !!o.debuggerProbe, ms: null, fired: false };
  const forced = { on: false };
  let timer = 0;
  let lastKey = '';
  let polls = 0;
  let current = null;

  function snapshot() {
    const s = { ...read(), baseline };
    const results = [windowDelta(s), tracker.result()];

    // Closed console: V8 reads the Error's `name` once per console call. An open DevTools reads it a second time
    // to render the entry, so reads > calls means something rendered our objects. (Measured in Chrome 156;
    // Error.stack / element.id / toString getters no longer discriminate, see docs/SPIKE-devtools.md.)
    const excess = probes.reads - probes.calls;
    const getterFired = excess > 0;
    results.push({
      id: 'console-getter', label: 'Console read our getter twice', fired: getterFired && !automation,
      weight: getterFired && !automation ? 0.7 : 0, confidence: getterFired && !automation ? 'high' : undefined,
      ambiguous: getterFired && automation ? 'fired, but navigator.webdriver is true: automation tools (CDP Runtime.enable) render console objects too, so it is not counted' : undefined,
      measure: { calls: probes.calls, reads: probes.reads, excess, firstAtMs: probes.firstAt },
      line: getterFired ? `console rendered a logged object (${probes.reads} reads for ${probes.calls} logs)` : undefined,
      why: 'we log objects whose Error.name getter counts reads; a closed console reads it once per log, an open DevTools reads it again to render the entry',
    });

    results.push({
      id: 'console-table', label: 'console.table render time', fired: table.fired, weight: table.fired ? 0.6 : 0, confidence: table.fired ? 'medium' : undefined,
      skipped: table.enabled ? undefined : 'off by default: it prints a table into the DevTools console (enable with ?detect=table)',
      measure: { enabled: table.enabled, ms: table.ms, thresholdMs: TABLE_MS }, line: table.fired ? `console.table took ${table.ms} ms (closed console: ~0)` : undefined,
      why: 'console.table of 2,000 cells costs ~0 ms with no console attached and several ms when DevTools renders it',
    });

    results.push({
      id: 'shortcut', label: 'DevTools keyboard shortcut', fired: !!keys.last, weight: keys.last ? 0.25 : 0, confidence: keys.last ? 'low' : undefined,
      measure: { last: keys.last || null, atMs: keys.at }, line: keys.last ? `${keys.last} pressed` : undefined,
      why: 'the key combination that opens DevTools was pressed; the page cannot see whether it worked',
    });

    results.push({
      id: 'debugger-timing', label: 'Debugger pause (worker)', fired: dbg.fired, weight: dbg.fired ? 0.85 : 0, confidence: dbg.fired ? 'high' : undefined,
      skipped: dbg.enabled ? undefined : 'off by default: it pauses the worker thread of anyone who has DevTools open (enable with ?detect=debugger)',
      measure: { enabled: dbg.enabled, pausedMs: dbg.ms }, line: dbg.fired ? `debugger statement paused ${Math.round(dbg.ms)} ms` : undefined,
      why: 'a worker executed `debugger;` and the pause took far longer than a no-op, which only happens when DevTools is attached',
    });

    if (forced.on) results.push({ id: 'forced', label: 'Forced (test mode)', fired: true, weight: 1, confidence: 'high', measure: { via: '?cheater=1 or kaaroTaken.devtools.simulate()' }, line: 'forced by ?cheater=1 (test mode)', why: 'a test trigger, not a detection' });

    return { ...combine(results), results, baseline, automation, polls };
  }

  function check(reason) {
    const state = snapshot();
    const sig = state.fired.join(',');
    if (!current || sig !== current.fired.join(',')) {
      const was = current;
      current = state;
      log('devtools', state.fired.length ? `fired: ${sig} (score ${state.score}, ${state.opened ? 'OPEN' : 'below threshold'})` : 'all heuristics quiet', { reason, score: state.score, results: state.results.map(({ id, fired, weight, measure, skipped, ambiguous }) => ({ id, fired, weight, measure, skipped, ambiguous })) });
      if (was || state.fired.length) o.onChange?.(state);
    } else current = state;
    return state;
  }

  const onResize = () => { tracker.update({ ...read() }); check('resize'); };
  const onKey = (e) => {
    const m = matchShortcut(e);
    if (m && m !== lastKey) { keys.last = m; keys.at = Math.round(performance.now()); lastKey = m; log('devtools', `shortcut ${m}`, { key: e.key, code: e.code }); check('keydown'); }
  };

  // Console-getter probe. Logged with console.debug (hidden unless the console's "Verbose" level is on,
  // which still renders it when DevTools is open). Chrome keeps console messages from before DevTools
  // opened and renders them when it does, so opening DevTools later is noticed on the next poll.
  function logProbes() {
    if (typeof console === 'undefined' || !console.debug) return;
    const err = new Error('kaaroTaken console probe');
    Object.defineProperty(err, 'name', { configurable: true, get() { probes.reads++; if (probes.reads > probes.calls) queueMicrotask(() => { probes.firstAt ??= Math.round(performance.now()); check('getter'); }); return 'Error'; } });
    probes.calls++; // count the call first: the one read V8 does while logging must not look like an excess read
    console.debug('[kaaroTaken] console probe — ignore', err);
  }

  function tableProbe() {
    if (!table.enabled || typeof console === 'undefined' || !console.table) return;
    const rows = Array.from({ length: 100 }, (_, i) => Object.fromEntries(Array.from({ length: 20 }, (_, j) => [`k${j}`, i * j])));
    const t0 = performance.now();
    console.table(rows);
    table.ms = +(performance.now() - t0).toFixed(2);
    table.fired = table.ms > TABLE_MS;
    log('devtools', `console.table probe: ${table.ms} ms`, { fired: table.fired });
    check('table');
  }

  function debuggerProbe() {
    if (!dbg.enabled || typeof Worker === 'undefined') return;
    try {
      const w = new Worker(new URL('./debugger-worker.js', import.meta.url));
      w.onmessage = (e) => {
        dbg.ms = e.data.ms;
        dbg.fired = e.data.ms > 150;
        log('devtools', `debugger probe: ${Math.round(e.data.ms)} ms`, { fired: dbg.fired });
        check('debugger');
        w.terminate();
      };
      w.postMessage('go');
    } catch (err) { log('devtools', 'debugger probe failed to start', { error: String(err) }); dbg.enabled = false; }
  }

  return {
    start() {
      window.addEventListener('resize', onResize);
      window.addEventListener('keydown', onKey, true);
      timer = setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        polls++;
        if (polls % 3 === 1) logProbes();
        if (table.enabled && polls % 10 === 5) tableProbe();
        tracker.update({ ...read() });
        check('poll');
        if (polls % 5 === 0) log('devtools', 'sample', { ...pick({ ...read() }), baseline });
      }, intervalMs);
      logProbes();
      if (table.enabled) setTimeout(tableProbe, 300);
      debuggerProbe();
      log('devtools', 'detector started', { intervalMs, baseline, automation, debuggerProbe: dbg.enabled, tableProbe: table.enabled, touch: start0.touch });
      check('start');
    },
    stop() { clearInterval(timer); window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey, true); },
    snapshot,
    /** Test/QA hook: force a state, e.g. simulate('forced'). */
    simulate(kind = 'forced') {
      if (kind === 'forced') forced.on = true;
      else if (kind === 'unforce') forced.on = false;
      return check(`simulate:${kind}`);
    },
    check,
    get current() { return current || snapshot(); },
  };
}
