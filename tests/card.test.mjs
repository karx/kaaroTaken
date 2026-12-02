// Unit tests for the share card: the field assembler, the filtering and the SVG builder.
// Pure modules only (no DOM), so: node --test tests/card.test.mjs
// The PNG path (SVG → canvas → blob) needs a browser; tests/smoke.mjs covers it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELDS, availableFields, selectFields, verdict, describeUA, clean, crowdWords, cleanSignature, SIGNATURE_MAX } from '../src/share/card-fields.js';
import { buildCardSvg, esc, wrap, TOKENS, CARD_W, CARD_H } from '../src/share/card-svg.js';

const profile = (over = {}) => ({
  readings: {
    'locale.timezone': { value: { tz: 'Asia/Calcutta', off: 330, dst: false }, display: 'Asia/Calcutta (UTC+05:30)' },
    'locale.languages': { value: ['en-IN', 'hi', 'en'] },
    'webgl.renderer': { value: { vendor: 'Google Inc.', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)' } },
    'fonts.installed': { value: ['Calibri'], display: '18 of 66 probed' },
    'screen.size': { value: { w: 1920, h: 1080 } },
    'screen.density': { value: { dpr: 1.25 } },
    'screen.window': { value: { inner: [1280, 720] } },
    'hw.cores': { value: 8 },
    'hw.memory': { value: 8, display: '≥ 8 GB' },
    'ua.string': { value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36' },
    'net.connection': { display: '4g · ~10 Mbps · 50 ms' },
    'hw.battery': { value: {}, display: '63% · on battery' },
  },
  est: { bits: 25.3, oneIn: 2 ** 25.3, capped: false },
  hash: 'ab12cd34ef56ab78' + '0'.repeat(48),
  answered: 38, total: 41, at: new Date(2026, 11, 2, 15, 0),
  ...over,
});
const ALL = (p) => new Set(availableFields(p).map((f) => f.id));
const svgOf = (p, enabled, signature = '') => { const pick = selectFields(p, enabled); return buildCardSvg({ rows: pick.rows, withheld: pick.withheld, est: p.est, answered: p.answered, total: p.total, at: p.at, signature, site: 'example.org/taken' }); };

test('every card field has an id, a label and a hint, and ids are unique', () => {
  for (const f of FIELDS) assert.ok(f.id && f.label && f.hint, f.id);
  assert.equal(new Set(FIELDS.map((f) => f.id)).size, FIELDS.length);
});

test('assembler reads the readings into plain lines', () => {
  const by = Object.fromEntries(availableFields(profile()).map((f) => [f.id, f.value]));
  assert.equal(by.city, 'Calcutta');
  assert.equal(by.timezone, 'UTC+05:30', 'time zone line carries the offset only, never the city');
  assert.equal(by.language, 'en-IN, hi, en');
  assert.ok(by.gpu.startsWith('NVIDIA, NVIDIA GeForce RTX 3060'), by.gpu);
  assert.equal(by.fonts, '18 of 66 probed');
  assert.equal(by.screen, '1920 × 1080 @ 1.25×');
  assert.equal(by.viewport, '1280 × 720 window');
  assert.equal(by.hardware, '8 cores · ≥ 8 GB RAM');
  assert.equal(by.browser, 'Chrome 156 on Windows');
  assert.equal(by.fingerprint, 'ab12cd34ef56ab78');
  assert.equal(by.battery, '63% · on battery');
});

test('fields the browser did not expose are not offered', () => {
  const p = profile();
  delete p.readings['hw.battery']; delete p.readings['net.connection']; delete p.readings['webgl.renderer'];
  const ids = availableFields(p).map((f) => f.id);
  for (const gone of ['battery', 'connection', 'gpu']) assert.ok(!ids.includes(gone), gone);
  assert.ok(ids.includes('city'));
});

test('time-zone names without a city (UTC) give no city line', () => {
  const p = profile();
  p.readings['locale.timezone'].value = { tz: 'UTC', off: 0, dst: false };
  const by = Object.fromEntries(availableFields(p).map((f) => [f.id, f.value]));
  assert.equal(by.city, undefined);
  assert.equal(by.timezone, 'UTC+00:00');
});

test('describeUA is coarse and handles the common engines', () => {
  assert.equal(describeUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'), 'Safari 18 on macOS');
  assert.equal(describeUA('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'), 'Firefox 133 on Windows');
  assert.equal(describeUA('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'), 'Chrome 131 on Android');
  assert.equal(describeUA('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.51'), 'Edge 131 on Windows');
  assert.equal(describeUA('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'Safari 18 on iOS');
  assert.equal(describeUA(''), '');
  assert.ok(!describeUA('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0').includes('Mozilla'));
});

test('clean() strips control characters, collapses space and truncates', () => {
  assert.equal(clean('a\u0000b\n\n c'), 'a b c');
  assert.equal(clean('x'.repeat(100), 10), 'xxxxxxxxx…');
  assert.equal(clean(null), '');
});

test('selectFields: only enabled ids are drawn; withheld is a count, not names', () => {
  const p = profile();
  const pick = selectFields(p, new Set(['language', 'fonts']));
  assert.deepEqual(pick.rows.map((r) => r.id), ['language', 'fonts']);
  assert.equal(pick.withheld, pick.available - 2);
  assert.equal(typeof pick.withheld, 'number');
  assert.equal(selectFields(p, ALL(p)).withheld, 0);
  assert.equal(selectFields(p, new Set()).rows.length, 0);
});

test('the SVG shows enabled fields and omits hidden ones entirely (label and value)', () => {
  const p = profile();
  const hidden = new Set([...ALL(p)].filter((id) => !['gpu', 'city', 'battery'].includes(id)));
  const svg = svgOf(p, hidden);
  for (const secret of ['Calcutta', 'RTX 3060', 'GRAPHICS CARD', '63%', 'BATTERY', '>CITY<']) assert.ok(!svg.includes(secret), `leaked ${secret}`);
  for (const shown of ['en-IN, hi, en', '1920 × 1080 @ 1.25×', 'Chrome 156 on Windows', 'ab12cd34ef56ab78']) assert.ok(svg.includes(shown), `missing ${shown}`);
  assert.match(svg, /3 by the visitor/);
});

test('hiding fields never changes "one in N" or the bits on the card', () => {
  const p = profile();
  const full = svgOf(p, ALL(p));
  const some = svgOf(p, new Set(['language']));
  const none = svgOf(p, new Set());
  for (const svg of [full, some, none]) {
    assert.ok(svg.includes('28 million') || svg.includes('>one in<'), 'headline present');
    assert.ok(svg.includes('≈ 25.3 bits'));
  }
  const num = (svg) => svg.match(/font-size="60"[^>]*>([^<]+)</)[1];
  assert.equal(num(full), num(some));
  assert.equal(num(full), num(none));
  assert.match(some, /including the \d+ details? withheld/);
  assert.doesNotMatch(full, /withheld from this card/);
});

test('the card never contains the full fingerprint, only the first 16 characters, and only when enabled', () => {
  const p = profile({ hash: 'f'.repeat(64) });
  assert.ok(svgOf(p, ALL(p)).includes('f'.repeat(16)));
  assert.ok(!svgOf(p, ALL(p)).includes('f'.repeat(17)));
  assert.ok(!svgOf(p, new Set(['language'])).includes('f'.repeat(16)));
});

test('browser-controlled strings are escaped (no markup injection)', () => {
  const p = profile();
  p.readings['webgl.renderer'].value.renderer = '</text><script>alert(1)</script>"&';
  const svg = svgOf(p, ALL(p));
  assert.ok(!svg.includes('<script'));
  assert.ok(svg.includes('&lt;script&gt;') || svg.includes('&lt;/text&gt;'));
  assert.equal(esc(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('SVG is well-formed at the declared size and uses only presentation attributes (no style="")', () => {
  const svg = svgOf(profile(), ALL(profile()));
  assert.match(svg, new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}"`));
  assert.ok(svg.trim().endsWith('</svg>'));
  assert.ok(!/\sstyle="/.test(svg));
  assert.ok(!/(href|src)=|url\(http|@import/.test(svg.replace(/url\(data:/g, '')), 'no external references');
  const open = (svg.match(/<(text|g|tspan)\b/g) || []).length;
  const close = (svg.match(/<\/(text|g|tspan)>/g) || []).length;
  assert.equal(open, close);
});

test('every value fits the card: 15px monospace is 9px per character', () => {
  const longest = Math.max(...availableFields(profile()).map((f) => f.value.length));
  const VALUE_X = 580 + 40 + 140;
  assert.ok(VALUE_X + longest * 9 <= CARD_W - 56, `${longest} chars overflow`);
  const p = profile();
  p.readings['webgl.renderer'].value.renderer = 'X'.repeat(300);
  assert.ok(availableFields(p).find((f) => f.id === 'gpu').value.length <= 40);
});

test('verdict wording by estimate', () => {
  assert.equal(verdict({ bits: 32.4, oneIn: 5.5e9, capped: true }).headline, 'Nobody else. Probably.');
  assert.deepEqual(verdict({ bits: 25, oneIn: 2 ** 25, capped: false }).lines, ['one in', '34 million']);
  assert.match(verdict({ bits: 25, oneIn: 2 ** 25, capped: false }).line, /follow you/);
  assert.match(verdict({ bits: 20, oneIn: 2 ** 20, capped: false }).line, /worth tracking/);
  assert.match(verdict({ bits: 12, oneIn: 2 ** 12, capped: false }).line, /blend in/);
  assert.equal(crowdWords(250), '250');
  assert.equal(crowdWords(1.5e9), '1.5 billion');
});

test('wrap() breaks on words at the given width', () => {
  assert.deepEqual(wrap('aaa bbb ccc', 7), ['aaa bbb', 'ccc']);
  assert.deepEqual(wrap('', 10), []);
});

test('card colours match styles/tokens.css (Register A)', () => {
  const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
  const v = (name) => css.match(new RegExp(`--k-${name}:\\s*(#[0-9a-fA-F]{6})`))[1].toLowerCase();
  const map = { bg: 'bg', panel: 'panel', card: 'card', border: 'border', borderStrong: 'border-strong', accent: 'accent', label: 'label', data: 'data', select: 'select', geo: 'geo', dimText: 'dim-text', body: 'body', err: 'err' };
  for (const [k, cssName] of Object.entries(map)) assert.equal(TOKENS[k].toLowerCase(), v(cssName), k);
});

test('cleanSignature: text only, capped, no invisible or bidi characters', () => {
  assert.equal(cleanSignature('  Kartik  '), 'Kartik');
  assert.equal(cleanSignature('Ka\u200brtik\u202e'), 'Kartik', 'zero-width and bidi override removed');
  assert.equal(cleanSignature('A\u0000B\nC\t D'), 'AB C D');
  assert.equal(cleanSignature('<script>alert("x")</script>'), 'scriptalert(x)/script'.slice(0, SIGNATURE_MAX));
  assert.equal(cleanSignature('x'.repeat(100)).length, SIGNATURE_MAX);
  assert.equal(cleanSignature(null), '');
  assert.equal(cleanSignature(undefined), '');
  assert.equal(cleanSignature('   '), '');
  assert.equal(cleanSignature('Zoë'), 'Zoë');
  assert.equal(cleanSignature('Zoe\u0308'), 'Zoë', 'normalised to NFC');
});

test('the signature is printed on the card, escaped, and absent when empty', () => {
  const p = profile();
  const unsigned = svgOf(p, ALL(p));
  assert.ok(!unsigned.includes('SIGNED'));
  const signed = svgOf(p, ALL(p), 'Kartik');
  assert.ok(signed.includes('SIGNED') && signed.includes('>Kartik<'));
  const evil = svgOf(p, ALL(p), '</text><script>1</script>&"');
  assert.ok(!evil.includes('<script') && !evil.includes('</text><script'), 'no markup injected via the name');
  const long = svgOf(p, ALL(p), 'W'.repeat(80));
  assert.ok(long.includes('W'.repeat(SIGNATURE_MAX)) && !long.includes('W'.repeat(SIGNATURE_MAX + 1)), 'builder caps the name even if the caller did not');
});

test('the signature does not move one-in-N, the bits or the field filtering', () => {
  const p = profile();
  const num = (svg) => svg.match(/font-size="60"[^>]*>([^<]+)</)[1];
  assert.equal(num(svgOf(p, ALL(p), 'Kartik')), num(svgOf(p, ALL(p))));
  const hidden = svgOf(p, new Set(['language']), 'Kartik');
  assert.ok(!hidden.includes('Calcutta') && hidden.includes('en-IN, hi, en'));
});

test('the signature fits left of the divider (20px bold monospace = 12px per character)', () => {
  const sx = 56 + 236;
  assert.ok(sx + SIGNATURE_MAX * 12 <= 580, 'name would cross the divider');
});

test('safe defaults: only browser and OS start on; the verdict is always on the card', async () => {
  const { DEFAULT_ON } = await import('../src/share/card-fields.js');
  assert.deepEqual([...DEFAULT_ON], ['browser']);
  const p = profile();
  const flagged = availableFields(p).filter((f) => f.defaultOn).map((f) => f.id);
  assert.deepEqual(flagged, ['browser']);
  // A card built from the defaults shows one line, withholds the rest, and still carries the verdict + estimate.
  const pick = selectFields(p, DEFAULT_ON);
  assert.equal(pick.rows.length, 1);
  assert.equal(pick.withheld, availableFields(p).length - 1);
  const svg = svgOf(p, DEFAULT_ON);
  assert.match(svg, /Chrome 156 on Windows/);
  assert.ok(!/Calcutta|RTX 3060|ab12cd34ef56ab78/.test(svg), 'nothing opt-in leaks onto the default snapshot');
  assert.match(svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), /withheld from this snapshot|snapshot\./);
});

test('browser line is labelled as browser and OS', () => {
  assert.equal(FIELDS.find((f) => f.id === 'browser').label, 'Browser and OS');
});
