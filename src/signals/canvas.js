/**
 * 01 · Canvas — the classic fingerprint (Mowery & Shacham, 2012).
 * A hidden <canvas> is drawn, read back and hashed. Nothing is ever shown
 * to you except the hash; the drawing never touches the visible page.
 */
import { quickHash, hashBytes } from '../lib/hash.js';

const W = 280, H = 60;

function draw(ctx) {
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f60';
  ctx.fillRect(100, 1, 62, 20);
  ctx.fillStyle = '#069';
  ctx.font = '15px "Times New Roman", serif';
  ctx.fillText('kaaroTaken, 0.1 ≈ π ✓ Ж 中', 2, 15);
  ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
  ctx.font = '18px Arial, sans-serif';
  ctx.fillText('kaaroTaken, 0.1 ≈ π ✓ Ж 中', 4, 45);
  ctx.globalCompositeOperation = 'multiply';
  const g = ctx.createRadialGradient(200, 30, 2, 200, 30, 40);
  g.addColorStop(0, '#ff0'); g.addColorStop(0.6, '#0ff'); g.addColorStop(1, '#f0f');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(200, 30, 28, 0, Math.PI * 2, true); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(240, 30, 30, 12, Math.PI / 5, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowBlur = 6; ctx.shadowColor = '#e8e000';
  ctx.strokeStyle = '#00cccc'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(10, 55); ctx.bezierCurveTo(60, -10, 160, 80, 270, 8); ctx.stroke();
}

function render() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  draw(ctx);
  return { url: c.toDataURL(), pixels: ctx.getImageData(0, 0, W, H).data };
}

const TEXT_SAMPLES = [
  ['16px serif', 'mmmmmmmmmmlli'], ['16px sans-serif', 'The quick brown fox'],
  ['16px monospace', 'Ww@0OoIl1|'], ['italic 22px serif', 'ﬀﬁﬂ ffi fl'],
  ['14px system-ui', 'अआइ ক খ 日本語 العربية'], ['bold 13px sans-serif', 'œ ß Ð þ ŋ ǅ'],
];

const EMOJI = ['😀', '🫠', '🧑‍🚀', '🏳️‍🌈', '👩🏽‍💻', '🦚', '🪔', '🫶🏿', '🇮🇳', '🧿'];

export default [
  {
    id: 'canvas.hash',
    label: 'Canvas render hash',
    group: 'graphics',
    weight: 7,
    enables: ['tracking'],
    explain: 'A stable ID built from how your GPU, driver and font engine rasterise one drawing. It survives clearing cookies and private windows.',
    how: `HTMLCanvasElement.toDataURL and getImageData on a ${W}×${H} draw, rendered twice`,
    async collect() {
      const a = render();
      if (!a) return undefined;
      const b = render();
      const ha = hashBytes(a.pixels), hb = hashBytes(b.pixels);
      const noisy = ha !== hb;
      return {
        value: noisy ? 'randomised' : ha,
        display: noisy ? `${ha} ≠ ${hb}` : ha,
        note: noisy
          ? 'Two identical drawings produced different pixels. Your browser is adding noise on purpose — this signal is poisoned, which is good for you.'
          : `Data URL is ${a.url.length.toLocaleString()} characters long; the hash is all a tracker keeps.`,
        raw: { hash: ha, secondRead: hb, randomised: noisy, dataUrlLength: a.url.length },
      };
    },
  },
  {
    id: 'canvas.textMetrics',
    label: 'Text metrics',
    group: 'graphics',
    weight: 3,
    enables: ['tracking', 'inference'],
    explain: 'Sub-pixel widths and bounding boxes of text in a few scripts. They differ by OS, font version and hinting, without drawing a single pixel.',
    how: `CanvasRenderingContext2D.measureText on ${TEXT_SAMPLES.length} strings in ${TEXT_SAMPLES.length} font settings`,
    async collect() {
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return undefined;
      const rows = TEXT_SAMPLES.map(([font, text]) => {
        ctx.font = font;
        const m = ctx.measureText(text);
        return [font, +m.width.toFixed(4), +(m.actualBoundingBoxAscent ?? 0).toFixed(3), +(m.actualBoundingBoxDescent ?? 0).toFixed(3)];
      });
      return {
        value: quickHash(rows),
        display: quickHash(rows),
        note: `“${TEXT_SAMPLES[0][1]}” in your default serif is ${rows[0][1]}px wide.`,
        raw: rows,
      };
    },
  },
  {
    id: 'canvas.emoji',
    label: 'Emoji rendering',
    group: 'graphics',
    weight: 3,
    enables: ['inference', 'tracking'],
    explain: 'Emoji fonts are versioned with the OS. Which glyphs exist, and how wide they are, dates your system update.',
    how: `CanvasRenderingContext2D.fillText and getImageData for ${EMOJI.length} emoji`,
    async collect() {
      const c = document.createElement('canvas');
      c.width = 40 * EMOJI.length; c.height = 40;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return undefined;
      ctx.font = '28px sans-serif';
      ctx.textBaseline = 'top';
      const widths = EMOJI.map((e, i) => { ctx.fillText(e, i * 40, 4); return +ctx.measureText(e).width.toFixed(2); });
      const px = ctx.getImageData(0, 0, c.width, c.height).data;
      // A sequence that renders as several glyphs is wider than one emoji: unsupported.
      const base = widths[0] || 1;
      const unsupported = EMOJI.filter((_, i) => widths[i] > base * 1.6);
      return {
        value: hashBytes(px),
        display: `${hashBytes(px)} · ${EMOJI.length - unsupported.length}/${EMOJI.length} glyphs native`,
        note: unsupported.length
          ? `Your system draws ${unsupported.join(' ')} as fallbacks — that dates its emoji set.`
          : 'Every test emoji, including recent ones, rendered as a single glyph: a recent OS.',
        raw: { widths, unsupported },
      };
    },
  },
];
