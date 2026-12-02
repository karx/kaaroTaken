/**
 * The uniqueness model. Read this before trusting the number on screen.
 *
 * Each signal carries a *prior* weight in bits — roughly how much it narrows
 * the crowd on its own — taken from published measurements:
 *   - Eckersley, "How Unique Is Your Web Browser?" (Panopticlick, 2010)
 *   - Laperdrix, Rudametkin, Baudry, "Beauty and the Beast" (AmIUnique, 2016)
 *   - Gómez-Boix, Laperdrix, Baudry, "Hiding in the Crowd" (2018)
 * and adjusted down for 2026 changes (User-Agent reduction, standardised
 * plugin lists, mDNS WebRTC candidates).
 *
 * Signals are correlated (your GPU predicts your WebGL hash, your OS predicts
 * your fonts), so we never just add them up:
 *   group bits = strongest signal + 25% of the rest of that group
 *   total      = sum of group bits × 0.5 (exhibits predict each other too:
 *                your OS shapes fonts, voices, emoji, codecs and the UA),
 *                capped at log2(world internet users)
 *
 * Calibration: on a typical desktop this lands around 20–28 bits, in line
 * with the ~18+ bits Panopticlick and AmIUnique measured for unique
 * browsers (their figures are bounded by sample size).
 *
 * There is no server, so this is NOT a comparison against other visitors.
 * It is an estimate with a stated method. Real-world uniqueness measured on
 * large populations is usually lower than naive sums (Gómez-Boix found 33.6%
 * of 2M browsers unique), and higher for desktops with unusual setups.
 */

export const INTERNET_USERS = 5.5e9;
export const MAX_BITS = Math.log2(INTERNET_USERS); // ≈ 32.4
export const GROUP_REST = 0.25; // weight of the non-strongest signals in an exhibit
export const CROSS_GROUP = 0.5; // discount for correlation between exhibits

/** Bits a single reading contributes, honouring weight functions and absence. */
export function bitsFor(signal, reading) {
  if (!reading || reading.value === undefined) return signal.absentWeight ?? 0;
  const w = typeof signal.weight === 'function' ? signal.weight(reading) : signal.weight;
  return Math.max(0, Number(w) || 0);
}

/** Combine per-signal bits into group and total estimates. */
export function estimate(entries) {
  const byGroup = new Map();
  for (const { signal, bits } of entries) {
    if (signal.countable === false) continue;
    if (!byGroup.has(signal.group)) byGroup.set(signal.group, []);
    byGroup.get(signal.group).push(bits);
  }
  const groups = {};
  let raw = 0;
  for (const [g, list] of byGroup) {
    const sorted = [...list].sort((a, b) => b - a);
    const top = sorted[0] || 0;
    const rest = sorted.slice(1).reduce((a, b) => a + b, 0);
    groups[g] = top + GROUP_REST * rest;
    raw += groups[g];
  }
  const bits = Math.min(MAX_BITS, raw * CROSS_GROUP);
  const oneIn = Math.pow(2, bits);
  return { bits, raw, groups, oneIn, capped: raw * CROSS_GROUP >= MAX_BITS };
}
