/**
 * kaaroTaken — entry point.
 *
 * 1. Build the empty, redacted dossier from the signal registry.
 * 2. Kick off every signal's collect(); as each settles, queue it.
 * 3. Drain the queue at a steady pace so the file visibly assembles,
 *    updating the running bits / one-in-N estimate.
 * 4. When everything has settled, hash the stable answers and close the file.
 *
 * Nothing here sends data anywhere. See README › Privacy.
 */
import { SIGNALS, GROUPS } from './signals/index.js';
import { bitsFor, estimate } from './lib/entropy.js';
import { sha256, stableStringify } from './lib/hash.js';
import { withTimeout, reducedMotion } from './lib/util.js';
import { createTracker } from './behaviour/tracker.js';
import { buildExhibits } from './ui/cards.js';
import { createMeter } from './ui/meter.js';
import { initHero, setQuestions, setFact, setFileNo } from './ui/hero.js';
import { initLive } from './ui/live.js';
import { renderVerdict } from './ui/verdict.js';
import { renderComputed, enableDownload } from './ui/transparency.js';
import { initShare } from './ui/share.js';

const PER_SIGNAL_TIMEOUT = 4000;
const PACE_MS = reducedMotion() ? 0 : 70;

const tracker = createTracker();
const hero = initHero(0);
const meter = createMeter(GROUPS);
const dossier = buildExhibits(document.getElementById('exhibits'), document.getElementById('exhibit-index'), GROUPS, SIGNALS);
meter.setTotal(SIGNALS.length);
renderComputed(SIGNALS, GROUPS);
initLive(tracker);
initShare();

setInterval(() => { hero.tick(); meter.tick(performance.now()); }, 100);

const entries = []; // { signal, reading, bits }
const queue = [];
let draining = false;
let settled = 0;
let finalHash = '';
let finalEst = null;

function announce(msg) { document.getElementById('announcer').textContent = msg; }

function facts(signal, reading) {
  if (!reading) return;
  if (signal.id === 'webgl.renderer') {
    const r = String(reading.value.renderer || '').replace(/^ANGLE \((.*)\)$/, '$1').split(',').slice(0, 2).join(',').trim();
    setFact('gpu', r || 'a GPU that declined to name itself');
  }
  if (signal.id === 'locale.timezone') {
    const d = new Date();
    const off = -d.getTimezoneOffset();
    const utc = `UTC${off < 0 ? '−' : '+'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`;
    setFact('clock', d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), `${reading.value.tz.replace(/_/g, ' ')} · ${utc}`);
  }
  if (signal.id === 'screen.size') setFact('screen', `${reading.value.w} × ${reading.value.h} at ${devicePixelRatio}×`);
}

function apply({ signal, reading }) {
  const bits = bitsFor(signal, reading);
  entries.push({ signal, reading, bits });
  dossier.fill(signal.id, reading, bits);
  facts(signal, reading);
  const est = estimate(entries);
  dossier.setExhibitBits(est.groups);
  meter.update({ count: entries.length, ...est });
  setQuestions(entries.filter((e) => e.reading).length);
}

async function drain() {
  if (draining) return;
  draining = true;
  while (queue.length) {
    apply(queue.shift());
    if (PACE_MS) await new Promise((r) => setTimeout(r, PACE_MS));
  }
  draining = false;
  if (settled === SIGNALS.length && entries.length === SIGNALS.length) close();
}

async function collectAll() {
  for (const signal of SIGNALS) {
    let p;
    try { p = Promise.resolve(signal.collect()); } catch { p = Promise.resolve(undefined); }
    withTimeout(p, PER_SIGNAL_TIMEOUT, undefined).then((reading) => {
      settled++;
      queue.push({ signal, reading: reading && reading.value !== undefined ? reading : undefined });
      drain();
    });
    // Yield so the page paints between expensive synchronous probes.
    await new Promise((r) => setTimeout(r, 0));
  }
}

let closed = false;
async function close() {
  if (closed) return;
  closed = true;
  const stable = {};
  for (const e of entries) if (e.reading && e.signal.stable !== false) stable[e.signal.id] = e.reading.value;
  finalHash = await sha256(stableStringify(stable));
  finalEst = estimate(entries);
  setFileNo(finalHash);
  renderVerdict({ hash: finalHash, est: finalEst, entries, groups: GROUPS });
  enableDownload(buildReport);
  announce(`File complete: ${entries.filter((e) => e.reading).length} answers, about ${finalEst.bits.toFixed(1)} bits of identifying information.`);
}

function buildReport() {
  return {
    generator: 'kaaroTaken v1 — https://github.com/karx/kaaroTaken',
    generatedAt: new Date().toISOString(),
    notice: 'Built in your browser from values this page computed. Nothing was sent to a server.',
    fingerprint: finalHash,
    estimate: { bits: +finalEst.bits.toFixed(2), oneIn: Math.round(finalEst.oneIn), capped: finalEst.capped, byExhibit: finalEst.groups, method: 'Prior bits per signal from published studies; strongest + 25% of the rest per exhibit; sum × 0.5; capped at log2(5.5e9). See README.' },
    signals: entries.map(({ signal, reading, bits }) => ({
      id: signal.id, label: signal.label, group: signal.group, bits: +bits.toFixed(2), exposed: !!reading,
      display: reading?.display ?? null, value: reading?.value ?? null, raw: reading?.raw ?? null, enables: signal.enables || [],
    })),
    behaviour: tracker.snapshot(),
  };
}

collectAll();
