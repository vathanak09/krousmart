import { supabase } from '../lib/supabase';
import { uploadFileToSupabaseStorage } from './supabaseSync';

const ALLOWED_ORIGINAL_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_ORIGINAL_BYTES = 4 * 1024 * 1024; // Keep untouched original bytes up to 4 MB
const MAX_PROXY_BYTES = 2.8 * 1024 * 1024;
const THUMB_SIZE = 256;
const THUMB_QUALITY = 0.78;

function normalizeMime(mime: string): string {
  const m = (mime || '').toLowerCase().trim();
  if (m === 'image/jpg') return 'image/jpeg';
  return m;
}

function extFromMime(mime: string): string {
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/png') return 'png';
  return 'jpg';
}

async function getAuthHeaders(): Promise<Record<string, string>> {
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
  return headers;
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function mimeFromDataUrl(dataUrl: string): string {
  const m = dataUrl.match(/^data:([^;]+);base64,/i);
  return normalizeMime(m ? m[1] : 'image/jpeg');
}

async function normalizeOriginalBlob(fileOrDataUrl: File | string): Promise<{ blob: Blob; mime: string }> {
  if (typeof fileOrDataUrl === 'string') {
    const mime = mimeFromDataUrl(fileOrDataUrl);
    const rawBlob = await dataUrlToBlob(fileOrDataUrl);
    if (ALLOWED_ORIGINAL_MIMES.has(mime)) {
      return { blob: rawBlob, mime };
    }
    // Convert exotic data URL format (e.g. BMP/GIF) to full-size high-quality JPEG
    const converted = await convertImageToFullJpeg(fileOrDataUrl);
    return { blob: await dataUrlToBlob(converted), mime: 'image/jpeg' };
  }

  const fileMime = normalizeMime(fileOrDataUrl.type);
  if (ALLOWED_ORIGINAL_MIMES.has(fileMime)) {
    // Keep exact untouched original bytes & resolution
    return { blob: fileOrDataUrl, mime: fileMime };
  }
  // Convert unsupported raw format (e.g. HEIC if browser decodes it) at full resolution
  const rawUrl = await blobToDataUrl(fileOrDataUrl);
  const converted = await convertImageToFullJpeg(rawUrl);
  return { blob: await dataUrlToBlob(converted), mime: 'image/jpeg' };
}

function convertImageToFullJpeg(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', 0.92));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function loadHtmlImage(sourceUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = sourceUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } else {
      resolve(null);
    }
  });
}

/**
 * Progressively compresses oversized photos while preserving aspect ratio and crisp download quality.
 * Stops at the very first step that fits under `maxBytes` (tries full resolution first, then gently steps down).
 */
async function compressOriginalToFit(
  sourceBlob: Blob,
  maxBytes: number
): Promise<{ blob: Blob; mime: string } | null> {
  const objectUrl = URL.createObjectURL(sourceBlob);
  try {
    const img = await loadHtmlImage(objectUrl);
    if (!img) return null;
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;

    const tiers: Array<{ maxDim: number; quality: number }> = [
      { maxDim: Math.max(natW, natH), quality: 0.9 },
      { maxDim: 3200, quality: 0.88 },
      { maxDim: 2560, quality: 0.85 },
      { maxDim: 2048, quality: 0.82 },
      { maxDim: 1600, quality: 0.78 },
      { maxDim: 1280, quality: 0.74 },
    ];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let best: Blob | null = null;
    for (const tier of tiers) {
      const ratio = Math.min(tier.maxDim / natW, tier.maxDim / natH, 1);
      const w = Math.max(1, Math.round(natW * ratio));
      const h = Math.max(1, Math.round(natH * ratio));
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);

      const candidate = await canvasToBlob(canvas, 'image/jpeg', tier.quality);
      if (!candidate) continue;
      if (!best || candidate.size < best.size) best = candidate;
      if (candidate.size <= maxBytes) {
        return { blob: candidate, mime: 'image/jpeg' };
      }
    }

    return best ? { blob: best, mime: 'image/jpeg' } : null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function createSquareThumbnailDataUrl(
  sourceDataUrl: string,
  maxDim = THUMB_SIZE,
  quality = THUMB_QUALITY
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(sourceDataUrl);
        return;
      }
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const minSide = Math.min(w, h);
      const sx = (w - minSide) / 2;
      const sy = (h - minSide) / 2;
      const target = Math.min(maxDim, minSide);
      canvas.width = target;
      canvas.height = target;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, target, target);

      const webp = canvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp')) {
        resolve(webp);
        return;
      }
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}

async function uploadPairViaR2(params: {
  originalBlob: Blob;
  originalMime: string;
  thumbDataUrl: string;
  filename: string;
}): Promise<string | null> {
  const { originalBlob, originalMime, thumbDataUrl, filename } = params;
  const thumbMime = mimeFromDataUrl(thumbDataUrl);
  const thumbBlob = await dataUrlToBlob(thumbDataUrl);

  let authHeaders: Record<string, string>;
  try {
    authHeaders = await getAuthHeaders();
  } catch {
    return null;
  }

  // 1. Preferred: Presigned Direct-to-R2 PUT (no Vercel 4.5 MB limit — works for 10 MB+ originals)
  try {
    const presignRes = await fetch('/api/staff/upload', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders,
      body: JSON.stringify({
        action: 'presign',
        originalContentType: originalMime,
        originalBytes: originalBlob.size,
        thumbContentType: thumbMime,
        filename,
      }),
    });
    const ct = presignRes.headers.get('content-type') || '';
    if (presignRes.ok && ct.toLowerCase().includes('application/json')) {
      const presign = (await presignRes.json()) as {
        ok?: boolean;
        thumb?: { uploadUrl: string; publicUrl: string; contentType: string };
        original?: { uploadUrl: string; publicUrl: string; contentType: string };
      };
      if (presign.ok && presign.thumb?.uploadUrl && presign.original?.uploadUrl) {
        const [putThumb, putOrig] = await Promise.all([
          fetch(presign.thumb.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': presign.thumb.contentType },
            body: thumbBlob,
          }),
          fetch(presign.original.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': presign.original.contentType },
            body: originalBlob,
          }),
        ]);
        if (putThumb.ok && putOrig.ok) {
          return presign.thumb.publicUrl;
        }
      }
    }
  } catch {
    // Fall through to server-proxied dual upload (e.g., if R2 CORS isn't configured yet)
  }

  // 2. Fallback: Server-proxied dual upload (works without R2 CORS; auto-compresses oversized originals cleanly)
  const proxyOrigBudget = Math.max(256 * 1024, MAX_PROXY_BYTES - thumbBlob.size - 64 * 1024);
  let proxyOrigBlob = originalBlob;
  let proxyOrigMime = originalMime;
  if (proxyOrigBlob.size > proxyOrigBudget) {
    const compressed = await compressOriginalToFit(proxyOrigBlob, proxyOrigBudget);
    if (compressed) {
      proxyOrigBlob = compressed.blob;
      proxyOrigMime = compressed.mime;
    }
  }
  if (thumbBlob.size + proxyOrigBlob.size <= MAX_PROXY_BYTES) {
    try {
      const originalDataUrl = await blobToDataUrl(proxyOrigBlob);
      const res = await fetch('/api/staff/upload', {
        method: 'POST',
        credentials: 'same-origin',
        headers: authHeaders,
        body: JSON.stringify({
          thumbDataUrl,
          originalDataUrl,
          originalContentType: proxyOrigMime,
          filename,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.toLowerCase().includes('application/json')) {
        const payload = (await res.json()) as { ok?: boolean; url?: string };
        if (payload.ok && typeof payload.url === 'string' && payload.url) {
          return payload.url;
        }
      }
    } catch {
      // Fall through to Supabase Storage / compact thumbnail fallback
    }
  }

  return null;
}

async function uploadPairViaSupabaseStorage(params: {
  originalBlob: Blob;
  originalMime: string;
  thumbDataUrl: string;
}): Promise<string | null> {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) return null;

  const { originalBlob, originalMime, thumbDataUrl } = params;
  const thumbMime = mimeFromDataUrl(thumbDataUrl);
  const thumbBlob = await dataUrlToBlob(thumbDataUrl);
  const origExt = extFromMime(originalMime);
  const thumbExt = extFromMime(thumbMime);
  const base = `${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const thumbPath = `${base}-thumb-${origExt}.${thumbExt}`;
  const origPath = `${base}-orig.${origExt}`;

  const [thumbRes, origRes] = await Promise.all([
    supabase.storage.from('student-media').upload(thumbPath, thumbBlob, {
      contentType: thumbMime,
      cacheControl: '31536000',
      upsert: true,
    }),
    supabase.storage.from('student-media').upload(origPath, originalBlob, {
      contentType: originalMime,
      cacheControl: '31536000',
      upsert: true,
    }),
  ]);
  if (thumbRes.error || origRes.error) return null;

  const { data } = supabase.storage.from('student-media').getPublicUrl(thumbPath);
  return data.publicUrl || null;
}

/**
 * Dual-resolution upload pipeline:
 * 1. Keeps the exact UNTOUCHED original photo for full-resolution View / Zoom / Download (`...-orig.<ext>`).
 * 2. Generates a separate crisp 256px WebP thumbnail (`...-thumb-<origExt>.webp`) stored in `photo_url`
 *    so tables, cards, and headers load fast with minimal egress and zero DB schema changes.
 *
 * Returns the thumbnail URL (which resolves back to its sibling original via `resolveOriginalPhotoUrl()`).
 */
export async function processAndUploadImage(
  fileOrDataUrl: File | string,
  options: {
    squareCrop?: boolean;
    maxSize?: number;
    quality?: number;
    /** User-positioned 256x256 thumbnail from AvatarCropModal (original photo stays intact/full-res!) */
    customThumbDataUrl?: string;
  } = {
    squareCrop: true,
    maxSize: THUMB_SIZE,
    quality: THUMB_QUALITY,
  }
): Promise<string> {
  let { blob: originalBlob, mime: originalMime } = await normalizeOriginalBlob(fileOrDataUrl);
  // Keep untouched original bytes up to 4 MB; progressively compress oversized photos with high quality
  if (originalBlob.size > MAX_ORIGINAL_BYTES) {
    const compressed = await compressOriginalToFit(originalBlob, MAX_ORIGINAL_BYTES);
    if (compressed) {
      originalBlob = compressed.blob;
      originalMime = compressed.mime;
    }
  }
  const thumbDataUrl = options.customThumbDataUrl
    ? options.customThumbDataUrl
    : await createSquareThumbnailDataUrl(
        typeof fileOrDataUrl === 'string' ? fileOrDataUrl : await blobToDataUrl(originalBlob),
        options.maxSize ?? THUMB_SIZE,
        options.quality ?? THUMB_QUALITY
      );

  const filename =
    typeof fileOrDataUrl === 'string' ? 'camera-photo.jpg' : fileOrDataUrl.name || 'photo.jpg';

  // 1. Primary: Cloudflare R2 ($0 egress, presigned direct PUT + proxy fallback)
  const r2ThumbUrl = await uploadPairViaR2({
    originalBlob,
    originalMime,
    thumbDataUrl,
    filename,
  });
  if (r2ThumbUrl) return r2ThumbUrl;

  // 2. Secondary: Supabase Storage (Admin Supabase Auth session)
  try {
    const sbThumbUrl = await uploadPairViaSupabaseStorage({
      originalBlob,
      originalMime,
      thumbDataUrl,
    });
    if (sbThumbUrl) return sbThumbUrl;
  } catch {
    // Fall through to compact thumbnail dataURL so DB stays small
  }

  return thumbDataUrl;
}

/**
 * Deletes old/discarded R2 photo pairs (`-thumb` + `-orig`) via `/api/staff/upload` (`action: 'delete'`).
 * Safe to fire-and-forget: ignores data/blob/empty URLs and swallows network errors.
 */
export async function deleteUploadedMediaUrls(urls: Array<string | null | undefined>): Promise<void> {
  const cleanUrls = Array.from(
    new Set(
      urls
        .map((u) => String(u || '').trim())
        .filter((u) => /^https?:\/\//i.test(u))
    )
  ).slice(0, 20);
  if (cleanUrls.length === 0) return;

  try {
    const authHeaders = await getAuthHeaders();
    await fetch('/api/staff/upload', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders,
      body: JSON.stringify({
        action: 'delete',
        urls: cleanUrls,
      }),
    });
  } catch {
    // Best-effort cleanup; never block UI saving/deleting
  }
}

export async function uploadAttachmentFile(
  file: File
): Promise<{ url: string; name: string }> {
  const dataUrl = await blobToDataUrl(file);
  try {
    const cloudUrl = await uploadFileToSupabaseStorage(dataUrl, file.name);
    if (cloudUrl) return { url: cloudUrl, name: file.name };
  } catch {
    // Fallback to embedded dataUrl
  }
  return { url: dataUrl, name: file.name };
}
