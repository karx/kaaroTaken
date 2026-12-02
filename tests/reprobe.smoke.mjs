// Browser test for "Re-measure" on the signal cards, end to end:
//   click re-runs that signal's own probe → "Re-reading…" state → fresh value, "Same as before"/"Changed" tag and a
//   "How: <API>" line. Static cards (network probes, one-shot facts, IP-like values) offer nothing.
// Also checks the promises: no requests, nothing stored, no permission prompts, keyboard, 44px targets, 2px focus,
// polite live region carries the fresh value only, reduced motion means no animation.
//   python3 -m http.server 8765 &   then   BASE=http://localhost:8765/ node tests/reprobe.smoke.mjs   (REDUCED=1 too)
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../tools/package.json', import.meta.url))('playwright-core');

const BASE = process.env.BASE || 'http://localhost:8765/';
const REDUCED = process.env.REDUCED === '1';
const SHOTS = process.env.SHOTS || '';
const STATIC = ['net.latency', 'net.webrtc', 'arrival.referrer', 'arrival.history'];
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
let failed = 0;
const fail = (m) => { failed++; console.log('  FAIL', m); };
const ok = (m) => console.log('  ok  ', m);
const check = (cond, m) => (cond ? ok(m) : fail(m));
const sel = (id) => `#sig-${id.replace(/\./g, '-')}`;

for (const vp of [
  { name: 'desktop', o: { viewport: { width: 1440, height: 900 } } },
  { name: 'mobile', o: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
]) {
  console.log(`\n${vp.name}${REDUCED ? ' (reduced motion)' : ''}`);
  const ctx = await browser.newContext({ ...vp.o, reducedMotion: REDUCED ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const reqs = []; const logs = []; const dialogs = [];
  page.on('request', (r) => reqs.push(r.url()));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/^No available adapters\.$/.test(m.text())) logs.push(m.text()); });
  page.on('pageerror', (e) => logs.push(e.message));
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('.verdict__grid', { timeout: 30000 });
  await page.waitForSelector('.card__probe:not([hidden])', { timeout: 10000 });

  // which cards offer it
  const cards = await page.$$eval('.card', (els) => els.map((e) => ({ id: e.id, state: e.dataset.state, btn: !!e.querySelector('.card__reread'), shown: !!e.querySelector('.card__probe:not([hidden])') })));
  const wanted = (c) => !STATIC.some((s) => c.id === `sig-${s.replace(/\./g, '-')}`);
  check(cards.filter((c) => STATIC.some((s) => c.id === `sig-${s.replace(/\./g, '-')}`)).every((c) => !c.btn), `static cards have no button (${STATIC.join(', ')})`);
  check(cards.filter((c) => wanted(c) && c.state === 'ready').every((c) => c.shown), `every exposed re-probeable card offers it (${cards.filter((c) => c.shown).length} of ${cards.length})`);
  check(cards.filter((c) => c.state === 'absent').every((c) => !c.shown), 'cards the browser did not expose offer nothing');
  const names = await page.$$eval('.card__reread', (b) => b.map((x) => x.getAttribute('aria-label')));
  check(names.every((n) => /^Re-measure .+/.test(n)) && new Set(names).size === names.length, 'accessible names are unique: “Re-measure <signal>”');

  const codeBefore = await page.inputValue('#drift-code');
  const permsBefore = await page.evaluate(async () => Promise.all(['geolocation', 'notifications', 'camera', 'microphone'].map(async (n) => (await navigator.permissions.query({ name: n })).state)));
  const reqsBefore = reqs.length;

  // canvas: busy state, then fresh value + tag + How, live region = fresh value only
  const c = sel('canvas.hash');
  await page.$eval(c, (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = await page.$eval(`${c} .card__reread`, (b) => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height }; });
  check(box.h >= 44, `target is ≥44px tall (${Math.round(box.h)}px)`);
  const accent = await page.$eval(`${c} .card__reread`, (b) => getComputedStyle(b).backgroundColor);
  check(accent !== 'rgb(255, 102, 0)', 'secondary styling, not the orange action');
  await page.waitForFunction((cs) => !/█/.test(document.querySelector(`${cs} .card__value`).textContent), c, { timeout: 8000 });
  const valueBefore = await page.textContent(`${c} .card__value`);
  await page.click(`${c} .card__reread`);
  const busy = await page.$eval(c, (e) => ({ state: e.dataset.reread, label: e.querySelector('.card__reread span').textContent, aria: e.querySelector('.card__reread').getAttribute('aria-disabled'), anim: getComputedStyle(e.querySelector('.card__value')).animationName }));
  check(busy.state === 'busy' && /Re-reading/.test(busy.label) && busy.aria === 'true', `“Re-reading…” state shows (${busy.label})`);
  check(REDUCED ? busy.anim === 'none' : true, REDUCED ? 'reduced motion: no animation while re-reading' : 'motion allowed');
  await page.waitForFunction((cs) => !document.querySelector(cs).dataset.reread, c);
  const res = await page.$eval(c, (e) => ({ value: e.querySelector('.card__value').textContent, tag: e.querySelector('.card__reread-out .k-tag')?.textContent, how: e.querySelector('.card__how')?.textContent, live: e.querySelector('[aria-live]').textContent, busy: e.querySelector('.card__reread').hasAttribute('aria-disabled'), liveIn: e.querySelector('[aria-live]').closest('.card__reread-out') }));
  check(res.tag === 'Same as before', `fresh read of the same canvas says “${res.tag}”`);
  check(/toDataURL/.test(res.how) && /280×60/.test(res.how), `How line names the API (“${res.how}”)`);
  check(res.value === valueBefore && res.live === res.value, 'live region holds the fresh value only');
  check(!res.busy && !res.liveIn, 'button is usable again; the live region is not the How/tag line');

  // a value that really moves: resize the window, re-measure "Window and orientation"
  const w = sel('screen.window');
  await page.$eval(w, (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForFunction((cs) => document.querySelector(cs).dataset.seen && !document.querySelector(`${cs} .card__value`).classList.contains('redact') && !/█/.test(document.querySelector(`${cs} .card__value`).textContent), w, { timeout: 8000 });
  const wBefore = await page.textContent(`${w} .card__value`);
  await page.setViewportSize({ width: vp.o.viewport.width - 37, height: vp.o.viewport.height - 21 });
  await page.click(`${w} .card__reread`);
  await page.waitForFunction((cs) => document.querySelector(cs).querySelector('.card__reread-out .k-tag'), w);
  const wAfter = await page.$eval(w, (e) => ({ v: e.querySelector('.card__value').textContent, t: e.querySelector('.k-tag').textContent, how: e.querySelector('.card__how').textContent }));
  check(wAfter.t === 'Changed' && wAfter.v !== wBefore, `after a resize: “${wBefore}” → “${wAfter.v}” tagged ${wAfter.t}`);
  check(/innerWidth/.test(wAfter.how), `How: ${wAfter.how}`);
  await page.setViewportSize(vp.o.viewport);
  await page.waitForTimeout(150);

  // keyboard: focus ring and Enter
  const k = sel('hw.cores');
  await page.$eval(k, (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.keyboard.press('Shift');
  await page.focus(`${k} .card__reread`);
  const ring = await page.$eval(`${k} .card__reread`, (b) => getComputedStyle(b).outlineWidth);
  check(ring === '2px', `focus ring is 2px (${ring})`);
  await page.keyboard.press('Enter');
  await page.waitForFunction((cs) => document.querySelector(cs).querySelector('.card__reread-out .k-tag'), k);
  check(/hardwareConcurrency/.test(await page.textContent(`${k} .card__how`)), 'Enter re-measures from the keyboard (How: navigator.hardwareConcurrency)');
  check(await page.$eval(`${k} .card__reread`, (b) => document.activeElement === b), 'focus stays on the button');

  if (vp.name === 'desktop') {
    // every re-probeable card, one after another
    const ids = await page.$$eval('.card__probe:not([hidden])', (els) => els.map((e) => e.closest('.card').id));
    const bad = [];
    for (const id of ids) {
      await page.$eval(`#${id}`, (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.click(`#${id} .card__reread`);
      await page.waitForFunction((i) => !document.getElementById(i).dataset.reread, id, { timeout: 12000 });
      const r = await page.$eval(`#${id}`, (e) => ({ tag: e.querySelector('.card__reread-out .k-tag')?.textContent, how: e.querySelector('.card__how')?.textContent || '', val: e.querySelector('.card__value').textContent }));
      if (!/Same as before|Changed/.test(r.tag || '') || !/^How: .{6,}/.test(r.how) || !r.val.trim()) bad.push(`${id}: ${r.tag} / ${r.how} / ${r.val.slice(0, 20)}`);
    }
    check(!bad.length, `all ${ids.length} re-probes return a value, a tag and a How line${bad.length ? ' — ' + bad.join(' | ') : ''}`);
  }

  // promises
  const o = new URL(BASE).origin;
  check(reqs.length === reqsBefore || reqs.slice(reqsBefore).every((u) => u.startsWith('data:') || u.startsWith('blob:')), `no requests during re-probes (${reqs.length - reqsBefore} new)`);
  check(!reqs.some((u) => !u.startsWith(o) && !u.startsWith('data:') && !u.startsWith('blob:')), 'only same-origin requests, ever');
  check((await ctx.cookies()).length === 0, 'no cookies');
  check((await page.evaluate(() => localStorage.length + sessionStorage.length)) === 0, 'nothing in local/session storage');
  const permsAfter = await page.evaluate(async () => Promise.all(['geolocation', 'notifications', 'camera', 'microphone'].map(async (n) => (await navigator.permissions.query({ name: n })).state)));
  check(JSON.stringify(permsBefore) === JSON.stringify(permsAfter) && !dialogs.length, `no permission prompts (${permsAfter.join('/')})`);
  check((await page.inputValue('#drift-code')) === codeBefore, 're-probing leaves the fingerprint code (the file as closed) untouched');
  check(!logs.length, `clean console${logs.length ? ': ' + logs.join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(failed ? `\n${failed} failure(s)` : '\nall checks passed');
process.exit(failed ? 1 : 0);
