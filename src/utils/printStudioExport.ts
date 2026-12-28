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
const PX_PER_MM = 96 / 25.4;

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
 * Computes a browser-safe pixelRatio so x4/x5 exports on tall multi-page documents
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

/** Wait until every <img> inside `root` has finished loading (or errored) after preferProxy flip. */
async function waitForImagesReady(root: HTMLElement, timeoutMs = 10000): Promise<void> {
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
 * Captures the EXACT unscaled Print Studio sheet as an HTMLCanvasElement,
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

export interface ExportPdfOptions {
  paperWidthMm: number;
  paperHeightMm: number;
  marginTopMm: number;
  breakYPxs: number[];
}

/**
 * Exports the EXACT Print Studio view to an ISO-sized multi-page PDF,
 * slicing strictly at Print Studio's real page break Y positions so no row is cut in half.
 */
export async function exportPaperToPdf(
  paperEl: HTMLElement,
  exportFileName: string,
  requestedScale: PrintExportScale,
  opts: ExportPdfOptions
): Promise<{ pages: number; effectiveRatio: number; clamped: boolean }> {
  const [{ jsPDF }, captured] = await Promise.all([
    import('jspdf'),
    capturePaperCanvas(paperEl, requestedScale),
  ]);

  const { canvas, baseHeightPx, effectiveRatio, clamped } = captured;
  const scaleY = canvas.height / Math.max(1, baseHeightPx);
  const { paperWidthMm, paperHeightMm, marginTopMm } = opts;
  const orientation = paperWidthMm > paperHeightMm ? 'landscape' : 'portrait';

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [paperWidthMm, paperHeightMm],
    compress: true,
  });

  // Clean sorted break points inside (10, baseHeightPx - 10)
  const sortedBreaks = Array.from(
    new Set(
      (opts.breakYPxs || [])
        .map((y) => Math.round(y))
        .filter((y) => Number.isFinite(y) && y > 10 && y < baseHeightPx - 10)
    )
  ).sort((a, b) => a - b);

  // If 1 page & canvas fits within paperHeightMm (+ tiny rounding), put exact 1:1 full sheet
  const rawTotalMm = baseHeightPx / PX_PER_MM;
  const edges =
    sortedBreaks.length === 0 && rawTotalMm <= paperHeightMm + 4
      ? [0, baseHeightPx]
      : [0, ...sortedBreaks, baseHeightPx];

  const pageCanvas = document.createElement('canvas');
  const pageCtx = pageCanvas.getContext('2d');
  if (!pageCtx) throw new Error('Could not create PDF page canvas');

  let addedPages = 0;

  for (let i = 0; i < edges.length - 1; i++) {
    const y0Css = edges[i];
    const y1Css = edges[i + 1];
    if (y1Css - y0Css < 4) continue;

    const srcY = Math.max(0, Math.round(y0Css * scaleY));
    const srcH = Math.max(1, Math.min(canvas.height - srcY, Math.round((y1Css - y0Css) * scaleY)));
    if (srcH <= 2) continue;

    const sliceCssH = srcH / scaleY;
    const sliceMmH = sliceCssH / PX_PER_MM;

    if (addedPages > 0) {
      pdf.addPage([paperWidthMm, paperHeightMm], orientation);
    }

    // Reserve clean top breathing margin on page 2+ (page 1 already includes marginTopMm from Studio)
    const desiredTopMm = addedPages === 0 ? 0 : Math.min(marginTopMm, Math.max(0, paperHeightMm - sliceMmH));
    const availH = Math.max(10, paperHeightMm - desiredTopMm);

    let drawW = paperWidthMm;
    let drawH = sliceMmH;
    let drawX = 0;
    let drawY = desiredTopMm;

    if (drawH > availH) {
      // Scale gently down preserving aspect ratio so zero content is ever clipped off the bottom
      const fitScale = availH / drawH;
      drawH = availH;
      drawW = paperWidthMm * fitScale;
      drawX = (paperWidthMm - drawW) / 2;
      drawY = desiredTopMm;
    }

    pageCanvas.width = canvas.width;
    pageCanvas.height = srcH;
    pageCtx.fillStyle = '#ffffff';
    pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    pageCtx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);

    // Crisp lossless PNG for Khmer diacritics; fall back to high-quality JPEG if extremely large
    let imgData = pageCanvas.toDataURL('image/png');
    let imgFormat: 'PNG' | 'JPEG' = 'PNG';
    if (imgData.length > 16 * 1024 * 1024) {
      imgData = pageCanvas.toDataURL('image/jpeg', 0.95);
      imgFormat = 'JPEG';
    }

    pdf.addImage(imgData, imgFormat, drawX, drawY, drawW, drawH, undefined, 'FAST');
    addedPages++;
  }

  if (addedPages === 0) {
    throw new Error('No pages rendered for PDF export');
  }

  pdf.save(`${exportFileName}.pdf`);
  return { pages: addedPages, effectiveRatio, clamped };
}
