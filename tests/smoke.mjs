// Smoke test: loads the site in headless Chrome at desktop and mobile sizes,
// waits for the file to close, and checks the promises the page makes:
//   - no console errors or warnings
//   - every request goes to the page's own origin
//   - no cookies, nothing in localStorage / sessionStorage
//   - noindex meta present; verdict rendered; every card settled
// Optional screenshots with SHOTS=/path.
//   python3 -m http.server 8765 &   then   BASE=http://localhost:8765/ node tests/smoke.mjs
import { createRequire } from 'node:module';

// playwright-core is installed in tools/ (dev-only); resolve it from there.
const { chromium } = createRequire(new URL('../tools/package.json', import.meta.url))('playwright-core');

const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
let failed = 0;
const fail = (m) => { failed++; console.log('  FAIL', m); };
const ok = (m) => console.log('  ok  ', m);

for (const vp of [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'mobile', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
]) {
  console.log(`\n${vp.name}`);
  const ctx = await browser.newContext({ ...vp, reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const logs = [];
  const reqs = [];
  // Chrome prints "No available adapters." when WebGPU has no GPU (headless,
  // some Linux setups). It comes from the browser, not this page's code.
  const KNOWN = [/^No available adapters\.$/];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !KNOWN.some((r) => r.test(m.text()))) logs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
  page.on('request', (r) => reqs.push(r.url()));
  await page.goto(BASE + (process.env.QS || ''), { waitUntil: 'load' });
  if (SHOTS) await page.waitForTimeout(1800), await page.screenshot({ path: `${SHOTS}/${vp.name}-01-hero.png` });
  await page.waitForSelector('.verdict__grid', { timeout: 20000 }).catch(() => fail('verdict never rendered'));

  const origin = new URL(BASE).origin;
  const foreign = reqs.filter((u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:'));
  foreign.length ? fail(`foreign requests: ${foreign.join(', ')}`) : ok(`${reqs.length} requests, all same-origin`);
  const robots = await page.getAttribute('meta[name=robots]', 'content');
  robots === 'noindex,nofollow' ? ok('noindex meta') : fail(`robots meta: ${robots}`);
  const cookies = await ctx.cookies();
  cookies.length ? fail(`cookies set: ${cookies.length}`) : ok('no cookies');
  const stored = await page.evaluate(() => localStorage.length + sessionStorage.length);
  stored ? fail(`storage keys: ${stored}`) : ok('no local/session storage');
  const states = await page.$$eval('.card', (els) => els.map((e) => e.dataset.state));
  const pending = states.filter((s) => s === 'pending').length;
  pending ? fail(`${pending} cards still pending`) : ok(`${states.length} cards settled (${states.filter((s) => s === 'absent').length} not exposed)`);
  const bits = await page.textContent('#m-bits');
  ok(`bits ${bits}, one in ${await page.textContent('#m-crowd')}`);

  if (SHOTS) {
    const shot = async (sel, name) => { const el = await page.$(sel); if (!el) return fail(`missing ${sel}`); await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/${vp.name}-${name}.png` }); };
    await shot('#file', '02-file-index');
    await shot('#ex-graphics .cards', '03-dossier-graphics');
    await shot('#sig-webgl-renderer', '04-signal-card');
    await page.mouse.move(100, 300); for (let i = 0; i < 30; i++) await page.mouse.move(100 + i * 17, 300 + Math.sin(i) * 40);
    await page.click('#typing-box').catch(() => {}); await page.keyboard.type('the quick brown fox', { delay: 90 });
    await shot('#behaviour', '05-behaviour-live');
    await shot('#verdict', '06-verdict');
    await shot('.defend', '07-what-you-can-do');
    await shot('#transparency', '08-transparency');
    await page.fill('#from-input', 'Kartik');
    await page.click('#qr-btn');
    await shot('#share', '09-share');
    await page.locator('#qr-panel').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-10-share-qr.png` });
    await page.screenshot({ path: `${SHOTS}/${vp.name}-00-fullpage.png`, fullPage: true });
  }
  logs.length ? fail(`console:\n    ${logs.join('\n    ')}`) : ok('clean console');
  await ctx.close();
}
await browser.close();
console.log(failed ? `\n${failed} failure(s)` : '\nall checks passed');
process.exit(failed ? 1 : 0);
