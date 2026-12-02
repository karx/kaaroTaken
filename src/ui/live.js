/**
 * Exhibit 11 — the live behaviour panel. Renders the tracker snapshot four
 * times a second into readouts and small SVG sparklines.
 */
import { h, s } from '../lib/util.js';

const READOUTS = [
  { id: 'time', label: 'Time on page', fmt: (x) => fmtDur(x.onPageMs), note: () => 'Dwell time is the first thing analytics records.' },
  { id: 'idle', label: 'Idle right now', fmt: (x) => fmtDur(x.idle.now), note: (x) => `Longest pause: ${fmtDur(x.idle.longest)}. Pauses mark reading — or hesitation.` },
  { id: 'speed', label: 'Cursor speed', fmt: (x) => `${Math.round(x.pointer.speedNow)} px/s`, note: (x) => `Average ${Math.round(x.pointer.speedAvg)} px/s over ${Math.round(x.pointer.path).toLocaleString()} px travelled, ${x.pointer.clicks} clicks/taps.`, spark: (x) => x.pointer.speeds },
  { id: 'jitter', label: 'Cursor jitter', fmt: (x) => `${(x.pointer.jitter * 100).toFixed(1)}%`, note: () => 'How often your path changes direction. Bots move in straight lines; tremor and trackpads leave signatures.' },
  { id: 'scroll', label: 'Scroll rhythm', fmt: (x) => (x.scroll.rhythm ? `${Math.round(x.scroll.rhythm)} ms` : '—'), note: (x) => `${x.scroll.events} scroll events, ${x.scroll.reversals} reversals${x.scroll.firstAt != null ? `, first scroll after ${(x.scroll.firstAt / 1000).toFixed(1)} s` : ''}. Rereading shows up as reversals.`, spark: (x) => x.scroll.gaps },
  { id: 'focus', label: 'Attention', fmt: (x) => (x.focus.focused ? 'On this tab' : 'Looking away'), note: (x) => `You left ${x.focus.blurs} time${x.focus.blurs === 1 ? '' : 's'}; hidden for ${fmtDur(x.focus.hiddenMs)}. Pages know when you switch away.` },
  { id: 'typing', label: 'Typing cadence', fmt: (x) => (x.typing.flight ? `${Math.round(x.typing.flight)} ms between keys` : 'Type in the box below'), note: (x) => (x.typing.keys ? `${x.typing.keys} keys. Median hold ${Math.round(x.typing.dwell)} ms, rhythm spread ±${Math.round(x.typing.flightSd)} ms. Keystroke dynamics can re-identify a typist.` : 'Hold and gap times between keys are a biometric. We time them; we never read the text.'), spark: (x) => x.typing.flights },
  { id: 'motion', label: 'Hand tremor', fmt: (x) => (x.motion ? `${x.motion.tremor.toFixed(3)} m/s²` : 'Off'), note: (x) => (x.motion ? `${x.motion.samples} samples${x.motion.tilt ? `, held at ${x.motion.tilt.beta}° × ${x.motion.tilt.gamma}°` : ''}. Grip angle and tremor are personal.` : 'Only after you press the button below.'), spark: (x) => x.motion?.mags },
];

function fmtDur(ms) {
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${String(Math.floor(s % 60)).padStart(2, '0')} s`;
}

function spark(svg, data) {
  svg.replaceChildren();
  if (!data || data.length < 2) return;
  const max = Math.max(...data) || 1;
  const w = 120, hgt = 28;
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * w).toFixed(1)},${(hgt - (v / max) * (hgt - 2) - 1).toFixed(1)}`).join(' ');
  svg.append(s('polyline', { points: pts, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.25', 'vector-effect': 'non-scaling-stroke' }));
}

export function initLive(tracker) {
  const grid = document.getElementById('live-grid');
  const els = new Map();
  for (const r of READOUTS) {
    const v = h('p', { class: 'live__v k-mono' }, '—');
    const n = h('p', { class: 'live__note' });
    const sp = r.spark ? s('svg', { class: 'live__spark', viewBox: '0 0 120 28', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' }) : null;
    grid.append(h('div', { class: 'live', dataset: { id: r.id } }, h('p', { class: 'live__k k-eyebrow' }, h('span', { class: 'live__dot', 'aria-hidden': 'true' }), r.label), v, sp, n));
    els.set(r.id, { v, n, sp, r });
  }
  tracker.watchTyping(document.getElementById('typing-box'));

  let visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(grid);
  }
  tracker.subscribe((x) => {
    if (!visible) return;
    for (const { v, n, sp, r } of els.values()) {
      v.textContent = r.fmt(x);
      n.textContent = r.note(x);
      if (sp) spark(sp, r.spark(x));
    }
  });

  const btn = document.getElementById('motion-btn');
  const status = document.getElementById('motion-status');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    status.textContent = 'Asking your browser…';
    const r = await tracker.enableMotion();
    const msg = { on: 'Motion sensors on. Hold your phone naturally and watch the tremor readout.', denied: 'You said no. Good instinct.', unsupported: 'This device has no motion API.', 'no-sensor': 'The API exists but no readings arrived. Probably a desktop.' }[r];
    status.textContent = msg;
    btn.setAttribute('aria-pressed', r === 'on' ? 'true' : 'false');
    if (r !== 'on') btn.disabled = false;
  });
}
