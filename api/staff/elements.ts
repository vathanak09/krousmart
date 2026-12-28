import crypto from 'node:crypto';
import {
  deleteObjectFromR2,
  getObjectFromR2,
  getR2Config,
  isR2Configured,
  putObjectToR2,
  safeR2Segment,
  signR2PresignedPutUrl,
} from '../_lib/r2.js';
import {
  assertSameOrigin,
  getSupabaseAdmin,
  jsonError,
  verifyLiveStaffSession,
} from '../_lib/staffServer.js';

const CACHE_CONTROL = 'public, max-age=31536000, immutable';
const MAX_RASTER_PROXY_BYTES = 2.8 * 1024 * 1024;
const MAX_RASTER_PRESIGN_BYTES = 10 * 1024 * 1024;
const MAX_SVG_BYTES = 1 * 1024 * 1024;

const ALLOWED_CATEGORIES = new Set(['frame', 'corner', 'badge', 'logo', 'divider', 'other']);
const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/svg+xml': 'svg',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/tiff': 'tiff',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/jxl': 'jxl',
};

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

const SAFE_PROXY_KEY_RE =
  /^krousmart\/[a-zA-Z0-9_-]{1,64}\/elements\/(?:frame|corner|badge|logo|divider|other)\/[a-zA-Z0-9._-]+$/;

interface ManifestItem {
  id: string;
  key: string;
  url: string;
  proxyUrl?: string;
  label: string;
  category: string;
  mimeType: string;
  bytes: number;
  naturalWidth?: number;
  naturalHeight?: number;
  createdAt: string;
  uploadedBy?: string;
}

interface AuthResult {
  ownerId: string;
  isAdmin: boolean;
  actorLabel: string;
}

function getProxySecret(): string {
  return (process.env.STAFF_SESSION_SECRET || process.env.R2_SECRET_ACCESS_KEY || '').trim();
}

function signProxyKey(key: string): string | null {
  const secret = getProxySecret();
  if (!secret) return null;
  return crypto
    .createHmac('sha256', secret)
    .update(`krousmart-element-proxy:${key}`, 'utf8')
    .digest('base64url');
}

function buildElementProxyUrl(key: string): string | undefined {
  if (!SAFE_PROXY_KEY_RE.test(key) || key.includes('..')) return undefined;
  const sig = signProxyKey(key);
  if (!sig) return undefined;
  return `/api/staff/elements?proxy=${encodeURIComponent(key)}&sig=${encodeURIComponent(sig)}`;
}

function verifyProxySignature(key: string, sig: string): boolean {
  if (!SAFE_PROXY_KEY_RE.test(key) || key.includes('..') || !sig) return false;
  const expected = signProxyKey(key);
  if (!expected) return false;
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function withProxyUrl(item: ManifestItem): ManifestItem {
  const proxyUrl = buildElementProxyUrl(item.key);
  return proxyUrl ? { ...item, proxyUrl } : item;
}

function normalizeCategory(raw: unknown): string {
  const clean = String(raw || 'other').trim().toLowerCase();
  return ALLOWED_CATEGORIES.has(clean) ? clean : 'other';
}

function normalizeMime(raw: unknown, filename?: string): string | null {
  const m = String(raw || '').trim().toLowerCase();
  const mapped = MIME_ALIASES[m] || m;
  if (MIME_TO_EXT[mapped]) return mapped;
  if (filename) {
    const ext = filename.split('.').pop()?.trim().toLowerCase() || '';
    if (EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];
  }
  return null;
}

function sniffImageMimeFromBuffer(buf: Buffer): string | null {
  if (buf.byteLength < 4) return null;
  // PNG
  if (buf.byteLength >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF
  if (buf.byteLength >= 6) {
    const sig6 = buf.subarray(0, 6).toString('ascii');
    if (sig6 === 'GIF87a' || sig6 === 'GIF89a') return 'image/gif';
  }
  // WebP (RIFF....WEBP)
  if (
    buf.byteLength >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // BMP
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  // TIFF
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return 'image/tiff';
  }
  // ICO
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return 'image/x-icon';
  }
  // ISO BMFF (AVIF / HEIC / HEIF)
  if (buf.byteLength >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx') return 'image/heic';
    if (brand === 'mif1' || brand === 'msf1' || brand === 'heif') return 'image/heif';
  }
  // JXL codestream or container
  if (
    (buf[0] === 0xff && buf[1] === 0x0a) ||
    (buf.byteLength >= 12 &&
      buf[0] === 0x00 &&
      buf[1] === 0x00 &&
      buf[2] === 0x00 &&
      buf[3] === 0x0c &&
      buf.subarray(4, 8).toString('ascii') === 'JXL ')
  ) {
    return 'image/jxl';
  }
  // SVG text
  const head = buf.subarray(0, Math.min(buf.byteLength, 1024)).toString('utf8').trimStart();
  if (/^(?:<\?xml|<!--|<svg[\s>])/i.test(head) && /<svg[\s>]/i.test(buf.toString('utf8'))) {
    return 'image/svg+xml';
  }
  return null;
}

function safeSlug(raw: string): string {
  const clean = String(raw || 'element')
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return clean || 'element';
}

function validateSafeSvg(buf: Buffer): string | null {
  const text = buf.toString('utf8');
  if (!/<svg[\s>]/i.test(text)) {
    return 'ឯកសារ SVG មិនត្រឹមត្រូវ (រកមិនឃើញ <svg> tag)។';
  }
  if (/<script[\s>]/i.test(text)) {
    return 'SVG មិនអនុញ្ញាតឱ្យមាន <script> ទេ។';
  }
  if (/<foreignObject[\s>]/i.test(text)) {
    return 'SVG មិនអនុញ្ញាតឱ្យមាន <foreignObject> ទេ។';
  }
  if (/\son[a-z]+\s*=/i.test(text)) {
    return 'SVG មិនអនុញ្ញាត event handlers (on*=) ទេ។';
  }
  if (/javascript\s*:/i.test(text)) {
    return 'SVG មិនអនុញ្ញាត javascript: URI ទេ។';
  }
  if (/<image[^>]+(?:href|xlink:href)\s*=\s*["']https?:\/\//i.test(text)) {
    return 'SVG មិនអនុញ្ញាត external <image> URL ទេ។';
  }
  return null;
}

function decodeDataUrl(
  dataUrl: string,
  filename?: string
): { contentType: string; ext: string; buffer: Buffer } | null {
  const m = String(dataUrl || '').match(
    /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!m) return null;
  const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  if (buffer.byteLength === 0) return null;
  // Prefer true magic bytes so e.g. a WebP renamed .jpg is stored with the right Content-Type
  const contentType = sniffImageMimeFromBuffer(buffer) || normalizeMime(m[1], filename);
  if (!contentType || !MIME_TO_EXT[contentType]) return null;
  return { contentType, ext: MIME_TO_EXT[contentType], buffer };
}

async function resolveAuth(request: Request): Promise<AuthResult | null> {
  const authHeader = request.headers.get('authorization') || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data, error } = await supabase.auth.getUser(bearerMatch[1].trim());
      if (!error && data?.user?.id) {
        return {
          ownerId: data.user.id,
          isAdmin: true,
          actorLabel: data.user.email || 'admin',
        };
      }
    }
  }

  const ctx = await verifyLiveStaffSession(request);
  if (!ctx) return null;
  if (ctx.payload.role === 'guest' || ctx.payload.role === 'class_leader' || ctx.payload.role === 'student') {
    return null;
  }
  return {
    ownerId: ctx.payload.ownerTeacherId,
    isAdmin: false,
    actorLabel: ctx.payload.accountId || 'teacher',
  };
}

function manifestKeyFor(ownerId: string): string {
  return `krousmart/${safeR2Segment(ownerId)}/elements/manifest.json`;
}

function elementsPrefixFor(ownerId: string): string {
  return `krousmart/${safeR2Segment(ownerId)}/elements/`;
}

async function readManifest(ownerId: string): Promise<ManifestItem[]> {
  const obj = await getObjectFromR2(manifestKeyFor(ownerId));
  if (!obj) return [];
  try {
    const parsed = JSON.parse(obj.body.toString('utf8')) as { items?: ManifestItem[] } | ManifestItem[];
    if (Array.isArray(parsed)) return parsed;
    return Array.isArray(parsed?.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

async function writeManifest(ownerId: string, items: ManifestItem[]): Promise<void> {
  const payload = Buffer.from(
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), items }, null, 2),
    'utf8'
  );
  await putObjectToR2({
    objectKey: manifestKeyFor(ownerId),
    body: payload,
    contentType: 'application/json; charset=utf-8',
    cacheControl: 'no-store',
  });
}

export async function GET(request: Request): Promise<Response> {
  try {
    if (!isR2Configured()) {
      return Response.json(
        { ok: false, configured: false, items: [], canManage: false, error: 'មិនទាន់បានកំណត់ Cloudflare R2 ទេ។' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const url = new URL(request.url);
    // Signed same-origin image proxy fallback (works in <img> for both Admin & Teachers even without R2 GET CORS)
    const proxyKey = url.searchParams.get('proxy')?.trim() || '';
    const proxySig = url.searchParams.get('sig')?.trim() || '';
    if (proxyKey) {
      if (!verifyProxySignature(proxyKey, proxySig)) {
        return jsonError('Invalid proxy signature', 403, { 'Cache-Control': 'no-store' });
      }
      const obj = await getObjectFromR2(proxyKey);
      if (!obj) {
        return jsonError('Element not found', 404, { 'Cache-Control': 'no-store' });
      }
      const ext = proxyKey.split('.').pop()?.toLowerCase() || '';
      const safeMime =
        sniffImageMimeFromBuffer(obj.body) ||
        normalizeMime(obj.contentType, proxyKey) ||
        EXT_TO_MIME[ext] ||
        'application/octet-stream';
      const headers: Record<string, string> = {
        'Content-Type': safeMime,
        'Cache-Control': CACHE_CONTROL,
        'X-Content-Type-Options': 'nosniff',
      };
      if (safeMime === 'image/svg+xml') {
        headers['Content-Security-Policy'] = "sandbox; default-src 'none'";
      }
      return new Response(new Uint8Array(obj.body), { status: 200, headers });
    }

    const auth = await resolveAuth(request);
    if (!auth) {
      return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
    }

    const cat = url.searchParams.get('category')?.trim().toLowerCase();
    const allItems = await readManifest(auth.ownerId);
    const items = (cat && cat !== 'all' ? allItems.filter((x) => x.category === cat) : allItems).map(
      withProxyUrl
    );

    return Response.json(
      { ok: true, configured: true, canManage: auth.isAdmin, items },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('GET /api/staff/elements error:', err);
    return jsonError(err instanceof Error ? err.message : 'Failed to load elements', 500, {
      'Cache-Control': 'no-store',
    });
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!assertSameOrigin(request)) {
      return jsonError('Invalid request origin', 403);
    }
    if (!isR2Configured()) {
      return jsonError('មិនទាន់បានកំណត់ Cloudflare R2 ទេ។', 503, { 'Cache-Control': 'no-store' });
    }

    const auth = await resolveAuth(request);
    if (!auth) {
      return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
    }
    // Admin-only upload / register
    if (!auth.isAdmin) {
      return jsonError('តែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិ Upload Element ទៅ Cloudflare R2។', 403, {
        'Cache-Control': 'no-store',
      });
    }

    let body: {
      action?: 'presign' | 'register';
      dataUrl?: string;
      filename?: string;
      label?: string;
      category?: string;
      contentType?: string;
      bytes?: number;
      naturalWidth?: number;
      naturalHeight?: number;
      key?: string;
      url?: string;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonError('ទម្រង់ទិន្នន័យមិនត្រឹមត្រូវ។', 400);
    }

    const config = getR2Config()!;
    const prefix = elementsPrefixFor(auth.ownerId);

    // 1. Presign direct-to-R2 PUT (works for large raster images up to 10 MB)
    if (body.action === 'presign') {
      const mime = normalizeMime(body.contentType, body.filename);
      const size = Number(body.bytes || 0);
      if (!mime) {
        return jsonError('អនុញ្ញាតតែឯកសាររូបភាព (PNG, JPG, WebP, SVG, GIF, AVIF, BMP, ICO, TIFF, HEIC...) ប៉ុណ្ណោះ។', 400);
      }
      const maxBytes = mime === 'image/svg+xml' ? MAX_SVG_BYTES : MAX_RASTER_PRESIGN_BYTES;
      if (!Number.isFinite(size) || size <= 0 || size > maxBytes) {
        return jsonError(
          mime === 'image/svg+xml'
            ? 'ទំហំ SVG ធំពេក (អតិបរមា 1 MB)។'
            : 'ទំហំរូបភាពធំពេក (អតិបរមា 10 MB)។',
          413
        );
      }

      const category = normalizeCategory(body.category);
      const ext = MIME_TO_EXT[mime];
      const rand = crypto.randomBytes(5).toString('hex');
      const slug = safeSlug(body.filename || body.label || 'element');
      const key = `${prefix}${category}/${Date.now()}-${rand}-${slug}.${ext}`;

      const signed = signR2PresignedPutUrl({
        config,
        objectKey: key,
        contentType: mime,
        expiresInSeconds: 120,
      });

      return Response.json(
        {
          ok: true,
          key,
          uploadUrl: signed.uploadUrl,
          publicUrl: signed.publicObjectUrl,
          contentType: mime,
          cacheControl: CACHE_CONTROL,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2. Register after direct-to-R2 PUT completes
    if (body.action === 'register') {
      const key = String(body.key || '').trim();
      const publicUrl = String(body.url || '').trim();
      const mime = normalizeMime(body.contentType, key);
      if (!key.startsWith(prefix) || key.includes('..') || !publicUrl || !mime) {
        return jsonError('Invalid element key or metadata.', 400);
      }

      // If SVG, fetch back and verify safety before registering in manifest
      if (mime === 'image/svg+xml') {
        const uploaded = await getObjectFromR2(key, config);
        if (!uploaded) return jsonError('រកមិនឃើញឯកសារ SVG ដែលបាន upload។', 404);
        const svgErr = validateSafeSvg(uploaded.body);
        if (svgErr) {
          await deleteObjectFromR2(key, config).catch(() => {});
          return jsonError(svgErr, 400);
        }
      }

      const item: ManifestItem = {
        id: `el_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        key,
        url: publicUrl,
        label: String(body.label || body.filename || 'Element').trim().slice(0, 80) || 'Element',
        category: normalizeCategory(body.category),
        mimeType: mime,
        bytes: Math.max(0, Number(body.bytes || 0)),
        naturalWidth: Number(body.naturalWidth) > 0 ? Math.round(Number(body.naturalWidth)) : undefined,
        naturalHeight: Number(body.naturalHeight) > 0 ? Math.round(Number(body.naturalHeight)) : undefined,
        createdAt: new Date().toISOString(),
        uploadedBy: auth.actorLabel,
      };
      const existing = await readManifest(auth.ownerId);
      await writeManifest(auth.ownerId, [item, ...existing.filter((x) => x.key !== key)]);

      return Response.json(
        { ok: true, item: withProxyUrl(item) },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 3. Server-proxied upload (works even before R2 CORS is configured!)
    const decoded = decodeDataUrl(String(body.dataUrl || ''), body.filename);
    if (!decoded) {
      return jsonError('អនុញ្ញាតតែឯកសាររូបភាព (PNG, JPG, WebP, SVG, GIF, AVIF, BMP, ICO, TIFF, HEIC...) ប៉ុណ្ណោះ។', 400);
    }
    const maxBytes = decoded.contentType === 'image/svg+xml' ? MAX_SVG_BYTES : MAX_RASTER_PROXY_BYTES;
    if (decoded.buffer.byteLength > maxBytes) {
      return jsonError(
        decoded.contentType === 'image/svg+xml'
          ? 'ទំហំ SVG ធំពេក (អតិបរមា 1 MB)។'
          : 'ទំហំរូបភាពធំពេកសម្រាប់ proxy upload (អតិបរមា 2.8 MB)។',
        413
      );
    }
    if (decoded.contentType === 'image/svg+xml') {
      const svgErr = validateSafeSvg(decoded.buffer);
      if (svgErr) return jsonError(svgErr, 400);
    }

    const category = normalizeCategory(body.category);
    const rand = crypto.randomBytes(5).toString('hex');
    const slug = safeSlug(body.filename || body.label || 'element');
    const key = `${prefix}${category}/${Date.now()}-${rand}-${slug}.${decoded.ext}`;

    const publicUrl = await putObjectToR2({
      objectKey: key,
      body: decoded.buffer,
      contentType: decoded.contentType,
      cacheControl: CACHE_CONTROL,
    });

    const item: ManifestItem = {
      id: `el_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      key,
      url: publicUrl,
      label: String(body.label || body.filename || 'Element').trim().slice(0, 80) || 'Element',
      category,
      mimeType: decoded.contentType,
      bytes: decoded.buffer.byteLength,
      naturalWidth: Number(body.naturalWidth) > 0 ? Math.round(Number(body.naturalWidth)) : undefined,
      naturalHeight: Number(body.naturalHeight) > 0 ? Math.round(Number(body.naturalHeight)) : undefined,
      createdAt: new Date().toISOString(),
      uploadedBy: auth.actorLabel,
    };

    const existing = await readManifest(auth.ownerId);
    await writeManifest(auth.ownerId, [item, ...existing]);

    return Response.json(
      { ok: true, item: withProxyUrl(item) },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('POST /api/staff/elements error:', err);
    return jsonError(err instanceof Error ? err.message : 'Element upload failed', 500, {
      'Cache-Control': 'no-store',
    });
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    if (!assertSameOrigin(request)) {
      return jsonError('Invalid request origin', 403);
    }
    if (!isR2Configured()) {
      return jsonError('មិនទាន់បានកំណត់ Cloudflare R2 ទេ។', 503);
    }
    const auth = await resolveAuth(request);
    if (!auth) return jsonError('Unauthorized', 401);
    if (!auth.isAdmin) {
      return jsonError('តែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកែ Element។', 403);
    }

    const body = (await request.json().catch(() => null)) as {
      id?: string;
      label?: string;
      category?: string;
    } | null;
    if (!body?.id) return jsonError('Missing element id.', 400);

    const existing = await readManifest(auth.ownerId);
    const idx = existing.findIndex((x) => x.id === body.id);
    if (idx < 0) return jsonError('រកមិនឃើញ Element នេះទេ។', 404);

    const nextItem: ManifestItem = {
      ...existing[idx],
      ...(body.label !== undefined ? { label: String(body.label).trim().slice(0, 80) || existing[idx].label } : {}),
      ...(body.category !== undefined ? { category: normalizeCategory(body.category) } : {}),
    };
    const next = [...existing];
    next[idx] = nextItem;
    await writeManifest(auth.ownerId, next);

    return Response.json(
      { ok: true, item: withProxyUrl(nextItem) },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('PATCH /api/staff/elements error:', err);
    return jsonError(err instanceof Error ? err.message : 'Update failed', 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    if (!assertSameOrigin(request)) {
      return jsonError('Invalid request origin', 403);
    }
    if (!isR2Configured()) {
      return jsonError('មិនទាន់បានកំណត់ Cloudflare R2 ទេ។', 503);
    }
    const auth = await resolveAuth(request);
    if (!auth) return jsonError('Unauthorized', 401);
    if (!auth.isAdmin) {
      return jsonError('តែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិលុប Element ពី Cloudflare R2។', 403);
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id')?.trim() || '';
    if (!id) return jsonError('Missing element id.', 400);

    const prefix = elementsPrefixFor(auth.ownerId);
    const existing = await readManifest(auth.ownerId);
    const target = existing.find((x) => x.id === id);
    if (!target) return jsonError('រកមិនឃើញ Element នេះទេ។', 404);

    if (target.key.startsWith(prefix) && !target.key.includes('..')) {
      await deleteObjectFromR2(target.key).catch(() => {});
    }
    await writeManifest(
      auth.ownerId,
      existing.filter((x) => x.id !== id)
    );

    return Response.json(
      { ok: true, deletedId: id },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('DELETE /api/staff/elements error:', err);
    return jsonError(err instanceof Error ? err.message : 'Delete failed', 500);
  }
}
