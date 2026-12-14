import { assertSameOrigin, buildClearStaffCookie, jsonError } from '../_lib/staffServer';

export const config = {
  runtime: 'nodejs',
};

export async function POST(request: Request): Promise<Response> {
  if (!assertSameOrigin(request)) {
    return jsonError('Invalid request origin', 403);
  }
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildClearStaffCookie(request),
        'Cache-Control': 'no-store',
      },
    }
  );
}
