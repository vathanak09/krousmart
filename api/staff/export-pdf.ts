import {
  assertSameOrigin,
  getSupabaseAdmin,
  jsonError,
  verifyLiveStaffSession,
} from '../_lib/staffServer.js';

const MAX_HTML_BYTES = 3.5 * 1024 * 1024; // safely under Vercel's 4.5 MB request body limit

interface AuthInfo {
  ownerId: string;
  isAdmin: boolean;
}

async function resolveAuth(request: Request): Promise<AuthInfo | null> {
  const authHeader = request.headers.get('authorization') || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data, error } = await supabase.auth.getUser(bearerMatch[1].trim());
      if (!error && data?.user?.id) {
        return { ownerId: data.user.id, isAdmin: true };
      }
    }
  }
  const ctx = await verifyLiveStaffSession(request);
  if (!ctx) return null;
  if (ctx.payload.role === 'guest') return null;
  return { ownerId: ctx.payload.ownerTeacherId, isAdmin: false };
}

function sanitizePdfFilename(raw: unknown): string {
  const base = String(raw || 'krousmart-report')
    .replace(/\.pdf$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim()
    .slice(0, 120);
  return `${base || 'krousmart-report'}.pdf`;
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!assertSameOrigin(request)) {
      return jsonError('Invalid request origin', 403);
    }

    const auth = await resolveAuth(request);
    if (!auth) {
      return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
    }

    const accountId = (process.env.CF_ACCOUNT_ID || process.env.R2_ACCOUNT_ID || '').trim();
    const apiToken = (process.env.CF_BROWSER_API_TOKEN || '').trim();
    if (!accountId || !apiToken) {
      return Response.json(
        {
          ok: false,
          configured: false,
          error:
            'មិនទាន់បានកំណត់ CF_BROWSER_API_TOKEN លើ Server ទេ។ សូមបន្ថែម Cloudflare Browser Rendering API token ក្នុង Vercel Environment Variables។',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    let body: {
      html?: string;
      filename?: string;
      paperWidthMm?: number;
      paperHeightMm?: number;
      landscape?: boolean;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonError('Invalid JSON payload.', 400);
    }

    const html = String(body.html || '');
    if (!html || !html.includes('<')) {
      return jsonError('Missing rendered HTML payload.', 400);
    }
    if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
      return jsonError('ទំហំឯកសារធំពេកសម្រាប់ Server PDF។', 413);
    }
    // Reject any script tags inside static print HTML (defense-in-depth)
    if (/<script[\s>]/i.test(html)) {
      return jsonError('Script tags are not permitted in PDF export.', 400);
    }

    const widthMm = Math.max(50, Math.min(600, Number(body.paperWidthMm) || 210));
    const heightMm = Math.max(50, Math.min(850, Number(body.paperHeightMm) || 297));
    const filename = sanitizePdfFilename(body.filename);
    const asciiFilename = filename.replace(/[^\x20-\x7e]/g, '_');

    const cfEndpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      accountId
    )}/browser-rendering/pdf`;

    const cfRes = await fetch(cfEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        html,
        gotoOptions: {
          waitUntil: 'networkidle0',
          timeout: 30000,
        },
        pdfOptions: {
          width: `${widthMm}mm`,
          height: `${heightMm}mm`,
          landscape: Boolean(body.landscape),
          printBackground: true,
          preferCSSPageSize: true,
          margin: {
            top: '0mm',
            right: '0mm',
            bottom: '0mm',
            left: '0mm',
          },
        },
      }),
    });

    if (!cfRes.ok) {
      const errText = await cfRes.text().catch(() => '');
      console.error('Cloudflare Browser Rendering PDF error:', cfRes.status, errText.slice(0, 400));
      return jsonError(
        `Cloudflare PDF failed (HTTP ${cfRes.status}): ${errText.slice(0, 180) || 'Unknown error'}`,
        502,
        { 'Cache-Control': 'no-store' }
      );
    }

    const pdfBytes = await cfRes.arrayBuffer();
    if (pdfBytes.byteLength === 0) {
      return jsonError('Cloudflare returned an empty PDF.', 502);
    }

    return new Response(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(
          filename
        )}`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('POST /api/staff/export-pdf error:', err);
    return jsonError(err instanceof Error ? err.message : 'Vector PDF export failed', 500, {
      'Cache-Control': 'no-store',
    });
  }
}
