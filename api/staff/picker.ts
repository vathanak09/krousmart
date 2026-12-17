import {
  assertSameOrigin,
  jsonError,
  normalizeAcademicYearId,
  verifyLiveStaffSession,
} from '../_lib/staffServer.js';

const TABLE = 'student_picker_sessions';
const ALLOWED_MODES = new Set(['wheel', 'shuffle', 'group']);
const MAX_PAYLOAD_BYTES = 120_000;

function isMissingTableErr(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('does not exist') && msg.includes(TABLE))
  );
}

export async function GET(request: Request): Promise<Response> {
  const verified = await verifyLiveStaffSession(request);
  if (!verified) {
    return jsonError('សូមចូលប្រើប្រាស់ម្ដងទៀត។', 401, { 'Cache-Control': 'no-store' });
  }

  if (verified.payload.role !== 'teacher') {
    return jsonError('មុខងារហៅឈ្មោះ និងចែកក្រុមសម្រាប់តែគ្រូបង្រៀន និង Admin ប៉ុណ្ណោះ។', 403, {
      'Cache-Control': 'no-store',
    });
  }

  const url = new URL(request.url);
  const classId = String(url.searchParams.get('classId') || '').trim();
  const yearId = normalizeAcademicYearId(url.searchParams.get('yearId') || verified.activeYearId);

  if (!classId || !verified.allowedClassIds.has(classId)) {
    return jsonError('អ្នកគ្មានសិទ្ធិមើលទិន្នន័យហៅឈ្មោះនៃថ្នាក់នេះទេ។', 403, {
      'Cache-Control': 'no-store',
    });
  }

  try {
    const { data, error } = await verified.supabase
      .from(TABLE)
      .select('id, class_id, academic_year_id, owner_account_id, name, mode, payload, created_at, updated_at')
      .eq('teacher_id', verified.payload.ownerTeacherId)
      .eq('owner_account_id', verified.payload.accountId)
      .eq('class_id', classId)
      .eq('academic_year_id', yearId)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: true, missingTable: true, sessions: [] },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    return Response.json(
      { ok: true, missingTable: false, sessions: Array.isArray(data) ? data : [] },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load picker sessions';
    console.error('GET /api/staff/picker failed:', msg);
    return jsonError(`មិនអាចទាញបញ្ជីហៅឈ្មោះបានទេ៖ ${msg}`, 500, {
      'Cache-Control': 'no-store',
    });
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!assertSameOrigin(request)) {
    return jsonError('Invalid request origin', 403);
  }

  const verified = await verifyLiveStaffSession(request);
  if (!verified) {
    return jsonError('សូមចូលប្រើប្រាស់ម្ដងទៀត។', 401, { 'Cache-Control': 'no-store' });
  }

  if (verified.payload.role !== 'teacher') {
    return jsonError('មុខងារហៅឈ្មោះ និងចែកក្រុមសម្រាប់តែគ្រូបង្រៀន និង Admin ប៉ុណ្ណោះ។', 403);
  }

  let body: {
    classId?: string;
    yearId?: string;
    session?: {
      id?: string;
      name?: string;
      mode?: string;
      payload?: unknown;
      createdAt?: string;
    };
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError('ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវទេ។', 400);
  }

  const classId = String(body.classId || '').trim();
  const yearId = normalizeAcademicYearId(body.yearId || verified.activeYearId);
  const rawSession = body.session;

  if (!classId || !verified.allowedClassIds.has(classId)) {
    return jsonError('អ្នកគ្មានសិទ្ធិរក្សាទុកការហៅឈ្មោះក្នុងថ្នាក់នេះទេ។', 403);
  }
  if (!rawSession || typeof rawSession !== 'object') {
    return jsonError('ខ្វះទិន្នន័យឈុតហៅឈ្មោះ។', 400);
  }

  const sessionId = String(rawSession.id || '').trim().slice(0, 80);
  const name = String(rawSession.name || '').trim().slice(0, 100);
  const mode = ALLOWED_MODES.has(String(rawSession.mode)) ? String(rawSession.mode) : 'wheel';
  if (!sessionId || !name) {
    return jsonError('សូមបញ្ចូលឈ្មោះឈុតហៅឈ្មោះ។', 400);
  }

  const payloadObj =
    rawSession.payload && typeof rawSession.payload === 'object' && !Array.isArray(rawSession.payload)
      ? rawSession.payload
      : {};
  const payloadStr = JSON.stringify(payloadObj);
  if (payloadStr.length > MAX_PAYLOAD_BYTES) {
    return jsonError('ទំហំទិន្នន័យឈុតហៅឈ្មោះធំពេក។', 413);
  }

  const nowIso = new Date().toISOString();
  const row = {
    teacher_id: verified.payload.ownerTeacherId,
    owner_account_id: verified.payload.accountId,
    class_id: classId,
    academic_year_id: yearId,
    id: sessionId,
    name,
    mode,
    payload: JSON.parse(payloadStr),
    created_at: rawSession.createdAt || nowIso,
    updated_at: nowIso,
  };

  try {
    const { data, error } = await verified.supabase
      .from(TABLE)
      .upsert(row, { onConflict: 'teacher_id,owner_account_id,class_id,id' })
      .select('id, class_id, academic_year_id, owner_account_id, name, mode, payload, created_at, updated_at')
      .single();

    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: false, missingTable: true, error: 'student_picker_sessions table not migrated yet' },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    return Response.json(
      { ok: true, missingTable: false, session: data },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to save picker session';
    console.error('POST /api/staff/picker failed:', msg);
    return jsonError(`មិនអាចរក្សាទុកឈុតហៅឈ្មោះបានទេ៖ ${msg}`, 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (!assertSameOrigin(request)) {
    return jsonError('Invalid request origin', 403);
  }

  const verified = await verifyLiveStaffSession(request);
  if (!verified) {
    return jsonError('សូមចូលប្រើប្រាស់ម្ដងទៀត។', 401, { 'Cache-Control': 'no-store' });
  }

  if (verified.payload.role !== 'teacher') {
    return jsonError('អ្នកគ្មានសិទ្ធិលុបទិន្នន័យនេះទេ។', 403);
  }

  const url = new URL(request.url);
  const classId = String(url.searchParams.get('classId') || '').trim();
  const id = String(url.searchParams.get('id') || '').trim();

  if (!classId || !id || !verified.allowedClassIds.has(classId)) {
    return jsonError('ទិន្នន័យលុបមិនត្រឹមត្រូវ ឬគ្មានសិទ្ធិ។', 403);
  }

  try {
    const { error } = await verified.supabase
      .from(TABLE)
      .delete()
      .eq('teacher_id', verified.payload.ownerTeacherId)
      .eq('owner_account_id', verified.payload.accountId)
      .eq('class_id', classId)
      .eq('id', id);

    if (error && !isMissingTableErr(error)) {
      throw new Error(error.message);
    }

    return Response.json(
      { ok: true, missingTable: Boolean(error) },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to delete picker session';
    console.error('DELETE /api/staff/picker failed:', msg);
    return jsonError(`មិនអាចលុបឈុតហៅឈ្មោះបានទេ៖ ${msg}`, 500);
  }
}
