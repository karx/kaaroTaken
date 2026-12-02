/**
 * 02 · Audio — the OfflineAudioContext fingerprint.
 * A triangle wave is pushed through a compressor in a context that renders
 * to memory. Nothing plays. The sum of the output samples differs by
 * CPU, OS and browser math libraries.
 */
import { withTimeout } from '../lib/util.js';
import { quickHash } from '../lib/hash.js';

async function offlineSum() {
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctx) return undefined;
  const ctx = new Ctx(1, 5000, 44100);
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = 10000;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -50; comp.knee.value = 40; comp.ratio.value = 12;
  comp.attack.value = 0; comp.release.value = 0.25;
  osc.connect(comp); comp.connect(ctx.destination);
  osc.start(0);
  const buf = await withTimeout(ctx.startRendering(), 2500, null);
  if (!buf) return undefined;
  const data = buf.getChannelData(0);
  let sum = 0;
  for (let i = 4500; i < 5000; i++) sum += Math.abs(data[i]);
  return { sum, tail: Array.from(data.slice(4990, 5000)).map((x) => +x.toFixed(9)) };
}

export default [
  {
    id: 'audio.offline',
    label: 'Audio stack fingerprint',
    group: 'audio',
    weight: 4,
    enables: ['tracking'],
    explain: 'A number derived from a sound you never heard. Stable across sessions, different across machines and browser builds.',
    how: 'OfflineAudioContext.startRendering, twice. The sound is never played',
    async collect() {
      const a = await offlineSum();
      if (!a) return undefined;
      const b = await offlineSum();
      const noisy = b && b.sum !== a.sum;
      return {
        value: noisy ? 'randomised' : a.sum.toFixed(12),
        display: `${a.sum.toFixed(12)} · ${quickHash(a.tail)}`,
        note: noisy
          ? 'Two renders disagreed — your browser is perturbing audio output to break this fingerprint.'
          : 'Rendered twice, identical both times. That is what makes it useful to a tracker.',
        raw: a,
      };
    },
  },
  {
    id: 'audio.codecs',
    label: 'Media codec support',
    group: 'audio',
    weight: 2,
    enables: ['inference', 'tracking'],
    explain: 'Which audio and video formats your browser can decode, and how confidently. Licensing and OS media stacks make this differ between builds.',
    how: 'HTMLMediaElement.canPlayType for 15 MIME types',
    async collect() {
      const el = document.createElement('video');
      const types = [
        'audio/mpeg', 'audio/ogg; codecs="vorbis"', 'audio/ogg; codecs="opus"', 'audio/wav; codecs="1"',
        'audio/aac', 'audio/flac', 'audio/x-m4a', 'audio/webm; codecs="opus"',
        'video/mp4; codecs="avc1.42E01E"', 'video/mp4; codecs="hev1.1.6.L93.B0"', 'video/webm; codecs="vp9"',
        'video/webm; codecs="av01.0.05M.08"', 'video/mp4; codecs="av01.0.05M.08"', 'video/ogg; codecs="theora"',
        'application/vnd.apple.mpegurl',
      ];
      const v = Object.fromEntries(types.map((t) => [t, el.canPlayType(t) || 'no']));
      const yes = Object.values(v).filter((x) => x !== 'no').length;
      const mse = typeof MediaSource !== 'undefined';
      return {
        value: { v, mse },
        display: `${yes}/${types.length} formats · ${quickHash(v)}`,
        note: `HEVC: ${v['video/mp4; codecs="hev1.1.6.L93.B0"']}. Native HLS: ${v['application/vnd.apple.mpegurl']}. MediaSource: ${mse ? 'yes' : 'no'}.`,
        raw: v,
      };
    },
  },
];
