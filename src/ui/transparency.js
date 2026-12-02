/**
 * Transparency: the list of everything computed, and the JSON download.
 * The download is a Blob built in memory — no request is made.
 */
import { h } from '../lib/util.js';

export function renderComputed(signals, groups) {
  const list = document.getElementById('computed-list');
  document.getElementById('computed-count').textContent = String(signals.length + 8);
  for (const g of groups) {
    for (const s of signals.filter((x) => x.group === g.id)) {
      list.append(h('li', {}, h('span', { class: 'k-mono' }, s.id), ` — ${s.label}`));
    }
  }
  for (const [id, label] of [
    ['behaviour.time', 'Time on page'], ['behaviour.idle', 'Idle time'], ['behaviour.pointer', 'Cursor speed, path and jitter'],
    ['behaviour.scroll', 'Scroll rhythm and reversals'], ['behaviour.focus', 'Tab focus, blur and hidden time'],
    ['behaviour.typing', 'Key hold and gap timing in the test box (never the keys or text)'], ['behaviour.motion', 'Accelerometer magnitude and tilt (opt-in only)'],
    ['dossier.hash', 'Combined SHA-256 of the stable answers'],
  ]) list.append(h('li', {}, h('span', { class: 'k-mono' }, id), ` — ${label}`));
}

/** "Print the case file": the print stylesheet turns the page into paper. */
export function initPrint() {
  document.getElementById('print-btn')?.addEventListener('click', () => print());
}

export function enableDownload(build) {
  const btn = document.getElementById('download-btn');
  btn.disabled = false;
  btn.addEventListener('click', () => {
    const data = build();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `kaarotaken-file-${data.fingerprint.slice(0, 8)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
}
