import { jsonError, verifyLiveStaffSession } from '../_lib/staffServer';

export const config = {
  runtime: 'nodejs',
};

export async function GET(request: Request): Promise<Response> {
  const ctx = await verifyLiveStaffSession(request);
  if (!ctx) {
    return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
  }
  return Response.json(
    { ok: true, session: ctx.session },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
