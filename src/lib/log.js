/**
 * kaaroTaken's structured logger. Local only: it writes to the browser console
 * and to an in-memory ring buffer, and that is all. Nothing is sent anywhere,
 * nothing is stored (no localStorage, no cookies), so a reload starts clean.
 *
 *   quiet by default      one banner line on load
 *   ?debug=1              every event is also printed:
 *                         [kaaroTaken] <namespace> <message> {data}
 *   window.kaaroTaken.debug(true)   switch it on from the console, no reload
 *
 * Events are always kept in the buffer (last MAX), debug or not, so
 * window.kaaroTaken.report() has the full story even if nobody was watching.
 *
 * The logger never uses console.warn / console.error, so a normal run keeps
 * the console free of warnings (the smoke test enforces that).
 */
const MAX = 1000;
const BADGE = 'background:#ff6600;color:#000;font:700 11px ui-monospace,monospace;padding:1px 6px';
const NS = 'color:#ffaa00;font:600 11px ui-monospace,monospace';
const MSG = 'color:inherit;font:11px ui-monospace,monospace';

const buffer = [];
const stats = new Map(); // key -> array of small records (share-card timings, ...)
let debug = false;
try { debug = new URLSearchParams(location.search).get('debug') === '1'; } catch { /* not in a page */ }

const now = () => +(typeof performance !== 'undefined' ? performance.now() : Date.now()).toFixed(1);

/** Record an event: `log('signals', 'webgl.renderer ok', { ms: 12 })`. */
export function log(ns, msg, data) {
  const entry = { t: now(), ns, msg, ...(data === undefined ? {} : { data }) };
  buffer.push(entry);
  if (buffer.length > MAX) buffer.shift();
  if (debug && typeof console !== 'undefined') {
    if (data === undefined) console.log(`%c[kaaroTaken]%c ${ns}%c ${msg}`, BADGE, NS, MSG);
    else console.log(`%c[kaaroTaken]%c ${ns}%c ${msg}`, BADGE, NS, MSG, data);
  }
  return entry;
}

/** Start a timer: `const done = timer('share', 'card'); … done({ rows: 9 })` logs the elapsed ms. */
export function timer(ns, msg) {
  const t0 = now();
  return (data) => {
    const ms = +(now() - t0).toFixed(1);
    log(ns, msg, { ms, ...data });
    return ms;
  };
}

/** Keep a small, bounded record for the diagnostics report (not for the console). */
export function record(key, item, max = 60) {
  if (!stats.has(key)) stats.set(key, []);
  const list = stats.get(key);
  list.push(item);
  if (list.length > max) list.shift();
}

export const records = (key) => [...(stats.get(key) || [])];
export const entries = (last = MAX) => buffer.slice(-last);
export const isDebug = () => debug;
export function setDebug(on) {
  debug = !!on;
  log('log', `debug ${debug ? 'on' : 'off'}`);
  return debug;
}

/** One quiet line so a curious visitor knows the console is worth reading. */
export function banner() {
  if (typeof console === 'undefined') return;
  console.info('%c[kaaroTaken]%c%s', BADGE, MSG,
    ' Diagnostics stay in this tab. Add ?debug=1 for verbose logs, run kaaroTaken.report() for a JSON report, kaaroTaken.copyReport() to copy it.');
}

// Test hook: clear state between unit tests.
export function _reset() { buffer.length = 0; stats.clear(); debug = false; }
