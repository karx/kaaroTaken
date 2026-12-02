/**
 * 01 · WebGL and WebGPU — your graphics card, by name.
 * One offscreen context is shared by every WebGL signal and released after.
 */
import { quickHash, hashBytes } from '../lib/hash.js';
import { withTimeout } from '../lib/util.js';

let cached;
function gl() {
  if (cached !== undefined) return cached;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const opts = { preserveDrawingBuffer: true, antialias: false, failIfMajorPerformanceCaveat: false };
  cached = c.getContext('webgl2', opts) || c.getContext('webgl', opts) || c.getContext('experimental-webgl', opts) || null;
  return cached;
}

/** Re-probe on a brand-new context, then release it, so a re-read never depends on (or leaks) the first one. */
async function fresh(run) {
  cached = undefined;
  try { return await run(); } finally {
    const g = cached; cached = null;
    g?.getExtension?.('WEBGL_lose_context')?.loseContext();
  }
}

const PARAMS = [
  'MAX_TEXTURE_SIZE', 'MAX_RENDERBUFFER_SIZE', 'MAX_VIEWPORT_DIMS', 'MAX_VERTEX_ATTRIBS',
  'MAX_VERTEX_UNIFORM_VECTORS', 'MAX_FRAGMENT_UNIFORM_VECTORS', 'MAX_VARYING_VECTORS',
  'MAX_COMBINED_TEXTURE_IMAGE_UNITS', 'MAX_TEXTURE_IMAGE_UNITS', 'MAX_VERTEX_TEXTURE_IMAGE_UNITS',
  'MAX_CUBE_MAP_TEXTURE_SIZE', 'ALIASED_LINE_WIDTH_RANGE', 'ALIASED_POINT_SIZE_RANGE',
  'MAX_SAMPLES', 'MAX_3D_TEXTURE_SIZE', 'MAX_DRAW_BUFFERS', 'MAX_UNIFORM_BLOCK_SIZE',
  'SHADING_LANGUAGE_VERSION', 'VERSION',
];

function plain(v) {
  if (v && typeof v === 'object' && 'length' in v) return Array.from(v);
  return v;
}

const VS = `attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision mediump float; varying vec2 v;
void main(){ float a = sin(v.x * 31.7) * cos(v.y * 17.3) + atan(v.y, v.x) * 0.31;
  gl_FragColor = vec4(fract(a * 3.14159), fract(a * a * 7.0), fract(sqrt(abs(a)) * 11.0), 1.0); }`;

function renderHash(g) {
  const sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); return s; };
  const prog = g.createProgram();
  g.attachShader(prog, sh(g.VERTEX_SHADER, VS));
  g.attachShader(prog, sh(g.FRAGMENT_SHADER, FS));
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) return undefined;
  g.useProgram(prog);
  const buf = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1, -0.7, 0.9]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(prog, 'p');
  g.enableVertexAttribArray(loc);
  g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  g.clearColor(0, 0, 0, 1);
  g.clear(g.COLOR_BUFFER_BIT);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 5);
  const px = new Uint8Array(64 * 64 * 4);
  g.readPixels(0, 0, 64, 64, g.RGBA, g.UNSIGNED_BYTE, px);
  return hashBytes(px);
}

export default [
  {
    id: 'webgl.renderer',
    label: 'Graphics card (unmasked)',
    group: 'graphics',
    weight: 5,
    enables: ['tracking', 'inference', 'profiling'],
    explain: 'The exact GPU and driver. It hints at device price, age and whether you are on a gaming rig, a work laptop or a phone.',
    how: 'WebGLRenderingContext.getParameter(UNMASKED_RENDERER_WEBGL) via WEBGL_debug_renderer_info',
    rerun() { return fresh(() => this.collect()); },
    async collect() {
      const g = gl();
      if (!g) return undefined;
      const ext = g.getExtension('WEBGL_debug_renderer_info');
      const vendor = ext ? g.getParameter(ext.UNMASKED_VENDOR_WEBGL) : g.getParameter(g.VENDOR);
      const renderer = ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
      return {
        value: { vendor, renderer },
        display: `${renderer}`,
        note: `Vendor: ${vendor}.${ext ? '' : ' (Unmasking extension refused — the masked string is shown.)'}`,
      };
    },
  },
  {
    id: 'webgl.extensions',
    label: 'WebGL extensions',
    group: 'graphics',
    weight: 3,
    enables: ['tracking', 'inference'],
    explain: 'Which optional GPU features the driver exposes. The list shifts with hardware, driver and browser version.',
    how: 'WebGLRenderingContext.getSupportedExtensions()',
    rerun() { return fresh(() => this.collect()); },
    async collect() {
      const g = gl();
      if (!g) return undefined;
      const list = (g.getSupportedExtensions() || []).slice().sort();
      return { value: list, display: `${list.length} extensions · ${quickHash(list)}`, note: list.slice(0, 6).join(', ') + (list.length > 6 ? ' …' : ''), raw: list };
    },
  },
  {
    id: 'webgl.params',
    label: 'WebGL limits',
    group: 'graphics',
    weight: 3,
    enables: ['tracking', 'inference'],
    explain: 'Texture sizes, shader precision and buffer limits. Each GPU family has a recognisable shape.',
    how: `WebGLRenderingContext.getParameter for ${PARAMS.length} limits, plus getShaderPrecisionFormat`,
    rerun() { return fresh(() => this.collect()); },
    async collect() {
      const g = gl();
      if (!g) return undefined;
      const out = {};
      for (const p of PARAMS) if (g[p] !== undefined) out[p] = plain(g.getParameter(g[p]));
      const hp = g.getShaderPrecisionFormat?.(g.FRAGMENT_SHADER, g.HIGH_FLOAT);
      if (hp) out.FRAGMENT_HIGH_FLOAT = [hp.rangeMin, hp.rangeMax, hp.precision];
      return { value: out, display: `max texture ${out.MAX_TEXTURE_SIZE} · ${quickHash(out)}`, note: `${out.VERSION}`, raw: out };
    },
  },
  {
    id: 'webgl.render',
    label: 'WebGL render hash',
    group: 'graphics',
    weight: 5,
    enables: ['tracking'],
    explain: 'A shader draws a pattern offscreen. Floating-point rounding in your GPU makes the result yours.',
    how: 'WebGLRenderingContext.readPixels after a shader draw into a 64×64 offscreen canvas',
    rerun() { return fresh(() => this.collect()); },
    async collect() {
      const g = gl();
      if (!g) return undefined;
      const hsh = renderHash(g);
      g.getExtension('WEBGL_lose_context')?.loseContext();
      cached = null;
      return hsh ? { value: hsh, display: hsh } : undefined;
    },
  },
  {
    id: 'webgpu.adapter',
    label: 'WebGPU adapter',
    group: 'graphics',
    weight: 2,
    absentWeight: 0.5,
    enables: ['inference', 'tracking'],
    explain: 'The newer GPU API reports GPU architecture and a long list of feature flags and limits, without any prompt.',
    how: 'navigator.gpu.requestAdapter() and adapter.info. No device is requested, so nothing prompts',
    async collect() {
      if (!navigator.gpu) return undefined;
      const adapter = await withTimeout(navigator.gpu.requestAdapter(), 2000, null);
      if (!adapter) return undefined;
      const info = adapter.info || (await withTimeout(adapter.requestAdapterInfo?.(), 800, {})) || {};
      const features = [...(adapter.features || [])].sort();
      const limits = {};
      for (const k of ['maxTextureDimension2D', 'maxBufferSize', 'maxComputeWorkgroupStorageSize', 'maxBindGroups'])
        if (adapter.limits && k in adapter.limits) limits[k] = adapter.limits[k];
      const v = { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description, features, limits };
      const name = [info.vendor, info.architecture].filter(Boolean).join(' · ') || 'adapter available';
      return { value: v, display: `${name} · ${features.length} features`, note: features.slice(0, 5).join(', ') };
    },
  },
];
