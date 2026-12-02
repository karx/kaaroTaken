/**
 * 04 · Screen and media preferences.
 */
import { attempt } from '../lib/util.js';

const mq = (q) => attempt(() => matchMedia(q).matches, false);
const pick = (pairs) => (pairs.find(([q]) => mq(q)) || [null, 'unknown'])[1];

export default [
  {
    id: 'screen.size',
    label: 'Screen resolution',
    group: 'display',
    weight: 4,
    enables: ['tracking', 'inference'],
    explain: 'Your full screen size and the area left after the taskbar or dock. Unusual sizes and docked-taskbar shapes narrow you down quickly.',
    how: 'screen.width, screen.height, screen.availWidth, screen.availHeight',
    async collect() {
      const v = { w: screen.width, h: screen.height, aw: screen.availWidth, ah: screen.availHeight, ax: screen.availLeft ?? null, ay: screen.availTop ?? null };
      const chrome = v.h - v.ah;
      return { value: v, display: `${v.w} × ${v.h} (available ${v.aw} × ${v.ah})`, note: chrome > 0 ? `${chrome}px are taken by system UI — that's a taskbar or menu bar shape.` : 'No reserved system UI detected: a phone, a tablet or full-screen.' };
    },
  },
  {
    id: 'screen.density',
    label: 'Pixel density and colour depth',
    group: 'display',
    weight: 2.5,
    enables: ['tracking', 'inference'],
    explain: 'devicePixelRatio reveals your zoom level and display class (Retina, 4K at 150%, budget phone). Colour depth flags HDR panels.',
    how: 'window.devicePixelRatio, screen.colorDepth, screen.pixelDepth',
    async collect() {
      const v = { dpr: devicePixelRatio, colorDepth: screen.colorDepth, pixelDepth: screen.pixelDepth };
      return { value: v, display: `${v.dpr}× · ${v.colorDepth}-bit`, note: Number.isInteger(v.dpr) ? 'An integer ratio: a native density, not browser zoom.' : `A fractional ratio of ${v.dpr} usually means OS scaling or browser zoom — and zoom levels are personal.` };
    },
  },
  {
    id: 'screen.window',
    label: 'Window and orientation',
    group: 'display',
    weight: 2,
    stable: false,
    enables: ['tracking', 'inference'],
    explain: 'Your window’s size and position on screen, and how much is taken by toolbars and bookmarks. Changes when you resize, but links tabs open at the same moment.',
    how: 'window.innerWidth/innerHeight, outerWidth/outerHeight, screenX/screenY',
    async collect() {
      const v = {
        inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight], pos: [screenX, screenY],
        orientation: screen.orientation?.type ?? null, angle: screen.orientation?.angle ?? null,
      };
      const toolbar = outerHeight - innerHeight;
      return { value: v, display: `${innerWidth} × ${innerHeight} at (${screenX}, ${screenY})`, note: `${v.orientation || 'orientation unknown'}. ${toolbar > 0 ? `${toolbar}px of browser chrome above the page.` : ''}` };
    },
  },
  {
    id: 'screen.multi',
    label: 'Extra displays',
    group: 'display',
    weight: 1,
    enables: ['inference', 'profiling'],
    explain: 'Whether your desktop spans more than one monitor. A dual-screen setup says “desk job” before anything else does.',
    how: 'screen.isExtended',
    async collect() {
      if (!('isExtended' in screen)) return undefined;
      return { value: screen.isExtended, display: screen.isExtended ? 'Multiple screens' : 'Single screen', note: 'Read from screen.isExtended. Asking for the screens’ names and layout would prompt you; we did not.' };
    },
  },
  {
    id: 'media.prefs',
    label: 'Media query preferences',
    group: 'display',
    weight: 3,
    enables: ['inference', 'tracking', 'profiling'],
    explain: 'Dark mode, reduced motion, high contrast and forced colours. Some are accessibility settings — health-adjacent data volunteered to every page.',
    how: 'window.matchMedia on 13 media features (prefers-color-scheme, prefers-reduced-motion, …)',
    async collect() {
      const v = {
        colorScheme: pick([['(prefers-color-scheme: dark)', 'dark'], ['(prefers-color-scheme: light)', 'light']]),
        reducedMotion: mq('(prefers-reduced-motion: reduce)'),
        reducedTransparency: mq('(prefers-reduced-transparency: reduce)'),
        contrast: pick([['(prefers-contrast: more)', 'more'], ['(prefers-contrast: less)', 'less'], ['(prefers-contrast: custom)', 'custom'], ['(prefers-contrast: no-preference)', 'no-preference']]),
        forcedColors: mq('(forced-colors: active)'),
        invertedColors: mq('(inverted-colors: inverted)'),
        pointer: pick([['(pointer: fine)', 'fine'], ['(pointer: coarse)', 'coarse'], ['(pointer: none)', 'none']]),
        anyPointer: pick([['(any-pointer: fine)', 'fine'], ['(any-pointer: coarse)', 'coarse']]),
        hover: pick([['(hover: hover)', 'hover'], ['(hover: none)', 'none']]),
        gamut: pick([['(color-gamut: rec2020)', 'rec2020'], ['(color-gamut: p3)', 'p3'], ['(color-gamut: srgb)', 'srgb']]),
        hdr: mq('(dynamic-range: high)'),
        monochrome: mq('(monochrome)'),
        displayMode: pick([['(display-mode: standalone)', 'standalone'], ['(display-mode: fullscreen)', 'fullscreen'], ['(display-mode: browser)', 'browser']]),
      };
      const a11y = [v.reducedMotion && 'reduced motion', v.contrast === 'more' && 'more contrast', v.forcedColors && 'forced colours', v.invertedColors && 'inverted colours', v.reducedTransparency && 'reduced transparency'].filter(Boolean);
      return {
        value: v,
        display: `${v.colorScheme} · ${v.pointer} pointer · ${v.gamut}${v.hdr ? ' · HDR' : ''}`,
        note: a11y.length ? `You set: ${a11y.join(', ')}. Every page can read that.` : 'No accessibility preferences detected. If you had set any, this card would list them.',
      };
    },
  },
];
