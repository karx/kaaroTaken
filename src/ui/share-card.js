/**
 * "Pass it on": the ONE share flow. Two things are shared, and they are named apart:
 * the LINK (generic, same for everyone, with a generic link preview) and
 * YOUR SNAPSHOT (the PNG of your own results, built here from the lines you choose).
 *
 *   1 Sign it        optional name, printed on the snapshot (never sent, never in the link)
 *   2 Choose what shows   a switch per line; only browser + OS start on (safe defaults)
 *   3 Send it        Save PNG · Share (PNG + generic text) · Copy link · QR
 *
 *   profile ──► availableFields ──► checklist
 *                                      │ every change (name, switches)
 *                                      ▼
 *        selectFields ─► buildCardSvg ─► svgToPNG ─► blob ─► preview <img> + Save / Share
 *
 * The preview *is* the PNG that Save and Share hand over, so what you see is
 * exactly what leaves. The image is generated locally; nothing is uploaded.
 * The link and the share text are generic: no visitor data, no signature.
 * Hiding a field removes its line only — see verdict() in share/card-fields.js
 * for why "one in N" is never recomputed.
 */
import { h } from '../lib/util.js';
import { availableFields, selectFields, verdict, cleanSignature } from '../share/card-fields.js';
import { buildCardSvg, CARD_W, CARD_H } from '../share/card-svg.js';
import { loadCardFonts } from '../share/fonts.js';
import { svgToPNG, downloadBlob, shareBlob } from '../share/svg-to-png.js';
import { baseUrl, qrSvg, TITLE, TEXT } from './share.js';

const FILENAME = 'kaaro-taken-snapshot.png';

export function initShareCard() {
  const $ = (id) => document.getElementById(id);
  const preview = $('card-preview');
  const list = $('card-fields');
  const status = $('card-status');
  const wait = $('card-wait');
  const dl = $('card-download');
  const shareBtn = $('card-share');
  const nameInput = $('card-name');
  const qrPanel = $('qr-panel');
  const qrBtn = $('qr-btn');
  const link = baseUrl(); // generic: the same for everyone, no query string
  const site = new URL(link).host + new URL(link).pathname.replace(/\/$/, '');
  $('share-url').textContent = link;

  let profile = null;
  let blob = null;
  let url = '';
  let run = 0;
  let timer = 0;

  const enabled = () => new Set([...list.querySelectorAll('input:checked')].map((i) => i.dataset.field));
  const say = (msg) => { status.textContent = msg; };

  async function render() {
    if (!profile) return;
    const mine = ++run;
    const pick = selectFields(profile, enabled());
    const signature = cleanSignature(nameInput.value);
    const fontCss = await loadCardFonts();
    const svg = buildCardSvg({
      rows: pick.rows, withheld: pick.withheld, est: profile.est,
      answered: profile.answered, total: profile.total, at: profile.at, signature, site, fontCss,
    });
    let png;
    try { png = await svgToPNG(svg, { width: CARD_W, height: CARD_H }); } catch (e) { if (mine === run) say(`Could not build the snapshot: ${e.message}`); return; }
    if (mine !== run) return; // a newer selection is already on its way
    blob = png;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(png);
    preview.src = url;
    preview.alt = `Your snapshot: ${verdict(profile.est).headline}. ${pick.rows.length} detail${pick.rows.length === 1 ? '' : 's'} shown, ${pick.withheld} withheld${signature ? ', signed' : ''}.`;
    preview.dataset.ready = '1';
    preview.dataset.rows = String(pick.rows.length);
    preview.dataset.signed = signature ? '1' : '0';
    dl.disabled = false;
    shareBtn.disabled = false;
    say(`Snapshot updated: ${pick.rows.length} shown, ${pick.withheld} withheld${signature ? ', signed' : ''}. Still on this device.`);
  }

  const schedule = () => { clearTimeout(timer); timer = setTimeout(render, 90); };

  function row(f) {
    const id = `card-field-${f.id}`;
    const input = h('input', { type: 'checkbox', id, class: 'mycard__sw', checked: f.defaultOn, dataset: { field: f.id }, 'aria-describedby': `${id}-hint` });
    input.addEventListener('change', schedule);
    return h('li', {},
      h('label', { class: 'mycard__field', for: id },
        input,
        h('span', { class: 'mycard__text' },
          h('span', { class: 'mycard__line' }, h('span', { class: 'mycard__name' }, f.label), h('span', { class: 'mycard__value k-mono' }, f.value)),
          h('span', { class: 'mycard__hint', id: `${id}-hint` }, f.hint))));
  }

  // 1 · sign
  nameInput.addEventListener('input', schedule);

  // 2 · choose
  const setAll = (on) => { for (const i of list.querySelectorAll('input')) i.checked = on; schedule(); };
  $('card-all').addEventListener('click', () => setAll(true));
  $('card-none').addEventListener('click', () => setAll(false));

  // 3 · send
  dl.addEventListener('click', () => { if (blob) { downloadBlob(blob, FILENAME); say('Saved to your device. It was never uploaded.'); } });

  const canShareFiles = () => {
    try { return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] }); } catch { return false; }
  };
  const canShareLink = () => !!navigator.share;
  shareBtn.addEventListener('click', async () => {
    try {
      if (blob && canShareFiles()) {
        const r = await shareBlob(blob, { title: TITLE, text: TEXT, url: link, filename: FILENAME });
        if (r === 'shared') say('Shared. Only the snapshot you built and the generic link went, and only where you sent them.');
      } else {
        await navigator.share({ title: TITLE, text: TEXT, url: link });
        say('Shared. Only the generic link went.');
      }
    } catch (e) { if (e?.name !== 'AbortError') say('Sharing failed. Use Save PNG or Copy link instead.'); }
  });
  if (canShareFiles() || canShareLink()) shareBtn.hidden = false;

  // The link on its own (no snapshot): the generic URL, title and text. Same for everyone.
  const linkBtn = $('share-btn');
  if (canShareLink()) {
    linkBtn.hidden = false;
    linkBtn.addEventListener('click', async () => {
      try { await navigator.share({ title: TITLE, text: TEXT, url: link }); say('Shared. Only the generic link went.'); }
      catch (e) { if (e?.name !== 'AbortError') say('Sharing failed. Use Copy link instead.'); }
    });
  }

  const copyBtn = $('copy-btn');
  const timers = new WeakMap();
  // Swap icon + label to a check for two seconds. The status line carries the
  // announcement; the button text change is for sighted users.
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
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const r = document.createRange();
      r.selectNodeContents($('share-url'));
      const sel = getSelection();
      sel.removeAllRanges(); sel.addRange(r);
      say('Link selected. Press Ctrl+C or ⌘C to copy.');
      return;
    }
    say('Link copied. It contains no data about you.');
    for (const b of document.querySelectorAll('[data-copy]')) flagCopied(b);
  }
  copyBtn.addEventListener('click', copy);

  const qrCopy = h('button', { class: 'k-btn share__qr-copy', type: 'button', dataset: { copy: 'Copy link' } }, h('span', {}, 'Copy link'));
  qrCopy.addEventListener('click', copy);
  qrBtn.addEventListener('click', () => {
    const open = qrPanel.hidden;
    qrPanel.hidden = !open;
    qrBtn.setAttribute('aria-expanded', String(open));
    if (open) qrSvg(link).then((svg) => qrPanel.replaceChildren(svg, h('div', { class: 'share__qr-side' },
      h('p', { class: 'k-eyebrow' }, 'Scan to open'),
      h('p', { class: 'share__qr-note' }, 'Generated in this tab. The code holds the link and nothing else.'),
      qrCopy)));
  });

  return {
    /** Called once, when the file closes. */
    ready(p) {
      profile = p;
      list.replaceChildren(...availableFields(p).map(row));
      wait.hidden = true;
      $('card-form').hidden = false;
      for (const id of ['card-all', 'card-none']) $(id).disabled = false;
      render();
    },
  };
}
