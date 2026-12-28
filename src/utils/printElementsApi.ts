import { supabase } from '../lib/supabase';
import type { PrintElementCategory, PrintR2Asset } from './printConfig';

export const ALLOWED_ELEMENT_MIMES = new Set([
  'image/png',
  'image/svg+xml',
  'image/webp',
  'image/jpeg',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/x-icon',
  'image/tiff',
  'image/heic',
  'image/heif',
  'image/jxl',
]);

const MIME_ALIASES: Record<string, string> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/jfif': 'image/jpeg',
  'image/pjp': 'image/jpeg',
  'image/x-citrix-jpeg': 'image/jpeg',
  'image/x-png': 'image/png',
  'image/apng': 'image/png',
  'image/svg': 'image/svg+xml',
  'image/x-ms-bmp': 'image/bmp',
  'image/x-bmp': 'image/bmp',
  'image/vnd.microsoft.icon': 'image/x-icon',
  'image/ico': 'image/x-icon',
  'image/tif': 'image/tiff',
};

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  apng: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  jfif: 'image/jpeg',
  pjpeg: 'image/jpeg',
  pjp: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  dib: 'image/bmp',
  ico: 'image/x-icon',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  heic: 'image/heic',
  heif: 'image/heif',
  jxl: 'image/jxl',
};

/** Formats that should be converted to PNG/WebP when browser can decode them, for universal display. */
const CONVERT_FOR_COMPAT_MIMES = new Set([
  'image/bmp',
  'image/tiff',
  'image/heic',
  'image/heif',
  'image/jxl',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/tiff': 'tiff',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/jxl': 'jxl',
};

export const ELEMENT_FILE_ACCEPT =
  'image/*,.png,.jpg,.jpeg,.jpe,.jfif,.pjpeg,.pjp,.svg,.webp,.gif,.avif,.bmp,.dib,.ico,.tif,.tiff,.heic,.heif,.apng,.jxl';

export const MAX_SVG_BYTES = 1 * 1024 * 1024;
export const MAX_RASTER_PROXY_BYTES = 2.8 * 1024 * 1024;
export const MAX_RASTER_PRESIGN_BYTES = 10 * 1024 * 1024;

export interface FetchR2ElementsResult {
  ok: boolean;
  configured: boolean;
  canManage: boolean;
  items: PrintR2Asset[];
  error?: string;
}

export interface UploadR2ElementResult {
  ok: boolean;
  item?: PrintR2Asset;
  error?: string;
}

export function formatElementMimeLabel(mimeType: string): string {
  const m = (mimeType || '').toLowerCase();
  if (m.includes('svg')) return 'SVG';
  if (m.includes('jpeg') || m.includes('jpg') || m.includes('jfif')) return 'JPG';
  if (m.includes('png')) return 'PNG';
  if (m.includes('webp')) return 'WEBP';
  if (m.includes('gif')) return 'GIF';
  if (m.includes('avif')) return 'AVIF';
  if (m.includes('bmp')) return 'BMP';
  if (m.includes('icon') || m.includes('ico')) return 'ICO';
  if (m.includes('tiff') || m.includes('tif')) return 'TIFF';
  if (m.includes('heic')) return 'HEIC';
  if (m.includes('heif')) return 'HEIF';
  if (m.includes('jxl')) return 'JXL';
  return (m.split('/')[1] || 'IMG').slice(0, 5).toUpperCase();
}

function sniffImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 4) return null;
  // PNG
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF
  if (bytes.byteLength >= 6) {
    const s = String.fromCharCode(...bytes.slice(0, 6));
    if (s === 'GIF87a' || s === 'GIF89a') return 'image/gif';
  }
  // WebP
  if (bytes.byteLength >= 12) {
    const riff = String.fromCharCode(...bytes.slice(0, 4));
    const webp = String.fromCharCode(...bytes.slice(8, 12));
    if (riff === 'RIFF' && webp === 'WEBP') return 'image/webp';
  }
  // BMP
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
  // TIFF
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
  ) {
    return 'image/tiff';
  }
  // ICO
  if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) {
    return 'image/x-icon';
  }
  // ISO BMFF (AVIF / HEIC / HEIF)
  if (bytes.byteLength >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp') {
    const brand = String.fromCharCode(...bytes.slice(8, 12)).toLowerCase();
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx') {
      return 'image/heic';
    }
    if (brand === 'mif1' || brand === 'msf1' || brand === 'heif') return 'image/heif';
  }
  // JPEG XL
  if (
    (bytes[0] === 0xff && bytes[1] === 0x0a) ||
    (bytes.byteLength >= 12 &&
      bytes[0] === 0x00 &&
      bytes[1] === 0x00 &&
      bytes[2] === 0x00 &&
      bytes[3] === 0x0c &&
      String.fromCharCode(...bytes.slice(4, 8)) === 'JXL ')
  ) {
    return 'image/jxl';
  }
  return null;
}

async function detectImageMime(file: File): Promise<string> {
  // 1. Sniff real magic bytes first so e.g. a WebP renamed as .jpg gets stored accurately!
  try {
    const headBuf = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    const sniffed = sniffImageMimeFromBytes(headBuf);
    if (sniffed) return sniffed;
    // Check SVG signature for text-based SVGs
    const headText = new TextDecoder('utf-8', { fatal: false })
      .decode(await file.slice(0, 512).arrayBuffer())
      .trimStart();
    if (/^(?:<\?xml|<!--|<svg[\s>])/i.test(headText)) {
      const fullText = await file.text();
      if (/<svg[\s>]/i.test(fullText)) return 'image/svg+xml';
    }
  } catch {
    // Fall back to declared MIME / extension
  }

  const declared = (file.type || '').toLowerCase().trim();
  const aliased = MIME_ALIASES[declared] || declared;
  if (aliased && ALLOWED_ELEMENT_MIMES.has(aliased)) return aliased;

  const ext = file.name.split('.').pop()?.toLowerCase().trim() || '';
  if (EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];

  return aliased;
}

async function getAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
  }
  return headers;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('មិនអាចអានឯកសារបានទេ។'));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } else {
      resolve(null);
    }
  });
}

function replaceFileExt(filename: string, ext: string): string {
  const base = filename.replace(/\.[^.]+$/, '') || 'element';
  return `${base}.${ext}`;
}

export async function probeImageDimensions(
  fileOrUrl: File | string
): Promise<{ width?: number; height?: number }> {
  const objectUrl = typeof fileOrUrl === 'string' ? null : URL.createObjectURL(fileOrUrl);
  const src = objectUrl || (fileOrUrl as string);
  try {
    const img = await loadHtmlImage(src);
    if (!img) return {};
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    return w > 0 && h > 0 ? { width: w, height: h } : {};
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Converts a decodable image Blob into a browser-universal PNG/WebP/JPEG Blob.
 */
async function convertImageForCompatibility(
  blob: Blob,
  filename: string,
  targetMime: 'image/png' | 'image/webp' | 'image/jpeg',
  maxBytes?: number,
  initialQuality = 0.92
): Promise<{ file: File; mime: string; width: number; height: number } | null> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadHtmlImage(objectUrl);
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;

    const srcW = img.naturalWidth;
    const srcH = img.naturalHeight;
    const maxDims = maxBytes ? [srcW, 2400, 1800, 1400, 1024] : [srcW];
    const qualities =
      targetMime === 'image/png'
        ? [undefined]
        : maxBytes
        ? [initialQuality, 0.85, 0.78, 0.7]
        : [initialQuality];

    for (const dim of maxDims) {
      const scale = dim < Math.max(srcW, srcH) ? dim / Math.max(srcW, srcH) : 1;
      const w = Math.max(1, Math.round(srcW * scale));
      const h = Math.max(1, Math.round(srcH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      if (targetMime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);

      for (const q of qualities) {
        const out = await canvasToBlob(canvas, targetMime, q);
        if (!out) continue;
        if (!maxBytes || out.size <= maxBytes) {
          const ext = MIME_TO_EXT[targetMime] || 'png';
          return {
            file: new File([out], replaceFileExt(filename, ext), { type: targetMime }),
            mime: targetMime,
            width: w,
            height: h,
          };
        }
      }
    }
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatElementBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function fetchR2Elements(
  category?: PrintElementCategory | 'all'
): Promise<FetchR2ElementsResult> {
  try {
    const headers = await getAuthHeaders(false);
    const qs = category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : '';
    const res = await fetch(`/api/staff/elements${qs}`, {
      method: 'GET',
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; configured?: boolean; canManage?: boolean; items?: PrintR2Asset[]; error?: string }
      | null;

    if (!res.ok) {
      return {
        ok: false,
        configured: data?.configured ?? res.status !== 503,
        canManage: false,
        items: [],
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return {
      ok: Boolean(data?.ok),
      configured: data?.configured !== false,
      canManage: Boolean(data?.canManage),
      items: Array.isArray(data?.items) ? data!.items! : [],
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      canManage: false,
      items: [],
      error: err instanceof Error ? err.message : 'មិនអាចភ្ជាប់ទៅ R2 Library បានទេ។',
    };
  }
}

export async function uploadR2Element(
  rawFile: File,
  meta: {
    label: string;
    category: PrintElementCategory;
    onProgress?: (label: string) => void;
  }
): Promise<UploadR2ElementResult> {
  const detectedMime = await detectImageMime(rawFile);
  const isDeclaredImage = (rawFile.type || '').toLowerCase().startsWith('image/');
  if (!ALLOWED_ELEMENT_MIMES.has(detectedMime) && !isDeclaredImage) {
    return {
      ok: false,
      error: 'អនុញ្ញាតតែឯកសាររូបភាព (PNG, JPG, WebP, SVG, GIF, AVIF, BMP, ICO, TIFF, HEIC...) ប៉ុណ្ណោះ។',
    };
  }

  let uploadFile: File = rawFile;
  let mime = ALLOWED_ELEMENT_MIMES.has(detectedMime) ? detectedMime : '';
  let dims: { width?: number; height?: number } = {};

  const isSvg = mime === 'image/svg+xml';
  const isGif = mime === 'image/gif';

  if (!isSvg) {
    meta.onProgress?.('កំពុងពិនិត្យទម្រង់រូបភាព...');
    dims = await probeImageDimensions(rawFile);
    const canDecodeInBrowser = Boolean(dims.width && dims.height);

    if (!canDecodeInBrowser) {
      return {
        ok: false,
        error: `កម្មវិធីរុករកនេះមិនអាចបើកទម្រង់រូបភាព "${formatElementMimeLabel(
          detectedMime || rawFile.type || rawFile.name.split('.').pop() || 'file'
        )}" បានទេ។ សូមរក្សាទុក/បំប្លែងជា PNG, JPG ឬ WebP ជាមុន។`,
      };
    }

    // Convert exotic / non-universal image formats (BMP, TIFF, HEIC, HEIF, JXL, unknown image/*)
    // to crisp lossless PNG (or WebP if > 5 MB) so every browser & Print Preview displays cleanly!
    const needsCompatConvert = !mime || CONVERT_FOR_COMPAT_MIMES.has(mime);
    if (needsCompatConvert) {
      meta.onProgress?.('កំពុងបំប្លែងឱ្យស្គាល់គ្រប់ Browser...');
      const asPng = await convertImageForCompatibility(rawFile, rawFile.name, 'image/png', 5 * 1024 * 1024);
      const converted =
        asPng ||
        (await convertImageForCompatibility(rawFile, rawFile.name, 'image/webp', 5 * 1024 * 1024, 0.92));
      if (!converted) {
        return { ok: false, error: 'មិនអាចបំប្លែងឯកសាររូបភាពនេះបានទេ។' };
      }
      uploadFile = converted.file;
      mime = converted.mime;
      dims = { width: converted.width, height: converted.height };
    } else if (MIME_TO_EXT[mime]) {
      // Ensure filename extension & File.type match the sniffed canonical MIME
      const expectedExt = MIME_TO_EXT[mime];
      const currentExt = rawFile.name.split('.').pop()?.toLowerCase() || '';
      if (rawFile.type !== mime || (mime !== 'image/jpeg' && currentExt !== expectedExt)) {
        uploadFile = new File([rawFile], replaceFileExt(rawFile.name, expectedExt), { type: mime });
      }
    }
  } else {
    dims = await probeImageDimensions(rawFile);
  }

  const maxAllowed = isSvg ? MAX_SVG_BYTES : MAX_RASTER_PRESIGN_BYTES;
  if (uploadFile.size <= 0 || uploadFile.size > maxAllowed) {
    return {
      ok: false,
      error: isSvg
        ? 'ទំហំ SVG ធំពេក (អតិបរមា 1 MB)។'
        : 'ទំហំរូបភាពធំពេក (អតិបរមា 10 MB)។',
    };
  }

  const label = meta.label.trim() || rawFile.name.replace(/\.[^.]+$/, '') || 'Element';
  const headers = await getAuthHeaders(true);

  // Attempt 1: Presigned direct-to-R2 PUT (handles up to 10 MB raster)
  try {
    meta.onProgress?.('កំពុងស្នើសុំតំណ Upload...');
    const presignRes = await fetch('/api/staff/elements', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        action: 'presign',
        filename: uploadFile.name,
        label,
        category: meta.category,
        contentType: mime,
        bytes: uploadFile.size,
      }),
    });
    const presignData = (await presignRes.json().catch(() => null)) as
      | {
          ok?: boolean;
          key?: string;
          uploadUrl?: string;
          publicUrl?: string;
          contentType?: string;
          error?: string;
        }
      | null;

    if (presignRes.ok && presignData?.ok && presignData.uploadUrl && presignData.key && presignData.publicUrl) {
      meta.onProgress?.('កំពុងបញ្ជូនទៅ Cloudflare R2...');
      const putRes = await fetch(presignData.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': presignData.contentType || mime,
        },
        body: uploadFile,
      });

      if (putRes.ok) {
        meta.onProgress?.('កំពុងរក្សាទុកក្នុងបញ្ជី...');
        const regRes = await fetch('/api/staff/elements', {
          method: 'POST',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify({
            action: 'register',
            key: presignData.key,
            url: presignData.publicUrl,
            label,
            category: meta.category,
            contentType: mime,
            bytes: uploadFile.size,
            naturalWidth: dims.width,
            naturalHeight: dims.height,
          }),
        });
        const regData = (await regRes.json().catch(() => null)) as
          | { ok?: boolean; item?: PrintR2Asset; error?: string }
          | null;
        if (regRes.ok && regData?.ok && regData.item) {
          return { ok: true, item: regData.item };
        }
        return { ok: false, error: regData?.error || 'មិនអាចចុះបញ្ជី Element បានទេ។' };
      }
    } else if (presignRes.status === 401 || presignRes.status === 403) {
      return { ok: false, error: presignData?.error || 'អ្នកមិនមានសិទ្ធិ Upload ទេ។' };
    }
  } catch {
    // Likely CORS not yet configured on R2 bucket — fall through to server proxy upload
  }

  // Attempt 2: Server-proxied upload fallback (no R2 CORS needed; <= 2.8 MB raster / <= 1 MB SVG)
  const proxyLimit = isSvg ? MAX_SVG_BYTES : MAX_RASTER_PROXY_BYTES;
  let proxyFile = uploadFile;
  let proxyMime = mime;

  if (proxyFile.size > proxyLimit) {
    if (isSvg || isGif) {
      return {
        ok: false,
        error: isSvg
          ? 'ទំហំ SVG ធំពេក (អតិបរមា 1 MB)។'
          : 'Direct R2 upload បរាជ័យ ហើយ GIF ធំជាង 2.8 MB សម្រាប់ proxy fallback។',
      };
    }
    meta.onProgress?.('កំពុងបង្រួមទំហំសម្រាប់ Upload...');
    const targetFmt: 'image/jpeg' | 'image/webp' =
      mime === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const compressed = await convertImageForCompatibility(
      uploadFile,
      uploadFile.name,
      targetFmt,
      MAX_RASTER_PROXY_BYTES - 64 * 1024,
      0.9
    );
    if (!compressed) {
      return {
        ok: false,
        error: 'Direct R2 upload បរាជ័យ ហើយមិនអាចបង្រួមរូបភាពឱ្យតូចជាង 2.8 MB បានទេ។',
      };
    }
    proxyFile = compressed.file;
    proxyMime = compressed.mime;
    dims = { width: compressed.width, height: compressed.height };
  }

  try {
    meta.onProgress?.('កំពុង Upload តាម Server...');
    const dataUrl = await readBlobAsDataUrl(proxyFile);
    const proxyRes = await fetch('/api/staff/elements', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        dataUrl,
        filename: proxyFile.name,
        label,
        category: meta.category,
        contentType: proxyMime,
        naturalWidth: dims.width,
        naturalHeight: dims.height,
      }),
    });
    const proxyData = (await proxyRes.json().catch(() => null)) as
      | { ok?: boolean; item?: PrintR2Asset; error?: string }
      | null;
    if (!proxyRes.ok || !proxyData?.ok || !proxyData.item) {
      return { ok: false, error: proxyData?.error || 'Upload បរាជ័យ។' };
    }
    return { ok: true, item: proxyData.item };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Upload បរាជ័យ។' };
  }
}

export async function updateR2Element(
  id: string,
  patch: { label?: string; category?: PrintElementCategory }
): Promise<{ ok: boolean; item?: PrintR2Asset; error?: string }> {
  try {
    const headers = await getAuthHeaders(true);
    const res = await fetch('/api/staff/elements', {
      method: 'PATCH',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({ id, ...patch }),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; item?: PrintR2Asset; error?: string }
      | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true, item: data.item };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Update failed' };
  }
}

export async function deleteR2Element(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders(false);
    const res = await fetch(`/api/staff/elements?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
      credentials: 'same-origin',
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Delete failed' };
  }
}
