// Unit tests for the DevTools heuristics, the logger and the diagnostics report.
// Pure logic with injected measurements, so: node --test tests/devtools.test.mjs
// Real-browser behaviour (docked DevTools, F12) is documented in docs/SPIKE-devtools.md; tests/smoke.mjs covers the overlay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { windowDelta, ResizeTracker, matchShortcut, combine, createDetector, OPEN_AT, DELTA_GROWTH, JUMP_MIN } from '../src/devtools/detect.js';
import { log, timer, record, records, entries, _reset, setDebug, isDebug } from '../src/lib/log.js';
import { buildDiagnostics } from '../src/lib/diagnostics.js';

const win = (o = {}) => ({ outerW: 1500, outerH: 950, innerW: 1500, innerH: 863, dpr: 1, touch: false, baseline: { dw: 0, dh: 87, dpr: 1 }, ...o });

test('window delta: quiet for a normal window', () => {
  const r = windowDelta(win());
  assert.equal(r.fired, false);
  assert.equal(r.measure.growth, 0);
});

test('window delta: docking DevTools on the right fires with the growth since load', () => {
  const r = windowDelta(win({ innerW: 945 }));
  assert.equal(r.fired, true);
  assert.equal(r.weight, 0.6);
  assert.match(r.line, /window size delta 555 px \(width\)/);
});

test('window delta: docked at the bottom fires on the height axis', () => {
  const r = windowDelta(win({ innerH: 500 }));
  assert.equal(r.fired, true);
  assert.match(r.line, /\(height\)/);
});

test('window delta: DevTools already open at load only trips the absolute rule, at a lower weight', () => {
  const r = windowDelta(win({ innerW: 945, baseline: { dw: 555, dh: 87, dpr: 1 } }));
  assert.equal(r.fired, true);
  assert.equal(r.weight, 0.4);
  assert.ok(r.weight < OPEN_AT, 'on its own it stays below the threshold');
});

test('window delta: a small drift is not growth', () => {
  assert.equal(windowDelta(win({ innerW: 1500 - (DELTA_GROWTH - 20) })).fired, false);
});

test('window delta: zoom since load is undone, and anything left is down-weighted', () => {
  // ctrl-+ to 150%: inner pixels shrink by 1/1.5 and dpr grows; that is not DevTools.
  const zoomed = windowDelta(win({ innerW: 1000, innerH: 575, dpr: 1.5 }));
  assert.equal(zoomed.fired, false);
  assert.equal(zoomed.measure.zoomSinceLoad, 1.5);
  // zoomed AND a real docked panel: still reported, but weak.
  const both = windowDelta(win({ innerW: 600, innerH: 575, dpr: 1.5 }));
  assert.equal(both.fired, true);
  assert.equal(both.weight, 0.2);
  assert.match(both.why, /zoom/);
});

test('window delta: touch devices and tiny windows are skipped, not guessed', () => {
  assert.ok(windowDelta(win({ touch: true, innerW: 300 })).skipped);
  assert.ok(windowDelta(win({ innerW: 400 })).skipped);
});

test('resize tracker: viewport shrinks while the outer window holds still', () => {
  const t = new ResizeTracker(win());
  assert.equal(t.update(win({ innerW: 1400 })).fired, false);
  const r = t.update(win({ innerW: 945 }));
  assert.equal(r.fired, true);
  assert.equal(r.weight, 0.5);
  assert.ok(r.measure.shrinkW >= JUMP_MIN);
});

test('resize tracker: dragging the window edge (outer moves too) resets it', () => {
  const t = new ResizeTracker(win());
  const r = t.update(win({ outerW: 900, innerW: 900 }));
  assert.equal(r.fired, false);
  assert.equal(r.measure.shrinkW, 0);
});

test('resize tracker: a zoom change is not a shrink', () => {
  const t = new ResizeTracker(win());
  assert.equal(t.update(win({ innerW: 750, dpr: 2 })).fired, false);
});

test('shortcuts: F12, Ctrl+Shift+I/J/C, Cmd+Opt+I/J/C; plain keys and look-alikes are ignored', () => {
  assert.equal(matchShortcut({ key: 'F12' }), 'F12');
  assert.equal(matchShortcut({ key: 'I', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+I');
  assert.equal(matchShortcut({ key: 'j', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+J');
  assert.equal(matchShortcut({ key: 'i', metaKey: true, altKey: true }), '⌘⌥I');
  assert.equal(matchShortcut({ key: 'ˆ', code: 'KeyI', metaKey: true, altKey: true }), '⌘⌥I');
  assert.equal(matchShortcut({ key: 'i' }), '');
  assert.equal(matchShortcut({ key: 'i', ctrlKey: true }), '');
  assert.equal(matchShortcut({ key: 'F11' }), '');
});

test('combine: noisy-OR, and one weak signal never opens the overlay alone', () => {
  assert.deepEqual(combine([]), { score: 0, opened: false, fired: [] });
  assert.equal(combine([{ id: 'shortcut', fired: true, weight: 0.25 }]).opened, false);
  assert.equal(combine([{ id: 'window-delta', fired: true, weight: 0.4 }]).opened, false);
  const two = combine([{ id: 'shortcut', fired: true, weight: 0.25 }, { id: 'window-delta', fired: true, weight: 0.4 }]);
  assert.equal(two.score, 0.55);
  assert.equal(two.opened, true);
  assert.equal(combine([{ id: 'window-delta', fired: true, weight: 0.6 }]).opened, true);
  assert.equal(combine([{ id: 'x', fired: false, weight: 0.9 }]).score, 0, 'unfired results never count');
});

// ── detector, with an injected window reading and a console stub ────────

function fakeEnv() {
  const listeners = {};
  globalThis.window = { addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener() {} };
  globalThis.document = { visibilityState: 'visible' };
  return listeners;
}
const byId = (state, id) => state.results.find((r) => r.id === id);

test('detector: starts quiet and does not fire on its own probe (one read per call = console closed)', () => {
  fakeEnv(); _reset();
  const real = console.debug;
  console.debug = (_m, err) => { void err.name; }; // a closed console reads the name once
  try {
    const states = [];
    const d = createDetector({ read: () => win(), automation: false, onChange: (s) => states.push(s) });
    d.start(); d.stop();
    const g = byId(d.snapshot(), 'console-getter');
    assert.equal(g.fired, false);
    assert.equal(g.measure.calls, 1);
    assert.equal(g.measure.reads, 1);
    assert.equal(d.snapshot().opened, false);
    assert.equal(states.length, 0);
  } finally { console.debug = real; }
});

test('detector: an open console reads the getter again, which fires with high confidence', async () => {
  fakeEnv(); _reset();
  const real = console.debug;
  console.debug = (_m, err) => { void err.name; void err.name; }; // DevTools renders the entry: a second read
  try {
    const states = [];
    const d = createDetector({ read: () => win(), automation: false, onChange: (s) => states.push(s) });
    d.start(); d.stop();
    await Promise.resolve();
    const s = d.snapshot();
    assert.equal(byId(s, 'console-getter').fired, true);
    assert.equal(byId(s, 'console-getter').confidence, 'high');
    assert.equal(s.opened, true);
    assert.ok(states.at(-1).opened, 'onChange got the open state');
  } finally { console.debug = real; }
});

test('detector: under automation the getter result is reported as ambiguous and not counted', () => {
  fakeEnv(); _reset();
  const real = console.debug;
  console.debug = (_m, err) => { void err.name; void err.name; };
  try {
    const d = createDetector({ read: () => win(), automation: true });
    d.start(); d.stop();
    const g = byId(d.snapshot(), 'console-getter');
    assert.equal(g.fired, false);
    assert.match(g.ambiguous, /webdriver/);
    assert.equal(d.snapshot().opened, false);
  } finally { console.debug = real; }
});

test('detector: window delta from a live reading changes the state, shortcut alone does not', () => {
  const l = fakeEnv(); _reset();
  let w = win();
  const real = console.debug;
  console.debug = (_m, err) => { void err.name; };
  try {
    const seen = [];
    const d = createDetector({ read: () => w, automation: false, onChange: (s) => seen.push(s) });
    d.start();
    l.keydown({ key: 'F12', code: 'F12' });
    assert.equal(d.snapshot().opened, false, 'F12 alone is intent, not proof');
    assert.deepEqual(d.snapshot().fired, ['shortcut']);
    w = win({ innerW: 945 });
    l.resize();
    d.stop();
    const s = d.snapshot();
    assert.equal(s.opened, true);
    assert.deepEqual(s.fired.sort(), ['resize-jump', 'shortcut', 'window-delta']);
    assert.ok(seen.length >= 2);
  } finally { console.debug = real; }
});

test('detector: opt-in probes are off and say so by default', () => {
  fakeEnv(); _reset();
  const d = createDetector({ read: () => win(), automation: false });
  const s = d.snapshot();
  assert.match(byId(s, 'console-table').skipped, /off by default/);
  assert.match(byId(s, 'debugger-timing').skipped, /off by default/);
});

test('detector: simulate("forced") opens the overlay path and unforce clears it', () => {
  fakeEnv(); _reset();
  const d = createDetector({ read: () => win(), automation: false });
  assert.equal(d.simulate('forced').opened, true);
  assert.equal(byId(d.current, 'forced').weight, 1);
  assert.equal(d.simulate('unforce').opened, false);
});

// ── logger ──────────────────────────────────────────────────────────────

test('logger: keeps a bounded buffer, quiet unless debug is on', () => {
  _reset();
  const real = console.log; const seen = [];
  console.log = (...a) => seen.push(a);
  try {
    log('t', 'quiet');
    assert.equal(seen.length, 0);
    assert.equal(entries().length, 1);
    setDebug(true);
    assert.ok(isDebug());
    log('t', 'loud', { a: 1 });
    assert.equal(seen.length, 2, 'the "debug on" line and the event');
    assert.match(seen.at(-1)[0], /^%c\[kaaroTaken\]%c t%c loud$/);
    assert.deepEqual(seen.at(-1)[4], { a: 1 });
  } finally { console.log = real; _reset(); }
  for (let i = 0; i < 1100; i++) log('t', `n${i}`);
  assert.equal(entries().length, 1000);
  assert.equal(entries().at(-1).msg, 'n1099');
  _reset();
});

test('logger: timer logs elapsed ms; records are bounded', () => {
  _reset();
  const done = timer('share', 'card');
  const ms = done({ rows: 3 });
  assert.ok(ms >= 0);
  assert.deepEqual(entries().at(-1).data.rows, 3);
  for (let i = 0; i < 100; i++) record('card', { i });
  assert.equal(records('card').length, 60);
  assert.equal(records('card').at(-1).i, 99);
  _reset();
});

test('logger never uses console.warn or console.error', () => {
  _reset();
  const w = console.warn; const e = console.error; let bad = 0;
  console.warn = () => { bad++; }; console.error = () => { bad++; };
  try { setDebug(true); log('a', 'b', { c: 1 }); timer('a', 'b')(); } finally { console.warn = w; console.error = e; _reset(); }
  assert.equal(bad, 0);
});

// ── diagnostics report ──────────────────────────────────────────────────

test('diagnostics: summarises signals and estimate, truncates the hash, carries the notice, never a signature', () => {
  const report = buildDiagnostics({
    version: 'x', now: new Date('2026-12-02T10:00:00Z'), t: 4321.6, env: { ua: 'u' },
    signals: [{ id: 'a', group: 'g', status: 'ok', ms: 5, bits: 2, display: 'A'.repeat(300) }, { id: 'b', group: 'g', status: 'error', ms: 50, error: 'boom' }],
    estimate: { bits: 25.34567, oneIn: 40000.4, capped: false, groups: { g: 1.234 } },
    hash: 'abcdef0123456789ffffffffffffffff', closedAtMs: 900,
    card: { renders: [{ ms: 10 }], fields: ['city'], hasSignature: true },
    devtools: { opened: false }, events: [{ ns: 'x', msg: 'y' }], debug: false,
  });
  assert.equal(report.msSincePageStart, 4322);
  assert.equal(report.summary.fingerprintPrefix, 'abcdef0123456789');
  assert.deepEqual(report.summary.status, { ok: 1, error: 1 });
  assert.equal(report.summary.slowest[0].id, 'b');
  assert.ok(report.signals[0].display.length <= 120);
  assert.match(report.notice, /Nothing was sent or stored/);
  assert.equal(report.snapshot.hasSignature, true);
  const text = JSON.stringify(report);
  assert.ok(!/abcdef0123456789f/.test(text), 'only the 16-char prefix');
  assert.equal(report.cheater, null);
  assert.doesNotThrow(() => JSON.parse(text));
});

test('diagnostics: carries the Cheater reveal that was shown (or null if it never was)', () => {
  const shown = buildDiagnostics({
    version: 'x', now: new Date('2026-12-02T10:00:00Z'), t: 1, env: {},
    signals: [], estimate: null, hash: null, closedAtMs: null, card: null,
    devtools: { opened: true }, cheater: { reveal: 'flip', forced: false, motion: 'full' }, events: [], debug: false,
  });
  assert.deepEqual(shown.cheater, { reveal: 'flip', forced: false, motion: 'full' });
});

