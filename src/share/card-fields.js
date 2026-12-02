/**
 * What can go on the snapshot, and how it is worded.
 *
 * Pure functions, no DOM, so they run under `node --test`. The snapshot (card-*.js) is built
 * from one assembler (this file) and one renderer (card-svg.js); the on-page
 * checklist, the preview and the exported PNG all read the same rows.
 *
 * A "profile" is a plain object made once, when the file closes:
 *   {
 *     readings: { [signalId]: { value, display } },   // only exposed signals
 *     est:      { bits, oneIn, capped },              // the FULL estimate
 *     hash:     '<64 hex>',                           // combined fingerprint
 *     answered: 41, total: 41,
 *     at:       Date                                  // when the file closed
 *   }
 */

const MAX_VALUE = 40; // characters. The card is monospaced, so this is exact (see card-svg.js layout).

/** One line of plain text: no control characters, collapsed spaces, truncated. */
export function clean(text, max = MAX_VALUE) {
  const t = String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export const SIGNATURE_MAX = 22; // characters; the card is monospaced, 20px bold = 12px per char

/**
 * The optional name printed on the card as a signature. Text only: control,
 * zero-width and bidi-override characters are removed (they can reorder or hide
 * text), angle brackets and quotes are dropped, spaces collapsed, length capped.
 * It goes onto the PNG and nowhere else: never into a URL, never stored.
 */
export function cleanSignature(v) {
  return String(v ?? '')
    .normalize('NFC')
    .replace(/[\t\n\r\u2028\u2029]+/g, ' ') // line breaks become spaces, not joins
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(/[<>"`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SIGNATURE_MAX)
    .trim();
}

/** "Mozilla/5.0 … Chrome/156 …" → "Chrome 156 on Linux". Deliberately coarse. */
export function describeUA(ua) {
  const u = String(ua || '');
  const pick = (re) => (u.match(re) || [])[1];
  let browser = '';
  if (/Edg(e|A|iOS)?\//.test(u)) browser = `Edge ${pick(/Edg(?:e|A|iOS)?\/(\d+)/)}`;
  else if (/OPR\//.test(u)) browser = `Opera ${pick(/OPR\/(\d+)/)}`;
  else if (/(Firefox|FxiOS)\//.test(u)) browser = `Firefox ${pick(/(?:Firefox|FxiOS)\/(\d+)/)}`;
  else if (/(Chrome|CriOS)\//.test(u)) browser = `${/HeadlessChrome/.test(u) ? 'Headless Chrome' : 'Chrome'} ${pick(/(?:Chrome|CriOS)\/(\d+)/)}`;
  else if (/Safari\//.test(u) && /Version\//.test(u)) browser = `Safari ${pick(/Version\/(\d+)/)}`;
  let os = '';
  if (/Windows NT/.test(u)) os = 'Windows';
  else if (/Android/.test(u)) os = 'Android';
  else if (/(iPhone|iPad|iPod)/.test(u)) os = 'iOS';
  else if (/Mac OS X/.test(u)) os = 'macOS';
  else if (/CrOS/.test(u)) os = 'ChromeOS';
  else if (/Linux|X11/.test(u)) os = 'Linux';
  return [browser, os && (browser ? `on ${os}` : os)].filter(Boolean).join(' ') || '';
}

const num = (n) => Number.isFinite(n);
const tzOf = (p) => p.readings['locale.timezone']?.value;

/**
 * Every field the visitor can put on, or keep off, the snapshot. `read(profile)`
 * returns the line's value, or '' when this browser did not expose it (the
 * field is then not offered at all). `hint` is shown next to the toggle.
 */
export const FIELDS = [
  {
    id: 'city', label: 'City',
    hint: 'Read from your time-zone name (e.g. “Asia/Calcutta” → Calcutta). No location was requested.',
    read(p) {
      const tz = tzOf(p)?.tz;
      if (!tz || !tz.includes('/')) return '';
      return clean(tz.split('/').pop().replace(/_/g, ' '));
    },
  },
  {
    id: 'timezone', label: 'Time zone',
    hint: 'Only the UTC offset. The city is its own switch.',
    read(p) {
      const z = tzOf(p);
      if (!z || !num(z.off)) return '';
      const a = Math.abs(z.off);
      return `UTC${z.off < 0 ? '−' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}${z.dst ? ' · daylight saving' : ''}`;
    },
  },
  {
    id: 'language', label: 'Language',
    hint: 'Your browser’s language list, in order.',
    read(p) {
      const l = p.readings['locale.languages']?.value;
      return Array.isArray(l) && l.length ? clean(l.slice(0, 4).join(', ')) : '';
    },
  },
  {
    id: 'gpu', label: 'Graphics card',
    hint: 'The GPU your browser names when asked (WebGL).',
    read(p) {
      const r = p.readings['webgl.renderer']?.value?.renderer;
      if (!r) return '';
      return clean(String(r).replace(/^ANGLE \((.*)\)$/, '$1').split(',').slice(0, 2).join(',').trim());
    },
  },
  {
    id: 'fonts', label: 'Fonts',
    hint: 'How many of the ~66 probed fonts you have. The list itself never goes on the snapshot.',
    read(p) {
      const f = p.readings['fonts.installed'];
      return f?.display ? clean(`${f.display}`.replace(/^(\d+) of (\d+) probed$/, '$1 of $2 probed')) : '';
    },
  },
  {
    id: 'screen', label: 'Screen',
    hint: 'Screen resolution and pixel density.',
    read(p) {
      const s = p.readings['screen.size']?.value;
      if (!s || !num(s.w) || !num(s.h)) return '';
      const dpr = p.readings['screen.density']?.value?.dpr;
      return `${s.w} × ${s.h}${num(dpr) ? ` @ ${dpr}×` : ''}`;
    },
  },
  {
    id: 'viewport', label: 'Viewport',
    hint: 'The size of this browser window right now.',
    read(p) {
      const w = p.readings['screen.window']?.value?.inner;
      return Array.isArray(w) && w.length === 2 ? `${w[0]} × ${w[1]} window` : '';
    },
  },
  {
    id: 'hardware', label: 'Hardware',
    hint: 'CPU threads and the device-memory class your browser reports.',
    read(p) {
      const c = p.readings['hw.cores']?.value;
      const m = p.readings['hw.memory']?.display;
      return [num(c) && `${c} cores`, m && `${m} RAM`].filter(Boolean).join(' · ');
    },
  },
  {
    id: 'browser', label: 'Browser and OS', defaultOn: true,
    hint: 'Browser, major version and operating system, summarised from the User-Agent. Not the full string.',
    read(p) { return clean(describeUA(p.readings['ua.string']?.value)); },
  },
  {
    id: 'connection', label: 'Connection',
    hint: 'The connection class your browser reports (Chromium only).',
    read(p) { return clean(p.readings['net.connection']?.display || ''); },
  },
  {
    id: 'battery', label: 'Battery',
    hint: 'Level and charging state (Chromium only; Safari and Firefox hide it).',
    read(p) { return clean(p.readings['hw.battery']?.display || ''); },
  },
  {
    id: 'fingerprint', label: 'Fingerprint',
    hint: 'The first 16 characters of the combined SHA-256. The same on most visits, so it works as an ID.',
    read(p) { return /^[0-9a-f]{64}$/.test(p.hash || '') ? p.hash.slice(0, 16) : ''; },
  },
];

/**
 * Safe defaults: the snapshot starts with the verdict (always there, it is not a
 * switchable line) plus browser and OS. Everything else is opt-in: the visitor
 * turns a line on to put it in the image.
 */
export const DEFAULT_ON = new Set(FIELDS.filter((f) => f.defaultOn).map((f) => f.id));

/** Fields this browser actually exposed, with their values, in card order. */
export function availableFields(profile) {
  return FIELDS.map((f) => ({ id: f.id, label: f.label, hint: f.hint, defaultOn: !!f.defaultOn, value: f.read(profile) })).filter((f) => f.value);
}

/**
 * Apply the visitor's choices. `enabled` is a Set of field ids to show.
 * Returns the rows to draw plus how many available fields were left off
 * (a number only — never their names or values).
 */
export function selectFields(profile, enabled) {
  const all = availableFields(profile);
  const rows = all.filter((f) => enabled.has(f.id));
  return { rows, withheld: all.length - rows.length, available: all.length };
}

// ── "one in N" ────────────────────────────────────────────────────────────

export const crowdWords = (n) => {
  if (!Number.isFinite(n)) return '—';
  if (n < 1000) return String(Math.max(1, Math.round(n)));
  const steps = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  for (const [v, w] of steps) if (n >= v) return `${(n / v).toFixed(n / v < 10 ? 1 : 0)} ${w}`;
  return String(Math.round(n));
};

/**
 * The headline and the one-line verdict. Hiding fields never changes these:
 * the estimate always covers everything the page read. Recomputing from only
 * the visible rows would make the number's change a measure of what was hidden.
 */
export function verdict(est) {
  if (est.capped) return { headline: 'Nobody else. Probably.', lines: ['Nobody else.', 'Probably.'], line: 'This combination likely picks you out on its own.' };
  const n = crowdWords(est.oneIn);
  const headline = `one in ${n}`;
  const line = est.bits >= 24 ? 'Narrow enough to follow you from site to site.'
    : est.bits >= 18 ? 'Rare enough to be worth tracking.'
      : 'You blend in. Mostly. For now.';
  return { headline, lines: ['one in', n], line };
}
