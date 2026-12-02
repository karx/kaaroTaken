/**
 * kaaroTaken — entry point.
 *
 * 1. Build the empty, redacted dossier from the signal registry.
 * 2. Kick off every signal's collect(); as each settles, queue it.
 * 3. Drain exhibit by exhibit, at a steady pace, so the file visibly assembles chapter by chapter,
 *    updating the running bits / one-in-N estimate.
 * 4. When everything has settled, hash the stable answers and close the file.
 *
 * Nothing here sends data anywhere. See README › Privacy.
 */
import { SIGNALS, GROUPS } from './signals/index.js';
import { bitsFor, estimate } from './lib/entropy.js';
import { sha256, stableStringify } from './lib/hash.js';
import { withTimeout, reducedMotion, bigWords } from './lib/util.js';
import { createTracker } from './behaviour/tracker.js';
import { buildExhibits } from './ui/cards.js';
import { createMeter } from './ui/meter.js';
import { initHero, setQuestions, setFact, setFileNo } from './ui/hero.js';
import { initLive } from './ui/live.js';
import { renderVerdict } from './ui/verdict.js';
import { renderComputed, enableDownload, initPrint } from './ui/transparency.js';
import { initShare, baseUrl } from './ui/share.js';
import { initShareCard } from './ui/share-card.js';
import { createRail } from './ui/rail.js';
import { initMessaging } from './ui/messaging.js';
import { initDrift } from './ui/drift.js';

const PER_SIGNAL_TIMEOUT = 4000;
const PACE_MS = reducedMotion() ? 0 : 70;
// A short beat at the start of each exhibit, so the file opens chapter by chapter.
const BEAT_MS = reducedMotion() ? 0 : 320;

const tracker = createTracker();
const hero = initHero(0);
const meter = createMeter(GROUPS);
const dossier = buildExhibits(document.getElementById('exhibits'), document.getElementById('exhibit-index'), GROUPS, SIGNALS);
meter.setTotal(SIGNALS.length);
renderComputed(SIGNALS, GROUPS);
initLive(tracker);
initShare();
const shareCard = initShareCard({ site: new URL(baseUrl()).host + new URL(baseUrl()).pathname.replace(/\/$/, '') });
initPrint();
const rail = createRail(GROUPS, document.getElementById('file'));
const messaging = initMessaging();
const drift = initDrift(SIGNALS, GROUPS);

setInterval(() => { hero.tick(); meter.tick(performance.now()); }, 100);

const entries = []; // { signal, reading, bits }
// Readings are filed exhibit by exhibit, in reading order, even though they
// arrive in whatever order the browser answers.
const ORDER = GROUPS.filter((g) => SIGNALS.some((s) => s.group === g.id));
const ready = new Map(ORDER.map((g) => [g.id, []]));
const left = new Map(ORDER.map((g) => [g.id, SIGNALS.filter((s) => s.group === g.id).length]));
const opened = new Set();
let current = 0;
let draining = false;
let finalHash = '';
let finalEst = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ticker = document.getElementById('reading');
const tickerT = document.getElementById('reading-t');

function beat(g, phase) {
  ticker.style.setProperty('--hue', g.hue);
  ticker.dataset.phase = phase;
  tickerT.textContent = phase === 'opening' ? `Exhibit ${g.no}: opening — ${g.title}` : `Exhibit ${g.no}: filed`;
  dossier.setExhibitState(g.id, phase);
  rail.set(g.id, phase === 'opening' ? 'opening' : 'done');
}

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
  while (current < ORDER.length) {
    const g = ORDER[current];
    if (!opened.has(g.id)) {
      opened.add(g.id);
      beat(g, 'opening');
      if (BEAT_MS) await sleep(BEAT_MS);
    }
    const q = ready.get(g.id);
    if (q.length) {
      apply(q.shift());
      left.set(g.id, left.get(g.id) - 1);
      if (PACE_MS) await sleep(PACE_MS);
      continue;
    }
    if (left.get(g.id) > 0) break; // still waiting on this exhibit's slowest answer
    beat(g, 'done');
    current++;
  }
  draining = false;
  if (current === ORDER.length) close();
}

async function collectAll() {
  for (const signal of SIGNALS) {
    let p;
    try { p = Promise.resolve(signal.collect()); } catch { p = Promise.resolve(undefined); }
    withTimeout(p, PER_SIGNAL_TIMEOUT, undefined).then((reading) => {
      ready.get(signal.group).push({ signal, reading: reading && reading.value !== undefined ? reading : undefined });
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
  ticker.dataset.phase = 'closed';
  ticker.style.removeProperty('--hue');
  tickerT.textContent = `File closed: ${entries.filter((e) => e.reading).length} answers in ${(performance.now() / 1000).toFixed(1)} s`;
  renderVerdict({ hash: finalHash, est: finalEst, entries, groups: GROUPS, onReveal: messaging.revealCrowd });
  messaging.fileClosed();
  dossier.enableReprobe();
  drift.ready(buildProfile());
  enableDownload(buildReport);
  shareCard.ready(buildProfile());
  announce(`File complete: ${entries.filter((e) => e.reading).length} answers, about ${finalEst.bits.toFixed(1)} bits of identifying information. ${finalEst.capped ? 'Your browser likely looks like nobody else.' : `Your browser looks like one in ${finalEst.oneIn < 1000 ? Math.round(finalEst.oneIn) : bigWords(finalEst.oneIn)}.`}`);
}

/** What the share card may draw from: exposed readings only, plus the full estimate. */
function buildProfile() {
  const readings = {};
  for (const e of entries) if (e.reading) readings[e.signal.id] = { value: e.reading.value, display: e.reading.display };
  return { readings, est: finalEst, hash: finalHash, answered: entries.filter((e) => e.reading).length, total: SIGNALS.length, at: new Date() };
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
