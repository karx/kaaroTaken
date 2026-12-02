/**
 * 09 · Settings and tells: plugins, privacy flags, automation, engine
 * quirks, timer precision and content blockers.
 */
import { quickHash } from '../lib/hash.js';
import { attempt, nextFrame } from '../lib/util.js';

function mathQuirks() {
  const M = Math;
  return [
    M.acos(0.123124234234234242), M.acosh(1e308), M.asin(0.123124234234234242), M.asinh(1),
    M.atanh(0.5), M.atan(2), M.sin(-1e300), M.cos(10.000000000123), M.tan(-1e300), M.sinh(1), M.cosh(1),
    M.tanh(1), M.exp(1), M.expm1(1), M.log1p(10), M.pow(M.PI, -100), M.cbrt(100), M.hypot(1, 2, 3, 4),
  ];
}

function engineGuess() {
  const evalLen = attempt(() => eval.toString().length, 0); // eslint-disable-line no-eval
  let err = '';
  try { null.x; } catch (e) { err = e.message; }
  if (evalLen === 33) return { engine: 'V8 (Chromium)', evalLen, err };
  if (evalLen === 37) return { engine: typeof InstallTrigger !== 'undefined' || /Firefox/.test(navigator.userAgent) ? 'SpiderMonkey (Firefox)' : 'JavaScriptCore (Safari)', evalLen, err };
  if (evalLen === 39) return { engine: 'Older engine', evalLen, err };
  return { engine: 'unknown', evalLen, err };
}

function timerResolution() {
  const deltas = [];
  let last = performance.now();
  for (let i = 0; i < 20000 && deltas.length < 40; i++) {
    const t = performance.now();
    if (t !== last) { deltas.push(t - last); last = t; }
  }
  return deltas.length ? Math.min(...deltas) : NaN;
}

async function adBlocked() {
  const bait = document.createElement('div');
  bait.className = 'adsbox ad-banner pub_300x250 text-ad textAd ad-placement sponsored-ad';
  bait.setAttribute('aria-hidden', 'true');
  bait.textContent = '\u00a0';
  bait.classList.add('k-bait');
  document.body.append(bait);
  await nextFrame(); await nextFrame();
  const cs = getComputedStyle(bait);
  const blocked = !bait.isConnected || bait.offsetHeight === 0 || cs.display === 'none' || cs.visibility === 'hidden';
  bait.remove();
  return blocked;
}

function automation() {
  const tells = [];
  if (navigator.webdriver) tells.push('navigator.webdriver is true');
  if (/HeadlessChrome/.test(navigator.userAgent)) tells.push('“HeadlessChrome” in the User-Agent');
  if (navigator.languages && navigator.languages.length === 0) tells.push('empty language list');
  if (outerWidth === 0 && outerHeight === 0) tells.push('zero-size outer window');
  if (Object.keys(window).some((k) => /^cdc_|^\$cdc_|__playwright|__pw|callPhantom|_phantom|__nightmare|domAutomation/.test(k))) tells.push('automation globals on window');
  if (/Chrome/.test(navigator.userAgent) && !window.chrome) tells.push('Chrome UA without window.chrome');
  return tells;
}

export default [
  {
    id: 'tells.plugins',
    label: 'Plugins and MIME types',
    group: 'tells',
    weight: (r) => (r.value?.plugins?.length ? 1.5 : 2),
    enables: ['tracking', 'inference'],
    explain: 'Plugins used to be the strongest fingerprint of all. Browsers now report a fixed PDF list — so an empty list, or a different one, is what stands out.',
    how: 'navigator.plugins, navigator.mimeTypes, navigator.pdfViewerEnabled',
    async collect() {
      const plugins = Array.from(navigator.plugins || []).map((p) => p.name);
      const mimes = Array.from(navigator.mimeTypes || []).map((m) => m.type);
      return { value: { plugins, mimes, pdf: navigator.pdfViewerEnabled ?? null }, display: `${plugins.length} plugins · ${mimes.length} MIME types`, note: `${plugins.slice(0, 3).join(', ') || 'None listed'}. Built-in PDF viewer: ${navigator.pdfViewerEnabled === undefined ? 'not reported' : navigator.pdfViewerEnabled ? 'yes' : 'no'}.` };
    },
  },
  {
    id: 'tells.privacy',
    label: 'Do Not Track and Global Privacy Control',
    group: 'tells',
    weight: 1,
    enables: ['tracking', 'profiling'],
    explain: 'Two signals asking sites not to track you. DNT was ignored for a decade and is now just another bit. GPC has legal teeth in some US states and the EU.',
    how: 'navigator.doNotTrack, navigator.globalPrivacyControl',
    async collect() {
      const dnt = navigator.doNotTrack ?? window.doNotTrack ?? navigator.msDoNotTrack ?? null;
      const gpc = navigator.globalPrivacyControl;
      return {
        value: { dnt, gpc: gpc ?? null },
        display: `DNT ${dnt === '1' ? 'on' : dnt === null ? 'unset' : 'off'} · GPC ${gpc === undefined ? 'not supported' : gpc ? 'on' : 'off'}`,
        note: dnt === '1' ? 'You asked not to be tracked. Few people do, so the request itself makes you rarer. This site honours it by storing nothing at all.' : 'Neither flag is asking sites to back off.',
      };
    },
  },
  {
    id: 'tells.automation',
    label: 'Automation tells',
    group: 'tells',
    weight: 0.5,
    enables: ['profiling'],
    explain: 'Bot-detection checks: is a script or test harness driving this browser? Anti-fraud systems score you on these before you click anything.',
    how: 'navigator.webdriver, the User-Agent and window globals',
    async collect() {
      const tells = automation();
      return { value: tells, display: tells.length ? `${tells.length} tell${tells.length > 1 ? 's' : ''} found` : 'Looks human-driven', note: tells.length ? tells.join('; ') + '.' : 'No webdriver flag, no headless markers, no automation globals.' };
    },
  },
  {
    id: 'tells.math',
    label: 'Math and engine quirks',
    group: 'tells',
    weight: 1.5,
    enables: ['tracking', 'inference'],
    explain: 'Trig functions round differently per JS engine and CPU. With the length of eval.toString(), that names your engine even if the User-Agent lies.',
    how: 'Math.* on 18 edge-case inputs, and eval.toString().length',
    async collect() {
      const q = mathQuirks();
      const e = engineGuess();
      return { value: { math: quickHash(q), engine: e.engine, evalLen: e.evalLen }, display: `${e.engine} · ${quickHash(q)}`, note: `Math.tan(−1e300) = ${Math.tan(-1e300)}. Error text: “${e.err}”.`, raw: { math: q, ...e } };
    },
  },
  {
    id: 'tells.timer',
    label: 'Timer resolution',
    group: 'tells',
    weight: 1,
    enables: ['inference', 'tracking'],
    explain: 'How finely performance.now() ticks. Browsers coarsen it against timing attacks; the step size reveals the browser and its isolation settings.',
    how: 'A tight loop reading performance.now() until it ticks',
    async collect() {
      const r = timerResolution();
      if (!Number.isFinite(r)) return undefined;
      return { value: +r.toFixed(4), display: `${r < 0.01 ? (r * 1000).toFixed(1) + ' µs' : r.toFixed(3) + ' ms'} steps`, note: `crossOriginIsolated: ${self.crossOriginIsolated ? 'yes' : 'no'}. Finer timers make side-channel attacks easier.` };
    },
  },
  {
    id: 'tells.adblock',
    label: 'Content blocker',
    group: 'tells',
    weight: 1,
    enables: ['tracking', 'profiling'],
    explain: 'A bait element named like an ad is placed on the page. If something hides it, you run a blocker — and which rules fire can name the blocker.',
    how: 'A bait element with ad-like class names, then getComputedStyle',
    async collect() {
      const blocked = await adBlocked();
      return { value: blocked, display: blocked ? 'Blocker detected' : 'No blocker detected', note: blocked ? 'Your blocker hid our bait. Good tool — and now one more bit about you.' : 'A typical ad-shaped element survived. Nothing filtered this page.' };
    },
  },
];
