import {
  assertSameOrigin,
  buildStaffSessionCookie,
  checkLoginRateLimit,
  clearLoginFailures,
  getClientIp,
  getSupabaseAdmin,
  isStaffApiConfigured,
  jsonError,
  matchesIdentifier,
  normalizeAcademicYearId,
  normalizeIdentifier,
  normalizePin,
  recordLoginFailure,
  resolveTeacherClassAssignments,
  sha256Hex,
  signStaffToken,
  StaffPublicSession,
  StaffRole,
  timingSafeStringEqual,
} from '../_lib/staffServer.js';

interface LoginBody {
  username?: string;
  pin?: string;
  role?: StaffRole;
  classId?: string;
  ownerTeacherId?: string;
}

function isMissingLoginPinErr(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return err.code === '42703' || msg.includes('login_pin');
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!assertSameOrigin(request)) {
      return jsonError('Invalid request origin', 403);
    }
    if (!isStaffApiConfigured()) {
      return jsonError(
        'មិនទាន់បានកំណត់ SUPABASE_SERVICE_ROLE_KEY នៅលើ Server (Vercel Environment Variables) ទេ។ សូមឱ្យ Admin កំណត់ជាមុនសិន។',
        503
      );
    }

    let body: LoginBody;
    try {
      body = (await request.json()) as LoginBody;
    } catch {
      return jsonError('ទម្រង់ទិន្នន័យមិនត្រឹមត្រូវ។', 400);
    }

    const rawUser = String(body.username || '').trim();
    const rawPin = String(body.pin || '').trim();
    const rawClassId = String(body.classId || '').trim();
    const rawOwnerId = String(body.ownerTeacherId || '').trim();
    const roleHint: StaffRole | undefined =
      body.role === 'teacher' ||
      body.role === 'class_leader' ||
      body.role === 'student' ||
      body.role === 'guest'
        ? body.role
        : undefined;

    const supabase = getSupabaseAdmin()!;

    // ==================== GUEST (Class selection only, no PIN) ====================
    if (roleHint === 'guest') {
      if (!rawClassId) {
        return jsonError('សូមជ្រើសរើសថ្នាក់រៀនជាមុនសិន។', 400);
      }
      let clsQuery = supabase
        .from('classrooms')
        .select('teacher_id, id, name')
        .eq('id', rawClassId);
      if (rawOwnerId) clsQuery = clsQuery.eq('teacher_id', rawOwnerId);
      const { data: clsRows, error: clsErr } = await clsQuery;
      if (clsErr || !clsRows || clsRows.length === 0) {
        return jsonError('រកមិនឃើញថ្នាក់រៀនដែលបានជ្រើសទេ។', 404);
      }
      if (clsRows.length > 1) {
        return jsonError('មានថ្នាក់រៀនស្ទួនគ្នា។ សូមជ្រើសរើសថ្នាក់ម្ដងទៀត។', 409);
      }
      const cls = clsRows[0] as Record<string, unknown>;
      const ownerId = String(cls.teacher_id);
      const classId = String(cls.id);
      const className = String(cls.name || '');

      const { data: prof } = await supabase
        .from('teacher_profiles')
        .select('school_name')
        .eq('teacher_id', ownerId)
        .maybeSingle();

      const session: StaffPublicSession = {
        role: 'guest',
        ownerTeacherId: ownerId,
        accountId: `guest_${classId}`,
        classId,
        displayName: `ភ្ញៀវ • ${className}`,
        teachingClassIds: [],
        assignedClassIds: [classId],
        schoolName: String((prof as Record<string, unknown> | null)?.school_name || ''),
      };

      const token = signStaffToken({
        role: 'guest',
        ownerTeacherId: ownerId,
        accountId: session.accountId,
        classId,
        displayName: session.displayName,
        pinHash: sha256Hex('guest'),
      });

      return Response.json(
        { ok: true, session },
        {
          status: 200,
          headers: {
            'Set-Cookie': buildStaffSessionCookie(request, token),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // Class selection is mandatory for class_leader & student
    if ((roleHint === 'class_leader' || roleHint === 'student') && !rawClassId) {
      return jsonError('សូមជ្រើសរើសថ្នាក់រៀនជាមុនសិន។', 400);
    }

    const inputNorm = normalizeIdentifier(rawUser);
    const inputCompact = inputNorm.replace(/[\s\-_]/g, '');
    const pinNorm = normalizePin(rawPin);

    if (!pinNorm || (roleHint !== 'class_leader' && !inputNorm)) {
      return jsonError(
        roleHint === 'student'
          ? 'សូមបញ្ចូលអត្តលេខ/ឈ្មោះសិស្ស និងលេខកូដកាតសិស្ស (PIN)។'
          : roleHint === 'class_leader'
          ? 'សូមបញ្ចូលឈ្មោះ/កូដ និងលេខកូដ PIN។'
          : 'សូមបញ្ចូលឈ្មោះអ្នកប្រើប្រាស់ ឬ កូដ និងលេខកូដ PIN។',
        400
      );
    }

    const rateKey = `${getClientIp(request)}::${roleHint || 'any'}::${rawClassId || 'all'}::${inputCompact.slice(0, 24)}`;
    if (!checkLoginRateLimit(rateKey)) {
      return jsonError('សាកល្បងច្រើនដងពេក។ សូមរង់ចាំ ១០ នាទីសិន រួចសាកល្បងម្ដងទៀត។', 429);
    }

    // ==================== STUDENT (Class + Code/Name + Card PIN) ====================
    if (roleHint === 'student') {
      let stuQuery = supabase
        .from('students')
        .select('teacher_id, id, class_id, student_code, bemis_code, full_name_kh, full_name_en, status, login_pin')
        .eq('class_id', rawClassId);
      if (rawOwnerId) stuQuery = stuQuery.eq('teacher_id', rawOwnerId);

      const { data: stuRows, error: stuErr } = await stuQuery;
      if (stuErr) {
        if (isMissingLoginPinErr(stuErr)) {
          return jsonError(
            'Database មិនទាន់មាន column `login_pin` ក្នុងតារាង students ទេ។ សូមឱ្យ Admin ដំណើរការ SQL Migration ជាមុនសិន។',
            503
          );
        }
        return jsonError('មិនអាចផ្ទៀងផ្ទាត់គណនីសិស្សបានទេ។', 500);
      }

      const idMatched: Record<string, unknown>[] = [];
      for (const row of (stuRows || []) as Record<string, unknown>[]) {
        if (String(row.status || 'កំពុងសិក្សា') !== 'កំពុងសិក្សា') continue;
        const okId =
          matchesIdentifier(inputNorm, inputCompact, row.student_code) ||
          matchesIdentifier(inputNorm, inputCompact, row.bemis_code) ||
          matchesIdentifier(inputNorm, inputCompact, row.full_name_kh) ||
          matchesIdentifier(inputNorm, inputCompact, row.full_name_en);
        if (okId) idMatched.push(row);
      }

      if (idMatched.length > 0 && idMatched.every((r) => !normalizePin(r.login_pin))) {
        return jsonError(
          'សិស្សនេះមិនទាន់មានលេខកូដកាតចូលប្រព័ន្ធទេ។ សូមទាក់ទងគ្រូបន្ទុកថ្នាក់ ឬ Admin។',
          401
        );
      }

      const pinMatched = idMatched.filter((r) => {
        const storedPin = normalizePin(r.login_pin);
        return Boolean(storedPin) && timingSafeStringEqual(storedPin, pinNorm);
      });

      if (pinMatched.length === 0) {
        recordLoginFailure(rateKey);
        return jsonError('អត្តលេខ/ឈ្មោះសិស្ស ឬលេខកូដ PIN មិនត្រឹមត្រូវទេ។', 401);
      }
      if (pinMatched.length > 1) {
        return jsonError('មានឈ្មោះសិស្សស្ទួនគ្នា។ សូមបញ្ចូលអត្តលេខសិស្សពេញ។', 409);
      }

      clearLoginFailures(rateKey);
      const stu = pinMatched[0];
      const ownerId = String(stu.teacher_id);
      const classId = String(stu.class_id);
      const displayName = String(stu.full_name_kh || stu.full_name_en || stu.student_code);
      const storedPin = normalizePin(stu.login_pin);

      const { data: prof } = await supabase
        .from('teacher_profiles')
        .select('school_name')
        .eq('teacher_id', ownerId)
        .maybeSingle();

      const session: StaffPublicSession = {
        role: 'student',
        ownerTeacherId: ownerId,
        accountId: String(stu.id),
        classId,
        displayName,
        teachingClassIds: [],
        assignedClassIds: [classId],
        schoolName: String((prof as Record<string, unknown> | null)?.school_name || ''),
      };

      const token = signStaffToken({
        role: 'student',
        ownerTeacherId: ownerId,
        accountId: session.accountId,
        classId,
        displayName,
        pinHash: sha256Hex(storedPin),
      });

      return Response.json(
        { ok: true, session },
        {
          status: 200,
          headers: {
            'Set-Cookie': buildStaffSessionCookie(request, token),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // ==================== TEACHER / CLASS LEADER ====================
    const tryTeacher = roleHint !== 'class_leader';
    const tryLeader = roleHint !== 'teacher';

    const matches: Array<{
      role: 'teacher' | 'class_leader';
      ownerTeacherId: string;
      accountId: string;
      classId?: string;
      displayName: string;
      leaderPosition?: string;
      pinNorm: string;
    }> = [];

    if (tryTeacher) {
      const { data: teacherRows, error } = await supabase
        .from('school_teacher_accounts')
        .select(
          'teacher_id, id, full_name, phone, email, access_code, schedule_code, pin_code, active, has_app_account'
        )
        .neq('active', false);

      if (error) {
        return jsonError('មិនអាចផ្ទៀងផ្ទាត់គណនីគ្រូបង្រៀនបានទេ។', 500);
      }

      for (const row of (teacherRows || []) as Record<string, unknown>[]) {
        if (row.has_app_account === false) continue;
        const storedPin = normalizePin(row.pin_code);
        if (!storedPin || !timingSafeStringEqual(storedPin, pinNorm)) continue;

        const matchedId =
          matchesIdentifier(inputNorm, inputCompact, row.access_code) ||
          matchesIdentifier(inputNorm, inputCompact, row.schedule_code) ||
          matchesIdentifier(inputNorm, inputCompact, row.email) ||
          matchesIdentifier(inputNorm, inputCompact, row.phone) ||
          matchesIdentifier(inputNorm, inputCompact, row.full_name);

        if (matchedId) {
          matches.push({
            role: 'teacher',
            ownerTeacherId: String(row.teacher_id),
            accountId: String(row.id),
            displayName: String(row.full_name || ''),
            pinNorm: storedPin,
          });
        }
      }
    }

    if (tryLeader) {
      let leaderQuery = supabase
        .from('class_access_accounts')
        .select(
          'teacher_id, id, class_id, leader_position, display_name, phone, student_id, access_code, pin_code, active'
        )
        .eq('active', true);

      if (rawClassId) leaderQuery = leaderQuery.eq('class_id', rawClassId);
      if (rawOwnerId) leaderQuery = leaderQuery.eq('teacher_id', rawOwnerId);

      const { data: leaderRows, error } = await leaderQuery;

      if (error) {
        return jsonError('មិនអាចផ្ទៀងផ្ទាត់គណនីប្រធាន/អនុប្រធានថ្នាក់បានទេ។', 500);
      }

      const pinMatchedLeaders = ((leaderRows || []) as Record<string, unknown>[]).filter((row) => {
        const storedPin = normalizePin(row.pin_code);
        return Boolean(storedPin) && timingSafeStringEqual(storedPin, pinNorm);
      });

      if (pinMatchedLeaders.length > 0) {
        const ownerIds = Array.from(new Set(pinMatchedLeaders.map((r) => String(r.teacher_id))));
        const classIds = Array.from(new Set(pinMatchedLeaders.map((r) => String(r.class_id))));
        const studentIds = Array.from(
          new Set(pinMatchedLeaders.map((r) => String(r.student_id || '')).filter(Boolean))
        );

        const [clsRes, stuRes] = await Promise.all([
          supabase
            .from('classrooms')
            .select('teacher_id, id, name, class_code')
            .in('teacher_id', ownerIds)
            .in('id', classIds),
          studentIds.length > 0
            ? supabase
                .from('students')
                .select('teacher_id, id, full_name_kh, full_name_en, student_code')
                .in('teacher_id', ownerIds)
                .in('id', studentIds)
            : Promise.resolve({ data: [] as Record<string, unknown>[] }),
        ]);

        const classMap = new Map(
          ((clsRes.data || []) as Record<string, unknown>[]).map((c) => [
            `${String(c.teacher_id)}::${String(c.id)}`,
            c,
          ])
        );
        const studentMap = new Map(
          ((stuRes.data || []) as Record<string, unknown>[]).map((s) => [
            `${String(s.teacher_id)}::${String(s.id)}`,
            s,
          ])
        );

        for (const row of pinMatchedLeaders) {
          const ownerId = String(row.teacher_id);
          const cid = String(row.class_id);
          const cls = classMap.get(`${ownerId}::${cid}`);
          const stu = row.student_id ? studentMap.get(`${ownerId}::${String(row.student_id)}`) : undefined;
          const baseDisplay = String(row.display_name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

          const matchedId =
            !inputNorm || // When class is explicitly chosen and only 1 leader matches this PIN
            matchesIdentifier(inputNorm, inputCompact, row.access_code) ||
            matchesIdentifier(inputNorm, inputCompact, cls?.class_code) ||
            matchesIdentifier(inputNorm, inputCompact, cls?.name) ||
            matchesIdentifier(inputNorm, inputCompact, row.display_name) ||
            matchesIdentifier(inputNorm, inputCompact, baseDisplay) ||
            matchesIdentifier(inputNorm, inputCompact, row.phone) ||
            matchesIdentifier(inputNorm, inputCompact, stu?.full_name_kh) ||
            matchesIdentifier(inputNorm, inputCompact, stu?.full_name_en) ||
            matchesIdentifier(inputNorm, inputCompact, stu?.student_code);

          if (matchedId) {
            matches.push({
              role: 'class_leader',
              ownerTeacherId: ownerId,
              accountId: String(row.id),
              classId: cid,
              displayName: String(row.display_name || ''),
              leaderPosition: String(row.leader_position || 'ប្រធានថ្នាក់'),
              pinNorm: normalizePin(row.pin_code),
            });
          }
        }
      }
    }

    if (matches.length === 0) {
      recordLoginFailure(rateKey);
      return jsonError(
        roleHint === 'class_leader'
          ? 'ឈ្មោះ/កូដ ឬ PIN ប្រធាន/អនុប្រធានថ្នាក់មិនត្រឹមត្រូវទេ។'
          : 'ឈ្មោះអ្នកប្រើ/កូដ ឬ PIN មិនត្រឹមត្រូវទេ។ សូមសួរ Admin សាលា។',
        401
      );
    }

    if (matches.length > 1) {
      return jsonError(
        'មានគណនីច្រើនជាង ១ ត្រូវគ្នា។ សូមបញ្ចូលកូដពេញ (ឧ. TCH-XXX ឬ CLS-XXX) ឬអត្តលេខសិស្ស។',
        409
      );
    }

    clearLoginFailures(rateKey);
    const picked = matches[0];

    const [profRes, classesRes] = await Promise.all([
      supabase
        .from('teacher_profiles')
        .select('school_name, active_academic_year_id, academic_year')
        .eq('teacher_id', picked.ownerTeacherId)
        .maybeSingle(),
      supabase
        .from('classrooms')
        .select('id, academic_year_id')
        .eq('teacher_id', picked.ownerTeacherId),
    ]);

    const prof = profRes.data as Record<string, unknown> | null;
    const activeYearId = normalizeAcademicYearId(
      String(prof?.active_academic_year_id || prof?.academic_year || '2026-2027')
    );
    const validClassIds = new Set(
      ((classesRes.data || []) as Record<string, unknown>[])
        .filter((c) => !c.academic_year_id || normalizeAcademicYearId(c.academic_year_id) === activeYearId)
        .map((c) => String(c.id))
    );

    let session: StaffPublicSession;
    if (picked.role === 'teacher') {
      const { data: fullTch } = await supabase
        .from('school_teacher_accounts')
        .select('homeroom_class_id, teaching_class_ids, assigned_class_ids, year_class_assignments')
        .eq('teacher_id', picked.ownerTeacherId)
        .eq('id', picked.accountId)
        .maybeSingle();
      const assigned = resolveTeacherClassAssignments(
        (fullTch || {}) as Record<string, unknown>,
        activeYearId,
        validClassIds
      );
      session = {
        role: 'teacher',
        ownerTeacherId: picked.ownerTeacherId,
        accountId: picked.accountId,
        displayName: picked.displayName,
        homeroomClassId: assigned.homeroomClassId || undefined,
        teachingClassIds: assigned.teachingClassIds,
        assignedClassIds: assigned.assignedClassIds,
        schoolName: String(prof?.school_name || ''),
      };
    } else {
      const classId = picked.classId || '';
      session = {
        role: 'class_leader',
        ownerTeacherId: picked.ownerTeacherId,
        accountId: picked.accountId,
        classId,
        displayName: picked.displayName,
        leaderPosition: picked.leaderPosition,
        teachingClassIds: [],
        assignedClassIds: classId ? [classId] : [],
        schoolName: String(prof?.school_name || ''),
      };
    }

    const token = signStaffToken({
      role: picked.role,
      ownerTeacherId: picked.ownerTeacherId,
      accountId: picked.accountId,
      classId: picked.classId,
      displayName: picked.displayName,
      leaderPosition: picked.leaderPosition,
      pinHash: sha256Hex(picked.pinNorm),
    });

    return Response.json(
      { ok: true, session },
      {
        status: 200,
        headers: {
          'Set-Cookie': buildStaffSessionCookie(request, token),
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    console.error('/api/staff/login error:', err);
    return jsonError(
      err instanceof Error ? err.message : 'Internal server error',
      500,
      { 'Cache-Control': 'no-store' }
    );
  }
}
