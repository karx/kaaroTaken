/**
 * The share card as an SVG string. Pure: data in, markup out, no DOM.
 *
 * 1200 × 630 (the kaaroSessions RFC-share-cards size, also the OG size).
 * Colours are the kaaro Register A tokens, mirrored from styles/tokens.css
 * (tests/card.test.mjs fails if they drift). Colour is grammar: yellow =
 * what you gave away, amber = labels, red = exposure, dim = chrome.
 *
 * Presentation attributes (not style="") and one <style> block for the
 * @font-face: the SVG is rasterised as an <img> where nothing external loads,
 * so the font must arrive inline (see fonts.js).
 *
 * Every string that came from the browser goes through esc().
 */
import { verdict, cleanSignature } from './card-fields.js';

export const CARD_W = 1200;
export const CARD_H = 630;

export const TOKENS = {
  bg: '#000000', panel: '#080800', card: '#101008', border: '#1e1e00', borderStrong: '#3a3a14',
  accent: '#ff6600', label: '#ffaa00', data: '#e8e000', select: '#00cccc', geo: '#00ff88',
  dimText: '#7d8a76', body: '#ccccaa', err: '#ff5555',
};

const FONT = "'IBM Plex Mono', 'Courier New', ui-monospace, monospace";
const PAD = 56;
const HEADER_H = 72;
const FOOTER_H = 64;
const DIVIDER_X = 580;
const COL_X = DIVIDER_X + 40;
const VALUE_X = COL_X + 140;
const ROW_Y0 = 166;
const ROW_STEP = 30;

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Greedy word wrap for a monospaced line length. */
export function wrap(text, max) {
  const out = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && (line + ' ' + word).length > max) { out.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out;
}

const t = (x, y, size, fill, text, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(text)}</text>`;

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * @param {object} o
 * @param {{id,label,value}[]} o.rows       fields to show (already filtered)
 * @param {number} o.withheld               how many available fields were left off
 * @param {{bits,oneIn,capped}} o.est       the full estimate (never recomputed from `rows`)
 * @param {number} o.answered, o.total      signals read / registered
 * @param {Date}   o.at                     when the file closed
 * @param {string} [o.signature]           optional name, printed as a signature (cleaned again here)
 * @param {string} [o.site]                 host/path shown in the footer
 * @param {string} [o.fontCss]              @font-face rules with data: URLs
 */
export function buildCardSvg({ rows, withheld = 0, est, answered, total, at = new Date(), signature = '', site = '', fontCss = '' }) {
  const c = TOKENS;
  const v = verdict(est);
  const body = [];

  // Header
  body.push(`<rect width="${CARD_W}" height="${HEADER_H}" fill="${c.panel}"/>`);
  body.push(`<line x1="0" y1="${HEADER_H - 0.5}" x2="${CARD_W}" y2="${HEADER_H - 0.5}" stroke="${c.border}"/>`);
  body.push(`<text x="${PAD}" y="46" font-size="24" font-weight="700"><tspan fill="${c.dimText}">kaaro/</tspan><tspan fill="${c.accent}">taken</tspan></text>`);
  body.push(t(CARD_W - PAD, 44, 12, c.label, `CASE FILE · FILED ${ymd(at)}`, `font-weight="600" letter-spacing="1.6" text-anchor="end"`));

  // Left: the verdict
  body.push(t(PAD, 128, 12, c.label, 'THIS BROWSER LOOKS LIKE', 'font-weight="600" letter-spacing="1.6"'));
  if (est.capped) {
    body.push(t(PAD, 198, 60, c.data, v.lines[0], 'font-weight="700"'));
    body.push(t(PAD, 266, 60, c.data, v.lines[1], 'font-weight="700"'));
  } else {
    body.push(t(PAD, 176, 28, c.dimText, v.lines[0], 'font-weight="400"'));
    // 60px mono is 36px/char; the longest figure ("999 million") is 11 chars = 396px.
    body.push(t(PAD, 244, 60, c.data, v.lines[1], 'font-weight="700"'));
  }
  const lineTop = 308;
  wrap(v.line, 38).forEach((ln, i) => body.push(t(PAD, lineTop + i * 28, 20, c.body, ln)));
  const afterLine = lineTop + wrap(v.line, 38).length * 28;
  body.push(t(PAD, afterLine + 14, 14, c.body, `≈ ${est.bits.toFixed(1)} bits of identifying information`, 'font-weight="600"'));
  body.push(t(PAD, afterLine + 36, 13, c.dimText, `${answered} of ${total} signals read · a prior-based estimate`));
  const scope = withheld > 0
    ? `The estimate covers everything this page read, including the ${withheld} detail${withheld === 1 ? '' : 's'} withheld from this snapshot.`
    : 'The estimate covers everything this page read.';
  wrap(scope, 52).forEach((ln, i) => body.push(t(PAD, afterLine + 66 + i * 18, 12, c.dimText, ln)));

  // Stamp
  body.push(`<g transform="rotate(-4 ${PAD + 90} 500)">
    <rect x="${PAD}" y="478" width="188" height="44" fill="none" stroke="${c.err}" stroke-width="2"/>
    ${t(PAD + 94, 507, 18, c.err, 'FILE CLOSED', 'font-weight="700" letter-spacing="3" text-anchor="middle"')}
  </g>`);

  // Signature (optional, typed by the visitor; cleaned and capped, escaped by t())
  const sig = cleanSignature(signature);
  if (sig) {
    const sx = PAD + 236;
    body.push(t(sx, 492, 10, c.dimText, 'SIGNED', 'font-weight="600" letter-spacing="1.6"'));
    body.push(t(sx, 518, 20, c.body, sig, 'font-weight="700"'));
    body.push(`<line x1="${sx}" y1="527" x2="${sx + Math.max(60, sig.length * 12)}" y2="527" stroke="${c.label}" stroke-width="1"/>`);
  }

  // Divider
  body.push(`<line x1="${DIVIDER_X}" y1="${HEADER_H + 24}" x2="${DIVIDER_X}" y2="${CARD_H - FOOTER_H - 24}" stroke="${c.borderStrong}" stroke-dasharray="4 4"/>`);

  // Right: the fields
  body.push(t(COL_X, 128, 12, c.label, 'WHAT THIS PAGE LEARNED', 'font-weight="600" letter-spacing="1.6"'));
  rows.forEach((r, i) => {
    const y = ROW_Y0 + i * ROW_STEP;
    body.push(t(COL_X, y, 11, c.dimText, r.label.toUpperCase(), 'font-weight="600" letter-spacing="1.3"'));
    body.push(t(VALUE_X, y, 15, c.data, r.value, 'font-weight="600"'));
    body.push(`<line x1="${COL_X}" y1="${y + 11}" x2="${CARD_W - PAD}" y2="${y + 11}" stroke="${c.border}"/>`);
  });
  if (withheld > 0 || rows.length === 0) {
    const y = ROW_Y0 + rows.length * ROW_STEP;
    const bars = [64, 40, 84].map((w, i) => `<rect x="${VALUE_X + [0, 72, 120][i]}" y="${y - 12}" width="${w}" height="14" fill="${c.borderStrong}"/>`).join('');
    body.push(t(COL_X, y, 11, c.dimText, 'WITHHELD', 'font-weight="600" letter-spacing="1.3"'));
    body.push(bars);
    if (withheld > 0) body.push(t(VALUE_X + 222, y - 1, 12, c.dimText, `${withheld} by the visitor`));
  }

  // Footer
  const fy = CARD_H - FOOTER_H;
  body.push(`<rect y="${fy}" width="${CARD_W}" height="${FOOTER_H}" fill="${c.panel}"/><line x1="0" y1="${fy + 0.5}" x2="${CARD_W}" y2="${fy + 0.5}" stroke="${c.border}"/>`);
  body.push(t(PAD, fy + 27, 12, c.body, 'Made in the visitor’s own browser. Nothing was uploaded.'));
  body.push(t(PAD, fy + 46, 12, c.dimText, 'A web page reads all of this without asking. See what yours gives away.'));
  if (site) body.push(t(CARD_W - PAD, fy + 38, 14, c.label, site, 'font-weight="600" text-anchor="end"'));

  const defs = `<style>${fontCss}text{font-family:${FONT};white-space:pre}</style>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" role="img" aria-label="${esc(`kaaroTaken share card: ${v.headline}`)}">
<title>${esc(`taken. — ${v.headline}`)}</title>
${defs}
<rect width="${CARD_W}" height="${CARD_H}" fill="${c.bg}"/>
${body.join('\n')}
</svg>`;
}
