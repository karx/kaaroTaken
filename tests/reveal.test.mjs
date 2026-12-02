// Unit tests for the Cheater reveal plan (pure geometry, no DOM): node --test tests/reveal.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickReveal, mergeLines, planBars, REVEALS, MAX_BARS } from '../src/ui/reveal-plan.js';

const box = (left, top, width, height) => ({ left, top, width, height });

test('pickReveal: ?reveal=redact|flip forces that one', () => {
  assert.deepEqual(REVEALS, ['redact', 'flip']);
  assert.deepEqual(pickReveal('?reveal=flip'), { reveal: 'flip', forced: true });
  assert.deepEqual(pickReveal('?cheater=1&reveal=FLIP'), { reveal: 'flip', forced: true });
  assert.deepEqual(pickReveal('?reveal=redact'), { reveal: 'redact', forced: true });
});

test('pickReveal: missing or invalid ?reveal falls back to random (rng decides)', () => {
  const redact = (s) => pickReveal(s, () => 0);
  const flip = (s) => pickReveal(s, () => 0.5);
  for (const s of ['', '?cheater=1', '?reveal=', '?reveal=sideways', '?reveal=unicorn', '?other=1']) {
    assert.deepEqual(redact(s), { reveal: 'redact', forced: false }, s);
    assert.deepEqual(flip(s), { reveal: 'flip', forced: false }, s);
  }
  assert.equal(pickReveal('', () => 0.499999).reveal, 'redact');
  assert.equal(pickReveal('', () => 0.5).reveal, 'flip');
});

test('pickReveal: a real random run lands on both reveals, roughly evenly', () => {
  const n = 400;
  const counts = { redact: 0, flip: 0 };
  for (let i = 0; i < n; i++) {
    const p = pickReveal('');
    assert.equal(p.forced, false);
    assert.ok(REVEALS.includes(p.reveal), p.reveal);
    counts[p.reveal]++;
  }
  // 50/50 binomial: P(one side < 30%) of 400 is vanishingly small if the source is fair.
  assert.ok(counts.redact >= 0.3 * n && counts.flip >= 0.3 * n, `lopsided: ${JSON.stringify(counts)}`);
});

test('mergeLines: boxes on one line join, separate lines stay apart, empty boxes drop', () => {
  const lines = mergeLines([box(10, 10, 100, 20), box(112, 11, 50, 20), box(10, 40, 80, 20), box(0, 0, 0, 20)]);
  assert.equal(lines.length, 2);
  assert.deepEqual([lines[0].x, lines[0].y, lines[0].w], [10, 10, 152]);
  assert.equal(lines[1].y, 40);
});

test('mergeLines: a gap wider than a space starts a new bar', () => {
  assert.equal(mergeLines([box(0, 0, 50, 20), box(80, 0, 50, 20)]).length, 2);
});

const target = { x: 400, y: 300, w: 640, h: 56 };
const view = { vw: 1440, vh: 900, target };

test('planBars: each bar lands centred on the stamp bar (right-edge origin) and never grows', () => {
  const [b] = planBars([{ x: 100, y: 120, w: 300, h: 30, c: 'rgb(1,2,3)' }], view);
  assert.ok(b.gs > 0 && b.gs <= 1 && b.gy > 0 && b.gy <= 1);
  const right = 100 + 300;
  const centreX = right - (300 * b.gs) / 2 + b.dx;
  assert.ok(Math.abs(centreX - (target.x + target.w / 2)) < 0.2, `x centre ${centreX}`);
  const centreY = 120 + 15 + b.dy;
  assert.ok(Math.abs(centreY - (target.y + target.h / 2)) <= 8, `y centre ${centreY}`);
  assert.equal(b.c, 'rgb(1,2,3)');
});

test('planBars: wide bars shrink to fit inside the stamp bar, tall bars gather as thin strips', () => {
  const [wide] = planBars([{ x: 20, y: 100, w: 1200, h: 80 }], view);
  assert.ok(1200 * wide.gs <= target.w * 0.7 + 0.5);
  assert.ok(80 * wide.gy <= 8.1);
});

test('planBars: off-screen and sliver boxes are dropped, partially visible ones are clipped to the viewport', () => {
  const plan = planBars([
    { x: 10, y: 1000, w: 100, h: 20 },   // below the fold
    { x: 10, y: -60, w: 100, h: 20 },    // above
    { x: 10, y: 10, w: 4, h: 20 },       // sliver
    { x: 1400, y: 10, w: 200, h: 20 },   // runs off the right edge
  ], view);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].x + plan[0].w, 1440);
});

test('planBars: capped, keeping the biggest bars, in reading order', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ x: 10 + (i % 10) * 100, y: 10 + Math.floor(i / 10) * 20, w: 40 + i, h: 12 }));
  const plan = planBars(many, view);
  assert.equal(plan.length, MAX_BARS);
  assert.ok(plan.every((b, i) => i === 0 || plan[i - 1].y <= b.y));
});

test('planBars: nothing to cover is fine', () => {
  assert.deepEqual(planBars([], view), []);
});
