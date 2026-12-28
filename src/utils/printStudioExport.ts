import { toCanvas } from 'html-to-image';

export type PrintExportScale = 2 | 3 | 4 | 5;

export const PRINT_EXPORT_SCALES: Array<{
  scale: PrintExportScale;
  label: string;
  desc: string;
}> = [
  { scale: 2, label: 'x2', desc: 'ស្តង់ដារ (192 dpi)' },
  { scale: 3, label: 'x3', desc: 'ច្បាស់ (288 dpi)' },
  { scale: 4, label: 'x4', desc: 'កម្រិតខ្ពស់ (384 dpi)' },
  { scale: 5, label: 'x5', desc: 'អតិបរមា (480 dpi)' },
];

const EXPORT_SCALE_STORAGE_KEY = 'ks_print_export_scale';

export function loadSavedExportScale(): PrintExportScale {
  try {
    const raw = Number(localStorage.getItem(EXPORT_SCALE_STORAGE_KEY));
    if (raw === 2 || raw === 3 || raw === 4 || raw === 5) return raw;
  } catch {
    // ignore storage errors
  }
  return 3;
}

export function saveExportScale(scale: PrintExportScale): void {
  try {
    localStorage.setItem(EXPORT_SCALE_STORAGE_KEY, String(scale));
  } catch {
    // ignore storage errors
  }
}

function isLikelyMobileOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isAndroid = /Android/i.test(ua);
  return isIOS || isAndroid || (typeof window !== 'undefined' && window.innerWidth < 768);
}

/**
 * Computes a browser-safe pixelRatio so x4/x5 PNG exports on tall multi-page documents
 * never silently exceed Chromium/iOS canvas dimension or memory limits.
 */
export function computeSafePixelRatio(
  baseWidthPx: number,
  baseHeightPx: number,
  requestedScale: PrintExportScale
): { ratio: number; clamped: boolean } {
  const mobile = isLikelyMobileOrSafari();
  const maxDim = mobile ? 8192 : 16000;
  const maxArea = mobile ? 16_777_216 : 100_000_000;

  let ratio: number = requestedScale;
  if (baseWidthPx > 0 && baseHeightPx > 0) {
    const byWidth = maxDim / baseWidthPx;
    const byHeight = maxDim / baseHeightPx;
    const byArea = Math.sqrt(maxArea / (baseWidthPx * baseHeightPx));
    ratio = Math.min(requestedScale, byWidth, byHeight, byArea);
  }
  const safeRatio = Math.max(1, Math.floor(ratio * 10) / 10);
  return {
    ratio: safeRatio,
    clamped: safeRatio < requestedScale - 0.05,
  };
}

/** Wait until every <img> inside `root` has finished loading (or errored). */
export async function waitForImagesReady(root: HTMLElement, timeoutMs = 10000): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  if (imgs.length === 0) return;
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      if (img.complete && !img.getAttribute('src')) return Promise.resolve();
      return new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          img.removeEventListener('load', finish);
          img.removeEventListener('error', finish);
          resolve();
        };
        const timer = window.setTimeout(finish, timeoutMs);
        img.addEventListener('load', finish, { once: true });
        img.addEventListener('error', finish, { once: true });
      });
    })
  );
}

/**
 * Captures the exact unscaled Print Studio sheet as a high-DPI HTMLCanvasElement for PNG export,
 * waiting for Khmer web fonts and proxied R2 images first.
 */
export async function capturePaperCanvas(
  paperEl: HTMLElement,
  requestedScale: PrintExportScale
): Promise<{
  canvas: HTMLCanvasElement;
  baseWidthPx: number;
  baseHeightPx: number;
  effectiveRatio: number;
  clamped: boolean;
}> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  // Allow React frame commit (hideChrome, preferProxy, overflow-clip) + wait for proxied images
  await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
  await waitForImagesReady(paperEl);
  await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));

  const baseWidthPx = Math.max(1, Math.round(paperEl.offsetWidth || paperEl.clientWidth || 794));
  const baseHeightPx = Math.max(1, Math.round(paperEl.offsetHeight || paperEl.scrollHeight || 1123));
  const { ratio, clamped } = computeSafePixelRatio(baseWidthPx, baseHeightPx, requestedScale);

  const canvas = await toCanvas(paperEl, {
    width: baseWidthPx,
    height: baseHeightPx,
    backgroundColor: '#ffffff',
    pixelRatio: ratio,
    cacheBust: false,
    style: {
      transform: 'none',
      transformOrigin: 'top left',
      margin: '0',
      border: 'none',
      boxShadow: 'none',
      borderRadius: '0',
      overflow: 'clip',
    },
  });

  return { canvas, baseWidthPx, baseHeightPx, effectiveRatio: ratio, clamped };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportPaperToPng(
  paperEl: HTMLElement,
  exportFileName: string,
  requestedScale: PrintExportScale
): Promise<{ effectiveRatio: number; clamped: boolean; width: number; height: number }> {
  const { canvas, effectiveRatio, clamped } = await capturePaperCanvas(paperEl, requestedScale);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) {
    throw new Error('Failed to encode PNG image');
  }
  triggerBlobDownload(blob, `${exportFileName}.png`);
  return { effectiveRatio, clamped, width: canvas.width, height: canvas.height };
}
