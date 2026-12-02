/**
 * Link helpers for the single "Pass it on" flow (src/ui/share-card.js).
 *
 * There is one generic link, the same for everyone: this site's own URL with
 * no query string. Nothing the visitor typed (their signature) and nothing
 * about their browser is ever put in it. The QR code is generated locally
 * with the vendored qrcode-generator (MIT), loaded only when first asked for.
 */
import { s } from '../lib/util.js';

export const TITLE = 'taken. — what your browser gave away';
export const TEXT = 'A web page read 40+ things about my browser without asking, then showed me the file. See what yours gives away.';

export function baseUrl() {
  const canonical = document.querySelector('meta[property="og:url"]')?.content;
  // Use the live origin for previews (Netlify, local) and the canonical one otherwise.
  const here = new URL('./', location.href);
  return here.protocol.startsWith('http') && here.hostname !== 'localhost' && here.hostname !== '127.0.0.1' ? here.href : canonical || here.href;
}

let qrcode = null;
export async function qrSvg(text) {
  qrcode ||= (await import('../../vendor/qrcode.mjs')).default;
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const q = 4; // quiet zone
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  const svg = s('svg', { viewBox: `0 0 ${n + q * 2} ${n + q * 2}`, class: 'share__qr-svg', role: 'img', 'aria-label': `QR code for ${text}`, 'shape-rendering': 'crispEdges' });
  svg.append(s('rect', { width: n + q * 2, height: n + q * 2, fill: '#ccccaa' }), s('path', { d, fill: '#000' }));
  return svg;
}
