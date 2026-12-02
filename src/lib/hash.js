/**
 * Hashing. Everything is hashed locally; hashes are only ever shown to you.
 *
 * - `quickHash` is cyrb53 (public domain, bryc) — fast, sync, good enough
 *   for comparing renders. Returned as 14 hex chars.
 * - `sha256` uses WebCrypto when the page is in a secure context and falls
 *   back to a double quickHash otherwise (plain-http local previews).
 */

export function quickHash(input, seed = 0) {
  const str = typeof input === 'string' ? input : stableStringify(input);
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(14, '0');
}

export async function sha256(input) {
  const str = typeof input === 'string' ? input : stableStringify(input);
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return (quickHash(str, 1) + quickHash(str, 2) + quickHash(str, 3) + quickHash(str, 4)).slice(0, 64);
}

/** JSON.stringify with sorted keys, so equal objects hash equally. */
export function stableStringify(v) {
  if (v === undefined) return 'undefined';
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? String(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
}

/** Hash raw bytes (e.g. readPixels output) without building a giant string. */
export function hashBytes(arr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < arr.length; i++) { h ^= arr[i]; h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, '0') + quickHash(String(arr.length) + ':' + h).slice(0, 6);
}
