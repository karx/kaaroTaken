/**
 * Sticky 01–10 exhibit index for wide screens. A tick per exhibit fills in
 * its hue once that exhibit is filed; the exhibit in view gets
 * aria-current. Hidden (and out of the tab order) outside the file and on
 * narrow screens, where the in-flow index above the exhibits does the job.
 */
import { h } from '../lib/util.js';

export function createRail(groups, fileEl) {
  const links = new Map();
  const ol = h('ol', { class: 'ex-rail__list' });
  for (const g of groups) {
    const state = h('span', { class: 'k-sr ex-rail__state' }, ', not filed yet');
    const a = h('a', { class: 'ex-rail__a', href: `#ex-${g.id}`, dataset: { state: 'pending' } },
      h('span', { class: 'ex-rail__tick', 'aria-hidden': 'true' }),
      h('span', { class: 'ex-rail__no k-mono' }, g.no),
      h('span', { class: 'ex-rail__t' }, g.title),
      state);
    a.style.setProperty('--hue', g.hue);
    links.set(g.id, { a, state });
    ol.append(h('li', {}, a));
  }
  const nav = h('nav', { class: 'ex-rail', 'aria-label': 'Exhibit index', dataset: { on: '0' } }, ol);
  fileEl.prepend(nav); // fixed-position, but in the tab order where the file starts

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { nav.dataset.on = e.isIntersecting ? '1' : '0'; }, { rootMargin: '-30% 0px -30% 0px' }).observe(fileEl);
    const io = new IntersectionObserver((es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const id = e.target.id.replace(/^ex-/, '');
        for (const [g, { a }] of links) {
          if (g === id) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
        }
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    for (const g of groups) { const sec = document.getElementById(`ex-${g.id}`); if (sec) io.observe(sec); }
  } else nav.dataset.on = '1';

  return {
    set(id, st) {
      const l = links.get(id);
      if (!l) return;
      l.a.dataset.state = st;
      l.state.textContent = st === 'done' ? ', filed' : st === 'opening' ? ', opening' : ', not filed yet';
    },
  };
}
