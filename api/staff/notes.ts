import {
  assertSameOrigin,
  jsonError,
  normalizeAcademicYearId,
  VerifiedStaffContext,
  verifyLiveStaffSession,
} from '../_lib/staffServer.js';

const TABLE = 'student_notes';
const ALLOWED_TAGS = new Set(['no_idea', 'basic', 'average', 'good', 'excellent', 'other']);
const ALLOWED_SOURCES = new Set(['students', 'seating', 'picker', 'attendance']);
const MAX_CUSTOM_TAG_LEN = 40;
const MAX_CONTENT_LEN = 1000;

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

async function isTeachersEditLocked(verified: VerifiedStaffContext): Promise<boolean> {
  const { data } = await verified.supabase
    .from('teacher_profiles')
    .select('typography_settings')
    .eq('teacher_id', verified.payload.ownerTeacherId)
    .maybeSingle();

  const rawTypo =
    data && typeof (data as Record<string, unknown>).typography_settings === 'object' && (data as Record<string, unknown>).typography_settings !== null
      ? ((data as Record<string, unknown>).typography_settings as Record<string, unknown>)
      : null;
  const rawLocks =
    rawTypo && typeof rawTypo.editLocks === 'object' && rawTypo.editLocks !== null
      ? (rawTypo.editLocks as Record<string, unknown>)
      : null;
  return Boolean(rawLocks?.teachersLocked);
}

export async function GET(request: Request): Promise<Response> {
  const verified = await verifyLiveStaffSession(request);
  if (!verified) {
    return jsonError('សូមចូលប្រើប្រាស់ម្ដងទៀត។', 401, { 'Cache-Control': 'no-store' });
  }

  if (verified.payload.role !== 'teacher') {
    return jsonError('មុខងារ Note វាយតម្លៃសិស្សសម្រាប់តែគ្រូបង្រៀន និង Admin ប៉ុណ្ណោះ។', 403, {
      'Cache-Control': 'no-store',
    });
  }

  const url = new URL(request.url);
  const classId = String(url.searchParams.get('classId') || '').trim();
  const yearId = normalizeAcademicYearId(url.searchParams.get('yearId') || verified.activeYearId);
  const studentId = String(url.searchParams.get('studentId') || '').trim();

  if (!classId || !verified.allowedClassIds.has(classId)) {
    return jsonError('អ្នកគ្មានសិទ្ធិមើល Note នៃថ្នាក់នេះទេ។', 403, {
      'Cache-Control': 'no-store',
    });
  }

  try {
    let query = verified.supabase
      .from(TABLE)
      .select(
        'id, class_id, student_id, academic_year_id, tag_key, custom_tag, subject_id, content, source, author_role, author_account_id, author_name, created_at, updated_at'
      )
      .eq('teacher_id', verified.payload.ownerTeacherId)
      .eq('class_id', classId)
      .eq('academic_year_id', yearId);

    if (studentId) {
      query = query.eq('student_id', studentId);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: true, missingTable: true, notes: [] },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    return Response.json(
      { ok: true, missingTable: false, notes: Array.isArray(data) ? data : [] },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load student notes';
    console.error('GET /api/staff/notes failed:', msg);
    return jsonError(`មិនអាចទាញ Note សិស្សបានទេ៖ ${msg}`, 500, {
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
    return jsonError('មុខងារ Note វាយតម្លៃសិស្សសម្រាប់តែគ្រូបង្រៀន និង Admin ប៉ុណ្ណោះ។', 403);
  }

  if (await isTeachersEditLocked(verified)) {
    return jsonError(
      'Admin បានបិទការកែប្រែសម្រាប់គ្រូបង្រៀនបណ្ដោះអាសន្ន (មើល និង Print បានប៉ុណ្ណោះ)។',
      403
    );
  }

  let body: {
    classId?: string;
    yearId?: string;
    note?: {
      id?: string;
      studentId?: string;
      tagKey?: string;
      customTag?: string;
      subjectId?: string;
      content?: string;
      source?: string;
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
  const rawNote = body.note;

  if (!classId || !verified.allowedClassIds.has(classId)) {
    return jsonError('អ្នកគ្មានសិទ្ធិរក្សាទុក Note ក្នុងថ្នាក់នេះទេ។', 403);
  }
  if (!rawNote || typeof rawNote !== 'object') {
    return jsonError('ខ្វះទិន្នន័យ Note សិស្ស។', 400);
  }

  const noteId = String(rawNote.id || '').trim().slice(0, 80);
  const studentId = String(rawNote.studentId || '').trim().slice(0, 80);
  const tagKey = String(rawNote.tagKey || '').trim();
  const customTag = String(rawNote.customTag || '').trim();
  const subjectId = String(rawNote.subjectId || '').trim().slice(0, 80);
  const content = String(rawNote.content || '').trim();
  const source = String(rawNote.source || 'students').trim();

  if (!noteId || !studentId) {
    return jsonError('ខ្វះលេខសម្គាល់ Note ឬសិស្ស។', 400);
  }
  if (!ALLOWED_TAGS.has(tagKey)) {
    return jsonError('ប្រភេទ Tag វាយតម្លៃមិនត្រឹមត្រូវទេ។', 400);
  }
  if (!ALLOWED_SOURCES.has(source)) {
    return jsonError('ប្រភព Note មិនត្រឹមត្រូវទេ។', 400);
  }
  if (customTag.length > MAX_CUSTOM_TAG_LEN) {
    return jsonError(`Tag ផ្ទាល់ខ្លួនមិនត្រូវលើស ${MAX_CUSTOM_TAG_LEN} តួអក្សរទេ។`, 400);
  }
  if (content.length > MAX_CONTENT_LEN) {
    return jsonError(`ខ្លឹមសារ Note មិនត្រូវលើស ${MAX_CONTENT_LEN} តួអក្សរទេ។`, 400);
  }

  try {
    // Verify student genuinely belongs to this class & school owner
    const { data: stuRow, error: stuErr } = await verified.supabase
      .from('students')
      .select('id, class_id')
      .eq('teacher_id', verified.payload.ownerTeacherId)
      .eq('class_id', classId)
      .eq('id', studentId)
      .maybeSingle();

    if (stuErr || !stuRow) {
      return jsonError('រកមិនឃើញសិស្សនេះនៅក្នុងថ្នាក់ដែលបានជ្រើសទេ។', 400);
    }

    // Check existing record ownership for edits
    const { data: existingRow, error: existErr } = await verified.supabase
      .from(TABLE)
      .select('id, class_id, student_id, author_account_id, created_at')
      .eq('teacher_id', verified.payload.ownerTeacherId)
      .eq('id', noteId)
      .maybeSingle();

    if (existErr) {
      if (isMissingTableErr(existErr)) {
        return Response.json(
          { ok: false, missingTable: true, error: 'student_notes table not migrated yet' },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(existErr.message);
    }

    if (existingRow) {
      const existing = existingRow as Record<string, unknown>;
      if (String(existing.class_id || '') !== classId || String(existing.student_id || '') !== studentId) {
        return jsonError('អ្នកគ្មានសិទ្ធិកែ Note របស់ថ្នាក់ ឬសិស្សផ្សេងទេ។', 403);
      }
      if (String(existing.author_account_id || '') !== verified.payload.accountId) {
        return jsonError('អ្នកអាចកែប្រែបានតែ Note ដែលខ្លួនបានកត់ត្រាប៉ុណ្ណោះ។', 403);
      }
    }

    const nowIso = new Date().toISOString();
    const authorName = String(verified.session.displayName || verified.payload.displayName || 'គ្រូបង្រៀន').slice(0, 120);
    const createdAt = existingRow
      ? String((existingRow as Record<string, unknown>).created_at || nowIso)
      : rawNote.createdAt || nowIso;

    const row = {
      teacher_id: verified.payload.ownerTeacherId,
      class_id: classId,
      student_id: studentId,
      academic_year_id: yearId,
      id: noteId,
      tag_key: tagKey,
      custom_tag: tagKey === 'other' ? customTag : '',
      subject_id: subjectId,
      content,
      source,
      author_role: 'teacher',
      author_account_id: verified.payload.accountId,
      author_name: authorName,
      created_at: createdAt,
      updated_at: nowIso,
    };

    const { data, error } = await verified.supabase
      .from(TABLE)
      .upsert(row, { onConflict: 'teacher_id,id' })
      .select(
        'id, class_id, student_id, academic_year_id, tag_key, custom_tag, subject_id, content, source, author_role, author_account_id, author_name, created_at, updated_at'
      )
      .single();

    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: false, missingTable: true, error: 'student_notes table not migrated yet' },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    return Response.json(
      { ok: true, missingTable: false, note: data },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to save student note';
    console.error('POST /api/staff/notes failed:', msg);
    return jsonError(`មិនអាចរក្សាទុក Note សិស្សបានទេ៖ ${msg}`, 500);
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
    return jsonError('អ្នកគ្មានសិទ្ធិលុប Note នេះទេ។', 403);
  }

  if (await isTeachersEditLocked(verified)) {
    return jsonError(
      'Admin បានបិទការកែប្រែសម្រាប់គ្រូបង្រៀនបណ្ដោះអាសន្ន (មើល និង Print បានប៉ុណ្ណោះ)។',
      403
    );
  }

  const url = new URL(request.url);
  const classId = String(url.searchParams.get('classId') || '').trim();
  const id = String(url.searchParams.get('id') || '').trim();

  if (!classId || !id || !verified.allowedClassIds.has(classId)) {
    return jsonError('ទិន្នន័យលុបមិនត្រឹមត្រូវ ឬគ្មានសិទ្ធិ។', 403);
  }

  try {
    const { data: existingRow, error: existErr } = await verified.supabase
      .from(TABLE)
      .select('id, class_id, author_account_id')
      .eq('teacher_id', verified.payload.ownerTeacherId)
      .eq('id', id)
      .maybeSingle();

    if (existErr) {
      if (isMissingTableErr(existErr)) {
        return Response.json(
          { ok: true, missingTable: true },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(existErr.message);
    }

    if (!existingRow) {
      return jsonError('រកមិនឃើញ Note ដែលត្រូវលុបទេ។', 404);
    }

    const existing = existingRow as Record<string, unknown>;
    if (String(existing.class_id || '') !== classId) {
      return jsonError('អ្នកគ្មានសិទ្ធិលុប Note របស់ថ្នាក់ផ្សេងទេ។', 403);
    }
    if (String(existing.author_account_id || '') !== verified.payload.accountId) {
      return jsonError('អ្នកអាចលុបបានតែ Note ដែលខ្លួនបានកត់ត្រាប៉ុណ្ណោះ។', 403);
    }

    const { error } = await verified.supabase
      .from(TABLE)
      .delete()
      .eq('teacher_id', verified.payload.ownerTeacherId)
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
    const msg = err instanceof Error ? err.message : 'Unable to delete student note';
    console.error('DELETE /api/staff/notes failed:', msg);
    return jsonError(`មិនអាចលុប Note សិស្សបានទេ៖ ${msg}`, 500);
  }
}
