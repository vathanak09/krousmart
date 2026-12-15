import crypto from 'node:crypto';
import { isR2Configured, putObjectToR2 } from '../_lib/r2.js';
import {
  assertSameOrigin,
  getSupabaseAdmin,
  jsonError,
  verifyLiveStaffSession,
} from '../_lib/staffServer.js';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB limit (compressed avatars are ~8-25 KB)

const MIME_TO_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

function safeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'user';
}

interface UploadBody {
  dataUrl?: string;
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

    // 2. Parse & validate image data URL (ONLY webp/jpeg/png — no SVG or HTML)
    let body: UploadBody;
    try {
      body = (await request.json()) as UploadBody;
    } catch {
      return jsonError('ទម្រង់ទិន្នន័យមិនត្រឹមត្រូវ។', 400);
    }

    const dataUrl = String(body.dataUrl || '').trim();
    const match = dataUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
      return jsonError('អនុញ្ញាតតែរូបភាពប្រភេទ WebP, JPEG ឬ PNG ប៉ុណ្ណោះ។', 400);
    }

    const contentType = match[1].toLowerCase();
    const ext = MIME_TO_EXT[contentType];
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

    if (buffer.byteLength === 0) {
      return jsonError('ឯកសាររូបភាពទទេ។', 400);
    }
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      return jsonError('ទំហំរូបភាពធំពេក (អតិបរមា 2 MB)។', 413);
    }

    // 3. Upload directly to Cloudflare R2 with 1-year immutable CDN caching
    const rand = crypto.randomBytes(6).toString('hex');
    const objectKey = `krousmart/${safeSegment(ownerId)}/${folder}/${Date.now()}-${rand}.${ext}`;
    const url = await putObjectToR2({
      objectKey,
      body: buffer,
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    });

    return Response.json(
      { ok: true, url, key: objectKey, bytes: buffer.byteLength, contentType },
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
