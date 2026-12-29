import { toCanvas } from 'html-to-image';
import { supabase } from '../lib/supabase';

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

export interface VectorPdfExportOptions {
  paperWidthMm: number;
  paperHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  dynamicPageCss: string;
  dynamicTableCss?: string;
}

export interface VectorPdfExportResult {
  ok: boolean;
  configured?: boolean;
  error?: string;
}

function escapeAttr(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function collectStandalonePrintStyles(): { fontLinksHtml: string; inlineCss: string } {
  const fontLinks = new Set<string>();
  const cssParts: string[] = [];

  document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
    const href = (link as HTMLLinkElement).href || '';
    if (/fonts\.googleapis\.com/i.test(href)) {
      fontLinks.add(href);
    }
  });

  Array.from(document.styleSheets).forEach((sheet) => {
    const owner = sheet.ownerNode as HTMLElement | null;
    // Skip dynamic print/table sheets here — we inject the exact freshly measured versions below
    if (owner?.id === 'ks-dynamic-page-style' || owner?.id === 'ks-dynamic-table-style') {
      return;
    }
    const href = sheet.href || '';
    if (href && /fonts\.googleapis\.com/i.test(href)) {
      fontLinks.add(href);
      return;
    }
    try {
      const rules = sheet.cssRules;
      if (!rules) return;
      for (let i = 0; i < rules.length; i++) {
        cssParts.push(rules[i].cssText);
      }
    } catch {
      // Cross-origin stylesheet not readable — keep link tag if absolute HTTPS
      if (href.startsWith('https://')) {
        fontLinks.add(href);
      }
    }
  });

  const fontLinksHtml = Array.from(fontLinks)
    .map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}" />`)
    .join('\n');

  return {
    fontLinksHtml,
    inlineCss: cssParts.join('\n'),
  };
}

function buildStandaloneVectorHtml(
  paperEl: HTMLElement,
  exportFileName: string,
  opts: VectorPdfExportOptions
): string {
  const clone = paperEl.cloneNode(true) as HTMLElement;

  // Strip all editor UI chrome, handles, scripts, and active selection outlines
  clone.querySelectorAll('.ks-editor-chrome, .no-print, script').forEach((node) => node.remove());
  clone.classList.remove('ks-a4-interactive', 'ks-exporting-png');

  clone
    .querySelectorAll(
      '.ks-sel-active, .ks-cell-single-selected, .ks-table-selected, .ks-col-selected, .ks-row-selected, .ks-cell-range, .ks-cell-range-edge-top, .ks-cell-range-edge-bottom, .ks-cell-range-edge-left, .ks-cell-range-edge-right'
    )
    .forEach((node) => {
      node.classList.remove(
        'ks-sel-active',
        'ks-cell-single-selected',
        'ks-table-selected',
        'ks-col-selected',
        'ks-row-selected',
        'ks-cell-range',
        'ks-cell-range-edge-top',
        'ks-cell-range-edge-bottom',
        'ks-cell-range-edge-left',
        'ks-cell-range-edge-right'
      );
    });

  // Reset inline preview transform/border on the root cloned paper sheet
  clone.style.transform = 'none';
  clone.style.margin = '0';
  clone.style.padding = '0';
  clone.style.border = 'none';
  clone.style.boxShadow = 'none';
  clone.style.borderRadius = '0';
  clone.style.width = `${opts.paperWidthMm}mm`;
  clone.style.minHeight = '0';

  // Ensure every image URL is absolute HTTPS so Cloudflare headless Chromium fetches it cleanly
  const liveImgs = Array.from(paperEl.querySelectorAll('img'));
  const clonedImgs = Array.from(clone.querySelectorAll('img'));
  clonedImgs.forEach((cImg, idx) => {
    const liveSrc = liveImgs[idx]?.currentSrc || liveImgs[idx]?.src || cImg.getAttribute('src') || '';
    if (liveSrc) {
      try {
        cImg.setAttribute('src', new URL(liveSrc, window.location.origin).href);
      } catch {
        // leave as-is
      }
    }
    cImg.removeAttribute('loading');
    cImg.removeAttribute('crossorigin');
  });

  // Snapshot root font-size & --ks-* custom vars so desktop typography stays exact 1:1
  const rootCs = window.getComputedStyle(document.documentElement);
  const rootVars: string[] = [];
  if (rootCs.fontSize) rootVars.push(`font-size: ${rootCs.fontSize}`);
  [
    '--ks-active-normal-font',
    '--ks-active-h1-font',
    '--ks-active-normal-size',
    '--ks-normal-scale',
  ].forEach((v) => {
    const val = rootCs.getPropertyValue(v).trim();
    if (val) rootVars.push(`${v}: ${val}`);
  });

  const { fontLinksHtml, inlineCss } = collectStandalonePrintStyles();
  const safeBase = escapeAttr(window.location.origin);
  const safeTitle = escapeAttr(exportFileName || 'krousmart-report');

  return `<!DOCTYPE html>
<html lang="km" class="ks-printing-modal-html" style="${escapeAttr(rootVars.join('; '))}">
<head>
  <meta charset="UTF-8" />
  <base href="${safeBase}/" />
  <title>${safeTitle}</title>
  ${fontLinksHtml}
  <style>${inlineCss}</style>
  <style>${opts.dynamicTableCss || ''}</style>
  <style>${opts.dynamicPageCss}</style>
  <style>
    html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; }
    .ks-print-modal-root, .ks-print-modal-card, .ks-print-modal-body, .ks-print-modal-desk, .ks-print-modal-canvas, .ks-print-paper-wrap {
      display: block !important; position: static !important; margin: 0 !important; padding: 0 !important; width: ${opts.paperWidthMm}mm !important; overflow: visible !important;
    }
    .ks-a4-paper {
      border: none !important; box-shadow: none !important; border-radius: 0 !important; margin: 0 !important; padding: 0 !important;
      width: ${opts.paperWidthMm}mm !important; transform: none !important;
    }
    .ks-a4-content-shell {
      width: ${opts.paperWidthMm}mm !important; max-width: ${opts.paperWidthMm}mm !important;
      padding: ${opts.marginTopMm}mm ${opts.marginRightMm}mm ${opts.marginBottomMm}mm ${opts.marginLeftMm}mm !important;
      box-sizing: border-box !important;
      box-decoration-break: clone !important;
      -webkit-box-decoration-break: clone !important;
    }
    .ks-after-table-anchor {
      position: relative !important;
      width: 100% !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    [data-ks-textbox], [data-ks-element], .ks-sel-active, .ks-cell-single-selected, .ks-table-selected {
      outline: none !important; box-shadow: none !important;
    }
    .ks-a4-paper, .ks-a4-paper * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
  </style>
</head>
<body class="ks-printing-modal">
  <div class="ks-print-modal-root">
    <div class="ks-print-modal-card">
      <div class="ks-print-modal-body">
        <div class="ks-print-modal-desk">
          <div class="ks-print-modal-canvas">
            <div class="ks-print-paper-wrap">
              ${clone.outerHTML}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Generates a 100% TRUE VECTOR Khmer PDF via Cloudflare Browser Rendering (/api/staff/export-pdf)
 * and downloads it directly with 1 click (NO Chrome Print Preview dialog, selectable real Khmer text!).
 */
export async function exportPaperToVectorPdf(
  paperEl: HTMLElement,
  exportFileName: string,
  opts: VectorPdfExportOptions
): Promise<VectorPdfExportResult> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await waitForImagesReady(paperEl);

  const html = buildStandaloneVectorHtml(paperEl, exportFileName, opts);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
  }

  const res = await fetch('/api/staff/export-pdf', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify({
      html,
      filename: exportFileName,
      paperWidthMm: opts.paperWidthMm,
      paperHeightMm: opts.paperHeightMm,
      landscape: opts.paperWidthMm > opts.paperHeightMm,
    }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as
      | { configured?: boolean; error?: string }
      | null;
    return {
      ok: false,
      configured: data?.configured ?? res.status !== 503,
      error: data?.error || `HTTP ${res.status}`,
    };
  }

  const blob = await res.blob();
  if (blob.size === 0) {
    return { ok: false, configured: true, error: 'Server returned an empty PDF.' };
  }
  triggerBlobDownload(blob, `${exportFileName}.pdf`);
  return { ok: true, configured: true };
}
