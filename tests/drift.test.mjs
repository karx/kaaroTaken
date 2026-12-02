// Unit tests for the drift code: encode / decode / diff. Pure modules, so:
//   node --test tests/drift.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, encode, decode, diff, summarise, registryDigest, CODE_VERSION } from '../src/lib/drift.js';

const SIGNALS = [
  { id: 'a.one', label: 'One', group: 'g' },
  { id: 'a.two', label: 'Two', group: 'g' },
  { id: 'a.three', label: 'Three', group: 'g' },
  { id: 'screen.window', label: 'Window', group: 'g', stable: false },
  { id: 'locale.timezone', label: 'Zone', group: 'g' },
];
const HASH = 'ab12cd34ef56ab78' + '0'.repeat(48);
const visit = (over = {}) => ({ 'a.one': { x: 1 }, 'a.two': 'two', 'screen.window': [1440, 900], 'locale.timezone': { tz: 'Asia/Calcutta' }, ...over });

test('round trip: encode then decode returns the same snapshot', async () => {
  const snap = await snapshot(SIGNALS, visit(), HASH);
  const code = encode(SIGNALS, snap);
  assert.ok(code.startsWith(`${CODE_VERSION}.${registryDigest(SIGNALS)}.${HASH.slice(0, 12)}.`));
  const back = decode(code, SIGNALS);
  assert.ok(back.ok, back.error);
  assert.deepEqual(back.snap, snap);
  assert.equal(back.snap.attrs[2], null, 'an unexposed signal survives as null');
});

test('the code carries hashes only: no raw value, no label, no id', async () => {
  const code = encode(SIGNALS, await snapshot(SIGNALS, visit({ 'locale.timezone': { tz: 'Asia/Calcutta' } }), HASH));
  for (const leak of ['Calcutta', 'Asia', '1440', '900', 'two', 'a.one', 'screen']) assert.ok(!code.includes(leak), leak);
  assert.match(code, /^KT1(\.[0-9a-f]{4,12}|\.[0-9a-f]{6}|\.-)+$/);
});

test('whitespace, line wraps and upper-case from a messy paste are tolerated', async () => {
  const code = encode(SIGNALS, await snapshot(SIGNALS, visit(), HASH));
  assert.ok(decode(`\n${code.slice(0, 15)}\n ${code.slice(15)}\n`, SIGNALS).ok);
  assert.ok(decode(code.toUpperCase(), SIGNALS).ok);
  assert.ok(decode(code.replace('KT1', 'kt1'), SIGNALS).ok);
});

test('diff: identical visits match everywhere and are "same"', async () => {
  const s = await snapshot(SIGNALS, visit(), HASH);
  const d = diff(SIGNALS, s, s);
  assert.equal(d.outcome, 'same');
  assert.equal(d.all.matched, d.all.total);
  assert.equal(d.all.total, 4, 'a signal exposed in neither visit is not counted');
  assert.match(summarise(d), /^4 of 4 signals matched/);
});

test('diff: names which attributes changed and marks volatile and soft ones', async () => {
  const then = await snapshot(SIGNALS, visit(), HASH);
  const now = await snapshot(SIGNALS, visit({ 'screen.window': [390, 844], 'locale.timezone': { tz: 'Europe/Berlin' }, 'a.three': 'new' }), 'ff'.repeat(32));
  const d = diff(SIGNALS, then, now);
  const by = Object.fromEntries(d.rows.map((r) => [r.id, r]));
  assert.equal(by['a.one'].state, 'same');
  assert.equal(by['a.three'].state, 'new');
  assert.equal(by['screen.window'].state, 'changed');
  assert.ok(by['screen.window'].volatile && by['screen.window'].why);
  assert.equal(by['locale.timezone'].state, 'changed');
  assert.ok(!by['locale.timezone'].volatile && by['locale.timezone'].why, 'soft: stable but flagged');
  assert.equal(d.overallSame, false);
  assert.deepEqual(d.volatile, { total: 1, matched: 0 });
});

test('diff: outcome thresholds', async () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `s.${i}`, label: `S${i}`, group: 'g' }));
  const vals = Object.fromEntries(many.map((s, i) => [s.id, i]));
  const then = await snapshot(many, vals, HASH);
  const oneOff = await snapshot(many, { ...vals, 's.0': 'x' }, 'cd'.repeat(32));
  assert.equal(diff(many, then, oneOff).outcome, 'likely');
  const allOff = await snapshot(many, Object.fromEntries(many.map((s) => [s.id, 'z' + s.id])), 'ef'.repeat(32));
  assert.equal(diff(many, then, allOff).outcome, 'unlikely');
});

test('decode refuses bad input with a sentence, never throws', async () => {
  const code = encode(SIGNALS, await snapshot(SIGNALS, visit(), HASH));
  const bad = [
    ['', /Paste a code/],
    ['hello world', /does not look like/],
    ['KT9.abcd.0123456789ab.-.-.-.-.-.1234', /version KT9/],
    ['KT1.abcd', /too short/],
    [code.slice(0, -1) + (code.endsWith('0') ? '1' : '0'), /checksum/],
    [code.slice(0, 30), /checksum|too short/],
  ];
  for (const [input, re] of bad) {
    const r = decode(input, SIGNALS);
    assert.equal(r.ok, false, input);
    assert.match(r.error, re, input);
  }
  assert.doesNotThrow(() => decode(null, SIGNALS));
  assert.doesNotThrow(() => decode({}, SIGNALS));
});

test('decode refuses a code made against a different signal list', async () => {
  const other = [...SIGNALS, { id: 'extra.one', label: 'Extra', group: 'g' }];
  const code = encode(other, await snapshot(other, visit(), HASH));
  const r = decode(code, SIGNALS);
  assert.equal(r.ok, false);
  assert.match(r.error, /different list of signals/);
});

test('the real registry loads and round-trips', async () => {
  const { SIGNALS: real } = await import('../src/signals/index.js');
  const readings = Object.fromEntries(real.slice(0, 10).map((s) => [s.id, { v: s.id }]));
  const snap = await snapshot(real, readings, HASH);
  const back = decode(encode(real, snap), real);
  assert.ok(back.ok, back.error);
  assert.equal(back.snap.attrs.filter((a) => a).length, 10);
});
