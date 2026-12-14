import { jsonError, verifyLiveStaffSession } from '../_lib/staffServer.js';

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await verifyLiveStaffSession(request);
    if (!ctx) {
      return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
    }
    return Response.json(
      { ok: true, session: ctx.session },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('/api/staff/me error:', err);
    return jsonError(
      err instanceof Error ? err.message : 'Internal server error',
      500,
      { 'Cache-Control': 'no-store' }
    );
  }
}
