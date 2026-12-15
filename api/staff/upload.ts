import crypto from 'node:crypto';
import {
  deletePhotoPairFromR2ByUrls,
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

const MAX_PROXY_BYTES = 2.8 * 1024 * 1024; // stay safely under Vercel's 4.5 MB body cap after base64 overhead
const MAX_PRESIGN_BYTES = 25 * 1024 * 1024; // direct-to-R2 presigned PUT limit (25 MB)
const CACHE_CONTROL = 'public, max-age=31536000, immutable';

const MIME_TO_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

const safeSegment = safeR2Segment;

function normalizeImageMime(raw: unknown): string | null {
  const mime = String(raw || '').trim().toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  return MIME_TO_EXT[mime] ? mime : null;
}

function decodeDataUrl(dataUrl: string): { contentType: string; ext: string; buffer: Buffer } | null {
  const match = dataUrl.match(/^data:(image\/(?:webp|jpeg|jpg|png));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const contentType = normalizeImageMime(match[1]);
  if (!contentType) return null;
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.byteLength === 0) return null;
  return { contentType, ext: MIME_TO_EXT[contentType], buffer };
}

interface UploadBody {
  action?: 'presign' | 'delete';
  // For action === 'delete'
  urls?: string[];
  // For action === 'presign'
  originalContentType?: string;
  originalBytes?: number;
  thumbContentType?: string;
  // For direct proxy upload (<= 2.8 MB original, works even before R2 CORS is set)
  dataUrl?: string; // legacy single image
  thumbDataUrl?: string;
  originalDataUrl?: string;
  filename?: string;
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!assertSameOrigin(request)) {
      return jsonError('Invalid request origin', 403);
    }

    if (!isR2Configured()) {
      return jsonError(
        'មិនទាន់បានកំណត់ Cloudflare R2 Environment Variables នៅលើ Server ទេ។',
        503,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 1. Authenticate caller: Admin (Supabase Bearer JWT) OR Teacher/Student (HttpOnly cookie)
    let ownerId = '';
    let folder = '';

    const authHeader = request.headers.get('authorization') || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (bearerMatch) {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const { data, error } = await supabase.auth.getUser(bearerMatch[1].trim());
        if (!error && data?.user?.id) {
          ownerId = data.user.id;
          folder = 'admin';
        }
      }
    }

    if (!ownerId) {
      const ctx = await verifyLiveStaffSession(request);
      if (!ctx) {
        return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
      }
      if (ctx.payload.role === 'guest' || ctx.payload.role === 'class_leader') {
        return jsonError('គណនីនេះគ្មានសិទ្ធិ upload រូបភាពទេ។', 403, {
          'Cache-Control': 'no-store',
        });
      }
      ownerId = ctx.payload.ownerTeacherId;
      folder = `${ctx.payload.role}/${safeSegment(ctx.payload.accountId)}`;
    }

    let body: UploadBody;
    try {
      body = (await request.json()) as UploadBody;
    } catch {
      return jsonError('ទម្រង់ទិន្នន័យមិនត្រឹមត្រូវ។', 400);
    }

    const config = getR2Config()!;
    const rand = crypto.randomBytes(6).toString('hex');
    const basePrefix = `krousmart/${safeSegment(ownerId)}/${folder}/${Date.now()}-${rand}`;

    // 1b. Delete mode: safely remove old `-thumb` + `-orig` pairs strictly inside the caller's allowed prefix
    if (body.action === 'delete') {
      const urls = Array.isArray(body.urls)
        ? body.urls.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 20)
        : [];
      if (urls.length === 0) {
        return Response.json(
          { ok: true, deletedCount: 0, failedCount: 0 },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      const allowedPrefix =
        folder === 'admin'
          ? `krousmart/${safeSegment(ownerId)}/`
          : `krousmart/${safeSegment(ownerId)}/${folder}/`;
      const result = await deletePhotoPairFromR2ByUrls(urls, allowedPrefix);
      return Response.json(
        {
          ok: true,
          deletedCount: result.deletedKeys.length,
          failedCount: result.failedKeys.length,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2. Presign mode: browser uploads untouched original + small thumbnail straight to R2
    if (body.action === 'presign') {
      const origMime = normalizeImageMime(body.originalContentType);
      const thumbMime = normalizeImageMime(body.thumbContentType || 'image/webp');
      const origBytes = Number(body.originalBytes || 0);
      if (!origMime || !thumbMime) {
        return jsonError('អនុញ្ញាតតែរូបភាពប្រភេទ WebP, JPEG ឬ PNG ប៉ុណ្ណោះ។', 400);
      }
      if (!Number.isFinite(origBytes) || origBytes <= 0 || origBytes > MAX_PRESIGN_BYTES) {
        return jsonError('ទំហំរូបភាពដើមធំពេក (អតិបរមា 25 MB)។', 413);
      }

      const origExt = MIME_TO_EXT[origMime];
      const thumbExt = MIME_TO_EXT[thumbMime];
      // Deterministic sibling naming so NO DB migration is needed:
      // stored photo_url = `...-thumb-<origExt>.<thumbExt>` -> original = `...-orig.<origExt>`
      const thumbKey = `${basePrefix}-thumb-${origExt}.${thumbExt}`;
      const origKey = `${basePrefix}-orig.${origExt}`;

      const thumbSigned = signR2PresignedPutUrl({
        config,
        objectKey: thumbKey,
        contentType: thumbMime,
        expiresInSeconds: 120,
      });
      const origSigned = signR2PresignedPutUrl({
        config,
        objectKey: origKey,
        contentType: origMime,
        expiresInSeconds: 120,
      });

      return Response.json(
        {
          ok: true,
          thumb: {
            uploadUrl: thumbSigned.uploadUrl,
            publicUrl: thumbSigned.publicObjectUrl,
            contentType: thumbMime,
            key: thumbKey,
          },
          original: {
            uploadUrl: origSigned.uploadUrl,
            publicUrl: origSigned.publicObjectUrl,
            contentType: origMime,
            key: origKey,
          },
          cacheControl: CACHE_CONTROL,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 3. Server-proxied dual upload (thumb + original) — fallback when R2 CORS isn't configured yet
    if (body.thumbDataUrl && body.originalDataUrl) {
      const thumb = decodeDataUrl(String(body.thumbDataUrl));
      const orig = decodeDataUrl(String(body.originalDataUrl));
      if (!thumb || !orig) {
        return jsonError('អនុញ្ញាតតែរូបភាពប្រភេទ WebP, JPEG ឬ PNG ប៉ុណ្ណោះ។', 400);
      }
      if (thumb.buffer.byteLength + orig.buffer.byteLength > MAX_PROXY_BYTES) {
        return jsonError('ទំហំរូបភាពធំពេកសម្រាប់ proxy upload។', 413);
      }

      const thumbKey = `${basePrefix}-thumb-${orig.ext}.${thumb.ext}`;
      const origKey = `${basePrefix}-orig.${orig.ext}`;
      const [thumbUrl, originalUrl] = await Promise.all([
        putObjectToR2({
          objectKey: thumbKey,
          body: thumb.buffer,
          contentType: thumb.contentType,
          cacheControl: CACHE_CONTROL,
        }),
        putObjectToR2({
          objectKey: origKey,
          body: orig.buffer,
          contentType: orig.contentType,
          cacheControl: CACHE_CONTROL,
        }),
      ]);

      return Response.json(
        {
          ok: true,
          url: thumbUrl,
          originalUrl,
          thumbBytes: thumb.buffer.byteLength,
          originalBytes: orig.buffer.byteLength,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 4. Legacy single-image upload (backwards compatible)
    const single = decodeDataUrl(String(body.dataUrl || '').trim());
    if (!single) {
      return jsonError('អនុញ្ញាតតែរូបភាពប្រភេទ WebP, JPEG ឬ PNG ប៉ុណ្ណោះ។', 400);
    }
    if (single.buffer.byteLength > 2 * 1024 * 1024) {
      return jsonError('ទំហំរូបភាពធំពេក (អតិបរមា 2 MB)។', 413);
    }
    const singleKey = `${basePrefix}.${single.ext}`;
    const url = await putObjectToR2({
      objectKey: singleKey,
      body: single.buffer,
      contentType: single.contentType,
      cacheControl: CACHE_CONTROL,
    });

    return Response.json(
      { ok: true, url, originalUrl: url, key: singleKey, bytes: single.buffer.byteLength },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('/api/staff/upload error:', err);
    return jsonError(
      err instanceof Error ? err.message : 'Upload failed',
      500,
      { 'Cache-Control': 'no-store' }
    );
  }
}
