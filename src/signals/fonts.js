/**
 * 03 · Fonts and voices.
 * Fonts are detected by measurement: draw a string in a candidate font with a
 * generic fallback, and if the size differs from the fallback alone, the font
 * is installed. No font list is ever requested from the OS.
 */
import { quickHash } from '../lib/hash.js';
import { withTimeout } from '../lib/util.js';

const CANDIDATES = [
  // Windows
  'Segoe UI', 'Segoe UI Variable', 'Calibri', 'Cambria', 'Consolas', 'Candara', 'Corbel', 'Constantia', 'Bahnschrift', 'Ebrima', 'Gadugi', 'Leelawadee UI', 'Malgun Gothic', 'Microsoft YaHei', 'MS Gothic', 'Nirmala UI', 'Sitka Text', 'Yu Gothic',
  // macOS / iOS
  'Helvetica Neue', 'SF Pro Text', 'Avenir', 'Avenir Next', 'Menlo', 'Monaco', 'Futura', 'Gill Sans', 'Optima', 'Didot', 'Baskerville', 'Hoefler Text', 'Papyrus', 'Apple Chancery', 'PingFang SC', 'Hiragino Sans', 'Kohinoor Devanagari', 'Charter',
  // Linux / Android / ChromeOS
  'DejaVu Sans', 'Liberation Sans', 'Ubuntu', 'Cantarell', 'Noto Sans', 'Noto Color Emoji', 'Roboto', 'Droid Sans', 'Fira Sans', 'Source Code Pro', 'Noto Sans Devanagari', 'Lohit Devanagari',
  // Office / Adobe / design installs
  'Arial Narrow', 'Book Antiqua', 'Century Gothic', 'Franklin Gothic Medium', 'Garamond', 'Lucida Bright', 'Myriad Pro', 'Minion Pro', 'Adobe Garamond Pro', 'Helvetica', 'Inter', 'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'IBM Plex Sans', 'Comic Sans MS', 'Wingdings', 'Impact',
];

const BASES = ['monospace', 'sans-serif', 'serif'];
const PROBE = 'mmmmmmmmmmlliWW@#0Ж中अ';

/** Measure in small batches, yielding between them so the page stays responsive. */
export async function detectFonts() {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return undefined;
  const size = (f) => { ctx.font = `72px ${f}`; const m = ctx.measureText(PROBE); return `${m.width.toFixed(2)}x${(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 0).toFixed(2)}`; };
  const base = Object.fromEntries(BASES.map((b) => [b, size(b)]));
  const found = [];
  for (let i = 0; i < CANDIDATES.length; i += 6) {
    for (const name of CANDIDATES.slice(i, i + 6)) if (BASES.some((b) => size(`"${name}", ${b}`) !== base[b])) found.push(name);
    await new Promise((r) => setTimeout(r, 0));
  }
  return found;
}

function voices() {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve(undefined);
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return withTimeout(new Promise((r) => synth.addEventListener('voiceschanged', () => r(synth.getVoices()), { once: true })), 1500, synth.getVoices());
}

export default [
  {
    id: 'fonts.installed',
    label: 'Installed fonts',
    group: 'type',
    weight: (r) => Math.min(8, 2 + (r.value?.length || 0) * 0.18),
    enables: ['tracking', 'inference', 'profiling'],
    explain: 'The fonts you have reveal your OS, its language packs, and software like Office or Adobe. Designers, coders and gamers have tellingly different lists.',
    how: `CanvasRenderingContext2D.measureText of one probe string in ${CANDIDATES.length} candidate fonts`,
    async collect() {
      const found = await detectFonts();
      if (!found) return undefined;
      const tells = [];
      if (found.some((f) => /Myriad|Minion|Adobe/.test(f))) tells.push('Adobe software');
      if (found.some((f) => /JetBrains|Fira Code|Cascadia|Source Code/.test(f))) tells.push('developer tooling');
      if (found.some((f) => /Calibri|Cambria|Candara|Corbel|Constantia/.test(f))) tells.push('Microsoft Office or Windows');
      if (found.some((f) => /Devanagari/.test(f))) tells.push('a Devanagari language pack');
      return {
        value: found,
        display: `${found.length} of ${CANDIDATES.length} probed`,
        note: (tells.length ? `Suggests ${tells.join(', ')}. ` : '') + found.slice(0, 8).join(', ') + (found.length > 8 ? ' …' : ''),
        raw: found,
      };
    },
  },
  {
    id: 'speech.voices',
    label: 'Speech synthesis voices',
    group: 'type',
    weight: (r) => (r.value?.count ? 4 : 1),
    enables: ['tracking', 'inference'],
    explain: 'Text-to-speech voices are installed per OS and per language pack. The list is long, specific and readable without a prompt.',
    how: 'speechSynthesis.getVoices()',
    async collect() {
      const list = await voices();
      if (!list) return undefined;
      const names = list.map((v) => `${v.name}|${v.lang}|${v.localService ? 'L' : 'R'}`);
      const langs = [...new Set(list.map((v) => v.lang))];
      const def = list.find((v) => v.default);
      return {
        value: { count: list.length, hash: quickHash(names) },
        display: list.length ? `${list.length} voices · ${langs.length} languages` : 'no voices exposed',
        note: list.length ? `Default: ${def ? `${def.name} (${def.lang})` : 'none'}. ${list.filter((v) => !v.localService).length} are network voices.` : 'Your browser exposes no voices to this page.',
        raw: names,
      };
    },
  },
];
