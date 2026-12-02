/**
 * Hero: live age counter, question counter, the three "first findings"
 * and the optional personalised line from a shared link (?from=).
 */
import { h } from '../lib/util.js';
import { unredact } from './reveal.js';

/** Clean a sender-supplied name: text only, no control or bidi characters. */
export function cleanName(v) {
  return String(v || '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 40);
}

export function initHero(t0) {
  const age = document.getElementById('age');
  const opened = document.getElementById('opened-at');
  const now = new Date();
  opened.dateTime = now.toISOString();
  opened.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const from = cleanName(new URLSearchParams(location.search).get('from'));
  if (from) {
    const line = document.getElementById('from-line');
    line.textContent = `${from} opened their file and thought you should see yours.`;
    line.hidden = false;
  }

  const tick = () => {
    const s = (performance.now() - t0) / 1000;
    age.textContent = s < 100 ? s.toFixed(1) : Math.round(s).toLocaleString();
  };
  tick();
  return { tick };
}

export function setQuestions(n) {
  document.getElementById('q-count').textContent = String(n);
}

/** Reveal one first finding. `sub` is an optional quieter second line. */
export function setFact(name, text, sub) {
  const li = document.querySelector(`.hero__fact[data-fact="${name}"] .hero__fact-v`);
  if (!li || li.dataset.done) return;
  li.dataset.done = '1';
  li.classList.remove('redact');
  unredact(li, text, 640).then(() => {
    if (sub) li.after(h('span', { class: 'hero__fact-sub k-mono' }, sub));
  });
}

export function setFileNo(hash) {
  const el = document.getElementById('file-no');
  el.textContent = `№ ${hash.slice(0, 4).toUpperCase()}-${hash.slice(4, 8).toUpperCase()}`;
}
