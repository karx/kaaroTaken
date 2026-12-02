/**
 * 10 · How you got here.
 */
export default [
  {
    id: 'arrival.referrer',
    label: 'Referrer',
    group: 'arrival',
    weight: 0.5,
    stable: false,
    enables: ['profiling'],
    explain: 'The page that sent you here, if your browser shares it. It ties this visit to wherever you were a moment ago.',
    async collect() {
      const r = document.referrer;
      let shown = 'none — direct, a bookmark, or a stripped referrer';
      if (r) { try { const u = new URL(r); shown = u.origin + (u.pathname.length > 1 ? u.pathname : ''); } catch { shown = r; } }
      return { value: r ? new URL(r).origin : null, display: shown, note: r ? 'Most sites log this on arrival.' : 'Your browser (or the last site) withheld where you came from.' };
    },
  },
  {
    id: 'arrival.history',
    label: 'Tab history and navigation',
    group: 'arrival',
    weight: 0.5,
    stable: false,
    enables: ['profiling'],
    explain: 'How many pages this tab has visited and how you reached this one (link, reload, back button). It hints at browsing depth and habits.',
    async collect() {
      const nav = performance.getEntriesByType?.('navigation')?.[0];
      const v = { length: history.length, type: nav?.type ?? null, ms: nav ? Math.round(nav.domContentLoadedEventEnd || nav.responseEnd) : null };
      return { value: v, display: `${v.length} entr${v.length === 1 ? 'y' : 'ies'} · ${v.type || 'unknown'} navigation`, note: v.ms ? `This page was ready ${v.ms} ms after you asked for it.` : '' };
    },
  },
];
