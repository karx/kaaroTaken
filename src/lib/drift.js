/**
 * Drift code: a compact, versioned, hashes-only description of one visit,
 * so you can paste it into another visit (private window, tomorrow) and see
 * which attributes moved. Pure functions; no DOM, no storage, no network.
 *
 *   KT1.<registry 4>.<overall 12>.<attr>.<attr>. … .<check 4>
 *
 *   registry  digest of the ordered signal ids (so codes from a different
 *             signal list are refused instead of misaligned)
 *   overall   first 12 hex of the combined SHA-256 (stable signals only)
 *   attr      first 6 hex of SHA-256("<id>\n<stableStringify(value)>"), one per
 *             signal in registry order, or "-" when the browser did not expose it
 *   check     quickHash of everything before it; catches typos and truncation
 *
 * No raw value is ever in the code. Caveat, stated in the UI too: a hash of
 * a low-variety value (a time zone) can be guessed by a dictionary, so treat
 * the code like the fingerprint it is.
 */
import { quickHash, sha256, stableStringify } from './hash.js';

export const CODE_VERSION = 'KT1';
const ATTR_HEX = 6;
const OVERALL_HEX = 12;

/** Signals that are excluded from the combined hash because they wander by design. */
export const VOLATILE_WHY = {
  'arrival.referrer': 'depends on how you got here',
  'arrival.history': 'depends on this tab’s history',
  'screen.window': 'follows the window size',
  'hw.battery': 'the level never stands still',
  'net.connection': 'network conditions move',
  'net.latency': 'timing is noisy',
};
/** Stable signals that can still legitimately drift. Marked, not excluded. */
export const SOFT_WHY = {
  'locale.timezone': 'moves if you travel or change clock settings',
  'storage.quota': 'follows free disk space and private-mode limits',
  'media.devices': 'follows what is plugged in',
  'perm.states': 'follows permissions you grant or clear',
};

export const registryDigest = (signals) => quickHash(signals.map((s) => s.id).join('|')).slice(0, 4);

export async function attrHash(id, value) {
  return (await sha256(`${id}\n${stableStringify(value)}`)).slice(0, ATTR_HEX);
}

/** Parsed form of one visit: { overall, attrs: (string|null)[] } in registry order. */
export async function snapshot(signals, readings, combinedHash) {
  const attrs = [];
  for (const s of signals) {
    const r = readings[s.id];
    attrs.push(r === undefined ? null : await attrHash(s.id, r));
  }
  return { overall: String(combinedHash).slice(0, OVERALL_HEX), attrs };
}

export function encode(signals, snap) {
  const body = [CODE_VERSION, registryDigest(signals), snap.overall, ...snap.attrs.map((a) => a ?? '-')].join('.');
  return `${body}.${quickHash(body).slice(0, 4)}`;
}

/** Returns { ok: true, snap } or { ok: false, error } with a sentence fit for the UI. */
export function decode(text, signals) {
  const raw = String(text ?? '').replace(/\s+/g, '').trim();
  const code = raw.replace(/^kt/i, 'KT').replace(/^(KT\d*)(.*)$/s, (_, a, b) => a + b.toLowerCase());
  if (!code) return { ok: false, error: 'Paste a code first.' };
  const parts = code.split('.');
  if (!/^KT\d+$/i.test(parts[0])) return { ok: false, error: 'That does not look like a fingerprint code. They start with “KT1.”' };
  if (parts[0].toUpperCase() !== CODE_VERSION) return { ok: false, error: `This code is version ${parts[0].toUpperCase()}; this page reads ${CODE_VERSION}. It was probably made by a newer or older release.` };
  if (parts.length < 5) return { ok: false, error: 'That code is too short. It was probably cut off when it was copied.' };
  const check = parts.pop();
  if (quickHash(parts.join('.')).slice(0, 4) !== check) return { ok: false, error: 'The code’s checksum does not match. A character was lost or changed in copying.' };
  const [, reg, overall, ...attrs] = parts;
  if (!/^[0-9a-f]{4}$/.test(reg) || !new RegExp(`^[0-9a-f]{${OVERALL_HEX}}$`).test(overall)) return { ok: false, error: 'The code’s header is malformed.' };
  if (reg !== registryDigest(signals)) return { ok: false, error: 'This code was made against a different list of signals, so the two cannot be lined up. Open both visits on the same version of the page.' };
  if (attrs.length !== signals.length || attrs.some((a) => a !== '-' && !new RegExp(`^[0-9a-f]{${ATTR_HEX}}$`).test(a))) return { ok: false, error: 'The code has the wrong number of answers or a malformed one.' };
  return { ok: true, snap: { overall, attrs: attrs.map((a) => (a === '-' ? null : a)) } };
}

/**
 * Compare an earlier visit (`then`) with this one (`now`).
 * state: same | changed | gone (exposed then, not now) | new (not then, exposed now) | none (neither)
 */
export function diff(signals, then, now) {
  const rows = signals.map((s, i) => {
    const a = then.attrs[i], b = now.attrs[i];
    const state = a == null && b == null ? 'none' : a == null ? 'new' : b == null ? 'gone' : a === b ? 'same' : 'changed';
    const volatile = s.stable === false;
    return { id: s.id, label: s.label, group: s.group, state, volatile, why: volatile ? VOLATILE_WHY[s.id] : SOFT_WHY[s.id] };
  });
  const tally = (list) => {
    const live = list.filter((r) => r.state !== 'none');
    return { total: live.length, matched: live.filter((r) => r.state === 'same').length };
  };
  const stable = tally(rows.filter((r) => !r.volatile));
  const volatile = tally(rows.filter((r) => r.volatile));
  const all = tally(rows);
  const overallSame = then.overall === now.overall;
  const ratio = stable.total ? stable.matched / stable.total : 0;
  const outcome = overallSame ? 'same' : ratio >= 0.85 ? 'likely' : 'unlikely';
  return { rows, stable, volatile, all, overallSame, outcome };
}

export function summarise(d) {
  const head = `${d.all.matched} of ${d.all.total} signals matched`;
  if (d.outcome === 'same') return `${head}. Same combined fingerprint: you’d be recognised.`;
  if (d.outcome === 'likely') return `${head}. You’d likely be recognised.`;
  return `${head}. Different enough that a simple match would miss you.`;
}
