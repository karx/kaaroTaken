// The re-probe contract on the signal registry: re-probeable signals declare the API they call (`how`) and get a
// rerun() that is the same probe as collect(); the static ones declare nothing, so their cards offer nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGNALS } from '../src/signals/index.js';

const STATIC = ['net.latency', 'net.webrtc', 'arrival.referrer', 'arrival.history'];

test('static signals have no how and no rerun', () => {
  for (const id of STATIC) {
    const s = SIGNALS.find((x) => x.id === id);
    assert.ok(s, id);
    assert.equal(s.how, undefined, `${id} must stay static`);
    assert.equal(s.rerun, undefined, `${id} must stay static`);
  }
});

test('every other signal is re-probeable and says how', () => {
  const rest = SIGNALS.filter((s) => !STATIC.includes(s.id));
  assert.equal(rest.length, SIGNALS.length - STATIC.length);
  for (const s of rest) {
    assert.equal(typeof s.rerun, 'function', `${s.id} needs rerun()`);
    assert.ok(typeof s.how === 'string' ? s.how.length > 8 : typeof s.how === 'function', `${s.id} needs a how line`);
    assert.ok(!/\$\{|undefined/.test(s.how), `${s.id}: how should be fully rendered (${s.how})`);
  }
});

test('how lines never ask for a permission', () => {
  for (const s of SIGNALS.filter((x) => x.how)) {
    assert.ok(!/getUserMedia|geolocation\.get|requestPermission|Notification\.request|requestDevice|\.requestMIDIAccess/.test(s.how), s.id);
  }
});

test('the default rerun is the signal’s own collect()', async () => {
  const s = SIGNALS.find((x) => x.id === 'hw.cores');
  const a = await s.collect();
  const b = await s.rerun();
  assert.deepEqual(b?.value, a?.value);
});
