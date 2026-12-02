/**
 * Live behaviour. These are the signals that behavioural-biometrics vendors
 * use to tell humans from bots and one human from another. All of it is kept
 * in memory in this tab and thrown away when you close it.
 *
 * Typing: only the *timing* of key presses inside the optional test box is
 * recorded — never which key, never the text.
 */
import { median, stdev } from '../lib/util.js';

const MAX = 240; // rolling window size

export function createTracker() {
  const t0 = performance.now();
  const st = {
    pointer: { samples: [], path: 0, last: null, speeds: [], turns: [], clicks: 0 },
    scroll: { events: 0, gaps: [], last: 0, lastY: scrollY, reversals: 0, dir: 0, distance: 0, firstAt: null },
    keys: { downs: new Map(), dwell: [], flight: [], lastUp: null, count: 0 },
    focus: { blurs: 0, hiddenMs: 0, hiddenSince: document.hidden ? performance.now() : null, focused: document.hasFocus() },
    idle: { lastInput: performance.now(), longest: 0 },
    motion: { enabled: false, mags: [], tilt: null },
  };
  const subs = new Set();

  const input = () => {
    const now = performance.now();
    st.idle.longest = Math.max(st.idle.longest, now - st.idle.lastInput);
    st.idle.lastInput = now;
  };
  const push = (arr, v) => { arr.push(v); if (arr.length > MAX) arr.shift(); };

  // The visitor's own recent path, relative to the window, for the trail drawing.
  // In memory only, capped, and never part of the download.
  const trail = [];
  addEventListener('pointermove', (e) => {
    input();
    const p = st.pointer;
    const tp = { x: e.clientX / (innerWidth || 1), y: e.clientY / (innerHeight || 1) };
    const lt = trail.at(-1);
    if (!lt || Math.hypot(tp.x - lt.x, tp.y - lt.y) > 0.002) { trail.push(tp); if (trail.length > 400) trail.shift(); }
    const now = e.timeStamp || performance.now();
    if (p.last) {
      const dx = e.clientX - p.last.x, dy = e.clientY - p.last.y, dt = now - p.last.t;
      const d = Math.hypot(dx, dy);
      p.path += d;
      if (dt > 0 && dt < 200) push(p.speeds, (d / dt) * 1000);
      if (d > 0.5) {
        const ang = Math.atan2(dy, dx);
        if (p.last.ang != null) {
          let da = Math.abs(ang - p.last.ang);
          if (da > Math.PI) da = 2 * Math.PI - da;
          push(p.turns, da);
        }
        p.last = { x: e.clientX, y: e.clientY, t: now, ang };
        return;
      }
    }
    p.last = { x: e.clientX, y: e.clientY, t: now, ang: p.last?.ang ?? null };
  }, { passive: true });

  addEventListener('pointerdown', () => { input(); st.pointer.clicks++; }, { passive: true });

  addEventListener('scroll', () => {
    input();
    const s = st.scroll;
    const now = performance.now();
    if (s.firstAt == null) s.firstAt = now - t0;
    if (s.last && now - s.last > 80) push(s.gaps, now - s.last);
    s.last = now;
    s.events++;
    const dy = scrollY - s.lastY;
    s.distance += Math.abs(dy);
    const dir = Math.sign(dy);
    if (dir && s.dir && dir !== s.dir) s.reversals++;
    if (dir) s.dir = dir;
    s.lastY = scrollY;
  }, { passive: true });

  addEventListener('keydown', input, { passive: true });
  addEventListener('blur', () => { st.focus.blurs++; st.focus.focused = false; });
  addEventListener('focus', () => { st.focus.focused = true; });
  document.addEventListener('visibilitychange', () => {
    const f = st.focus;
    if (document.hidden) f.hiddenSince = performance.now();
    else if (f.hiddenSince != null) { f.hiddenMs += performance.now() - f.hiddenSince; f.hiddenSince = null; }
  });

  /** Attach cadence capture to the typing test box. Reads timing only. */
  function watchTyping(el) {
    el.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = st.keys;
      const now = e.timeStamp;
      if (k.lastUp != null && now - k.lastUp < 2000) push(k.flight, now - k.lastUp);
      k.downs.set(e.code || e.keyCode, now); // physical key id is used only to pair down/up, then dropped
    });
    el.addEventListener('keyup', (e) => {
      const k = st.keys;
      const id = e.code || e.keyCode;
      const d = k.downs.get(id);
      if (d != null) { push(k.dwell, e.timeStamp - d); k.downs.delete(id); k.count++; }
      k.lastUp = e.timeStamp;
    });
  }

  /** Opt-in device motion. Returns a status string. */
  async function enableMotion() {
    if (!('DeviceMotionEvent' in window)) return 'unsupported';
    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission();
        if (r !== 'granted') return 'denied';
      }
    } catch { return 'denied'; }
    let seen = false;
    addEventListener('devicemotion', (e) => {
      const a = e.accelerationIncludingGravity || e.acceleration;
      if (!a || a.x == null) return;
      seen = true;
      push(st.motion.mags, Math.hypot(a.x, a.y, a.z));
    });
    addEventListener('deviceorientation', (e) => {
      if (e.beta == null) return;
      st.motion.tilt = { beta: Math.round(e.beta), gamma: Math.round(e.gamma) };
    });
    st.motion.enabled = true;
    await new Promise((r) => setTimeout(r, 1200));
    return seen ? 'on' : 'no-sensor';
  }

  function snapshot() {
    const now = performance.now();
    const p = st.pointer, s = st.scroll, k = st.keys, f = st.focus, m = st.motion;
    const speedAvg = p.speeds.length ? p.speeds.reduce((a, b) => a + b, 0) / p.speeds.length : 0;
    const jitter = p.turns.length ? median(p.turns) / Math.PI : 0;
    return {
      onPageMs: now - t0,
      pointer: {
        speedNow: p.speeds.at(-1) || 0, speedAvg, jitter, path: p.path, clicks: p.clicks,
        speeds: p.speeds.slice(-60),
      },
      scroll: {
        events: s.events, distance: s.distance, reversals: s.reversals, firstAt: s.firstAt,
        rhythm: s.gaps.length ? median(s.gaps) : null, gaps: s.gaps.slice(-40),
      },
      typing: {
        keys: k.count, dwell: k.dwell.length ? median(k.dwell) : null, flight: k.flight.length ? median(k.flight) : null,
        flightSd: stdev(k.flight), flights: k.flight.slice(-40),
      },
      focus: { blurs: f.blurs, hiddenMs: f.hiddenMs + (f.hiddenSince != null ? now - f.hiddenSince : 0), focused: document.hasFocus() },
      idle: { now: now - st.idle.lastInput, longest: Math.max(st.idle.longest, now - st.idle.lastInput) },
      motion: m.enabled ? { tremor: stdev(m.mags), samples: m.mags.length, tilt: m.tilt, mags: m.mags.slice(-60) } : null,
    };
  }

  let timer = null;
  function subscribe(fn) {
    subs.add(fn);
    if (!timer) timer = setInterval(() => { const snap = snapshot(); subs.forEach((f) => f(snap)); }, 250);
    return () => subs.delete(fn);
  }

  return { snapshot, subscribe, watchTyping, enableMotion, trail: () => trail };
}
