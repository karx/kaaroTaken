/**
 * SVG string → PNG Blob. The kaaroShare export path.
 *
 * Ported from karx/kaaroSessions `experience/client-core.mjs` (`svgToPNG`,
 * `downloadCard`, `shareCard`; commit 2f3f477, "feat(share): session, project,
 * and full-canvas share cards", still on master at 8255bfd). The path is the
 * same: SVG text → data: URL → Image → canvas.drawImage → canvas.toBlob('image/png'),
 * then Web Share (with the file) on mobile or an <a download> on desktop.
 *
 * Differences from the original, all deliberate:
 *   - size is a parameter (kaaroSessions hard-wired 1200×630 via its geometry);
 *   - output is scaled by `scale` (≥2, or devicePixelRatio if higher) so the
 *     PNG is sharp on retina screens; the SVG is vector, so drawing it at 2× is
 *     a true 2× render, not an upscale;
 *   - waits for the image to decode, and draws twice: Safari has been seen to
 *     skip data-URL fonts on the first draw of an SVG image;
 *   - the data URL is built with encodeURIComponent (as in the original), which
 *     the page CSP allows through `img-src data:`.
 * Browser-only (Image, canvas). No dependencies; nothing leaves the tab.
 */

/** PNG scale for this screen: at least 2×, at most 3×, otherwise devicePixelRatio. */
export function exportScale(dpr = (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)) {
  return Math.min(3, Math.max(2, Math.ceil(dpr || 1)));
}

export async function svgToPNG(svgString, { width, height, scale = exportScale() }) {
  const img = new Image();
  img.decoding = 'sync';
  const loaded = new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('The card SVG could not be rendered')); });
  img.src = `data:image/svg+xml,${encodeURIComponent(svgString)}`;
  await loaded;
  try { await img.decode(); } catch { /* onload already fired; decode() is only a hint */ }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height); // warm-up draw (fonts), see header
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas.toBlob failed'))), 'image/png'));
}

/** Save the PNG through a temporary <a download>. Returns 'downloaded'. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

/** Web Share with the PNG attached when the browser can; otherwise download. Returns 'shared' | 'downloaded' | 'cancelled'. */
export async function shareBlob(blob, { title, text, url, filename }) {
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ title, text, ...(url ? { url } : {}), files: [file] });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
      throw err;
    }
  }
  return downloadBlob(blob, filename);
}
