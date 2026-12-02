/**
 * Inline IBM Plex Mono for the card.
 *
 * The card SVG is drawn through an <img>, and an SVG used as an image cannot
 * fetch anything — not even same-origin fonts. So we read the two weights the
 * card uses from this site's own /assets/fonts (same origin, allowed by the
 * CSP), base64 them, and put them in the SVG's <style> as data: URLs. No
 * network beyond our own files; cached in memory after the first call.
 */
const FILES = [
  { weight: 400, url: new URL('../../assets/fonts/ibm-plex-mono-latin-400-normal.woff2', import.meta.url) },
  { weight: 600, url: new URL('../../assets/fonts/ibm-plex-mono-latin-600-normal.woff2', import.meta.url) },
  { weight: 700, url: new URL('../../assets/fonts/ibm-plex-mono-latin-700-normal.woff2', import.meta.url) },
];

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

let cached = null;

/** @returns {Promise<string>} @font-face rules, or '' if the fonts can't be read (the card then falls back to Courier New). */
export function loadCardFonts() {
  cached ||= Promise.all(FILES.map(async ({ weight, url }) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`font ${weight}: ${res.status}`);
    return `@font-face{font-family:'IBM Plex Mono';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${toBase64(await res.arrayBuffer())}) format('woff2')}`;
  })).then((rules) => rules.join('')).catch(() => '');
  return cached;
}
