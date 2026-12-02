/**
 * The copyable diagnostics report behind window.kaaroTaken.report().
 *
 * Meant for pasting into an issue or to a developer/agent: what ran, how long it
 * took, what each signal returned, how the estimate was computed, how the share
 * card rendered and what the DevTools detector measured. It is built here, in the
 * tab, on request. Nothing is sent or stored.
 *
 * It does contain readings from the visitor's own browser (that's the point of the
 * site), so the notice says so. It never contains the snapshot signature name,
 * and only the first 16 characters of the combined fingerprint.
 */
const trunc = (v, n = 120) => { const t = String(v ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

export function buildDiagnostics({ version, now = new Date(), t = performance.now(), env, signals, estimate, hash, closedAtMs, card, devtools, cheater, events, debug }) {
  const statusCount = signals.reduce((m, s) => ({ ...m, [s.status]: (m[s.status] || 0) + 1 }), {});
  const slowest = [...signals].sort((a, b) => b.ms - a.ms).slice(0, 5).map((s) => ({ id: s.id, ms: s.ms, status: s.status }));
  return {
    generator: `kaaroTaken ${version} — https://github.com/karx/kaaroTaken`,
    generatedAt: now.toISOString(),
    notice: 'Built in your browser on request. Nothing was sent or stored. It includes readings from this browser, so paste it only where you mean to share them. The snapshot signature is never included.',
    msSincePageStart: Math.round(t),
    debug,
    env,
    summary: {
      signals: signals.length, status: statusCount, slowest,
      fileClosedAtMs: closedAtMs ?? null,
      fingerprintPrefix: hash ? hash.slice(0, 16) : null,
      estimate: estimate ? { bits: +estimate.bits.toFixed(2), oneIn: Math.round(estimate.oneIn), capped: estimate.capped, byExhibit: Object.fromEntries(Object.entries(estimate.groups).map(([k, v]) => [k, +v.toFixed(2)])) } : null,
    },
    signals: signals.map((s) => ({ id: s.id, group: s.group, status: s.status, ms: s.ms, bits: s.bits ?? null, display: trunc(s.display), error: s.error ? trunc(s.error) : undefined })),
    snapshot: card,
    devtools,
    cheater: cheater ?? null,
    events,
  };
}
