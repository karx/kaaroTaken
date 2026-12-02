// Smoke test: loads the site in headless Chrome at desktop and mobile sizes,
// waits for the file to close, and checks the promises the page makes:
//   - no console errors or warnings
//   - every request goes to the page's own origin
//   - no cookies, nothing in localStorage / sessionStorage
//   - noindex meta present; verdict rendered; every card settled
// Optional screenshots with SHOTS=/path.
//   python3 -m http.server 8765 &   then   BASE=http://localhost:8765/ node tests/smoke.mjs
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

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

  // Share card: a real PNG, built locally, regenerated from the filtered selection.
  {
    const png = async () => {
      const [d] = await Promise.all([page.waitForEvent('download'), page.click('#card-download')]);
      const buf = await readFile(await d.path());
      const sig = buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
      return { buf, sig, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), name: d.suggestedFilename() };
    };
    await page.waitForSelector('#card-preview[data-ready="1"]', { timeout: 15000 }).catch(() => fail('snapshot preview never became ready'));
    const total = await page.$$eval('#card-fields input', (i) => i.length);
    const on = await page.$$eval('#card-fields input:checked', (i) => i.length);
    const onIds = await page.$$eval('#card-fields input:checked', (i) => i.map((e) => e.dataset.field));
    total >= 8 && on === 1 && onIds[0] === 'browser' ? ok(`safe defaults: ${total} lines offered, only browser + OS on`) : fail(`defaults: ${on}/${total} on (${onIds})`);
    const unlabelled = await page.$$eval('#card-fields input', (els) => els.filter((e) => !e.labels.length || !e.getAttribute('aria-describedby')).length);
    unlabelled ? fail(`${unlabelled} card switches lack a label or description`) : ok('card switches are labelled and described');
    const a = await png();
    const scale = Math.min(3, Math.max(2, Math.ceil(vp.deviceScaleFactor)));
    a.sig && a.w === 1200 * scale && a.h === 630 * scale && a.name === 'kaaro-taken-snapshot.png' ? ok(`snapshot PNG is real: ${a.w}×${a.h}, ${(a.buf.length / 1024).toFixed(0)} kB`) : fail(`snapshot PNG wrong: sig=${a.sig} ${a.w}×${a.h} ${a.name}`);
    const before = await page.getAttribute('#card-preview', 'src');
    await page.locator('#card-field-city').check();
    await page.locator('#card-field-gpu').check().catch(() => {});
    await page.waitForFunction((src) => document.getElementById('card-preview').src !== src, before, { timeout: 10000 }).catch(() => fail('preview did not regenerate after a toggle'));
    await page.waitForTimeout(400);
    const status = await page.textContent('#card-status');
    /withheld/.test(status) && !/ 0 withheld/.test(status) && /snapshot/i.test(status) ? ok(`toggle regenerates the snapshot (“${status.trim()}”)`) : fail(`status after toggle: ${status}`);
    const b = await png();
    b.sig && !b.buf.equals(a.buf) ? ok('PNG changed after switching lines on') : fail('PNG did not change after switching lines on');
    await page.locator('#card-field-language').focus();
    await page.keyboard.press('Space');
    (await page.locator('#card-field-language').isChecked()) ? ok('switches toggle from the keyboard (Space)') : fail('Space did not toggle a switch');
    // One unified flow: signature, switches and send actions live in a single "Pass it on" section.
    const ids = await page.$$eval('#share button, #share input', (els) => els.map((e) => e.id).filter(Boolean).filter((i) => !i.startsWith('card-field-')).sort());
    const expected = ['card-all', 'card-attach', 'card-download', 'card-name', 'card-none', 'card-share', 'copy-btn', 'qr-btn'];
    JSON.stringify(ids) === JSON.stringify(expected) ? ok('Pass it on is one composer (attach, sign, choose, one action row)') : fail(`share controls: ${ids}`);
    (await page.$$('#from-input, #from-preview, #card-section, #share-btn, #snap-title')).length ? fail('old separate share entry points still present') : ok('no separate share entry points');
    // Page structure: What you can do → Share → Transparency (same #transparency anchor), one orange hand-off, one ending.
    const order = await page.$$eval('main > section', (els) => els.map((e) => e.id));
    const at = (id) => order.indexOf(id);
    at('verdict') >= 0 && at('verdict') < at('share') && at('share') < at('transparency') && at('transparency') === order.length - 1 ? ok(`section order: ${order.join(' → ')}`) : fail(`section order: ${order}`);
    (await page.$$('.defend__next a.k-btn--accent[href="#share"]')).length === 1 ? ok('“What you can do about it” ends with one “Show someone their file” action') : fail('missing hand-off from what-you-can-do to share');
    (await page.$$('#share a[href="#transparency"]')).length === 1 ? ok('share links to “How this stays private” (#transparency)') : fail('no How this stays private link in share');
    const headings = await page.$$eval('#share h1, #share h2, #share h3', (els) => els.map((e) => `${e.tagName.toLowerCase()}#${e.id}`));
    JSON.stringify(headings) === JSON.stringify(['h2#share-title']) ? ok('one heading in Pass it on (no second section title)') : fail(`share headings: ${headings}`);
    const split = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#share .share__actions')];
      return {
        actionRows: rows.length,
        actionIds: rows[0] ? [...rows[0].querySelectorAll('button')].map((b) => b.id) : [],
        leftover: !!document.querySelector('#share .share__link, #share .share__snap, #snap-title, #share-btn'),
      };
    });
    !split.leftover && split.actionRows === 1 && JSON.stringify(split.actionIds) === JSON.stringify(['card-share', 'copy-btn', 'card-download', 'qr-btn'])
      ? ok('one action row: Share, Copy link, Save PNG, QR') : fail(`action row: ${JSON.stringify(split)}`);
    const lead = await page.textContent('#share .section-lede');
    /They.ll get their own file, not yours/.test(lead) && !/Send the link\./.test(lead) ? ok('lede keeps the key line as a subline, not a section header') : fail(`share lede: ${lead}`);
    const attachOn = await page.isChecked('#card-attach');
    const attachedAttr = await page.getAttribute('.share__preview', 'data-attached');
    attachOn && attachedAttr === '1' ? ok('Attach my snapshot starts on') : fail(`attach default: checked=${attachOn} data-attached=${attachedAttr}`);
    await page.uncheck('#card-attach');
    const offAttr = await page.getAttribute('.share__preview', 'data-attached');
    const cap = await page.textContent('#card-caption');
    offAttr === '0' && /won.t|without this snapshot|Attach is off/i.test(cap) ? ok('turning Attach off marks the preview as not included') : fail(`attach off: data-attached=${offAttr} caption=${cap}`);
    await page.check('#card-attach');
    (await page.getAttribute('.share__preview', 'data-attached')) === '1' ? ok('Attach can be switched back on') : fail('could not re-attach');
    const shareText = await page.evaluate(() => document.getElementById('share').innerText + ' ' + [...document.querySelectorAll('#share [alt]')].map((e) => e.alt).join(' '));
    /\bcards?\b/i.test(shareText.replace(/\bgraphics card\b/ig, '')) ? fail('share still says “card” for the link preview or snapshot') : ok('share copy keeps “link preview” and “snapshot” distinct (no “card”)');
    // Signature: rendered onto the card, never in the link or any request.
    const SIG = 'Zed <b>Quux</b>';
    const beforeSig = await png();
    await page.fill('#card-name', SIG);
    await page.waitForFunction(() => document.getElementById('card-preview').dataset.signed === '1', null, { timeout: 10000 }).catch(() => fail('signature never reached the snapshot'));
    await page.waitForTimeout(300);
    const withSig = await png();
    withSig.sig && !withSig.buf.equals(beforeSig.buf) ? ok('signing changes the PNG') : fail('PNG did not change after signing');
    const shownUrl = await page.textContent('#share-url');
    /Zed|Quux|\?/.test(shownUrl) ? fail(`link carries more than the site URL: ${shownUrl}`) : ok('signature is not in the link');
    await page.click('#copy-btn'); await page.waitForTimeout(200);
    const leaked = reqs.filter((u) => /Zed|Quux/i.test(decodeURIComponent(u)));
    leaked.length ? fail(`signature appeared in a request: ${leaked}`) : ok('signature never appears in any request');
    const maxlen = await page.getAttribute('#card-name', 'maxlength');
    await page.fill('#card-name', '');
    await page.waitForFunction(() => document.getElementById('card-preview').dataset.signed === '0', null, { timeout: 10000 }).catch(() => fail('clearing the name did not unsign the snapshot'));
    maxlen === '22' ? ok('name field capped at 22 characters') : fail(`maxlength ${maxlen}`);
    await page.click('#card-all');
    await page.waitForTimeout(500);
    const back = await page.$$eval('#card-fields input:checked', (i) => i.length);
    back === total ? ok('Show all restores every field') : fail(`Show all: ${back}/${total}`);
  }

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
    await page.fill('#card-name', 'Kartik');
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
