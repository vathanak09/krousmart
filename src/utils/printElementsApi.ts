import { supabase } from '../lib/supabase';
import type { PrintElementCategory, PrintR2Asset } from './printConfig';

export const ALLOWED_ELEMENT_MIMES = new Set([
  'image/png',
  'image/svg+xml',
  'image/webp',
  'image/jpeg',
]);

export const MAX_SVG_BYTES = 1 * 1024 * 1024;
export const MAX_RASTER_PROXY_BYTES = 2.8 * 1024 * 1024;
export const MAX_RASTER_PRESIGN_BYTES = 5 * 1024 * 1024;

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

function normalizeMime(file: File): string {
  const m = (file.type || '').toLowerCase().trim();
  if (m === 'image/jpg') return 'image/jpeg';
  if (m && ALLOWED_ELEMENT_MIMES.has(m)) return m;
  const name = file.name.toLowerCase();
  if (name.endsWith('.svg')) return 'image/svg+xml';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return m;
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

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('មិនអាចអានឯកសារបានទេ។'));
    reader.readAsDataURL(file);
  });
}

export async function probeImageDimensions(
  fileOrUrl: File | string
): Promise<{ width?: number; height?: number }> {
  const objectUrl = typeof fileOrUrl === 'string' ? null : URL.createObjectURL(fileOrUrl);
  const src = objectUrl || (fileOrUrl as string);
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        resolve(w > 0 && h > 0 ? { width: w, height: h } : {});
      };
      img.onerror = () => resolve({});
      img.src = src;
    });
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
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
  file: File,
  meta: {
    label: string;
    category: PrintElementCategory;
    onProgress?: (label: string) => void;
  }
): Promise<UploadR2ElementResult> {
  const mime = normalizeMime(file);
  if (!ALLOWED_ELEMENT_MIMES.has(mime)) {
    return { ok: false, error: 'អនុញ្ញាតតែ PNG, SVG, WebP ឬ JPEG ប៉ុណ្ណោះ។' };
  }
  const maxAllowed = mime === 'image/svg+xml' ? MAX_SVG_BYTES : MAX_RASTER_PRESIGN_BYTES;
  if (file.size <= 0 || file.size > maxAllowed) {
    return {
      ok: false,
      error:
        mime === 'image/svg+xml'
          ? 'ទំហំ SVG ធំពេក (អតិបរមា 1 MB)។'
          : 'ទំហំរូបភាពធំពេក (អតិបរមា 5 MB)។',
    };
  }

  const label = meta.label.trim() || file.name.replace(/\.[^.]+$/, '') || 'Element';
  const dims = await probeImageDimensions(file);
  const headers = await getAuthHeaders(true);

  // Attempt 1: Presigned direct-to-R2 PUT (handles up to 5 MB raster)
  try {
    meta.onProgress?.('កំពុងស្នើសុំតំណ Upload...');
    const presignRes = await fetch('/api/staff/elements', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        action: 'presign',
        filename: file.name,
        label,
        category: meta.category,
        contentType: mime,
        bytes: file.size,
      }),
    });
    const presignData = (await presignRes.json().catch(() => null)) as
      | { ok?: boolean; key?: string; uploadUrl?: string; publicUrl?: string; contentType?: string; cacheControl?: string; error?: string }
      | null;

    if (presignRes.ok && presignData?.ok && presignData.uploadUrl && presignData.key && presignData.publicUrl) {
      meta.onProgress?.('កំពុងបញ្ជូនទៅ Cloudflare R2...');
      const putRes = await fetch(presignData.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': presignData.contentType || mime,
        },
        body: file,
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
            bytes: file.size,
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
    // Likely CORS not yet configured on R2 bucket — fall through to proxy upload
  }

  // Attempt 2: Server-proxied upload fallback (no R2 CORS needed; <= 2.8 MB raster / <= 1 MB SVG)
  const proxyLimit = mime === 'image/svg+xml' ? MAX_SVG_BYTES : MAX_RASTER_PROXY_BYTES;
  if (file.size > proxyLimit) {
    return {
      ok: false,
      error: 'Direct R2 upload បរាជ័យ (ពិនិត្យ CORS លើ R2) ហើយឯកសារធំជាង 2.8 MB សម្រាប់ proxy fallback។',
    };
  }

  try {
    meta.onProgress?.('កំពុង Upload តាម Server...');
    const dataUrl = await readFileAsDataUrl(file);
    const proxyRes = await fetch('/api/staff/elements', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        dataUrl,
        filename: file.name,
        label,
        category: meta.category,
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
