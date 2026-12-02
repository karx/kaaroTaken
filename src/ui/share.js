/**
 * kaaroShare for kaaroTaken. Shares a generic link and card only:
 *   - Web Share API (falls back to copy link)
 *   - Copy link (Clipboard API, falls back to a selected field)
 *   - QR, generated locally with the vendored qrcode-generator (MIT),
 *     loaded only when the QR button is first pressed
 *   - optional personalised link: ?from=<name> (sender-chosen text only)
 * Nothing about the visitor's browser is ever put in the link.
 * (The separate "Your card" PNG, src/ui/share-card.js, is the only place visitor
 * data can leave the tab, and only as an image the visitor builds, previews,
 * filters and sends themselves.)
 */
import { h, s, icon } from '../lib/util.js';
import { cleanName } from './hero.js';

const TITLE = 'taken. — what your browser gave away';
const TEXT = 'A web page read 40+ things about my browser without asking, then showed me the file. See what yours gives away.';

export function baseUrl() {
  const canonical = document.querySelector('meta[property="og:url"]')?.content;
  // Use the live origin for previews (Netlify, local) and the canonical one otherwise.
  const here = new URL('./', location.href);
  return here.protocol.startsWith('http') && here.hostname !== 'localhost' && here.hostname !== '127.0.0.1' ? here.href : canonical || here.href;
}

let qrcode = null;
async function qrSvg(text) {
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

export function initShare() {
  const $ = (id) => document.getElementById(id);
  const input = $('from-input');
  const urlEl = $('share-url');
  const status = $('share-status');
  const qrPanel = $('qr-panel');
  const qrBtn = $('qr-btn');

  const link = () => {
    const u = new URL(baseUrl());
    const from = cleanName(input.value);
    if (from) u.searchParams.set('from', from);
    return u.href;
  };
  const refresh = () => {
    const from = cleanName(input.value);
    $('from-preview').textContent = from || 'Someone';
    urlEl.textContent = link();
    if (!qrPanel.hidden) qrSvg(link()).then((svg) => qrPanel.querySelector('svg')?.replaceWith(svg));
  };
  input.addEventListener('input', refresh);
  refresh();

  const say = (msg) => { status.textContent = msg; };

  async function copy() {
    const url = link();
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const r = document.createRange();
      r.selectNodeContents(urlEl);
      const sel = getSelection();
      sel.removeAllRanges(); sel.addRange(r);
      say('Link selected. Press Ctrl+C or ⌘C to copy.');
      return;
    }
    say('Link copied. It contains no data about you.');
    for (const b of document.querySelectorAll('[data-copy]')) flagCopied(b);
  }

  // Swap icon + label to a check for two seconds. The status line carries the
  // announcement; the button text change is for sighted users.
  const timers = new WeakMap();
  function flagCopied(btn) {
    const label = btn.querySelector('span');
    const use = btn.querySelector('use');
    btn.dataset.copied = '1';
    label.textContent = 'Copied';
    use?.setAttribute('href', '#i-check');
    clearTimeout(timers.get(btn));
    timers.set(btn, setTimeout(() => {
      delete btn.dataset.copied;
      label.textContent = btn.dataset.copy;
      use?.setAttribute('href', '#i-link');
    }, 2000));
  }

  const qrCopy = h('button', { class: 'k-btn share__qr-copy', type: 'button', dataset: { copy: 'Copy link' } }, icon('link'), h('span', {}, 'Copy link'));
  qrCopy.addEventListener('click', copy);
  const qrBody = (svg) => [svg, h('div', { class: 'share__qr-side' },
    h('p', { class: 'k-eyebrow' }, 'Scan to open'),
    h('p', { class: 'share__qr-note' }, 'Generated in this tab. The code holds the link and nothing else.'),
    qrCopy)];

  $('copy-btn').addEventListener('click', copy);
  $('share-btn').addEventListener('click', async () => {
    const data = { title: TITLE, text: TEXT, url: link() };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try { await navigator.share(data); say('Shared. Only the link went with it.'); } catch (e) { if (e?.name !== 'AbortError') copy(); }
    } else copy();
  });
  qrBtn.addEventListener('click', () => {
    const open = qrPanel.hidden;
    qrPanel.hidden = !open;
    qrBtn.setAttribute('aria-expanded', String(open));
    if (open) qrSvg(link()).then((svg) => qrPanel.replaceChildren(...qrBody(svg)));
  });
}
