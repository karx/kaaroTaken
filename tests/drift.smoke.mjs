// Browser test for the drift check, end to end:
//   visit A makes a code  →  visit B (other viewport + time zone) pastes it and sees a real diff
//   →  visit C (same settings, fresh context, like a private window) mostly matches.
// Also checks the promises: hashes only in the code, nothing stored, nothing leaves the origin,
// bad codes are handled. Optional screenshots: SHOTS=/path (desktop-/mobile- drift shots).
//   python3 -m http.server 8765 &   then   BASE=http://localhost:8765/ node tests/drift.smoke.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../tools/package.json', import.meta.url))('playwright-core');

const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
let failed = 0;
const fail = (m) => { failed++; console.log('  FAIL', m); };
const ok = (m) => console.log('  ok  ', m);
const check = (cond, m) => (cond ? ok(m) : fail(m));

async function visit(base, over = {}) {
  const ctx = await browser.newContext({ ...base, ...over, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const reqs = []; const logs = [];
  page.on('request', (r) => reqs.push(r.url()));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/^No available adapters\.$/.test(m.text())) logs.push(m.text()); });
  page.on('pageerror', (e) => logs.push(e.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#drift:not([hidden]) #drift-code', { timeout: 30000, state: 'attached' });
  await page.waitForFunction(() => document.getElementById('drift-code').value.startsWith('KT1.'), null, { timeout: 30000 });
  return { ctx, page, reqs, logs, code: await page.inputValue('#drift-code') };
}
async function compare(page, code) {
  await page.fill('#drift-input', code);
  await page.click('#drift-compare');
  await page.waitForSelector('.drift__summary, .drift__error');
}
const rowsIn = (page, state) => page.$$eval(`.drift__row[data-state="${state}"] .drift__label`, (els) => els.map((e) => e.textContent));
const shot = async (page, name, sel = '#drift') => {
  if (!SHOTS) return;
  await page.$eval(sel, (e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

for (const vp of [
  { name: 'desktop', a: { viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Calcutta' }, b: { viewport: { width: 1280, height: 720 }, timezoneId: 'Europe/Berlin' } },
  { name: 'mobile', a: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, timezoneId: 'Asia/Calcutta' }, b: { viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, timezoneId: 'Europe/Berlin' } },
]) {
  console.log(`\n${vp.name}`);
  const A = await visit(vp.a);
  check(/^KT1(\.[0-9a-f]{4,12}|\.[0-9a-f]{6}|\.-)+$/.test(A.code), `code is versioned hex only (${A.code.length} chars)`);
  for (const leak of ['Calcutta', 'Asia', 'Chrome', 'Linux', 'Google', String(vp.a.viewport.width)]) if (A.code.includes(leak)) fail(`code leaks “${leak}”`);
  ok('no raw values in the code');

  await A.page.click('#drift-copy');
  await A.page.waitForFunction(() => /Copied/.test(document.getElementById('drift-copy-status').textContent));
  const clip = await A.page.evaluate(() => navigator.clipboard.readText());
  check(clip === A.code, 'Copy fingerprint puts exactly the code on the clipboard');
  check((await A.page.textContent('#drift-copy')).trim() === 'Copied', 'button confirms with “Copied”');

  await compare(A.page, A.code);
  const self = await A.page.textContent('.drift__summary');
  check(/^(\d+) of \1 signals matched/.test(self), `a code compared with itself matches everything (“${self}”)`);

  await compare(A.page, 'not a code');
  check((await A.page.textContent('.drift__error')).includes('does not look like'), 'garbage is refused with a sentence');
  await compare(A.page, A.code.slice(0, -2));
  check(/checksum|too short/.test(await A.page.textContent('.drift__error')), 'truncated code is refused');

  const B = await visit(vp.a, vp.b);
  await compare(B.page, A.code);
  const sum = await B.page.textContent('.drift__summary');
  const changed = await rowsIn(B.page, 'changed');
  ok(`other viewport + time zone: “${sum}”`);
  ok(`changed: ${changed.join(', ')}`);
  check(/^\d+ of \d+ signals matched/.test(sum), 'summary reads “N of M signals matched”');
  check(changed.some((l) => /window|viewport/i.test(l)) || (await B.page.$$eval('.drift__block[data-kind="volatile"] .drift__row[data-state="changed"]', (e) => e.length)) > 0, 'a volatile attribute (window size) shows as changed');
  check(changed.some((l) => /zone|time/i.test(l)), 'the time zone shows as changed');
  check((await B.page.$$eval('.drift__block[data-kind="volatile"] .drift__why', (e) => e.length)) > 0, 'volatile rows say why they wander');
  const nowTz = await B.page.$$eval('.drift__row[data-state="changed"]', (rows) => rows.filter((r) => /Time zone/.test(r.querySelector('.drift__label').textContent)).map((r) => r.querySelector('.drift__now')?.textContent || ''));
  check(nowTz.length === 1 && /Europe\/Berlin/.test(nowTz[0]), `changed rows show the current raw value (“${nowTz[0] || ''}”)`);
  check(!B.code.includes('Berlin') && !B.code.includes('Europe'), 'the raw value is on screen but not in the copied code');
  check((await B.page.$$eval('.drift__row[data-state="same"] .drift__now', (e) => e.length)) === 0, 'matched rows carry no value line');
  await shot(B.page, `${vp.name}-drift-diff`);

  const C = await visit(vp.a);
  await compare(C.page, A.code);
  const c = await C.page.textContent('.drift__summary');
  const outcome = await C.page.getAttribute('.drift__summary', 'data-outcome');
  ok(`fresh context, same settings: “${c}” (${outcome}); changed: ${(await rowsIn(C.page, 'changed')).join(', ') || 'none'}`);
  check(outcome === 'same' || outcome === 'likely', 'same browser in a fresh context would still be recognised');

  await shot(A.page, `${vp.name}-drift-copy`);
  for (const [n, v] of [['A', A], ['B', B], ['C', C]]) {
    const o = new URL(BASE).origin;
    const foreign = v.reqs.filter((u) => !u.startsWith(o) && !u.startsWith('data:') && !u.startsWith('blob:'));
    if (foreign.length) fail(`${n}: foreign requests ${foreign.join(', ')}`);
    if ((await v.ctx.cookies()).length) fail(`${n}: cookies set`);
    if (await v.page.evaluate(() => localStorage.length + sessionStorage.length)) fail(`${n}: storage written`);
    if (new URL(v.page.url()).search || new URL(v.page.url()).hash.includes('KT1')) fail(`${n}: code leaked into the URL`);
    if (v.logs.length) fail(`${n}: console ${v.logs.join(' | ')}`);
  }
  ok('nothing stored, nothing in the URL, only same-origin requests, clean console');
  for (const v of [A, B, C]) await v.ctx.close();
}
await browser.close();
console.log(failed ? `\n${failed} failure(s)` : '\nall checks passed');
process.exit(failed ? 1 : 0);
