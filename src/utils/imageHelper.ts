import { supabase } from '../lib/supabase';
import { uploadFileToSupabaseStorage } from './supabaseSync';

async function uploadToCloudflareR2(
  dataUrl: string,
  filename: string
): Promise<string | null> {
  try {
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

    const res = await fetch('/api/staff/upload', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({ dataUrl, filename }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.toLowerCase().includes('application/json')) {
      return null;
    }
    const payload = (await res.json()) as { ok?: boolean; url?: string };
    return payload?.ok && typeof payload.url === 'string' && payload.url ? payload.url : null;
  } catch {
    return null;
  }
}

/**
 * Compresses and center-crops a portrait image to crisp square WebP (JPEG fallback),
 * uploads to Cloudflare R2 (/api/staff/upload — $0 egress, 1-year CDN cache),
 * falls back to Supabase Storage ('student-media') for Admin if R2 isn't configured yet,
 * and finally falls back to compact embedded WebP/JPEG dataUrl.
 */
export async function processAndUploadImage(
  fileOrDataUrl: File | string,
  options: { squareCrop?: boolean; maxSize?: number; quality?: number } = {
    squareCrop: true,
    maxSize: 800,
    quality: 0.86,
  }
): Promise<string> {
  const rawDataUrl =
    typeof fileOrDataUrl === 'string' ? fileOrDataUrl : await readFileAsDataUrl(fileOrDataUrl);

  const optimizedDataUrl = await resizeImageDataUrl(
    rawDataUrl,
    options.maxSize ?? 800,
    options.squareCrop ?? true,
    options.quality ?? 0.86
  );

  const filename =
    typeof fileOrDataUrl === 'string' ? 'camera-photo.webp' : fileOrDataUrl.name || 'photo.webp';

  // 1. Primary: Cloudflare R2 ($0 egress — works for Admin, Teacher, and Student)
  const r2Url = await uploadToCloudflareR2(optimizedDataUrl, filename);
  if (r2Url) return r2Url;

  // 2. Fallback: Supabase Cloud Storage (Admin Supabase Auth session)
  try {
    const cloudUrl = await uploadFileToSupabaseStorage(optimizedDataUrl, filename);
    if (cloudUrl) return cloudUrl;
  } catch {
    // Fallback to compact embedded dataUrl
  }

  return optimizedDataUrl;
}

export async function uploadAttachmentFile(
  file: File
): Promise<{ url: string; name: string }> {
  const dataUrl = await readFileAsDataUrl(file);

  if (file.type.startsWith('image/')) {
    const r2Url = await uploadToCloudflareR2(dataUrl, file.name);
    if (r2Url) return { url: r2Url, name: file.name };
  }

  try {
    const cloudUrl = await uploadFileToSupabaseStorage(dataUrl, file.name);
    if (cloudUrl) return { url: cloudUrl, name: file.name };
  } catch {
    // Fallback to embedded dataUrl
  }

  return { url: dataUrl, name: file.name };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function resizeImageDataUrl(
  dataUrl: string,
  maxDim: number,
  squareCrop: boolean,
  quality = 0.86
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      if (squareCrop) {
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        const target = Math.min(maxDim, minSide);
        canvas.width = target;
        canvas.height = target;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, target, target);
      } else {
        const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }

      // Prefer WebP (~25-35% smaller than JPEG with crisp detail at 800px), fallback cleanly to JPEG
      const webp = canvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp')) {
        resolve(webp);
        return;
      }
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
