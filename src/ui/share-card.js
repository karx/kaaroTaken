/**
 * "Your card": a share image built from the visitor's own file, in this tab.
 *
 *   profile ──► availableFields ──► checklist (all on by default)
 *                                       │ every change
 *                                       ▼
 *              selectFields ─► buildCardSvg ─► svgToPNG ─► blob ─► preview <img> + Save / Share
 *
 * The preview *is* the PNG that Save and Share hand over, so what you see is
 * exactly what leaves. The image is generated locally; nothing is uploaded and
 * no visitor data goes into any link or into the share text. Hiding a field
 * removes its line only — see verdict() in share/card-fields.js for why the
 * "one in N" is never recomputed.
 */
import { h } from '../lib/util.js';
import { availableFields, selectFields, verdict } from '../share/card-fields.js';
import { buildCardSvg, CARD_W, CARD_H } from '../share/card-svg.js';
import { loadCardFonts } from '../share/fonts.js';
import { svgToPNG, downloadBlob, shareBlob } from '../share/svg-to-png.js';

const FILENAME = 'kaaro-taken-card.png';
const SHARE_TEXT = 'A web page read my browser without asking. This is the file it kept. See what yours gives away.';

export function initShareCard({ site = '' } = {}) {
  const $ = (id) => document.getElementById(id);
  const preview = $('card-preview');
  const list = $('card-fields');
  const status = $('card-status');
  const wait = $('card-wait');
  const dl = $('card-download');
  const shareBtn = $('card-share');
  const bulk = [$('card-all'), $('card-none')];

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
    const fontCss = await loadCardFonts();
    const svg = buildCardSvg({
      rows: pick.rows, withheld: pick.withheld, est: profile.est,
      answered: profile.answered, total: profile.total, at: profile.at, site, fontCss,
    });
    let png;
    try { png = await svgToPNG(svg, { width: CARD_W, height: CARD_H }); } catch (e) { if (mine === run) say(`Could not build the card: ${e.message}`); return; }
    if (mine !== run) return; // a newer selection is already on its way
    blob = png;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(png);
    preview.src = url;
    preview.alt = `Your share card: ${verdict(profile.est).headline}. ${pick.rows.length} detail${pick.rows.length === 1 ? '' : 's'} shown, ${pick.withheld} withheld.`;
    preview.dataset.ready = '1';
    preview.dataset.rows = String(pick.rows.length);
    dl.disabled = false;
    shareBtn.disabled = false;
    say(`Card updated: ${pick.rows.length} shown, ${pick.withheld} withheld. Still on this device.`);
  }

  const schedule = () => { clearTimeout(timer); timer = setTimeout(render, 90); };

  function row(f) {
    const id = `card-field-${f.id}`;
    const input = h('input', { type: 'checkbox', id, class: 'mycard__sw', checked: true, dataset: { field: f.id }, 'aria-describedby': `${id}-hint` });
    input.addEventListener('change', schedule);
    return h('li', {},
      h('label', { class: 'mycard__field', for: id },
        input,
        h('span', { class: 'mycard__text' },
          h('span', { class: 'mycard__line' }, h('span', { class: 'mycard__name' }, f.label), h('span', { class: 'mycard__value k-mono' }, f.value)),
          h('span', { class: 'mycard__hint', id: `${id}-hint` }, f.hint))));
  }

  const setAll = (on) => { for (const i of list.querySelectorAll('input')) i.checked = on; schedule(); };
  $('card-all').addEventListener('click', () => setAll(true));
  $('card-none').addEventListener('click', () => setAll(false));

  dl.addEventListener('click', () => { if (blob) { downloadBlob(blob, FILENAME); say('Saved to your device. It was never uploaded.'); } });
  shareBtn.addEventListener('click', async () => {
    if (!blob) return;
    try {
      const r = await shareBlob(blob, { title: 'taken. — what my browser gave away', text: SHARE_TEXT, filename: FILENAME });
      if (r === 'shared') say('Shared. Only this image went, and only where you sent it.');
      if (r === 'downloaded') say('Saved to your device.');
    } catch { say('Sharing failed. Use Save PNG instead.'); }
  });
  // Offer the native share sheet only where it can take a file.
  try {
    if (navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] })) shareBtn.hidden = false;
  } catch { /* no file sharing: Save PNG is the path */ }

  return {
    /** Called once, when the file closes. */
    ready(p) {
      profile = p;
      list.replaceChildren(...availableFields(p).map(row));
      wait.hidden = true;
      $('card-form').hidden = false;
      for (const b of bulk) b.disabled = false;
      render();
    },
  };
}
