// Renders the OG card and PNG icons with a local Chrome.
//   cd tools && npm i && CHROME=/usr/bin/google-chrome node render-assets.mjs
// Then: the OG PNG is converted to JPEG (see README) to keep it under ~150 KB.
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto('file://' + path.join(root, 'tools/og.html'));
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(root, 'assets/og/kaarotaken-og.png') });

const icons = [
  ['favicon-32.png', 32, 0], ['apple-touch-icon.png', 180, 0], ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0], ['icon-maskable-512.png', 512, 0.12],
];
for (const [name, size, pad] of icons) {
  await page.setViewportSize({ width: size, height: size });
  await page.goto('file://' + path.join(root, 'tools/icon.html'));
  await page.evaluate(([s, p]) => { const i = document.getElementById('i'); const inner = Math.round(s * (1 - 2 * p)); i.width = inner; i.height = inner; i.style.margin = `${Math.round(s * p)}px`; }, [size, pad]);
  await page.screenshot({ path: path.join(root, 'assets/icons', name), clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
console.log('rendered OG + icons');
