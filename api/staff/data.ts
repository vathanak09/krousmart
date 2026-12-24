import { deletePhotoPairFromR2ByUrls, safeR2Segment } from '../_lib/r2.js';
import {
  assertSameOrigin,
  buildStaffSessionCookie,
  jsonError,
  normalizeAcademicYearId,
  normalizePin,
  sha256Hex,
  signStaffToken,
  VerifiedStaffContext,
  verifyLiveStaffSession,
} from '../_lib/staffServer.js';
import { computeStudentPortalResults } from '../_lib/studentScoreCalc.js';

const CORE_TABLES = [
  'school_academic_years',
  'school_teacher_accounts',
  'classrooms',
  'students',
  'class_access_accounts',
] as const;

const OPTIONAL_TABLES = [
  'teaching_logs',
  'attendance_records',
  'assignments',
  'assignment_submissions',
  'class_score_sheets',
  'behavior_logs',
  'class_daily_logs',
  'student_prior_transcripts',
  'homeroom_narrative_reports',
] as const;

const CLASS_LEADER_READ_TABLES = new Set([
  'attendance_records',
  'class_daily_logs',
  'teaching_logs',
  'class_score_sheets',
  'homeroom_narrative_reports',
  'student_prior_transcripts',
]);

const CLASS_LEADER_WRITE_TABLES = new Set([
  'attendance_records',
  'class_daily_logs',
  'teaching_logs',
]);

const TEACHER_SHARED_WRITE_TABLES = new Set([
  'attendance_records',
  'class_daily_logs',
  'teaching_logs',
]);

const TEACHER_HOMEROOM_WRITE_TABLES = new Set([
  'classrooms',
  'students',
  'behavior_logs',
  'class_score_sheets',
  'class_access_accounts',
  'student_prior_transcripts',
  'homeroom_narrative_reports',
]);

const LEADER_HIDDEN_STUDENT_FIELDS = [
  'student_phone',
  'father_job',
  'father_phone',
  'mother_job',
  'mother_phone',
  'guardian_job',
  'guardian_phone',
  'telegram',
  'social_status',
  'health_notes',
  'behavior_notes',
  'other_notes',
  'login_pin',
] as const;

const ALLOWED_SELF_STUDENT_FIELDS = [
  'full_name_en',
  'dob',
  'nationality',
  'ethnicity',
  'previous_grade',
  'previous_school',
  'photo_url',
  'student_phone',
  'telegram',
  'pob',
  'pob_province',
  'pob_district',
  'pob_commune',
  'pob_village',
  'address',
  'addr_province',
  'addr_district',
  'addr_commune',
  'addr_village',
  'father_name',
  'father_job',
  'father_phone',
  'mother_name',
  'mother_job',
  'mother_phone',
  'has_guardian',
  'guardian_name',
  'guardian_gender',
  'guardian_job',
  'guardian_phone',
  'health_notes',
] as const;

function sanitizeProfileForPublicView(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null;
  return {
    school_name: row.school_name || '',
    department_name: row.department_name || '',
    academic_year: row.academic_year || '',
    province_or_city: row.province_or_city || '',
    active_academic_year_id: row.active_academic_year_id || '',
    typography_settings: row.typography_settings || null,
    updated_at: row.updated_at || '',
  };
}

function sanitizeTeacherForPublicView(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    full_name: row.full_name || '',
    teaching_subjects: row.teaching_subjects || '',
    schedule_code: row.schedule_code || '',
    homeroom_class_id: row.homeroom_class_id || '',
    teaching_class_ids: row.teaching_class_ids || [],
    assigned_class_ids: row.assigned_class_ids || [],
    year_class_assignments: row.year_class_assignments || {},
    active: row.active !== false,
    has_app_account: false,
    pin_code: '',
    access_code: '',
    email: '',
    phone: '',
    photo_url: '',
  };
}

function sanitizeStudentForGuest(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    class_id: row.class_id,
    student_code: row.student_code || '',
    full_name_kh: row.full_name_kh || '',
    full_name_en: row.full_name_en || '',
    gender: row.gender || 'ស្រី',
    role: row.role || 'សិស្សធម្មតា',
    status: row.status || 'កំពុងសិក្សា',
    // Explicitly enabled for Guest view per school admin configuration; keep phones/parents/PINs/notes private
    photo_url: row.photo_url || '',
    pob: row.pob || '',
    pob_province: row.pob_province || '',
    pob_district: row.pob_district || '',
    pob_commune: row.pob_commune || '',
    pob_village: row.pob_village || '',
    address: row.address || '',
    addr_province: row.addr_province || '',
    addr_district: row.addr_district || '',
    addr_commune: row.addr_commune || '',
    addr_village: row.addr_village || '',
  };
}

function isMissingYearColErr(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return err.code === '42703' || msg.includes('academic_year_id');
}

function isMissingTableErr(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return err.code === 'PGRST205' || err.code === '42P01' || msg.includes('could not find the table');
}

function filterByYear<T extends Record<string, unknown>>(rows: T[], yearId: string): T[] {
  return rows.filter(
    (row) => !row.academic_year_id || normalizeAcademicYearId(row.academic_year_id) === yearId
  );
}

function stripStudentForLeader(row: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...row };
  for (const field of LEADER_HIDDEN_STUDENT_FIELDS) {
    if (field === 'social_status') {
      copy[field] = 'ធម្មតា';
    } else {
      copy[field] = '';
    }
  }
  return copy;
}

function sanitizeTeacherRowForStaff(
  row: Record<string, unknown>,
  ctx: VerifiedStaffContext
): Record<string, unknown> {
  const isSelf = ctx.payload.role === 'teacher' && String(row.id) === ctx.payload.accountId;
  return {
    ...row,
    // Never send any teacher PIN back to the browser
    pin_code: '',
    access_code: isSelf ? String(row.access_code || '') : '',
    email: isSelf ? String(row.email || '') : '',
    phone: isSelf ? String(row.phone || '') : '',
  };
}

function sanitizeAccessAccountForStaff(
  row: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...row,
    pin_code: '',
  };
}

const DELETE_CHUNK_SIZE = 50;

async function deleteScopedIdsInChunks(
  supabase: VerifiedStaffContext['supabase'],
  table: string,
  ownerId: string,
  ids: string[],
  scope: { col: 'class_id' | 'student_id'; values: string[] }
): Promise<void> {
  if (ids.length === 0 || scope.values.length === 0) return;
  for (let i = 0; i < ids.length; i += DELETE_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + DELETE_CHUNK_SIZE);
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('teacher_id', ownerId)
      .in(scope.col, scope.values)
      .in('id', chunk);
    if (error && !isMissingTableErr(error)) throw new Error(`${table} delete: ${error.message}`);
  }
}

async function queryScopedYearRows(
  ctx: VerifiedStaffContext,
  table: string,
  options: {
    yearId: string;
    classIds?: string[];
    studentIds?: string[];
    orderCol?: string;
    ascending?: boolean;
    idFilterCol?: 'id' | 'class_id' | 'student_id';
    sinceUpdatedAt?: string;
  }
): Promise<Record<string, unknown>[]> {
  const idCol = options.idFilterCol || 'class_id';
  const targetIds = idCol === 'student_id' ? options.studentIds || [] : options.classIds || [];
  if (targetIds.length === 0) return [];

  const pageSize = 1000;
  const runAllPages = async (withYearFilter: boolean, withSince: boolean) => {
    const allRows: Record<string, unknown>[] = [];
    for (let page = 0; page < 50; page++) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      let q = ctx.supabase
        .from(table)
        .select('*')
        .eq('teacher_id', ctx.payload.ownerTeacherId)
        .in(idCol, targetIds);
      if (withYearFilter) {
        q = q.eq('academic_year_id', options.yearId);
      }
      if (withSince && options.sinceUpdatedAt) {
        q = q.gte('updated_at', options.sinceUpdatedAt);
      }
      if (options.orderCol) {
        q = q.order(options.orderCol, { ascending: options.ascending ?? true });
      }
      if (options.orderCol !== 'id') {
        q = q.order('id', { ascending: true });
      }
      const res = await q.range(from, to);
      if (res.error) {
        return { data: null as Record<string, unknown>[] | null, error: res.error };
      }
      const batch = (res.data || []) as Record<string, unknown>[];
      allRows.push(...batch);
      if (batch.length < pageSize) break;
    }
    return { data: allRows, error: null };
  };

  const useSince = Boolean(options.sinceUpdatedAt);
  let res = await runAllPages(true, useSince);
  if (res.error && isMissingYearColErr(res.error)) {
    res = await runAllPages(false, useSince);
    if (!res.error && Array.isArray(res.data)) {
      return filterByYear(res.data, options.yearId);
    }
  }
  if (res.error && useSince && String(res.error.code || '') === '42703') {
    res = await runAllPages(true, false);
  }
  if (res.error && isMissingTableErr(res.error)) return [];
  if (res.error) throw new Error(`${table}: ${res.error.message}`);
  return filterByYear(res.data || [], options.yearId);
}

async function countScopedYearRows(
  ctx: VerifiedStaffContext,
  table: string,
  yearId: string,
  classIds: string[]
): Promise<number | null> {
  if (classIds.length === 0) return 0;
  const runCount = async (withYearFilter: boolean) => {
    let q = ctx.supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('teacher_id', ctx.payload.ownerTeacherId)
      .in('class_id', classIds);
    if (withYearFilter) q = q.eq('academic_year_id', yearId);
    return await q;
  };
  let res = await runCount(true);
  if (res.error && isMissingYearColErr(res.error)) {
    res = await runCount(false);
  }
  if (res.error || typeof res.count !== 'number') return null;
  return res.count;
}

async function queryHomeroomStudentIds(ctx: VerifiedStaffContext): Promise<Set<string>> {
  if (!ctx.homeroomClassId) return new Set();
  const rows = await queryScopedYearRows(ctx, 'students', {
    yearId: ctx.activeYearId,
    classIds: [ctx.homeroomClassId],
  });
  return new Set(rows.map((r) => String(r.id)));
}

async function queryAllowedStudentIds(ctx: VerifiedStaffContext): Promise<string[]> {
  const allowedList = Array.from(ctx.allowedClassIds);
  if (allowedList.length === 0) return [];
  const rows = await queryScopedYearRows(ctx, 'students', {
    yearId: ctx.activeYearId,
    classIds: allowedList,
  });
  return rows.map((r) => String(r.id));
}

function getAllowedReadTables(ctx: VerifiedStaffContext, requested: string[] | null): Set<string> {
  const base = requested
    ? requested.filter((t) => (OPTIONAL_TABLES as readonly string[]).includes(t))
    : [...OPTIONAL_TABLES];
  const allowed = new Set<string>();
  for (const tbl of base) {
    if (ctx.payload.role === 'class_leader') {
      if (CLASS_LEADER_READ_TABLES.has(tbl)) allowed.add(tbl);
    } else {
      allowed.add(tbl);
    }
  }
  return allowed;
}

export async function GET(request: Request): Promise<Response> {
  const ctx = await verifyLiveStaffSession(request);
  if (!ctx) {
    return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
  }

  const url = new URL(request.url);
  const action = url.searchParams.get('action') || '';
  const ownerId = ctx.payload.ownerTeacherId;
  const yearId = ctx.activeYearId;

  try {
    // 1. Lightweight ~150-byte version gate
    if (action === 'header') {
      const { data, error } = await ctx.supabase
        .from('teacher_profiles')
        .select('updated_at, active_academic_year_id, academic_year')
        .eq('teacher_id', ownerId)
        .maybeSingle();
      if (error) {
        return jsonError(error.message, 500, { 'Cache-Control': 'no-store' });
      }
      const row = (data || {}) as Record<string, unknown>;
      return Response.json(
        {
          ok: true,
          updatedAt: String(row.updated_at || ''),
          activeAcademicYearId: normalizeAcademicYearId(
            row.active_academic_year_id || row.academic_year || yearId
          ),
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2. Single-class pull (not available to guest/student)
    if (url.searchParams.get('scoped') === '1') {
      if (ctx.payload.role === 'guest' || ctx.payload.role === 'student') {
        return jsonError('អ្នកគ្មានសិទ្ធិប្រើមុខងារនេះទេ។', 403, { 'Cache-Control': 'no-store' });
      }
      const classId = (url.searchParams.get('classId') || '').trim();
      if (!classId || !ctx.allowedClassIds.has(classId)) {
        return jsonError('អ្នកគ្មានសិទ្ធិមើលទិន្នន័យថ្នាក់នេះទេ។', 403, {
          'Cache-Control': 'no-store',
        });
      }

      const [classRows, studentRows, sheetRows] = await Promise.all([
        queryScopedYearRows(ctx, 'classrooms', {
          yearId,
          classIds: [classId],
          idFilterCol: 'id',
        }),
        queryScopedYearRows(ctx, 'students', {
          yearId,
          classIds: [classId],
          orderCol: 'created_at',
          ascending: true,
        }),
        ctx.payload.role === 'teacher'
          ? queryScopedYearRows(ctx, 'class_score_sheets', {
              yearId,
              classIds: [classId],
            })
          : Promise.resolve([] as Record<string, unknown>[]),
      ]);

      return Response.json(
        {
          ok: true,
          activeAcademicYearId: yearId,
          classroom: classRows[0] || null,
          students:
            ctx.payload.role === 'class_leader'
              ? studentRows.map(stripStudentForLeader)
              : ctx.payload.role === 'teacher' && classId !== ctx.homeroomClassId
              ? studentRows.map((s) => ({ ...s, login_pin: '' }))
              : studentRows,
          scoreSheets: ctx.payload.role === 'class_leader' ? [] : sheetRows,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2b. Scoped read-only payload for GUEST (selected class only; photos, addresses, attendance, timetable, searchable scores; no secrets/phones/parents/notes)
    if (ctx.payload.role === 'guest') {
      const guestClassId = Array.from(ctx.allowedClassIds)[0];
      if (!guestClassId) {
        return jsonError('រកមិនឃើញថ្នាក់រៀនទេ។', 404, { 'Cache-Control': 'no-store' });
      }
      const [
        profRes,
        yearsRes,
        teachersRes,
        classRows,
        studentRows,
        attRows,
        dailyRows,
        logRows,
        sheetRows,
        narrativeRows,
      ] = await Promise.all([
        ctx.supabase
          .from('teacher_profiles')
          .select('school_name, department_name, academic_year, province_or_city, active_academic_year_id, typography_settings, updated_at')
          .eq('teacher_id', ownerId)
          .maybeSingle(),
        ctx.supabase
          .from('school_academic_years')
          .select('*')
          .eq('teacher_id', ownerId)
          .order('created_at', { ascending: true }),
        ctx.supabase
          .from('school_teacher_accounts')
          .select('id, full_name, teaching_subjects, schedule_code, homeroom_class_id, teaching_class_ids, assigned_class_ids, year_class_assignments, active')
          .eq('teacher_id', ownerId),
        queryScopedYearRows(ctx, 'classrooms', {
          yearId,
          classIds: [guestClassId],
          idFilterCol: 'id',
        }),
        queryScopedYearRows(ctx, 'students', {
          yearId,
          classIds: [guestClassId],
          orderCol: 'created_at',
          ascending: true,
        }),
        queryScopedYearRows(ctx, 'attendance_records', {
          yearId,
          classIds: [guestClassId],
          orderCol: 'att_date',
          ascending: false,
        }),
        queryScopedYearRows(ctx, 'class_daily_logs', {
          yearId,
          classIds: [guestClassId],
          orderCol: 'log_date',
          ascending: false,
        }),
        queryScopedYearRows(ctx, 'teaching_logs', {
          yearId,
          classIds: [guestClassId],
          orderCol: 'taught_date',
          ascending: false,
        }),
        queryScopedYearRows(ctx, 'class_score_sheets', {
          yearId,
          classIds: [guestClassId],
        }),
        queryScopedYearRows(ctx, 'homeroom_narrative_reports', {
          yearId,
          classIds: [guestClassId],
        }),
      ]);

      const guestStudentIds = studentRows.map((s) => String(s.id)).filter(Boolean);
      const guestPriorTranscripts =
        guestStudentIds.length > 0
          ? await queryScopedYearRows(ctx, 'student_prior_transcripts', {
              yearId,
              studentIds: guestStudentIds,
              idFilterCol: 'student_id',
            })
          : [];

      return Response.json(
        {
          ok: true,
          activeAcademicYearId: yearId,
          profile: sanitizeProfileForPublicView((profRes.data as Record<string, unknown> | null) || null),
          academicYears: Array.isArray(yearsRes.data) ? yearsRes.data : [],
          teachers: Array.isArray(teachersRes.data)
            ? (teachersRes.data as Record<string, unknown>[]).map(sanitizeTeacherForPublicView)
            : [],
          classrooms: classRows.map((c) => ({ ...c, notes: '' })),
          students: studentRows.map(sanitizeStudentForGuest),
          attendance_records: attRows,
          class_daily_logs: dailyRows,
          teaching_logs: logRows,
          class_score_sheets: sheetRows,
          homeroom_narrative_reports: narrativeRows,
          student_prior_transcripts: guestPriorTranscripts,
          accessAccounts: [],
          loadedTables: [...CORE_TABLES, ...OPTIONAL_TABLES],
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2c. Unified class payload for STUDENT (full own row for self-edit + sanitized classmates + class attendance/timetable/scores read-only)
    if (ctx.payload.role === 'student') {
      const stuClassId = String(ctx.payload.classId || Array.from(ctx.allowedClassIds)[0] || '');
      if (!stuClassId) {
        return jsonError('រកមិនឃើញថ្នាក់រៀនទេ។', 404, { 'Cache-Control': 'no-store' });
      }
      const [
        profRes,
        yearsRes,
        teachersRes,
        classRows,
        studentRows,
        attRows,
        dailyRows,
        logRows,
        sheetRows,
        narrativeRows,
        ownPriorTranscripts,
      ] = await Promise.all([
        ctx.supabase
          .from('teacher_profiles')
          .select('school_name, department_name, academic_year, province_or_city, active_academic_year_id, typography_settings, updated_at')
          .eq('teacher_id', ownerId)
          .maybeSingle(),
        ctx.supabase
          .from('school_academic_years')
          .select('*')
          .eq('teacher_id', ownerId)
          .order('created_at', { ascending: true }),
        ctx.supabase
          .from('school_teacher_accounts')
          .select('id, full_name, teaching_subjects, schedule_code, homeroom_class_id, teaching_class_ids, assigned_class_ids, year_class_assignments, active')
          .eq('teacher_id', ownerId),
        queryScopedYearRows(ctx, 'classrooms', {
          yearId,
          classIds: [stuClassId],
          idFilterCol: 'id',
        }),
        queryScopedYearRows(ctx, 'students', {
          yearId,
          classIds: [stuClassId],
          orderCol: 'created_at',
          ascending: true,
        }),
        queryScopedYearRows(ctx, 'attendance_records', {
          yearId,
          classIds: [stuClassId],
          orderCol: 'att_date',
          ascending: false,
        }),
        queryScopedYearRows(ctx, 'class_daily_logs', {
          yearId,
          classIds: [stuClassId],
          orderCol: 'log_date',
          ascending: false,
        }),
        queryScopedYearRows(ctx, 'teaching_logs', {
          yearId,
          classIds: [stuClassId],
          orderCol: 'taught_date',
          ascending: false,
        }),
        queryScopedYearRows(ctx, 'class_score_sheets', {
          yearId,
          classIds: [stuClassId],
        }),
        queryScopedYearRows(ctx, 'homeroom_narrative_reports', {
          yearId,
          classIds: [stuClassId],
        }),
        queryScopedYearRows(ctx, 'student_prior_transcripts', {
          yearId,
          studentIds: [ctx.payload.accountId],
          idFilterCol: 'student_id',
        }),
      ]);

      const ownRow = studentRows.find((s) => String(s.id) === ctx.payload.accountId);
      if (!ownRow) {
        return jsonError('រកមិនឃើញព័ត៌មានសិស្សទេ។', 404, { 'Cache-Control': 'no-store' });
      }
      const activeStudentIds = studentRows
        .filter((s) => String(s.status || 'កំពុងសិក្សា') === 'កំពុងសិក្សា')
        .map((s) => String(s.id));
      const studentResults = classRows[0]
        ? computeStudentPortalResults(classRows[0], activeStudentIds, sheetRows, ctx.payload.accountId)
        : [];
      const scopedStudents = studentRows.map((row) =>
        String(row.id) === ctx.payload.accountId
          ? { ...row, login_pin: '' }
          : stripStudentForLeader(row)
      );

      return Response.json(
        {
          ok: true,
          activeAcademicYearId: yearId,
          profile: sanitizeProfileForPublicView((profRes.data as Record<string, unknown> | null) || null),
          academicYears: Array.isArray(yearsRes.data) ? yearsRes.data : [],
          teachers: Array.isArray(teachersRes.data)
            ? (teachersRes.data as Record<string, unknown>[]).map(sanitizeTeacherForPublicView)
            : [],
          classrooms: classRows.map((c) => ({ ...c, notes: '' })),
          students: scopedStudents,
          attendance_records: attRows,
          class_daily_logs: dailyRows,
          teaching_logs: logRows,
          class_score_sheets: sheetRows,
          homeroom_narrative_reports: narrativeRows,
          student_prior_transcripts: ownPriorTranscripts,
          accessAccounts: [],
          studentResults,
          loadedTables: [...CORE_TABLES, ...OPTIONAL_TABLES],
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 3. Full or lazy-only fetch (teacher & class_leader)
    const rawTables = url.searchParams.get('tables');
    const requestedTables =
      rawTables === null
        ? null
        : rawTables
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
    const lazyOnly = url.searchParams.get('lazy') === '1';
    const rawSince = url.searchParams.get('since') || '';
    const parsedSinceMs = rawSince ? Date.parse(rawSince) : NaN;
    const deltaSinceIso =
      !lazyOnly && Number.isFinite(parsedSinceMs) && parsedSinceMs > 0
        ? new Date(Math.max(0, parsedSinceMs - 120_000)).toISOString()
        : undefined;
    const allowedOptional = getAllowedReadTables(ctx, requestedTables);
    const allowedClassIdsList = Array.from(ctx.allowedClassIds);

    let profile: Record<string, unknown> | null = null;
    let academicYears: Record<string, unknown>[] = [];
    let teachers: Record<string, unknown>[] = [];
    let classrooms: Record<string, unknown>[] = [];
    let students: Record<string, unknown>[] = [];
    let accessAccounts: Record<string, unknown>[] = [];
    let allowedStudentIds: string[] = [];
    let counts: { students?: number | null; attendance_records?: number | null; class_score_sheets?: number | null } | undefined;

    if (!lazyOnly) {
      const [profRes, yearsRes, teachersRes, classRows, studentRows, accRows, stuCount, attCount, sheetCount] =
        await Promise.all([
          ctx.supabase
            .from('teacher_profiles')
            .select('*')
            .eq('teacher_id', ownerId)
            .maybeSingle(),
          ctx.supabase
            .from('school_academic_years')
            .select('*')
            .eq('teacher_id', ownerId)
            .order('created_at', { ascending: true }),
          ctx.supabase
            .from('school_teacher_accounts')
            .select('*')
            .eq('teacher_id', ownerId),
          queryScopedYearRows(ctx, 'classrooms', {
            yearId,
            classIds: allowedClassIdsList,
            idFilterCol: 'id',
            orderCol: 'created_at',
            ascending: true,
          }),
          queryScopedYearRows(ctx, 'students', {
            yearId,
            classIds: allowedClassIdsList,
            orderCol: 'created_at',
            ascending: true,
            sinceUpdatedAt: deltaSinceIso,
          }),
          ctx.payload.role === 'class_leader'
            ? ctx.supabase
                .from('class_access_accounts')
                .select('*')
                .eq('teacher_id', ownerId)
                .eq('id', ctx.payload.accountId)
            : queryScopedYearRows(ctx, 'class_access_accounts', {
                yearId,
                classIds: allowedClassIdsList,
              }).then((rows) => ({ data: rows, error: null })),
          deltaSinceIso ? countScopedYearRows(ctx, 'students', yearId, allowedClassIdsList) : Promise.resolve(null),
          deltaSinceIso && allowedOptional.has('attendance_records')
            ? countScopedYearRows(ctx, 'attendance_records', yearId, allowedClassIdsList)
            : Promise.resolve(null),
          deltaSinceIso && allowedOptional.has('class_score_sheets')
            ? countScopedYearRows(ctx, 'class_score_sheets', yearId, allowedClassIdsList)
            : Promise.resolve(null),
        ]);
      if (deltaSinceIso) {
        counts = {
          students: stuCount,
          attendance_records: attCount,
          class_score_sheets: sheetCount,
        };
      }

      if (profRes.error && profRes.error.code !== 'PGRST116') {
        throw new Error(`teacher_profiles: ${profRes.error.message}`);
      }
      if (yearsRes.error && !isMissingTableErr(yearsRes.error)) {
        throw new Error(`school_academic_years: ${yearsRes.error.message}`);
      }
      if (teachersRes.error && !isMissingTableErr(teachersRes.error)) {
        throw new Error(`school_teacher_accounts: ${teachersRes.error.message}`);
      }
      profile = (profRes.data as Record<string, unknown> | null) || null;
      academicYears =
        !yearsRes.error && Array.isArray(yearsRes.data)
          ? (yearsRes.data as Record<string, unknown>[])
          : [];
      teachers =
        !teachersRes.error && Array.isArray(teachersRes.data)
          ? (teachersRes.data as Record<string, unknown>[]).map((r) =>
              sanitizeTeacherRowForStaff(r, ctx)
            )
          : [];
      classrooms = classRows;
      // In delta mode, studentRows only holds recently modified students; fetch full ID list only if child-by-student tables are requested
      if (
        deltaSinceIso &&
        (allowedOptional.has('student_prior_transcripts') ||
          allowedOptional.has('assignment_submissions'))
      ) {
        allowedStudentIds = await queryAllowedStudentIds(ctx);
      } else {
        allowedStudentIds = studentRows.map((s) => String(s.id));
      }
      students =
        ctx.payload.role === 'class_leader'
          ? studentRows.map(stripStudentForLeader)
          : ctx.payload.role === 'teacher'
          ? studentRows.map((s) =>
              String(s.class_id || '') === ctx.homeroomClassId ? s : { ...s, login_pin: '' }
            )
          : studentRows;

      const rawAccs =
        'data' in accRows && Array.isArray(accRows.data)
          ? (accRows.data as Record<string, unknown>[])
          : [];
      accessAccounts = rawAccs.map(sanitizeAccessAccountForStaff);
    } else if (
      allowedOptional.has('student_prior_transcripts') ||
      allowedOptional.has('assignment_submissions')
    ) {
      allowedStudentIds = await queryAllowedStudentIds(ctx);
    }

    const [
      teaching_logs,
      attendance_records,
      assignments,
      class_score_sheets,
      behavior_logs,
      class_daily_logs,
      student_prior_transcripts,
      homeroom_narrative_reports,
    ] = await Promise.all([
      allowedOptional.has('teaching_logs')
        ? queryScopedYearRows(ctx, 'teaching_logs', {
            yearId,
            classIds: allowedClassIdsList,
            orderCol: 'taught_date',
            ascending: false,
            sinceUpdatedAt: deltaSinceIso,
          })
        : Promise.resolve(undefined),
      allowedOptional.has('attendance_records')
        ? queryScopedYearRows(ctx, 'attendance_records', {
            yearId,
            classIds: allowedClassIdsList,
            orderCol: 'att_date',
            ascending: false,
            sinceUpdatedAt: deltaSinceIso,
          })
        : Promise.resolve(undefined),
      allowedOptional.has('assignments')
        ? queryScopedYearRows(ctx, 'assignments', {
            yearId,
            classIds: allowedClassIdsList,
            orderCol: 'due_date',
            ascending: false,
            sinceUpdatedAt: deltaSinceIso,
          })
        : Promise.resolve(undefined),
      allowedOptional.has('class_score_sheets')
        ? queryScopedYearRows(ctx, 'class_score_sheets', {
            yearId,
            classIds: allowedClassIdsList,
            sinceUpdatedAt: deltaSinceIso,
          })
        : Promise.resolve(undefined),
      allowedOptional.has('behavior_logs')
        ? queryScopedYearRows(ctx, 'behavior_logs', {
            yearId,
            classIds: allowedClassIdsList,
            orderCol: 'log_date',
            ascending: false,
          })
        : Promise.resolve(undefined),
      allowedOptional.has('class_daily_logs')
        ? queryScopedYearRows(ctx, 'class_daily_logs', {
            yearId,
            classIds: allowedClassIdsList,
            orderCol: 'log_date',
            ascending: false,
          })
        : Promise.resolve(undefined),
      allowedOptional.has('student_prior_transcripts')
        ? queryScopedYearRows(ctx, 'student_prior_transcripts', {
            yearId,
            studentIds: allowedStudentIds,
            idFilterCol: 'student_id',
          })
        : Promise.resolve(undefined),
      allowedOptional.has('homeroom_narrative_reports')
        ? queryScopedYearRows(ctx, 'homeroom_narrative_reports', {
            yearId,
            classIds:
              ctx.payload.role === 'class_leader'
                ? allowedClassIdsList
                : ctx.homeroomClassId
                ? [ctx.homeroomClassId]
                : [],
          })
        : Promise.resolve(undefined),
    ]);

    let assignment_submissions: Record<string, unknown>[] | undefined;
    if (allowedOptional.has('assignment_submissions')) {
      assignment_submissions =
        allowedStudentIds.length > 0
          ? await queryScopedYearRows(ctx, 'assignment_submissions', {
              yearId,
              studentIds: allowedStudentIds,
              idFilterCol: 'student_id',
            })
          : [];
    }

    const optionalPayload: Record<string, Record<string, unknown>[]> = {};
    if (teaching_logs !== undefined) optionalPayload.teaching_logs = teaching_logs;
    if (attendance_records !== undefined) optionalPayload.attendance_records = attendance_records;
    if (assignments !== undefined) optionalPayload.assignments = assignments;
    if (assignment_submissions !== undefined) {
      optionalPayload.assignment_submissions = assignment_submissions;
    }
    if (class_score_sheets !== undefined) optionalPayload.class_score_sheets = class_score_sheets;
    if (behavior_logs !== undefined) optionalPayload.behavior_logs = behavior_logs;
    if (class_daily_logs !== undefined) optionalPayload.class_daily_logs = class_daily_logs;
    if (student_prior_transcripts !== undefined) {
      optionalPayload.student_prior_transcripts = student_prior_transcripts;
    }
    if (homeroom_narrative_reports !== undefined) {
      optionalPayload.homeroom_narrative_reports = homeroom_narrative_reports;
    }

    // Track requested optional tables (even forbidden ones for class_leader stay empty & marked loaded so client doesn't loop)
    const loadedTables = lazyOnly
      ? Array.from(new Set(requestedTables || []))
      : Array.from(new Set([...CORE_TABLES, ...(requestedTables ?? [...OPTIONAL_TABLES])]));

    return Response.json(
      lazyOnly
        ? {
            ok: true,
            activeAcademicYearId: yearId,
            ...optionalPayload,
            loadedTables,
          }
        : {
            ok: true,
            activeAcademicYearId: yearId,
            deltaMode: Boolean(deltaSinceIso),
            ...(counts ? { counts } : {}),
            profile,
            academicYears,
            teachers,
            classrooms,
            students,
            accessAccounts,
            ...optionalPayload,
            loadedTables,
          },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return jsonError(
      err instanceof Error ? err.message : 'Server error while loading staff data',
      500,
      { 'Cache-Control': 'no-store' }
    );
  }
}

interface StaffWriteBody {
  yearId?: string;
  changes?: Record<string, Record<string, unknown>[]>;
  deletes?: Record<string, string[]>;
  selfTeacher?: Record<string, unknown>;
  selfStudent?: Record<string, unknown>;
  classLeaderEditLock?: { classId: string; locked: boolean };
}

interface ParsedEditLocks {
  teachersLocked: boolean;
  studentsLocked: boolean;
  classLeadersLockedByClass: Record<string, boolean>;
  hourlyAttendanceEnabled: boolean;
  doubleSessionWeekdays: number[];
}

function parseProfileEditLocks(rawTypo: unknown): ParsedEditLocks {
  const empty: ParsedEditLocks = {
    teachersLocked: false,
    studentsLocked: false,
    classLeadersLockedByClass: {},
    hourlyAttendanceEnabled: false,
    doubleSessionWeekdays: [2, 5],
  };
  if (!rawTypo || typeof rawTypo !== 'object') return empty;
  const rawLocks = (rawTypo as Record<string, unknown>).editLocks;
  if (!rawLocks || typeof rawLocks !== 'object') return empty;
  const obj = rawLocks as Record<string, unknown>;
  const map: Record<string, boolean> = {};
  if (obj.classLeadersLockedByClass && typeof obj.classLeadersLockedByClass === 'object' && !Array.isArray(obj.classLeadersLockedByClass)) {
    for (const [k, v] of Object.entries(obj.classLeadersLockedByClass as Record<string, unknown>)) {
      if (k && Boolean(v)) map[k] = true;
    }
  }
  const doubleSessionWeekdays = Array.isArray(obj.doubleSessionWeekdays)
    ? Array.from(
        new Set(
          obj.doubleSessionWeekdays
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
        )
      ).sort((a, b) => a - b)
    : [2, 5];
  return {
    teachersLocked: Boolean(obj.teachersLocked),
    studentsLocked: Boolean(obj.studentsLocked),
    classLeadersLockedByClass: map,
    hourlyAttendanceEnabled: Boolean(obj.hourlyAttendanceEnabled),
    doubleSessionWeekdays,
  };
}

const ALLOWED_SELF_TEACHER_FIELDS = [
  'full_name',
  'phone',
  'email',
  'photo_url',
  'teaching_subjects',
  'schedule_code',
  'extra_hours',
] as const;

const TABLES_WITHOUT_UPDATED_AT = new Set(['behavior_logs', 'class_daily_logs']);
const UPSERT_CHUNK_SIZE = 250;

async function upsertScopedRows(
  ctx: VerifiedStaffContext,
  table: string,
  rows: Record<string, unknown>[],
  yearId: string,
  nowIso: string
): Promise<number> {
  if (rows.length === 0) return 0;
  const includeUpdatedAt = !TABLES_WITHOUT_UPDATED_AT.has(table);
  let rowsToWrite: Record<string, unknown>[] = rows.map((row) => ({
    ...row,
    teacher_id: ctx.payload.ownerTeacherId,
    academic_year_id: yearId,
    ...(includeUpdatedAt ? { updated_at: nowIso } : {}),
  }));

  const upsertAllChunks = async (payload: Record<string, unknown>[]) => {
    const chunks: Record<string, unknown>[][] = [];
    for (let i = 0; i < payload.length; i += UPSERT_CHUNK_SIZE) {
      chunks.push(payload.slice(i, i + UPSERT_CHUNK_SIZE));
    }
    const concurrency = 3;
    for (let i = 0; i < chunks.length; i += concurrency) {
      const batch = chunks.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map((chunk) =>
          ctx.supabase.from(table).upsert(chunk, { onConflict: 'teacher_id,id' })
        )
      );
      const hit = results.find((r) => r.error);
      if (hit?.error) return hit.error;
    }
    return null;
  };

  let error = await upsertAllChunks(rowsToWrite);
  if (error && isMissingYearColErr(error)) {
    rowsToWrite = rowsToWrite.map(({ academic_year_id: _yr, ...rest }) => rest);
    error = await upsertAllChunks(rowsToWrite);
  }
  if (error && includeUpdatedAt && String(error.message || '').toLowerCase().includes('updated_at')) {
    rowsToWrite = rowsToWrite.map(({ updated_at: _u, ...rest }) => rest);
    error = await upsertAllChunks(rowsToWrite);
  }
  if (error && String(error.message || '').toLowerCase().includes('login_pin')) {
    rowsToWrite = rowsToWrite.map(({ login_pin: _lp, ...rest }) => rest);
    error = await upsertAllChunks(rowsToWrite);
  }
  if (error && isMissingTableErr(error)) return 0;
  if (error) throw new Error(`${table}: ${error.message}`);
  return rows.length;
}

export async function POST(request: Request): Promise<Response> {
  if (!assertSameOrigin(request)) {
    return jsonError('Invalid request origin', 403);
  }
  const ctx = await verifyLiveStaffSession(request);
  if (!ctx) {
    return jsonError('Unauthorized', 401, { 'Cache-Control': 'no-store' });
  }

  let body: StaffWriteBody;
  try {
    body = (await request.json()) as StaffWriteBody;
  } catch {
    return jsonError('Invalid JSON payload', 400);
  }

  const ownerId = ctx.payload.ownerTeacherId;
  const yearId = ctx.activeYearId;
  const nowIso = new Date().toISOString();
  const changes = body.changes && typeof body.changes === 'object' ? body.changes : {};
  const deletes = body.deletes && typeof body.deletes === 'object' ? body.deletes : {};

  let wroteCount = 0;
  let refreshedCookie: string | null = null;
  let homeroomStudentIds: Set<string> | null = null;
  const stalePhotoUrls: string[] = [];
  const schoolR2Prefix = `krousmart/${safeR2Segment(ownerId)}/`;

  const flushStalePhotos = async (): Promise<void> => {
    if (stalePhotoUrls.length === 0) return;
    try {
      await deletePhotoPairFromR2ByUrls(stalePhotoUrls, schoolR2Prefix);
    } catch (r2Err) {
      console.error('/api/staff/data R2 cleanup error:', r2Err);
    }
  };

  const ensureHomeroomStudentIds = async (): Promise<Set<string>> => {
    if (!homeroomStudentIds) {
      homeroomStudentIds = await queryHomeroomStudentIds(ctx);
    }
    return homeroomStudentIds;
  };

  try {
    // 0. Block ALL writes for guest (strictly read-only)
    if (ctx.payload.role === 'guest') {
      return jsonError('គណនីភ្ញៀវអាចចូលមើលបានតែប៉ុណ្ណោះ (Read-Only)។', 403);
    }

    // 0a. Enforce Admin/Teacher Edit Locks server-side (read from teacher_profiles.typography_settings)
    const { data: lockProf } = await ctx.supabase
      .from('teacher_profiles')
      .select('typography_settings')
      .eq('teacher_id', ownerId)
      .maybeSingle();
    const rawTypo =
      lockProf && typeof (lockProf as Record<string, unknown>).typography_settings === 'object' && (lockProf as Record<string, unknown>).typography_settings !== null
        ? ((lockProf as Record<string, unknown>).typography_settings as Record<string, unknown>)
        : {};
    const editLocks = parseProfileEditLocks(rawTypo);

    if (ctx.payload.role === 'teacher' && editLocks.teachersLocked) {
      return jsonError(
        'Admin បានបិទការកែប្រែសម្រាប់គ្រូបង្រៀនបណ្ដោះអាសន្ន (មើល និង Print បានប៉ុណ្ណោះ)។',
        403
      );
    }
    if (ctx.payload.role === 'student' && editLocks.studentsLocked) {
      return jsonError(
        'Admin បានបិទការកែប្រែព័ត៌មានសិស្សបណ្ដោះអាសន្ន (មើលបានប៉ុណ្ណោះ)។',
        403
      );
    }
    let isClassLeaderLocked = false;
    if (ctx.payload.role === 'class_leader') {
      const onlyClassId = Array.from(ctx.allowedClassIds)[0] || '';
      isClassLeaderLocked = Boolean(onlyClassId && editLocks.classLeadersLockedByClass[onlyClassId]);
    }

    // 0a-2. Scoped action: Homeroom Teacher toggles Class Leader edit lock for their own homeroom class
    if (body.classLeaderEditLock && typeof body.classLeaderEditLock === 'object') {
      if (ctx.payload.role !== 'teacher') {
        return jsonError('មានតែគ្រូបន្ទុកថ្នាក់ ឬ Admin ប៉ុណ្ណោះដែលអាចបិទ/បើកសិទ្ធិប្រធានថ្នាក់បាន។', 403);
      }
      const targetClassId = String(body.classLeaderEditLock.classId || '').trim();
      const locked = Boolean(body.classLeaderEditLock.locked);
      if (!targetClassId || !ctx.homeroomClassId || targetClassId !== ctx.homeroomClassId) {
        return jsonError('គ្រូបង្រៀនអាចបិទ/បើកសិទ្ធិប្រធានថ្នាក់បានតែថ្នាក់ខ្លួនទទួលបន្ទុកប៉ុណ្ណោះ។', 403);
      }
      const nextMap = { ...editLocks.classLeadersLockedByClass };
      if (locked) {
        nextMap[targetClassId] = true;
      } else {
        delete nextMap[targetClassId];
      }
      const nextEditLocks: ParsedEditLocks = {
        teachersLocked: editLocks.teachersLocked,
        studentsLocked: editLocks.studentsLocked,
        classLeadersLockedByClass: nextMap,
        hourlyAttendanceEnabled: editLocks.hourlyAttendanceEnabled,
        doubleSessionWeekdays: editLocks.doubleSessionWeekdays,
      };
      const nextTypo = {
        ...rawTypo,
        editLocks: nextEditLocks,
      };
      const { error: lockUpdateErr } = await ctx.supabase
        .from('teacher_profiles')
        .update({
          typography_settings: nextTypo,
          updated_at: nowIso,
        })
        .eq('teacher_id', ownerId);
      if (lockUpdateErr) {
        throw new Error(`teacher_profiles: ${lockUpdateErr.message}`);
      }
      return Response.json(
        {
          ok: true,
          wroteAnything: true,
          cloudUpdatedAt: nowIso,
          activeAcademicYearId: yearId,
          editLocks: nextEditLocks,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 0b. Student self-profile update only (cannot write/delete any tables)
    if (ctx.payload.role === 'student') {
      if (
        Object.values(changes).some((arr) => Array.isArray(arr) && arr.length > 0) ||
        Object.values(deletes).some((arr) => Array.isArray(arr) && arr.length > 0) ||
        body.selfTeacher
      ) {
        return jsonError('គណនីសិស្សអាចកែប្រែបានតែព័ត៌មានផ្ទាល់ខ្លួនប៉ុណ្ណោះ។', 403);
      }
      if (body.selfStudent && typeof body.selfStudent === 'object') {
        if (String(body.selfStudent.id || '') !== ctx.payload.accountId) {
          return jsonError('អ្នកអាចកែប្រែបានតែព័ត៌មានផ្ទាល់ខ្លួនប៉ុណ្ណោះ។', 403);
        }
        const stuClassId = String(ctx.payload.classId || Array.from(ctx.allowedClassIds)[0] || '');
        const updateFields: Record<string, unknown> = { updated_at: nowIso };
        for (const field of ALLOWED_SELF_STUDENT_FIELDS) {
          if (field in body.selfStudent && body.selfStudent[field] !== undefined) {
            updateFields[field] = body.selfStudent[field];
          }
        }
        let prevStudentPhotoUrl = '';
        if ('photo_url' in updateFields) {
          const { data: prevStu } = await ctx.supabase
            .from('students')
            .select('photo_url')
            .eq('teacher_id', ownerId)
            .eq('id', ctx.payload.accountId)
            .eq('class_id', stuClassId)
            .maybeSingle();
          prevStudentPhotoUrl = String((prevStu as Record<string, unknown> | null)?.photo_url || '').trim();
        }
        // Students are strictly forbidden from changing their own login_pin (ignored server-side)
        let { data: updatedRows, error } = await ctx.supabase
          .from('students')
          .update(updateFields)
          .eq('teacher_id', ownerId)
          .eq('id', ctx.payload.accountId)
          .eq('class_id', stuClassId)
          .select('id');
        if (error && String(error.message || '').toLowerCase().includes('updated_at')) {
          const { updated_at: _u, ...rest } = updateFields;
          const retry = await ctx.supabase
            .from('students')
            .update(rest)
            .eq('teacher_id', ownerId)
            .eq('id', ctx.payload.accountId)
            .eq('class_id', stuClassId)
            .select('id');
          updatedRows = retry.data;
          error = retry.error;
        }
        if (error) throw new Error(`students: ${error.message}`);
        if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
          return jsonError(
            'រកមិនឃើញទិន្នន័យសិស្សសម្រាប់កែប្រែទេ។ សូមចាកចេញ រួចចូលម្ដងទៀត។',
            404,
            { 'Cache-Control': 'no-store' }
          );
        }
        wroteCount += 1;
        const { error: profileBumpErr } = await ctx.supabase
          .from('teacher_profiles')
          .update({ updated_at: nowIso })
          .eq('teacher_id', ownerId);
        if (profileBumpErr) {
          console.error('/api/staff/data teacher_profiles updated_at bump failed:', profileBumpErr.message);
        }
        if ('photo_url' in updateFields) {
          const nextStudentPhotoUrl = String(updateFields.photo_url || '').trim();
          if (prevStudentPhotoUrl && prevStudentPhotoUrl !== nextStudentPhotoUrl) {
            stalePhotoUrls.push(prevStudentPhotoUrl);
            await flushStalePhotos();
          }
        }
      }

      return Response.json(
        {
          ok: true,
          wroteAnything: wroteCount > 0,
          cloudUpdatedAt: wroteCount > 0 ? nowIso : undefined,
          activeAcademicYearId: yearId,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 1. Validate & apply selfTeacher profile update (teachers only)
    if (body.selfTeacher && typeof body.selfTeacher === 'object') {
      if (ctx.payload.role !== 'teacher') {
        return jsonError('អ្នកគ្មានសិទ្ធិកែប្រែព័ត៌មានគ្រូបង្រៀនទេ។', 403);
      }
      if (String(body.selfTeacher.id || '') !== ctx.payload.accountId) {
        return jsonError('អ្នកអាចកែប្រែបានតែគណនីផ្ទាល់ខ្លួនប៉ុណ្ណោះ។', 403);
      }

      const updateFields: Record<string, unknown> = { updated_at: nowIso };
      for (const field of ALLOWED_SELF_TEACHER_FIELDS) {
        if (field in body.selfTeacher && body.selfTeacher[field] !== undefined) {
          updateFields[field] = body.selfTeacher[field];
        }
      }

      const incomingPin = normalizePin(body.selfTeacher.pin_code);
      if (incomingPin) {
        updateFields.pin_code = incomingPin;
      }

      let prevTeacherPhotoUrl = '';
      if ('photo_url' in updateFields) {
        const { data: prevTch } = await ctx.supabase
          .from('school_teacher_accounts')
          .select('photo_url')
          .eq('teacher_id', ownerId)
          .eq('id', ctx.payload.accountId)
          .maybeSingle();
        prevTeacherPhotoUrl = String((prevTch as Record<string, unknown> | null)?.photo_url || '').trim();
      }

      const { error } = await ctx.supabase
        .from('school_teacher_accounts')
        .update(updateFields)
        .eq('teacher_id', ownerId)
        .eq('id', ctx.payload.accountId);
      if (error) throw new Error(`school_teacher_accounts: ${error.message}`);
      wroteCount += 1;
      if ('photo_url' in updateFields) {
        const nextTeacherPhotoUrl = String(updateFields.photo_url || '').trim();
        if (prevTeacherPhotoUrl && prevTeacherPhotoUrl !== nextTeacherPhotoUrl) {
          stalePhotoUrls.push(prevTeacherPhotoUrl);
        }
      }

      if (incomingPin) {
        const nextToken = signStaffToken({
          role: 'teacher',
          ownerTeacherId: ownerId,
          accountId: ctx.payload.accountId,
          displayName: String(updateFields.full_name || ctx.payload.displayName),
          pinHash: sha256Hex(incomingPin),
        });
        refreshedCookie = buildStaffSessionCookie(request, nextToken);
      }
    }

    // 2. Process table upserts with strict server-side role & class scoping
    for (const [table, rawRows] of Object.entries(changes)) {
      if (!Array.isArray(rawRows) || rawRows.length === 0) continue;

      if (ctx.payload.role === 'class_leader') {
        // Edit Lock ONLY blocks seating chart, timetable, daily logs, and other edits.
        // Class leaders ALWAYS retain permission to record today's attendance!
        if (isClassLeaderLocked && table !== 'attendance_records') {
          return jsonError(
            'បានបិទការកែព័ត៌មានផ្សេងៗ និងប្លង់តុសម្រាប់ប្រធានថ្នាក់នេះ (អាចកត់វត្តមានថ្ងៃនេះ និងមើលបានប៉ុណ្ណោះ)។',
            403
          );
        }
        // Strictly scoped field-level update for Class Leader's own class timetable & seating chart only
        if (table === 'classrooms') {
          const onlyClassId = Array.from(ctx.allowedClassIds)[0];
          if (!onlyClassId) {
            return jsonError('រកមិនឃើញថ្នាក់រៀនរបស់អ្នកទេ។', 403);
          }
          for (const row of rawRows) {
            const targetId = String(row.id || row.class_id || '');
            if (!targetId || targetId !== onlyClassId) {
              return jsonError('ប្រធាន/អនុប្រធានថ្នាក់អាចកែប្រែបានតែកាលវិភាគ និងប្លង់តុថ្នាក់ខ្លួនប៉ុណ្ណោះ។', 403);
            }
          }
          const latestRow = rawRows[rawRows.length - 1];
          const leaderPatch: Record<string, unknown> = { updated_at: nowIso };
          if (Array.isArray(latestRow.timetable)) {
            leaderPatch.timetable = latestRow.timetable;
          }
          if ('seating_rows' in latestRow) {
            const rawRowsNum = Math.floor(Number(latestRow.seating_rows));
            leaderPatch.seating_rows = Number.isFinite(rawRowsNum)
              ? Math.max(6, Math.min(9, rawRowsNum))
              : 6;
          }
          if ('seating_cols' in latestRow) {
            const rawColsNum = Math.floor(Number(latestRow.seating_cols));
            leaderPatch.seating_cols = Number.isFinite(rawColsNum)
              ? Math.max(1, Math.min(6, rawColsNum))
              : 4;
          }
          if (latestRow.seating_map && typeof latestRow.seating_map === 'object' && !Array.isArray(latestRow.seating_map)) {
            const cleanMap: Record<string, string> = {};
            const entries = Object.entries(latestRow.seating_map as Record<string, unknown>).slice(0, 250);
            for (const [k, v] of entries) {
              if (typeof k !== 'string' || typeof v !== 'string') continue;
              const trimmed = v.trim();
              if (!trimmed) continue;
              if (k === '__meta__deskPos' && (trimmed === 'left' || trimmed === 'center' || trimmed === 'right')) {
                cleanMap[k] = trimmed;
              } else if (k === '__meta__doorSide' && (trimmed === 'left' || trimmed === 'right')) {
                cleanMap[k] = trimmed;
              } else if (k === '__meta__winLeft' || k === '__meta__winRight') {
                const n = Math.floor(Number(trimmed));
                if (Number.isFinite(n) && n >= 0 && n <= 5) {
                  cleanMap[k] = String(n);
                }
              } else if (k === '__meta__hiddenDesks' || k === '__meta__tripleDesks') {
                try {
                  const parsed = JSON.parse(trimmed);
                  if (Array.isArray(parsed)) {
                    const validKeys = Array.from(
                      new Set(
                        parsed
                          .filter((x): x is string => typeof x === 'string' && /^[0-8]-[0-3]$/.test(x.trim()))
                          .map((x) => x.trim())
                      )
                    ).slice(0, 36);
                    if (validKeys.length > 0) {
                      cleanMap[k] = JSON.stringify(validKeys);
                    }
                  }
                } catch {
                  // ignore malformed desk list
                }
              } else if (k === '__meta__presets' && trimmed.length <= 40_000) {
                try {
                  const parsed = JSON.parse(trimmed);
                  if (Array.isArray(parsed) && parsed.length <= 10) {
                    cleanMap[k] = JSON.stringify(parsed);
                  }
                } catch {
                  // ignore malformed preset blob
                }
              } else if (!k.startsWith('__meta__') && k.length <= 32) {
                cleanMap[k] = trimmed;
              }
            }
            leaderPatch.seating_map = cleanMap;
          }
          if (Object.keys(leaderPatch).length <= 1) {
            continue;
          }
          let { data: clsUpdated, error: clsErr } = await ctx.supabase
            .from('classrooms')
            .update(leaderPatch)
            .eq('teacher_id', ownerId)
            .eq('id', onlyClassId)
            .select('id');
          if (clsErr && String(clsErr.message || '').toLowerCase().includes('updated_at')) {
            const { updated_at: _u, ...rest } = leaderPatch;
            const retry = await ctx.supabase
              .from('classrooms')
              .update(rest)
              .eq('teacher_id', ownerId)
              .eq('id', onlyClassId)
              .select('id');
            clsUpdated = retry.data;
            clsErr = retry.error;
          }
          if (clsErr) throw new Error(`classrooms: ${clsErr.message}`);
          if (!Array.isArray(clsUpdated) || clsUpdated.length === 0) {
            return jsonError('រកមិនឃើញថ្នាក់រៀនសម្រាប់រក្សាទុកទេ។', 404);
          }
          wroteCount += 1;
          continue;
        }
        if (!CLASS_LEADER_WRITE_TABLES.has(table)) {
          return jsonError(`ប្រធាន/អនុប្រធានថ្នាក់គ្មានសិទ្ធិកែប្រែតារាង ${table} ទេ។`, 403);
        }
        const todayCambodia = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
        for (const row of rawRows) {
          const cid = String(row.class_id || '');
          if (!cid || !ctx.allowedClassIds.has(cid)) {
            return jsonError('អ្នកគ្មានសិទ្ធិកែប្រែទិន្នន័យថ្នាក់ផ្សេងទេ។', 403);
          }
          if (table === 'attendance_records' && String(row.att_date || '') !== todayCambodia) {
            return jsonError('ប្រធានថ្នាក់អាចបញ្ចូល ឬកែវត្តមានបានតែថ្ងៃនេះប៉ុណ្ណោះ។', 403);
          }
        }
        wroteCount += await upsertScopedRows(ctx, table, rawRows, yearId, nowIso);
        continue;
      }

      // Role === 'teacher'
      if (TEACHER_SHARED_WRITE_TABLES.has(table)) {
        for (const row of rawRows) {
          const cid = String(row.class_id || '');
          if (!cid || !ctx.allowedClassIds.has(cid)) {
            return jsonError('អ្នកគ្មានសិទ្ធិកែប្រែទិន្នន័យថ្នាក់ដែលមិនមែនជាថ្នាក់អ្នកទេ។', 403);
          }
        }
        wroteCount += await upsertScopedRows(ctx, table, rawRows, yearId, nowIso);
        continue;
      }

      if (!TEACHER_HOMEROOM_WRITE_TABLES.has(table)) {
        return jsonError(`គណនីគ្រូគ្មានសិទ្ធិកែប្រែតារាង ${table} ទេ។`, 403);
      }
      if (!ctx.homeroomClassId) {
        return jsonError('អ្នកមិនទាន់មានថ្នាក់ទទួលបន្ទុកទេ។', 403);
      }

      if (table === 'classrooms') {
        for (const row of rawRows) {
          if (String(row.id || '') !== ctx.homeroomClassId) {
            return jsonError('អ្នកអាចកែប្រែបានតែថ្នាក់ទទួលបន្ទុករបស់អ្នកប៉ុណ្ណោះ។', 403);
          }
        }
        // Only update existing classroom row; never create arbitrary classes
        const { data: existingCls } = await ctx.supabase
          .from('classrooms')
          .select('id')
          .eq('teacher_id', ownerId)
          .eq('id', ctx.homeroomClassId)
          .maybeSingle();
        if (!existingCls) {
          return jsonError('រកមិនឃើញថ្នាក់ទទួលបន្ទុកទេ។', 404);
        }
        wroteCount += await upsertScopedRows(ctx, table, rawRows, yearId, nowIso);
        continue;
      }

      if (table === 'student_prior_transcripts') {
        const studentIdSet = await ensureHomeroomStudentIds();
        for (const row of rawRows) {
          if (!studentIdSet.has(String(row.student_id || ''))) {
            return jsonError('អ្នកគ្មានសិទ្ធិកែប្រែពិន្ទុឆ្នាំមុនរបស់សិស្សថ្នាក់ផ្សេងទេ។', 403);
          }
        }
        wroteCount += await upsertScopedRows(ctx, table, rawRows, yearId, nowIso);
        continue;
      }

      if (table === 'class_access_accounts') {
        for (const row of rawRows) {
          if (String(row.class_id || '') !== ctx.homeroomClassId) {
            return jsonError('អ្នកអាចកំណត់ប្រធាន/អនុប្រធានបានតែថ្នាក់ទទួលបន្ទុករបស់អ្នកប៉ុណ្ណោះ។', 403);
          }
        }

        // Preserve existing PIN when client sends blank pin_code (because GET masks PINs)
        const { data: existingAccs } = await ctx.supabase
          .from('class_access_accounts')
          .select('id, class_id, leader_position, pin_code')
          .eq('teacher_id', ownerId)
          .eq('class_id', ctx.homeroomClassId);

        const existingById = new Map(
          ((existingAccs || []) as Record<string, unknown>[]).map((r) => [String(r.id), r])
        );
        const existingBySlot = new Map(
          ((existingAccs || []) as Record<string, unknown>[]).map((r) => [
            `${String(r.class_id)}::${String(r.leader_position)}`,
            r,
          ])
        );

        const mergedRows: Record<string, unknown>[] = rawRows.map((row) => {
          const incomingPin = normalizePin(row.pin_code);
          if (incomingPin) return { ...row, pin_code: incomingPin };
          const prev =
            existingById.get(String(row.id || '')) ||
            existingBySlot.get(`${ctx.homeroomClassId}::${String(row.leader_position || '')}`);
          return {
            ...row,
            pin_code: prev ? String(prev.pin_code || '') : '',
          };
        });

        // Prevent 23505 conflict on unique(teacher_id, class_id, leader_position) strictly inside homeroomClassId
        if (Array.isArray(existingAccs) && existingAccs.length > 0) {
          const targetBySlot = new Map(
            mergedRows.map((r) => [`${ctx.homeroomClassId}::${String(r.leader_position || '')}`, String(r.id || '')])
          );
          const targetById = new Map(
            mergedRows.map((r) => [String(r.id || ''), `${ctx.homeroomClassId}::${String(r.leader_position || '')}`])
          );
          const conflictIds = (existingAccs as Record<string, unknown>[])
            .filter((r) => {
              const rid = String(r.id);
              const slot = `${String(r.class_id)}::${String(r.leader_position)}`;
              const expId = targetBySlot.get(slot);
              const expSlot = targetById.get(rid);
              return (expId && expId !== rid) || (expSlot && expSlot !== slot);
            })
            .map((r) => String(r.id));
          if (conflictIds.length > 0) {
            await ctx.supabase
              .from('class_access_accounts')
              .delete()
              .eq('teacher_id', ownerId)
              .eq('class_id', ctx.homeroomClassId)
              .in('id', conflictIds);
          }
        }

        wroteCount += await upsertScopedRows(ctx, table, mergedRows, yearId, nowIso);
        continue;
      }

      // students, behavior_logs, class_score_sheets, homeroom_narrative_reports
      for (const row of rawRows) {
        if (String(row.class_id || '') !== ctx.homeroomClassId) {
          return jsonError('អ្នកអាចកែប្រែបានតែទិន្នន័យថ្នាក់ទទួលបន្ទុករបស់អ្នកប៉ុណ្ណោះ។', 403);
        }
      }
      const prevStudentPhotos = new Map<string, string>();
      if (table === 'students') {
        const photoEditIds = rawRows
          .filter((r) => 'photo_url' in r && r.id)
          .map((r) => String(r.id));
        if (photoEditIds.length > 0) {
          const { data: existingPhotoRows } = await ctx.supabase
            .from('students')
            .select('id, photo_url')
            .eq('teacher_id', ownerId)
            .eq('class_id', ctx.homeroomClassId)
            .in('id', photoEditIds);
          for (const rec of (existingPhotoRows || []) as Record<string, unknown>[]) {
            const urlVal = String(rec.photo_url || '').trim();
            if (urlVal) prevStudentPhotos.set(String(rec.id), urlVal);
          }
        }
      }
      wroteCount += await upsertScopedRows(ctx, table, rawRows, yearId, nowIso);
      if (table === 'students' && prevStudentPhotos.size > 0) {
        for (const row of rawRows) {
          if (!('photo_url' in row)) continue;
          const sid = String(row.id || '');
          const oldUrl = prevStudentPhotos.get(sid) || '';
          const newUrl = String(row.photo_url || '').trim();
          if (oldUrl && oldUrl !== newUrl) {
            stalePhotoUrls.push(oldUrl);
          }
        }
      }
    }

    // 3. Process table deletes with strict server-side scoping
    for (const [table, rawIds] of Object.entries(deletes)) {
      const ids = Array.isArray(rawIds) ? rawIds.map(String).filter(Boolean) : [];
      if (ids.length === 0) continue;

      if (ctx.payload.role === 'class_leader') {
        if (isClassLeaderLocked) {
          return jsonError('បានបិទការលុប/កែប្រែព័ត៌មានផ្សេងៗសម្រាប់ប្រធានថ្នាក់នេះ។', 403);
        }
        if (!CLASS_LEADER_WRITE_TABLES.has(table)) {
          return jsonError(`ប្រធាន/អនុប្រធានថ្នាក់គ្មានសិទ្ធិលុបទិន្នន័យ ${table} ទេ។`, 403);
        }
        const onlyClassId = Array.from(ctx.allowedClassIds)[0];
        if (!onlyClassId) continue;
        await deleteScopedIdsInChunks(ctx.supabase, table, ownerId, ids, {
          col: 'class_id',
          values: [onlyClassId],
        });
        wroteCount += ids.length;
        continue;
      }

      if (TEACHER_SHARED_WRITE_TABLES.has(table)) {
        const allowedList = Array.from(ctx.allowedClassIds);
        if (allowedList.length === 0) continue;
        await deleteScopedIdsInChunks(ctx.supabase, table, ownerId, ids, {
          col: 'class_id',
          values: allowedList,
        });
        wroteCount += ids.length;
        continue;
      }

      if (!TEACHER_HOMEROOM_WRITE_TABLES.has(table) || table === 'classrooms') {
        return jsonError(`គណនីគ្រូគ្មានសិទ្ធិលុបទិន្នន័យ ${table} ទេ។`, 403);
      }
      if (!ctx.homeroomClassId) {
        return jsonError('អ្នកមិនទាន់មានថ្នាក់ទទួលបន្ទុកទេ។', 403);
      }

      if (table === 'student_prior_transcripts') {
        const studentIdSet = await ensureHomeroomStudentIds();
        const studentIds = Array.from(studentIdSet);
        if (studentIds.length === 0) continue;
        await deleteScopedIdsInChunks(ctx.supabase, table, ownerId, ids, {
          col: 'student_id',
          values: studentIds,
        });
        wroteCount += ids.length;
        continue;
      }

      let deletedStudentPhotoUrls: string[] = [];
      if (table === 'students') {
        for (let i = 0; i < ids.length; i += DELETE_CHUNK_SIZE) {
          const chunk = ids.slice(i, i + DELETE_CHUNK_SIZE);
          const { data: delPhotoRows } = await ctx.supabase
            .from('students')
            .select('photo_url')
            .eq('teacher_id', ownerId)
            .eq('class_id', ctx.homeroomClassId)
            .in('id', chunk);
          deletedStudentPhotoUrls.push(
            ...((delPhotoRows || []) as Record<string, unknown>[])
              .map((r) => String(r.photo_url || '').trim())
              .filter(Boolean)
          );
        }
      }
      await deleteScopedIdsInChunks(ctx.supabase, table, ownerId, ids, {
        col: 'class_id',
        values: [ctx.homeroomClassId],
      });
      wroteCount += ids.length;
      if (deletedStudentPhotoUrls.length > 0) {
        stalePhotoUrls.push(...deletedStudentPhotoUrls);
      }
    }

    const wroteAnything = wroteCount > 0;
    if (wroteAnything) {
      await ctx.supabase
        .from('teacher_profiles')
        .update({ updated_at: nowIso })
        .eq('teacher_id', ownerId);
      await flushStalePhotos();
    }

    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (refreshedCookie) {
      headers['Set-Cookie'] = refreshedCookie;
    }

    return Response.json(
      {
        ok: true,
        wroteAnything,
        cloudUpdatedAt: wroteAnything ? nowIso : undefined,
        activeAcademicYearId: yearId,
      },
      { status: 200, headers }
    );
  } catch (err) {
    return jsonError(
      err instanceof Error ? err.message : 'Server error while saving staff data',
      500,
      { 'Cache-Control': 'no-store' }
    );
  }
}
