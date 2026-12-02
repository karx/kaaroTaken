/**
 * Drift check. "Copy fingerprint" puts a hashes-only code on the clipboard;
 * pasting a code from another visit (private window, tomorrow) shows which
 * attributes changed. Everything happens in this tab: no storage, no URL
 * parameters, no network. See src/lib/drift.js for the code format.
 */
import { h, icon } from '../lib/util.js';
import { snapshot, encode, decode, diff, summarise } from '../lib/drift.js';

const STATE_WORD = { changed: 'Changed', gone: 'Not exposed now', new: 'Not exposed then', same: 'Same' };

export function initDrift(signals, groups) {
  const root = document.getElementById('drift');
  const groupNo = Object.fromEntries(groups.map((g) => [g.id, g.no]));
  let mine = null; // { snap, code }
  let now = {}; // id → this visit's raw display text, shown in the diff only (never in the code)

  const codeBox = h('input', { class: 'drift__code k-mono', id: 'drift-code', type: 'text', readonly: true, value: '', 'aria-label': 'Your fingerprint code', spellcheck: 'false' });
  const copyBtn = h('button', { class: 'k-btn', id: 'drift-copy', type: 'button' }, icon('link'), h('span', {}, 'Copy fingerprint'));
  const copyStatus = h('p', { class: 'drift__status k-mono', id: 'drift-copy-status', role: 'status' });
  const input = h('textarea', { class: 'drift__input k-mono', id: 'drift-input', rows: 3, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', placeholder: 'KT1.…  Paste a code from another visit.' });
  const compareBtn = h('button', { class: 'k-btn', id: 'drift-compare', type: 'button' }, 'Compare');
  const clearBtn = h('button', { class: 'k-btn', id: 'drift-clear', type: 'button' }, 'Clear');
  const result = h('div', { class: 'drift__result', id: 'drift-result', 'aria-live': 'polite' });

  root.append(
    h('p', { class: 'k-eyebrow' }, 'Drift check'),
    h('h3', { class: 'drift__title', id: 'drift-title' }, 'Would they still recognise you tomorrow?'),
    h('p', { class: 'drift__lede' }, 'Open this page in an incognito window, or come back tomorrow, and paste it to see what changed.'),
    h('div', { class: 'drift__grid' },
      h('div', { class: 'drift__mine' },
        h('label', { class: 'k-eyebrow', for: 'drift-code' }, '1 · Your code'),
        codeBox,
        h('div', { class: 'drift__actions' }, copyBtn),
        copyStatus,
        h('p', { class: 'drift__note' }, 'One short hash per answer, never the answers. Nothing is stored and nothing is sent. It is still a fingerprint, so don’t post it where you wouldn’t post a username.')),
      h('div', { class: 'drift__theirs' },
        h('label', { class: 'k-eyebrow', for: 'drift-input' }, '2 · A code from another visit'),
        input,
        h('div', { class: 'drift__actions' }, compareBtn, clearBtn),
        result)));

  let copiedTimer;
  async function copy() {
    if (!mine) return;
    try {
      await navigator.clipboard.writeText(mine.code);
    } catch {
      codeBox.focus(); codeBox.select();
      copyStatus.textContent = 'Code selected. Press Ctrl+C or ⌘C to copy.';
      return;
    }
    copyStatus.textContent = 'Copied. Open a private window or come back tomorrow, then paste it into the second box.';
    const label = copyBtn.querySelector('span');
    label.textContent = 'Copied';
    copyBtn.dataset.copied = '1';
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => { label.textContent = 'Copy fingerprint'; delete copyBtn.dataset.copied; }, 2000);
  }
  copyBtn.addEventListener('click', copy);
  codeBox.addEventListener('focus', () => codeBox.select());

  const row = (r) => h('li', { class: 'drift__row', dataset: { state: r.state } },
    h('span', { class: 'drift__no k-mono' }, groupNo[r.group] || ''),
    h('span', { class: 'drift__label' }, r.label),
    h('span', { class: 'k-tag drift__tag' }, STATE_WORD[r.state]),
    (r.state === 'changed' || r.state === 'new') && now[r.id] != null ? h('span', { class: 'drift__now k-mono' }, h('span', { class: 'k-eyebrow' }, 'Now'), ' ', now[r.id]) : null,
    r.why && r.state !== 'same' ? h('span', { class: 'drift__why' }, `${r.volatile ? 'Volatile' : 'Can drift'}: ${r.why}.`) : null);

  function block(title, tally, rows, volatile) {
    const moved = rows.filter((r) => r.state !== 'same' && r.state !== 'none');
    const same = rows.filter((r) => r.state === 'same');
    return h('section', { class: 'drift__block', dataset: { kind: volatile ? 'volatile' : 'stable' } },
      h('h4', { class: 'drift__h' }, title, h('span', { class: 'drift__h-n k-mono' }, ` ${tally.matched} of ${tally.total} matched`)),
      volatile ? h('p', { class: 'drift__hint' }, 'Left out of the combined fingerprint because they wander by design: window size, battery, network and how you arrived.') : null,
      moved.length ? h('ul', { class: 'drift__list' }, moved.map(row)) : h('p', { class: 'drift__none' }, volatile ? 'Nothing moved.' : 'Nothing moved. Every stable answer is the same.'),
      same.length ? h('details', { class: 'drift__same' }, h('summary', {}, `${same.length} matched`), h('ul', { class: 'drift__list' }, same.map(row))) : null);
  }

  function compare() {
    if (!mine) return;
    const res = decode(input.value, signals);
    if (!res.ok) {
      result.replaceChildren(h('p', { class: 'drift__error', role: 'alert' }, res.error));
      return;
    }
    const d = diff(signals, res.snap, mine.snap);
    const stableRows = d.rows.filter((r) => !r.volatile);
    const volRows = d.rows.filter((r) => r.volatile);
    result.replaceChildren(
      h('p', { class: 'drift__summary', dataset: { outcome: d.outcome } }, summarise(d)),
      h('p', { class: 'drift__overall k-mono' }, d.overallSame ? 'Combined fingerprint: identical.' : 'Combined fingerprint: different.', ` Then ${res.snap.overall}, now ${mine.snap.overall}.`),
      block('Stable signals', d.stable, stableRows, false),
      block('Volatile signals', d.volatile, volRows, true));
  }
  compareBtn.addEventListener('click', compare);
  clearBtn.addEventListener('click', () => { input.value = ''; result.replaceChildren(); input.focus(); });

  return {
    async ready(profile) {
      const readings = {};
      now = {};
      for (const [id, r] of Object.entries(profile.readings)) { readings[id] = r.value; now[id] = String(r.display ?? JSON.stringify(r.value)); }
      const snap = await snapshot(signals, readings, profile.hash);
      mine = { snap, code: encode(signals, snap) };
      codeBox.value = mine.code;
      root.hidden = false;
    },
  };
}
