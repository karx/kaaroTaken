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
    // Diagnostics: window.kaaroTaken.report() is JSON, built on request, and never contains the signature.
    {
      const rep = await page.evaluate(() => JSON.stringify(window.kaaroTaken.report()));
      const r = JSON.parse(rep);
      /Zed|Quux/i.test(rep) ? fail('diagnostics report contains the signature') : ok('report() has no signature');
      r.signals?.length >= 30 && r.summary?.estimate && r.devtools?.results?.length >= 5 && r.events?.length > 10 && /Nothing was sent or stored/.test(r.notice)
        ? ok(`report(): ${r.signals.length} signals, ${r.devtools.results.length} heuristics, ${r.events.length} events, ${(rep.length / 1024).toFixed(0)} kB JSON`) : fail('report() is missing parts');
      (await page.$$('#cheater')).length ? fail('Cheater overlay appeared in a normal run (automation must not trigger it)') : ok('no overlay in a normal run');
    }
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
// ── Cheater overlay (spike): both reveals × both motion modes (forced trigger), then a simulated real detection ──
// ?reveal=redact|flip forces that reveal; no param (or an unknown one) picks one at random.
const MOVES = new Set(['transform', 'translate', 'rotate', 'scale']);
for (const [reveal, want] of [['redact', 'redact'], ['flip', 'flip'], ['', null], ['sideways', null]]) {
  for (const motion of ['no-preference', 'reduce']) {
    if (!['redact', 'flip'].includes(reveal) && motion === 'reduce') continue; // fallback cases: one mode is enough
    const calm = motion === 'reduce';
    const qs = `?cheater=1${reveal ? `&reveal=${reveal}` : ''}`;
    console.log(`\ncheater overlay · ${qs} → ${want} · ${calm ? 'prefers-reduced-motion: reduce' : 'motion allowed'}`);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: motion });
    const page = await ctx.newPage();
    const logs = []; const reqs = [];
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/^No available adapters\.$/.test(m.text())) logs.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
    page.on('request', (r) => reqs.push(r.url()));
    await page.goto(BASE + qs, { waitUntil: 'load' });
    await page.waitForSelector('#cheater', { timeout: 10000 }).catch(() => fail('overlay never appeared with ?cheater=1'));
    const attrs = await page.$eval('#cheater', (e) => ({ role: e.getAttribute('role'), modal: e.getAttribute('aria-modal'), motion: e.dataset.motion, reveal: e.dataset.reveal, labelled: !!document.getElementById(e.getAttribute('aria-labelledby')), described: !!document.getElementById(e.getAttribute('aria-describedby')) }));
    attrs.role === 'dialog' && attrs.modal === 'true' && attrs.labelled && attrs.described ? ok('overlay is a labelled, described modal dialog') : fail(`dialog attrs: ${JSON.stringify(attrs)}`);
    const expectedForced = want !== null;
    if (want) attrs.reveal === want ? ok(`data-reveal=${attrs.reveal} (forced)`) : fail(`data-reveal=${attrs.reveal}, wanted ${want}`);
    else (attrs.reveal === 'redact' || attrs.reveal === 'flip') ? ok(`data-reveal=${attrs.reveal} (random)`) : fail(`data-reveal=${attrs.reveal}, wanted redact or flip`);
    const picked = await page.evaluate(() => {
      const r = window.kaaroTaken.report();
      const ev = (r.events || []).filter((e) => e.ns === 'cheater' && e.msg === 'shown').pop();
      return { cheater: r.cheater, ev: ev?.data || null };
    });
    picked.cheater && picked.cheater.reveal === attrs.reveal && picked.cheater.forced === expectedForced
      ? ok(`report().cheater: ${JSON.stringify(picked.cheater)}`)
      : fail(`report().cheater: ${JSON.stringify(picked.cheater)}, overlay ${attrs.reveal}, forced should be ${expectedForced}`);
    picked.ev && picked.ev.reveal === attrs.reveal && picked.ev.forced === expectedForced
      ? ok(`logger: shown ${picked.ev.reveal}, forced=${picked.ev.forced}`)
      : fail(`logger shown event: ${JSON.stringify(picked.ev)}`);
    attrs.motion === (calm ? 'calm' : 'full') ? ok(`data-motion=${attrs.motion}`) : fail(`data-motion=${attrs.motion}`);
    const signal = await page.textContent('#cheater-signal');
    /^Signal: /.test(signal) ? ok(`signal line: “${signal.trim()}”`) : fail(`signal line: ${signal}`);
    (await page.$$('.cheater__flyer, .cheater__sweep, .cheater__spark, .cu')).length === 0 ? ok('no leftover flyer markup from the first motion pass') : fail('leftover flyer markup present');
    const ids = await page.evaluate(() => { const all = [...document.querySelectorAll('[id]')].map((e) => e.id); return all.filter((x, i) => all.indexOf(x) !== i); });
    ids.length ? fail(`duplicate ids (clone leaked ids): ${ids}`) : ok('no duplicate ids');
    // What is animating: only transform/opacity; reduced motion has no transform at all and no loops.
    const anim = await page.evaluate(() => {
      const list = document.getAnimations().filter((a) => a.effect?.target?.closest?.('.cheater') || a.effect?.target?.id === 'cheater');
      const props = new Set(); const names = new Set();
      for (const a of list) { names.add(a.animationName); for (const kf of a.effect.getKeyframes()) Object.keys(kf).forEach((k) => props.add(k)); }
      return { names: [...names], props: [...props], infinite: list.filter((a) => a.effect.getComputedTiming().iterations === Infinity).length, count: list.length };
    });
    const bad = anim.props.filter((k) => !['offset', 'easing', 'composite', 'computedOffset', 'transform', 'opacity'].includes(k));
    bad.length ? fail(`animates more than transform/opacity: ${bad}`) : ok(`animation properties: ${anim.props.filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).join(' + ')} only`);
    anim.infinite === 0 ? ok('no infinite loops') : fail(`${anim.infinite} infinite animations`);
    const moves = anim.props.some((k) => MOVES.has(k));
    if (calm) moves ? fail(`reduced motion still moves: ${JSON.stringify(anim)}`) : ok('reduced smooth motion: crossfades only (no transform in any keyframe)');
    else moves && anim.names.some((n) => (attrs.reveal === 'flip' ? /cheater-flip/ : /cheater-rbar/).test(n)) ? ok(`motion allowed: ${anim.names.filter((n) => /flip|rbar/.test(n)).join(', ')} running`) : fail(`full-motion animation missing: ${JSON.stringify(anim)}`);
    if (attrs.reveal === 'redact') {
      const r = await page.evaluate(() => ({ bars: document.querySelectorAll('.rbar').length, stamp: document.querySelector('.cheater__stamp')?.textContent, inView: [...document.querySelectorAll('.rbar')].every((b) => { const r = b.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; }) }));
      r.bars >= 1 && r.bars <= 56 && r.inView ? ok(`${r.bars} redaction bars laid over on-screen text`) : fail(`bars: ${JSON.stringify(r)}`);
      /^Subject is inspecting the file\.$/.test(r.stamp || '') ? ok('one stamp bar: “Subject is inspecting the file.”') : fail(`stamp: ${r.stamp}`);
    } else if (attrs.reveal === 'flip') {
      const r = await page.evaluate(() => ({ title: document.getElementById('cheater-title').textContent, no: document.querySelector('.cheater__back .exhibit__no')?.textContent, cards: document.querySelectorAll('.cheater__back .card').length, raw: document.querySelector('.cheater__back .card__raw pre')?.textContent || '', backface: getComputedStyle(document.querySelector('.cheater__face--front')).backfaceVisibility, front: document.querySelector('.cheater__face--front').inert, copy: !!document.querySelector('.cheater__back #cheater-copy'), close: document.querySelector('.cheater__back #cheater-close')?.textContent }));
      r.no === 'Exhibit 0' && /You, looking/.test(r.title) && r.cards >= 1 && /via/.test(r.raw) && r.copy ? ok(`back face: ${r.no}, “${r.title}”, ${r.cards} signal card(s) with raw measurement, Copy diagnostics`) : fail(`back face: ${JSON.stringify(r)}`);
      r.backface === 'hidden' && r.front ? ok('front face is backface-hidden and inert') : fail(`front face: ${JSON.stringify(r)}`);
      r.close === 'Flip it back' ? ok('a way to flip back: “Flip it back”') : fail(`close label: ${r.close}`);
    }
    (await page.evaluate(() => document.activeElement?.id)) === 'cheater-close' ? ok('focus moves into the dialog') : fail('focus did not move into the dialog');
    (await page.evaluate(() => document.querySelector('main').inert)) ? ok('page behind is inert') : fail('page behind is not inert');
    (await page.evaluate(() => !!document.getElementById('cheater-announce'))) ? ok('aria-live announcement region present') : fail('no aria-live region');
    let escaped = 0;
    for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); if (!(await page.evaluate(() => document.getElementById('cheater').contains(document.activeElement) && !document.activeElement.closest('[inert]')))) escaped++; }
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Shift+Tab'); if (!(await page.evaluate(() => document.getElementById('cheater').contains(document.activeElement) && !document.activeElement.closest('[inert]')))) escaped++; }
    escaped ? fail(`focus escaped the dialog ${escaped}×`) : ok('focus is trapped (Tab and Shift+Tab)');
    if (!calm && reveal) {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const switched = await page.waitForFunction(() => document.getElementById('cheater')?.dataset.motion === 'calm', { timeout: 2000 }).then(() => true).catch(() => false);
      switched ? ok('live prefers-reduced-motion change sets data-motion=calm') : fail('live reduced-motion change was not honoured');
      await page.waitForTimeout(300);
      const moved = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.cheater')).some((a) => a.effect.getKeyframes().some((k) => 'transform' in k)));
      moved ? fail('still animating transform after live calm') : ok('after the live switch nothing moves (transform-free crossfades)');
    }
    await page.click('#cheater .cheater__why summary');
    /Window size delta|Forced/.test(await page.textContent('#cheater .cheater__why')) || attrs.reveal === 'flip' ? ok('“How we know” opens') : fail('How we know is empty');
    await page.keyboard.press('Escape');
    const gone = await page.waitForFunction(() => !document.getElementById('cheater'), { timeout: 3000 }).then(() => true).catch(() => false);
    gone && !(await page.evaluate(() => document.querySelector('main').inert)) ? ok('Esc dismisses (after the leave animation) and un-inerts the page') : fail('Esc did not dismiss');
    await page.evaluate(() => window.kaaroTaken.devtools.simulate('forced')); await page.waitForTimeout(400);
    (await page.$$('#cheater')).length === 0 ? ok('shown once per page load (in memory only)') : fail('overlay re-opened after dismissal');
    // the dismiss button path
    const page2 = await ctx.newPage();
    await page2.goto(BASE + qs); await page2.waitForSelector('#cheater');
    if (attrs.reveal === 'flip' && !calm) {
      const rev = await page2.evaluate(() => { document.getElementById('cheater-close').click(); const leaf = document.querySelector('.cheater__leaf'); return leaf ? getComputedStyle(leaf).animationName : 'missing'; });
      rev === 'cheater-flip-back' ? ok('dismiss reverses the flip (cheater-flip-back)') : fail(`leave animation: ${rev}`);
    } else {
      await page2.click('#cheater-close');
    }
    const gone2 = await page2.waitForFunction(() => !document.getElementById('cheater'), { timeout: 3000 }).then(() => true).catch(() => false);
    gone2 ? ok('button dismisses (after the leave animation)') : fail('button did not dismiss');
    await page2.close();
    const cookies = await ctx.cookies();
    const stored = await page.evaluate(() => localStorage.length + sessionStorage.length);
    cookies.length || stored ? fail('overlay stored something') : ok('overlay stores nothing');
    const foreign = reqs.filter((u) => !u.startsWith(new URL(BASE).origin) && !u.startsWith('data:') && !u.startsWith('blob:'));
    foreign.length ? fail(`foreign requests: ${foreign}`) : ok('overlay makes no outside requests');
    logs.length ? fail(`console:\n    ${logs.join('\n    ')}`) : ok('clean console');
    await ctx.close();
  }
}

console.log('\ndetection simulated: docked-DevTools window sizes (no ?cheater)');
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  (await page.$$('#cheater')).length ? fail('overlay present before any signal') : ok('quiet before the signal');
  // What docking DevTools does to the numbers: the browser window keeps its size, the page area loses 420 px of width.
  await page.evaluate(() => {
    const outer = innerWidth;
    Object.defineProperty(window, 'outerWidth', { configurable: true, get: () => outer });
    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => outer - 420 });
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForSelector('#cheater', { timeout: 5000 }).catch(() => fail('simulated docked DevTools did not open the overlay'));
  const line = await page.textContent('#cheater-signal').catch(() => '');
  /Signal: window size delta 4\d\d px|Signal: .*viewport shrank/.test(line) ? ok(`real detection path, signal line: “${line.trim()}”`) : fail(`signal line: ${line}`);
  const rep = await page.evaluate(() => window.kaaroTaken.report().devtools);
  rep.opened && rep.fired.includes('window-delta') ? ok(`report().devtools: opened, fired ${rep.fired.join(' + ')}, score ${rep.score}`) : fail(`devtools report: ${JSON.stringify(rep.fired)}`);
  await ctx.close();
}

await browser.close();
console.log(failed ? `\n${failed} failure(s)` : '\nall checks passed');
process.exit(failed ? 1 : 0);
