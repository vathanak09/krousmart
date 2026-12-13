import { supabase } from '../lib/supabase';
import { normalizeAcademicYearId, toKhmerYearDigits } from './academicYear';
import { normalizeAppTypography } from './khmerFonts';
import {
  normalizeStudentGender,
  normalizeStudentStatus,
  normalizeTeacherAccount,
} from './seedData';
import {
  AcademicYearPack,
  AppDatabase,
  Assignment,
  AssignmentCategory,
  AssignmentSubmission,
  AttendanceApprovalStatus,
  AttendanceMode,
  AttendanceRecord,
  BehaviorLog,
  ClassAccessAccount,
  ClassDailyLog,
  Classroom,
  ClassScoreSheet,
  ConductGrade,
  GradingScaleType,
  HighSchoolTrack,
  HomeroomNarrativeReport,
  LeaderPosition,
  PriorYearTranscript,
  Student,
  StudentEnrollmentType,
  StudentGender,
  StudentRole,
  StudentSocialStatus,
  StudentStatus,
  SubmissionStatus,
  TeacherAccount,
  TeachingLog,
  UserRole,
} from '../types';

export type CloudRealtimeStatus = 'disconnected' | 'connecting' | 'live' | 'error';

export const REALTIME_CLOUD_TABLES = [
  'teacher_profiles',
  'school_academic_years',
  'classrooms',
  'students',
  'teaching_logs',
  'attendance_records',
  'assignments',
  'assignment_submissions',
  'class_score_sheets',
  'school_teacher_accounts',
  'class_access_accounts',
  'behavior_logs',
  'class_daily_logs',
  'student_prior_transcripts',
  'homeroom_narrative_reports',
] as const;

const YEAR_SCOPED_TABLES = new Set([
  'classrooms',
  'students',
  'teaching_logs',
  'attendance_records',
  'assignments',
  'assignment_submissions',
  'class_score_sheets',
  'class_access_accounts',
  'behavior_logs',
  'class_daily_logs',
  'student_prior_transcripts',
  'homeroom_narrative_reports',
]);

const lastCloudIdsByUser = new Map<string, Record<string, Set<string>>>();

function getSnapshotKey(userId: string, yearId: string): string {
  return `${userId}::${normalizeAcademicYearId(yearId)}`;
}

function isMissingYearColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error && (error.code === '42703' || error.message?.includes('academic_year_id')));
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(
    error &&
      (error.code === '42P01' ||
        error.code === 'PGRST205' ||
        error.message?.includes('school_academic_years'))
  );
}

async function fetchYearRows(
  table: string,
  userId: string,
  yearId: string,
  orderCol?: string,
  ascending = true
): Promise<{ data: Record<string, unknown>[]; error: { message: string; code?: string } | null }> {
  if (!supabase) return { data: [], error: null };
  const pageSize = 1000;
  let useYearFilter = true;

  const fetchAllPages = async (filterByYear: boolean) => {
    const allRows: Record<string, unknown>[] = [];
    for (let page = 0; page < 50; page++) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      let q = supabase!.from(table).select('*').eq('teacher_id', userId);
      if (filterByYear) q = q.eq('academic_year_id', yearId);
      if (orderCol) q = q.order(orderCol, { ascending });
      // Ensure deterministic pagination when ordering column has ties
      if (orderCol !== 'id') q = q.order('id', { ascending: true });
      const res = await q.range(from, to);
      if (res.error) {
        return { data: allRows, error: res.error };
      }
      const batch = (res.data || []) as Record<string, unknown>[];
      allRows.push(...batch);
      if (batch.length < pageSize) break;
    }
    return { data: allRows, error: null };
  };

  const res = await fetchAllPages(useYearFilter);
  if (!res.error || !isMissingYearColumnError(res.error)) {
    return res;
  }
  useYearFilter = false;
  return await fetchAllPages(useYearFilter);
}

async function upsertYearRows(
  table: string,
  rows: Record<string, unknown>[],
  yearId: string
) {
  if (!supabase || rows.length === 0) return null;
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const payloadWithYear = chunk.map((r) => ({ ...r, academic_year_id: yearId }));
    const { error } = await supabase
      .from(table)
      .upsert(payloadWithYear, { onConflict: 'teacher_id,id' });
    if (!error) continue;
    if (isMissingYearColumnError(error)) {
      const fallback = await supabase.from(table).upsert(chunk, { onConflict: 'teacher_id,id' });
      if (fallback.error) return fallback.error;
      continue;
    }
    return error;
  }
  return null;
}

function snapshotDatabaseCloudIds(db: Pick<
  AppDatabase,
  | 'academicYears'
  | 'classes'
  | 'students'
  | 'teachingLogs'
  | 'attendanceRecords'
  | 'assignments'
  | 'submissions'
  | 'scoreSheets'
  | 'teachers'
  | 'accessAccounts'
  | 'behaviorLogs'
  | 'classDailyLogs'
  | 'priorTranscripts'
  | 'homeroomReports'
>): Record<string, Set<string>> {
  return {
    school_academic_years: new Set(db.academicYears.map((x) => x.id)),
    classrooms: new Set(db.classes.map((x) => x.id)),
    students: new Set(db.students.map((x) => x.id)),
    teaching_logs: new Set(db.teachingLogs.map((x) => x.id)),
    attendance_records: new Set(db.attendanceRecords.map((x) => x.id)),
    assignments: new Set(db.assignments.map((x) => x.id)),
    assignment_submissions: new Set(db.submissions.map((x) => x.id)),
    class_score_sheets: new Set(db.scoreSheets.map((x) => x.id)),
    school_teacher_accounts: new Set(db.teachers.map((x) => x.id)),
    class_access_accounts: new Set(db.accessAccounts.map((x) => x.id)),
    behavior_logs: new Set(db.behaviorLogs.map((x) => x.id)),
    class_daily_logs: new Set(db.classDailyLogs.map((x) => x.id)),
    student_prior_transcripts: new Set(db.priorTranscripts.map((x) => x.id)),
    homeroom_narrative_reports: new Set(db.homeroomReports.map((x) => x.id)),
  };
}

function assertNoSupabaseError(
  error: { message: string; code?: string } | null | undefined,
  table: string
): void {
  if (error) {
    throw new Error(`${table}: ${error.message}${error.code ? ` (${error.code})` : ''}`);
  }
}

/**
 * Deletes only rows that were previously fetched/synced for this user and explicitly removed locally.
 */
async function deleteRemovedCloudRows(
  userId: string,
  yearId: string,
  currentSnapshots: Record<string, Set<string>>
): Promise<void> {
  if (!supabase) return;
  const prevSnapshots = lastCloudIdsByUser.get(getSnapshotKey(userId, yearId));
  if (!prevSnapshots) return;

  const deleteTasks = Object.entries(prevSnapshots).map(async ([table, prevIds]) => {
    const nextIds = currentSnapshots[table] || new Set<string>();
    const removed = Array.from(prevIds).filter((id) => !nextIds.has(id));
    if (removed.length === 0) return;

    if (YEAR_SCOPED_TABLES.has(table)) {
      const { error } = await supabase!
        .from(table)
        .delete()
        .eq('teacher_id', userId)
        .eq('academic_year_id', yearId)
        .in('id', removed);
      if (isMissingYearColumnError(error)) {
        const fb = await supabase!.from(table).delete().eq('teacher_id', userId).in('id', removed);
        assertNoSupabaseError(fb.error, `${table} delete`);
        return;
      }
      assertNoSupabaseError(error, `${table} delete`);
      return;
    }

    const { error } = await supabase!.from(table).delete().eq('teacher_id', userId).in('id', removed);
    if (table === 'school_academic_years' && isMissingTableError(error)) return;
    assertNoSupabaseError(error, `${table} delete`);
  });

  const results = await Promise.allSettled(deleteTasks);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) {
    throw failed.reason instanceof Error ? failed.reason : new Error(String(failed.reason));
  }
}

/**
 * Subscribes to real-time Postgres changes across all Krou.Smart tables scoped to `userId`.
 */
export function subscribeToCloudRealtime(
  userId: string,
  onRemoteChange: (table: string, eventType: string) => void,
  onStatusChange?: (status: CloudRealtimeStatus) => void
): () => void {
  if (!supabase) {
    onStatusChange?.('disconnected');
    return () => {};
  }

  onStatusChange?.('connecting');
  let channel = supabase.channel(`krou-smart-rt-${userId}-${Date.now()}`);

  for (const table of REALTIME_CLOUD_TABLES) {
    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        filter: `teacher_id=eq.${userId}`,
      },
      (payload) => {
        onRemoteChange(table, String(payload.eventType || 'UPDATE'));
      }
    );
  }

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      onStatusChange?.('live');
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      onStatusChange?.('error');
    } else if (status === 'CLOSED') {
      onStatusChange?.('disconnected');
    }
  });

  return () => {
    if (supabase) {
      void supabase.removeChannel(channel);
    }
    onStatusChange?.('disconnected');
  };
}

export async function switchActiveCloudAcademicYear(
  userId: string,
  yearId: string,
  yearLabel?: string
): Promise<void> {
  if (!supabase) return;
  const cleanId = normalizeAcademicYearId(yearId);
  const { error } = await supabase
    .from('teacher_profiles')
    .update({
      active_academic_year_id: cleanId,
      ...(yearLabel ? { academic_year: yearLabel } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('teacher_id', userId);
  if (error && !isMissingYearColumnError(error) && error.code !== '42703') {
    assertNoSupabaseError(error, 'teacher_profiles active year update');
  }
}

export async function fetchCloudDatabase(
  userId: string,
  requestedYearId?: string
): Promise<AppDatabase | null> {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('សម័យចូលគណនី Supabase Auth មិនត្រឹមត្រូវ ឬផុតកំណត់។ សូមចេញហើយចូលគណនីម្ដងទៀត។');
  }

  const [profileRes, yearsRes, teachersRes] = await Promise.all([
    supabase.from('teacher_profiles').select('*').eq('teacher_id', userId).maybeSingle(),
    supabase.from('school_academic_years').select('*').eq('teacher_id', userId).order('created_at'),
    supabase.from('school_teacher_accounts').select('*').eq('teacher_id', userId),
  ]);

  if (profileRes.error && profileRes.error.code !== 'PGRST116') {
    assertNoSupabaseError(profileRes.error, 'teacher_profiles');
  }

  const prof = profileRes.data;
  const rawYearRows = !yearsRes.error && Array.isArray(yearsRes.data) ? yearsRes.data : [];
  const academicYears: AcademicYearPack[] = rawYearRows.map((y) => ({
    id: normalizeAcademicYearId(String(y.id || '2026-2027')),
    label: String(y.label || toKhmerYearDigits(String(y.id || '2026-2027'))),
    locked: Boolean(y.locked),
    activeClassId: String(y.active_class_id || ''),
    createdAt: String(y.created_at || ''),
  }));

  const resolvedActiveYearId = normalizeAcademicYearId(
    requestedYearId ||
      String(prof?.active_academic_year_id || '') ||
      academicYears[0]?.id ||
      String(prof?.academic_year || '2026-2027')
  );

  if (!academicYears.some((y) => y.id === resolvedActiveYearId)) {
    academicYears.push({
      id: resolvedActiveYearId,
      label: String(prof?.academic_year || toKhmerYearDigits(resolvedActiveYearId)),
      locked: false,
      activeClassId: String(prof?.active_class_id || ''),
      createdAt: new Date().toISOString(),
    });
  }

  const [
    classesRes,
    studentsRes,
    logsRes,
    attRes,
    asgRes,
    subRes,
    sheetsRes,
  ] = await Promise.all([
    fetchYearRows('classrooms', userId, resolvedActiveYearId, 'created_at', true),
    fetchYearRows('students', userId, resolvedActiveYearId, 'created_at', true),
    fetchYearRows('teaching_logs', userId, resolvedActiveYearId, 'taught_date', false),
    fetchYearRows('attendance_records', userId, resolvedActiveYearId, 'att_date', false),
    fetchYearRows('assignments', userId, resolvedActiveYearId, 'due_date', false),
    fetchYearRows('assignment_submissions', userId, resolvedActiveYearId),
    fetchYearRows('class_score_sheets', userId, resolvedActiveYearId),
  ]);

  const [accRes, behRes, dailyRes, priorRes, hrRes] = await Promise.all([
    fetchYearRows('class_access_accounts', userId, resolvedActiveYearId),
    fetchYearRows('behavior_logs', userId, resolvedActiveYearId, 'log_date', false),
    fetchYearRows('class_daily_logs', userId, resolvedActiveYearId, 'log_date', false),
    fetchYearRows('student_prior_transcripts', userId, resolvedActiveYearId),
    fetchYearRows('homeroom_narrative_reports', userId, resolvedActiveYearId),
  ]);

  assertNoSupabaseError(classesRes.error, 'classrooms');
  const classRows = classesRes.data ?? [];
  const hasAnyCloudData =
    Boolean(prof) ||
    classRows.length > 0 ||
    rawYearRows.length > 0 ||
    Boolean(!teachersRes.error && teachersRes.data && teachersRes.data.length > 0);
  if (!hasAnyCloudData) {
    return null;
  }

  const classes: Classroom[] = classRows.map((row, idx) => ({
    id: String(row.id),
    name: String(row.name || ''),
    gradeLevel: String(row.grade_level || ''),
    track: (row.track || 'science') as HighSchoolTrack,
    englishDeduction:
      typeof row.english_deduction === 'number'
        ? row.english_deduction
        : String(row.grade_level || '').includes('៩') || String(row.grade_level || '').includes('១២')
        ? 25
        : 0,
    classCode: String(row.class_code || `CLS-${idx + 1}`),
    academicYear: String(row.academic_year || ''),
    roomNumber: String(row.room_number || ''),
    homeroomTeacher: String(row.homeroom_teacher || ''),
    homeroomTeacherId: row.homeroom_teacher_id ? String(row.homeroom_teacher_id) : undefined,
    createdByTeacherId: row.created_by_teacher_id ? String(row.created_by_teacher_id) : undefined,
    gradingScale: (row.grading_scale || 'scale_50') as GradingScaleType,
    attendanceMode: (row.attendance_mode || 'both') as AttendanceMode,
    subjects: Array.isArray(row.subjects) ? row.subjects : [],
    lockedPeriodIds: Array.isArray(row.locked_period_ids) ? row.locked_period_ids : [],
    timetable: Array.isArray(row.timetable) ? row.timetable : [],
    seatingCols: Number(row.seating_cols || 5),
    seatingRows: Number(row.seating_rows || 10),
    seatingMap: (row.seating_map && typeof row.seating_map === 'object' ? row.seating_map : {}) as Record<string, string>,
    scheduleSummary: String(row.schedule_summary || ''),
    notes: String(row.notes || ''),
  }));

  const validClassIdSet = new Set(classes.map((c) => c.id));
  const teachers: TeacherAccount[] = (!teachersRes.error && teachersRes.data ? teachersRes.data : []).map((row) => {
    const accessCode = String(row.access_code || '');
    const pin = String(row.pin_code || '');
    const hasAppAccount =
      typeof row.has_app_account === 'boolean'
        ? row.has_app_account
        : Boolean(accessCode.trim() && pin.trim());
    const rawTeacher: TeacherAccount = {
      id: String(row.id),
      fullName: String(row.full_name || ''),
      phone: String(row.phone || ''),
      email: String(row.email || ''),
      photoUrl: String(row.photo_url || ''),
      hasAppAccount,
      accessCode,
      pin,
      homeroomClassId: typeof row.homeroom_class_id === 'string' ? row.homeroom_class_id : undefined,
      teachingClassIds: Array.isArray(row.teaching_class_ids) ? row.teaching_class_ids : undefined,
      teachingSubjects: String(row.teaching_subjects || ''),
      scheduleCode: String(row.schedule_code || ''),
      extraHours: typeof row.extra_hours === 'number' ? row.extra_hours : 0,
      assignedClassIds: Array.isArray(row.assigned_class_ids) ? row.assigned_class_ids : [],
      yearClassAssignments:
        row.year_class_assignments && typeof row.year_class_assignments === 'object'
          ? (row.year_class_assignments as TeacherAccount['yearClassAssignments'])
          : undefined,
      active: row.active !== false,
      createdAt: String(row.created_at || ''),
    };
    return normalizeTeacherAccount(rawTeacher, validClassIdSet, resolvedActiveYearId);
  });

  const students: Student[] = (studentsRes.data || []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    studentCode: String(row.student_code || ''),
    bemisCode: String(row.bemis_code || ''),
    fullNameKh: String(row.full_name_kh || ''),
    fullNameEn: String(row.full_name_en || ''),
    gender: (row.gender === 'ប្រុស' ? 'ប្រុស' : 'ស្រី') as StudentGender,
    dob: String(row.dob || ''),
    pob: String(row.pob || ''),
    pobProvince: String(row.pob_province || ''),
    pobVillage: String(row.pob_village || ''),
    pobCommune: String(row.pob_commune || ''),
    pobDistrict: String(row.pob_district || ''),
    address: String(row.address || ''),
    addrProvince: String(row.addr_province || ''),
    addrVillage: String(row.addr_village || ''),
    addrCommune: String(row.addr_commune || ''),
    addrDistrict: String(row.addr_district || ''),
    studentPhone: String(row.student_phone || ''),
    nationality: String(row.nationality || 'ខ្មែរ'),
    ethnicity: String(row.ethnicity || 'ខ្មែរ'),
    photoUrl: String(row.photo_url || ''),
    role: (row.role || 'សិស្សធម្មតា') as StudentRole,
    fatherName: String(row.father_name || ''),
    fatherJob: String(row.father_job || ''),
    fatherPhone: String(row.father_phone || ''),
    motherName: String(row.mother_name || ''),
    motherJob: String(row.mother_job || ''),
    motherPhone: String(row.mother_phone || ''),
    hasGuardian: Boolean(row.has_guardian || row.guardian_name),
    guardianName: String(row.guardian_name || ''),
    guardianGender: (row.guardian_gender === 'ប្រុស' ? 'ប្រុស' : 'ស្រី') as StudentGender,
    guardianJob: String(row.guardian_job || ''),
    guardianPhone: String(row.guardian_phone || ''),
    telegram: String(row.telegram || ''),
    socialStatus: (row.social_status || 'ធម្មតា') as StudentSocialStatus,
    enrollmentType: (row.enrollment_type || 'ឡើងថ្នាក់') as StudentEnrollmentType,
    previousGrade: String(row.previous_grade || ''),
    previousSchool: String(row.previous_school || ''),
    otherNotes: String(row.other_notes || ''),
    statusDate: String(row.status_date || ''),
    statusReason: String(row.status_reason || ''),
    conductGrade: (row.conduct_grade || 'ល្អណាស់') as ConductGrade,
    healthNotes: String(row.health_notes || ''),
    behaviorNotes: String(row.behavior_notes || ''),
    status: (row.status || 'កំពុងសិក្សា') as StudentStatus,
  }));

  const teachingLogs: TeachingLog[] = (logsRes.data || []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    subjectId: String(row.subject_id || ''),
    date: String(row.taught_date || ''),
    timeSlot: String(row.time_slot || ''),
    chapter: String(row.chapter || ''),
    lessonTitle: String(row.lesson_title || ''),
    activities: String(row.activities || ''),
    homeworkGiven: String(row.homework_given || ''),
    nextLessonPlan: String(row.next_lesson_plan || ''),
    issuesNotes: String(row.issues_notes || ''),
    progressPct: typeof row.progress_pct === 'number' ? row.progress_pct : undefined,
    teacherName: row.teacher_name ? String(row.teacher_name) : undefined,
  }));

  const attendanceRecords: AttendanceRecord[] = (attRes.data || []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    date: String(row.att_date || ''),
    session: (row.session || 'ព្រឹក') as 'ព្រឹក' | 'រសៀល' | 'ពេញមួយថ្ងៃ',
    periodSlot: String(row.period_slot || 'session'),
    subjectId: row.subject_id ? String(row.subject_id) : undefined,
    entries: (row.entries && typeof row.entries === 'object' ? row.entries : {}) as AttendanceRecord['entries'],
    recordedByRole: (row.recorded_by_role || 'teacher') as UserRole,
    recordedByName: String(row.recorded_by_name || ''),
    recordedAt: row.recorded_at ? String(row.recorded_at) : undefined,
    approvalStatus: (row.approval_status || 'approved') as AttendanceApprovalStatus,
    approvedBy: row.approved_by ? String(row.approved_by) : undefined,
    approvedAt: row.approved_at ? String(row.approved_at) : undefined,
    classNote: row.class_note ? String(row.class_note) : undefined,
  }));

  const assignments: Assignment[] = (asgRes.data || []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    subjectId: String(row.subject_id || ''),
    periodId: String(row.period_id || 'm_nov'),
    title: String(row.title || ''),
    category: (row.category || 'homework') as AssignmentCategory,
    description: String(row.description || ''),
    maxScore: Number(row.max_score || 20),
    assignedDate: String(row.assigned_date || ''),
    dueDate: String(row.due_date || ''),
    attachmentUrl: row.attachment_url ? String(row.attachment_url) : undefined,
    attachmentName: row.attachment_name ? String(row.attachment_name) : undefined,
  }));

  const submissions: AssignmentSubmission[] = (subRes.data || []).map((row) => ({
    id: String(row.id),
    assignmentId: String(row.assignment_id),
    studentId: String(row.student_id),
    status: (row.status || 'missing') as SubmissionStatus,
    score: row.score !== null && row.score !== undefined ? Number(row.score) : null,
    feedback: String(row.feedback || ''),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  }));

  const scoreSheets: ClassScoreSheet[] = (sheetsRes.data || []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    periodId: String(row.period_id),
    scores: (row.scores && typeof row.scores === 'object' ? row.scores : {}) as ClassScoreSheet['scores'],
    comments: (row.comments && typeof row.comments === 'object' ? row.comments : {}) as ClassScoreSheet['comments'],
    examMeta: (row.exam_meta && typeof row.exam_meta === 'object' ? row.exam_meta : undefined) as ClassScoreSheet['examMeta'],
    periodConfig: (row.period_config && typeof row.period_config === 'object'
      ? row.period_config
      : undefined) as ClassScoreSheet['periodConfig'],
    subjectMeta: (row.subject_meta && typeof row.subject_meta === 'object' ? row.subject_meta : undefined) as ClassScoreSheet['subjectMeta'],
    importedFileName: row.imported_file_name ? String(row.imported_file_name) : undefined,
    importedAt: row.imported_at ? String(row.imported_at) : undefined,
    importedByName: row.imported_by_name ? String(row.imported_by_name) : undefined,
  }));

  const accessAccounts: ClassAccessAccount[] = (!accRes.error && accRes.data ? accRes.data : []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    role: 'class_leader',
    leaderPosition: (row.leader_position || 'ប្រធានថ្នាក់') as LeaderPosition,
    displayName: String(row.display_name || ''),
    phone: String(row.phone || ''),
    studentId: String(row.student_id || ''),
    accessCode: String(row.access_code || ''),
    pin: String(row.pin_code || ''),
    active: Boolean(row.active),
    createdAt: String(row.created_at || ''),
  }));

  const behaviorLogs: BehaviorLog[] = (!behRes.error && behRes.data ? behRes.data : []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    studentId: String(row.student_id),
    date: String(row.log_date || ''),
    type: (row.log_type || 'praise') as BehaviorLog['type'],
    title: String(row.title || ''),
    description: String(row.description || ''),
    recordedBy: String(row.recorded_by || ''),
  }));

  const classDailyLogs: ClassDailyLog[] = (!dailyRes.error && dailyRes.data ? dailyRes.data : []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    date: String(row.log_date || ''),
    session: row.session === 'រសៀល' ? 'រសៀល' : 'ព្រឹក',
    cleanliness: (row.cleanliness || 'ល្អ') as ClassDailyLog['cleanliness'],
    dutyGroup: String(row.duty_group || ''),
    teacherPresenceNote: String(row.teacher_presence_note || ''),
    disciplineNote: String(row.discipline_note || ''),
    recordedByRole: (row.recorded_by_role || 'class_leader') as UserRole,
    recordedByName: String(row.recorded_by_name || ''),
    createdAt: String(row.created_at || ''),
  }));

  const priorTranscripts: PriorYearTranscript[] = (!priorRes.error && priorRes.data ? priorRes.data : []).map((row) => ({
    id: String(row.id),
    studentId: String(row.student_id),
    academicYear: String(row.academic_year || ''),
    gradeLevel: String(row.grade_level || ''),
    schoolName: String(row.school_name || ''),
    trackLabel: String(row.track_label || ''),
    sem1Average: row.sem1_average !== null ? Number(row.sem1_average) : null,
    sem2Average: row.sem2_average !== null ? Number(row.sem2_average) : null,
    annualAverage: row.annual_average !== null ? Number(row.annual_average) : null,
    rank: row.rank !== null ? Number(row.rank) : null,
    gradeLetter: String(row.grade_letter || ''),
    absentPermission: Number(row.absent_permission || 0),
    absentUnexcused: Number(row.absent_unexcused || 0),
    conduct: (row.conduct || 'ល្អណាស់') as ConductGrade,
    outcome: (row.outcome || 'ឡើងថ្នាក់') as PriorYearTranscript['outcome'],
    teacherNote: String(row.teacher_note || ''),
  }));

  const homeroomReports: HomeroomNarrativeReport[] = (!hrRes.error && hrRes.data ? hrRes.data : []).map((row) => ({
    id: String(row.id),
    classId: String(row.class_id),
    periodLabel: String(row.period_label || ''),
    generalSituation: String(row.general_situation || ''),
    disciplineSummary: String(row.discipline_summary || ''),
    parentMeetingsCount: Number(row.parent_meetings_count || 0),
    parentMeetingsNote: String(row.parent_meetings_note || ''),
    supportForWeakStudents: String(row.support_for_weak_students || ''),
    challenges: String(row.challenges || ''),
    recommendations: String(row.recommendations || ''),
    updatedAt: String(row.updated_at || ''),
  }));

  const activeYearMeta = academicYears.find((y) => y.id === resolvedActiveYearId);
  const candidateActiveClass =
    (activeYearMeta?.activeClassId && classes.some((c) => c.id === activeYearMeta.activeClassId)
      ? activeYearMeta.activeClassId
      : '') ||
    (prof?.active_class_id && classes.some((c) => c.id === prof.active_class_id)
      ? String(prof.active_class_id)
      : '') ||
    classes[0]?.id ||
    '';

  const result: AppDatabase = {
    activeAcademicYearId: resolvedActiveYearId,
    academicYears: academicYears.map((y) =>
      y.id === resolvedActiveYearId ? { ...y, activeClassId: candidateActiveClass } : y
    ),
    settings: {
      schoolName: String(prof?.school_name || ''),
      departmentName: String(prof?.department_name || ''),
      teacherName: String(prof?.teacher_name || ''),
      teacherPhone: String(prof?.teacher_phone || ''),
      principalName: String(prof?.principal_name || ''),
      academicYear:
        activeYearMeta?.label ||
        String(prof?.academic_year || toKhmerYearDigits(resolvedActiveYearId)),
      provinceOrCity: String(prof?.province_or_city || ''),
      typography: normalizeAppTypography(
        prof?.typography_settings as AppDatabase['settings']['typography']
      ),
    },
    activeClassId: candidateActiveClass,
    teachers,
    classes,
    students,
    teachingLogs,
    attendanceRecords,
    assignments,
    submissions,
    scoreSheets,
    accessAccounts,
    behaviorLogs,
    classDailyLogs,
    priorTranscripts,
    homeroomReports,
  };
  lastCloudIdsByUser.set(getSnapshotKey(userId, resolvedActiveYearId), snapshotDatabaseCloudIds(result));
  return result;
}

export async function syncDatabaseToCloud(userId: string, db: AppDatabase): Promise<void> {
  if (!supabase) return;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('សម័យចូលគណនី Supabase Auth បានផុតកំណត់។ សូមចេញហើយចូលគណនីម្ដងទៀត។');
  }
  const nowIso = new Date().toISOString();
  const yearId = normalizeAcademicYearId(db.activeAcademicYearId || db.settings.academicYear);
  const yearList: AcademicYearPack[] = (db.academicYears || []).length > 0
    ? db.academicYears
    : [
        {
          id: yearId,
          label: db.settings.academicYear || toKhmerYearDigits(yearId),
          locked: false,
          activeClassId: db.activeClassId || '',
          createdAt: nowIso,
        },
      ];

  const { error: profErr } = await supabase.from('teacher_profiles').upsert(
    {
      teacher_id: userId,
      school_name: db.settings.schoolName,
      department_name: db.settings.departmentName,
      teacher_name: db.settings.teacherName,
      teacher_phone: db.settings.teacherPhone,
      principal_name: db.settings.principalName,
      academic_year: db.settings.academicYear,
      province_or_city: db.settings.provinceOrCity,
      active_class_id: db.activeClassId,
      active_academic_year_id: yearId,
      typography_settings: db.settings.typography || null,
      updated_at: nowIso,
    },
    { onConflict: 'teacher_id' }
  );
  if (profErr) {
    const { error: profV1Err } = await supabase.from('teacher_profiles').upsert(
      {
        teacher_id: userId,
        school_name: db.settings.schoolName,
        department_name: db.settings.departmentName,
        teacher_name: db.settings.teacherName,
        teacher_phone: db.settings.teacherPhone,
        principal_name: db.settings.principalName,
        academic_year: db.settings.academicYear,
        province_or_city: db.settings.provinceOrCity,
        active_class_id: db.activeClassId,
        updated_at: nowIso,
      },
      { onConflict: 'teacher_id' }
    );
    assertNoSupabaseError(profV1Err, 'teacher_profiles');
  }

  if (yearList.length > 0) {
    const { error: yrErr } = await supabase.from('school_academic_years').upsert(
      yearList.map((y) => ({
        teacher_id: userId,
        id: y.id,
        label: y.label,
        locked: Boolean(y.locked),
        active_class_id: y.id === yearId ? db.activeClassId || '' : y.activeClassId || '',
        created_at: y.createdAt || nowIso,
        updated_at: nowIso,
      })),
      { onConflict: 'teacher_id,id' }
    );
    if (yrErr && !isMissingTableError(yrErr)) {
      assertNoSupabaseError(yrErr, 'school_academic_years');
    }
  }

  const classIds = new Set(db.classes.map((c) => c.id));
  if (db.classes.length > 0) {
    const v5Payload = db.classes.map((c) => ({
      teacher_id: userId,
      id: c.id,
      name: c.name,
      grade_level: c.gradeLevel,
      track: c.track,
      english_deduction: c.englishDeduction ?? 0,
      class_code: c.classCode,
      academic_year: c.academicYear,
      room_number: c.roomNumber,
      homeroom_teacher: c.homeroomTeacher,
      homeroom_teacher_id: c.homeroomTeacherId || '',
      created_by_teacher_id: c.createdByTeacherId || '',
      grading_scale: c.gradingScale,
      attendance_mode: c.attendanceMode,
      subjects: c.subjects,
      locked_period_ids: c.lockedPeriodIds,
      timetable: c.timetable,
      seating_cols: c.seatingCols,
      seating_rows: c.seatingRows || 10,
      seating_map: c.seatingMap,
      schedule_summary: c.scheduleSummary || '',
      notes: c.notes || '',
      updated_at: nowIso,
    }));
    const error = await upsertYearRows('classrooms', v5Payload, yearId);
    if (error) {
      const v2Payload = db.classes.map((c) => ({
        teacher_id: userId,
        id: c.id,
        name: c.name,
        grade_level: c.gradeLevel,
        track: c.track,
        class_code: c.classCode,
        academic_year: c.academicYear,
        room_number: c.roomNumber,
        homeroom_teacher: c.homeroomTeacher,
        grading_scale: c.gradingScale,
        attendance_mode: c.attendanceMode,
        subjects: c.subjects,
        locked_period_ids: c.lockedPeriodIds,
        timetable: c.timetable,
        seating_cols: c.seatingCols,
        seating_rows: c.seatingRows || 10,
        seating_map: c.seatingMap,
        schedule_summary: c.scheduleSummary || '',
        notes: c.notes || '',
        updated_at: nowIso,
      }));
      const v2Err = await upsertYearRows('classrooms', v2Payload, yearId);
      if (v2Err) {
        const v1Err = await upsertYearRows(
          'classrooms',
          db.classes.map((c) => ({
            teacher_id: userId,
            id: c.id,
            name: c.name,
            grade_level: c.gradeLevel,
            academic_year: c.academicYear,
            room_number: c.roomNumber,
            homeroom_teacher: c.homeroomTeacher,
            grading_scale: c.gradingScale,
            subjects: c.subjects,
            seating_cols: c.seatingCols,
            seating_rows: c.seatingRows || 10,
            seating_map: c.seatingMap,
            schedule_summary: c.scheduleSummary || '',
            notes: c.notes || '',
            updated_at: nowIso,
          })),
          yearId
        );
        assertNoSupabaseError(v1Err, 'classrooms');
      }
    }
  }

  const validStudents = db.students.filter((s) => classIds.has(s.classId));
  const studentIds = new Set(validStudents.map((s) => s.id));
  if (validStudents.length > 0) {
    const error = await upsertYearRows(
      'students',
      validStudents.map((s) => ({
        teacher_id: userId,
        id: s.id,
        class_id: s.classId,
        student_code: s.studentCode,
        bemis_code: s.bemisCode || '',
        full_name_kh: s.fullNameKh,
        full_name_en: s.fullNameEn,
        gender: normalizeStudentGender(s.gender),
        dob: s.dob,
        pob: s.pob,
        pob_province: s.pobProvince || '',
        pob_village: s.pobVillage || '',
        pob_commune: s.pobCommune || '',
        pob_district: s.pobDistrict || '',
        address: s.address,
        addr_province: s.addrProvince || '',
        addr_village: s.addrVillage || '',
        addr_commune: s.addrCommune || '',
        addr_district: s.addrDistrict || '',
        student_phone: s.studentPhone || '',
        nationality: s.nationality || 'ខ្មែរ',
        ethnicity: s.ethnicity || 'ខ្មែរ',
        photo_url: s.photoUrl,
        role: s.role,
        father_name: s.fatherName,
        father_job: s.fatherJob,
        father_phone: s.fatherPhone || '',
        mother_name: s.motherName,
        mother_job: s.motherJob,
        mother_phone: s.motherPhone || '',
        has_guardian: Boolean(s.hasGuardian),
        guardian_name: s.guardianName || '',
        guardian_gender: normalizeStudentGender(s.guardianGender),
        guardian_job: s.guardianJob || '',
        guardian_phone: s.guardianPhone,
        telegram: s.telegram,
        social_status: s.socialStatus || 'ធម្មតា',
        enrollment_type: s.enrollmentType || 'ឡើងថ្នាក់',
        previous_grade: s.previousGrade || '',
        previous_school: s.previousSchool || '',
        other_notes: s.otherNotes || '',
        status_date: s.statusDate || '',
        status_reason: s.statusReason || '',
        conduct_grade: s.conductGrade || 'ល្អណាស់',
        health_notes: s.healthNotes,
        behavior_notes: s.behaviorNotes,
        status: normalizeStudentStatus(s.status),
        updated_at: nowIso,
      })),
      yearId
    );
    if (error) {
      const stuV1Err = await upsertYearRows(
        'students',
        validStudents.map((s) => ({
          teacher_id: userId,
          id: s.id,
          class_id: s.classId,
          student_code: s.studentCode,
          full_name_kh: s.fullNameKh,
          full_name_en: s.fullNameEn,
          gender: normalizeStudentGender(s.gender),
          dob: s.dob,
          pob: s.pob,
          address: s.address,
          photo_url: s.photoUrl,
          role: s.role,
          father_name: s.fatherName,
          father_job: s.fatherJob,
          mother_name: s.motherName,
          mother_job: s.motherJob,
          guardian_phone: s.guardianPhone,
          telegram: s.telegram,
          health_notes: s.healthNotes,
          behavior_notes: s.behaviorNotes,
          status: normalizeStudentStatus(s.status),
          updated_at: nowIso,
        })),
        yearId
      );
      assertNoSupabaseError(stuV1Err, 'students');
    }
  }

  const validLogs = db.teachingLogs.filter((l) => classIds.has(l.classId));
  const validAtt = db.attendanceRecords.filter((r) => classIds.has(r.classId));
  const validSheets = db.scoreSheets.filter((sh) => classIds.has(sh.classId));
  const rawValidAccounts = db.accessAccounts.filter((a) => classIds.has(a.classId));
  const dedupedAccountMap = new Map<string, ClassAccessAccount>();
  rawValidAccounts.forEach((a) => {
    dedupedAccountMap.set(`${a.classId}::${a.leaderPosition}`, a);
  });
  const validAccounts = Array.from(dedupedAccountMap.values());
  const validBehavior = db.behaviorLogs.filter((b) => classIds.has(b.classId) && studentIds.has(b.studentId));
  const validDaily = db.classDailyLogs.filter((d) => classIds.has(d.classId));
  const validPrior = db.priorTranscripts.filter((p) => studentIds.has(p.studentId));
  const validReports = db.homeroomReports.filter((r) => classIds.has(r.classId));
  const validAssignments = db.assignments.filter((a) => classIds.has(a.classId));
  const assignmentIds = new Set(validAssignments.map((a) => a.id));
  const validSubmissions = db.submissions.filter(
    (s) => assignmentIds.has(s.assignmentId) && studentIds.has(s.studentId)
  );

  const currentSnapshots = snapshotDatabaseCloudIds({
    academicYears: yearList,
    classes: db.classes,
    students: validStudents,
    teachingLogs: validLogs,
    attendanceRecords: validAtt,
    assignments: validAssignments,
    submissions: validSubmissions,
    scoreSheets: validSheets,
    teachers: db.teachers,
    accessAccounts: validAccounts,
    behaviorLogs: validBehavior,
    classDailyLogs: validDaily,
    priorTranscripts: validPrior,
    homeroomReports: validReports,
  });

  const settledResults = await Promise.allSettled([
    validAssignments.length > 0
      ? upsertYearRows(
          'assignments',
          validAssignments.map((a) => ({
            teacher_id: userId,
            id: a.id,
            class_id: a.classId,
            subject_id: a.subjectId,
            period_id: a.periodId,
            title: a.title,
            category: a.category,
            description: a.description,
            max_score: a.maxScore,
            assigned_date: a.assignedDate,
            due_date: a.dueDate,
            attachment_url: a.attachmentUrl || null,
            attachment_name: a.attachmentName || null,
            updated_at: nowIso,
          })),
          yearId
        ).then((error) => assertNoSupabaseError(error, 'assignments'))
      : Promise.resolve(),
    validSubmissions.length > 0
      ? upsertYearRows(
          'assignment_submissions',
          validSubmissions.map((s) => ({
            teacher_id: userId,
            id: s.id,
            assignment_id: s.assignmentId,
            student_id: s.studentId,
            status: s.status,
            score: s.score,
            feedback: s.feedback,
            updated_at: s.updatedAt || nowIso,
          })),
          yearId
        ).then((error) => assertNoSupabaseError(error, 'assignment_submissions'))
      : Promise.resolve(),
    validLogs.length > 0
      ? upsertYearRows(
          'teaching_logs',
          validLogs.map((l) => ({
            teacher_id: userId,
            id: l.id,
            class_id: l.classId,
            subject_id: l.subjectId,
            taught_date: l.date,
            time_slot: l.timeSlot,
            chapter: l.chapter,
            lesson_title: l.lessonTitle,
            activities: l.activities,
            homework_given: l.homeworkGiven,
            next_lesson_plan: l.nextLessonPlan,
            issues_notes: l.issuesNotes,
            updated_at: nowIso,
          })),
          yearId
        ).then((error) => assertNoSupabaseError(error, 'teaching_logs'))
      : Promise.resolve(),
    validAtt.length > 0
      ? (async () => {
          const error = await upsertYearRows(
            'attendance_records',
            validAtt.map((r) => ({
              teacher_id: userId,
              id: r.id,
              class_id: r.classId,
              att_date: r.date,
              session: r.session,
              period_slot: r.periodSlot || 'session',
              subject_id: r.subjectId || '',
              entries: r.entries,
              recorded_by_role: r.recordedByRole || 'teacher',
              recorded_by_name: r.recordedByName || '',
              recorded_at: r.recordedAt || nowIso,
              approval_status: r.approvalStatus || 'approved',
              approved_by: r.approvedBy || '',
              approved_at: r.approvedAt || null,
              class_note: r.classNote || '',
              updated_at: nowIso,
            })),
            yearId
          );
          if (error) {
            const attV1Err = await upsertYearRows(
              'attendance_records',
              validAtt.map((r) => ({
                teacher_id: userId,
                id: r.id,
                class_id: r.classId,
                att_date: r.date,
                session: r.session,
                entries: r.entries,
                updated_at: nowIso,
              })),
              yearId
            );
            assertNoSupabaseError(attV1Err, 'attendance_records');
          }
        })()
      : Promise.resolve(),
    validSheets.length > 0
      ? (async () => {
          const error = await upsertYearRows(
            'class_score_sheets',
            validSheets.map((sh) => ({
              teacher_id: userId,
              id: sh.id,
              class_id: sh.classId,
              period_id: sh.periodId,
              scores: sh.scores,
              comments: sh.comments,
              exam_meta: sh.examMeta || {},
              period_config: sh.periodConfig || null,
              subject_meta: sh.subjectMeta || {},
              imported_file_name: sh.importedFileName || '',
              imported_at: sh.importedAt || null,
              imported_by_name: sh.importedByName || '',
              updated_at: nowIso,
            })),
            yearId
          );
          if (error) {
            const sheetV1Err = await upsertYearRows(
              'class_score_sheets',
              validSheets.map((sh) => ({
                teacher_id: userId,
                id: sh.id,
                class_id: sh.classId,
                period_id: sh.periodId,
                scores: sh.scores,
                comments: sh.comments,
                updated_at: nowIso,
              })),
              yearId
            );
            assertNoSupabaseError(sheetV1Err, 'class_score_sheets');
          }
        })()
      : Promise.resolve(),
    db.teachers.length > 0
      ? (async () => {
          const { error } = await supabase.from('school_teacher_accounts').upsert(
            db.teachers.map((t) => ({
              teacher_id: userId,
              id: t.id,
              full_name: t.fullName,
              phone: t.phone,
              email: t.email || '',
              photo_url: t.photoUrl || '',
              has_app_account: t.hasAppAccount !== false,
              access_code: t.accessCode || '',
              pin_code: t.pin || '',
              homeroom_class_id: t.homeroomClassId || '',
              teaching_class_ids: t.teachingClassIds || [],
              teaching_subjects: t.teachingSubjects || '',
              schedule_code: t.scheduleCode || '',
              extra_hours: t.extraHours || 0,
              assigned_class_ids: t.assignedClassIds,
              year_class_assignments: t.yearClassAssignments || {},
              active: t.active,
              updated_at: nowIso,
            })),
            { onConflict: 'teacher_id,id' }
          );
          if (error) {
            const { error: v5Err } = await supabase.from('school_teacher_accounts').upsert(
              db.teachers.map((t) => ({
                teacher_id: userId,
                id: t.id,
                full_name: t.fullName,
                phone: t.phone,
                email: t.email || '',
                access_code: t.accessCode || '',
                pin_code: t.pin || '',
                homeroom_class_id: t.homeroomClassId || '',
                teaching_class_ids: t.teachingClassIds || [],
                teaching_subjects: t.teachingSubjects || '',
                assigned_class_ids: t.assignedClassIds,
                active: t.active,
                updated_at: nowIso,
              })),
              { onConflict: 'teacher_id,id' }
            );
            if (v5Err) {
              const { error: v2Err } = await supabase.from('school_teacher_accounts').upsert(
                db.teachers.map((t) => ({
                  teacher_id: userId,
                  id: t.id,
                  full_name: t.fullName,
                  phone: t.phone,
                  email: t.email || '',
                  access_code: t.accessCode || '',
                  pin_code: t.pin || '',
                  assigned_class_ids: t.assignedClassIds,
                  active: t.active,
                  updated_at: nowIso,
                })),
                { onConflict: 'teacher_id,id' }
              );
              assertNoSupabaseError(v2Err, 'school_teacher_accounts');
            }
          }
        })()
      : Promise.resolve(),
    validAccounts.length > 0
      ? (async () => {
          // Prevent 23505 duplicate key error on unique(teacher_id, class_id, leader_position)
          const { data: existingRows, error: fetchAccErr } = await supabase!
            .from('class_access_accounts')
            .select('id, class_id, leader_position')
            .eq('teacher_id', userId);
          if (!fetchAccErr && Array.isArray(existingRows) && existingRows.length > 0) {
            const targetBySlot = new Map(
              validAccounts.map((a) => [`${a.classId}::${a.leaderPosition}`, a.id])
            );
            const targetById = new Map(
              validAccounts.map((a) => [a.id, `${a.classId}::${a.leaderPosition}`])
            );
            const conflictIds = existingRows
              .filter((r) => {
                const rowId = String(r.id);
                const slotKey = `${String(r.class_id)}::${String(r.leader_position)}`;
                const expectedIdForSlot = targetBySlot.get(slotKey);
                const expectedSlotForId = targetById.get(rowId);
                return (
                  (expectedIdForSlot && expectedIdForSlot !== rowId) ||
                  (expectedSlotForId && expectedSlotForId !== slotKey)
                );
              })
              .map((r) => String(r.id));

            if (conflictIds.length > 0) {
              const { error: delConflictErr } = await supabase!
                .from('class_access_accounts')
                .delete()
                .eq('teacher_id', userId)
                .in('id', conflictIds);
              assertNoSupabaseError(delConflictErr, 'class_access_accounts conflict cleanup');
            }
          }

          const accErr = await upsertYearRows(
            'class_access_accounts',
            validAccounts.map((a) => ({
              teacher_id: userId,
              id: a.id,
              class_id: a.classId,
              role: 'class_leader',
              leader_position: a.leaderPosition,
              display_name: a.displayName,
              phone: a.phone || '',
              student_id: a.studentId || '',
              access_code: a.accessCode,
              pin_code: a.pin,
              active: a.active,
              updated_at: nowIso,
            })),
            yearId
          );
          assertNoSupabaseError(accErr, 'class_access_accounts');
        })()
      : Promise.resolve(),
    validBehavior.length > 0
      ? upsertYearRows(
          'behavior_logs',
          validBehavior.map((b) => ({
            teacher_id: userId,
            id: b.id,
            class_id: b.classId,
            student_id: b.studentId,
            log_date: b.date,
            log_type: b.type,
            title: b.title,
            description: b.description,
            recorded_by: b.recordedBy,
          })),
          yearId
        ).then((error) => assertNoSupabaseError(error, 'behavior_logs'))
      : Promise.resolve(),
    validDaily.length > 0
      ? upsertYearRows(
          'class_daily_logs',
          validDaily.map((d) => ({
            teacher_id: userId,
            id: d.id,
            class_id: d.classId,
            log_date: d.date,
            session: d.session,
            cleanliness: d.cleanliness,
            duty_group: d.dutyGroup,
            teacher_presence_note: d.teacherPresenceNote,
            discipline_note: d.disciplineNote,
            recorded_by_role: d.recordedByRole,
            recorded_by_name: d.recordedByName,
          })),
          yearId
        ).then((error) => assertNoSupabaseError(error, 'class_daily_logs'))
      : Promise.resolve(),
    validPrior.length > 0
      ? upsertYearRows(
          'student_prior_transcripts',
          validPrior.map((p) => ({
            teacher_id: userId,
            id: p.id,
            student_id: p.studentId,
            academic_year: p.academicYear,
            grade_level: p.gradeLevel,
            school_name: p.schoolName,
            track_label: p.trackLabel,
            sem1_average: p.sem1Average,
            sem2_average: p.sem2Average,
            annual_average: p.annualAverage,
            rank: p.rank,
            grade_letter: p.gradeLetter,
            absent_permission: p.absentPermission,
            absent_unexcused: p.absentUnexcused,
            conduct: p.conduct,
            outcome: p.outcome,
            teacher_note: p.teacherNote,
            updated_at: nowIso,
          })),
          yearId
        ).then((error) => assertNoSupabaseError(error, 'student_prior_transcripts'))
      : Promise.resolve(),
    validReports.length > 0
      ? upsertYearRows(
          'homeroom_narrative_reports',
          validReports.map((r) => ({
            teacher_id: userId,
            id: r.id,
            class_id: r.classId,
            period_label: r.periodLabel,
            general_situation: r.generalSituation,
            discipline_summary: r.disciplineSummary,
            parent_meetings_count: r.parentMeetingsCount,
            parent_meetings_note: r.parentMeetingsNote,
            support_for_weak_students: r.supportForWeakStudents,
            challenges: r.challenges,
            recommendations: r.recommendations,
            updated_at: nowIso,
          })),
          yearId
        ).then((error) => assertNoSupabaseError(error, 'homeroom_narrative_reports'))
      : Promise.resolve(),
  ]);

  const failures = settledResults
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));
  if (failures.length > 0) {
    throw new Error(failures[0]);
  }

  await deleteRemovedCloudRows(userId, yearId, currentSnapshots);
  lastCloudIdsByUser.set(getSnapshotKey(userId, yearId), currentSnapshots);
}

export async function uploadFileToSupabaseStorage(
  dataUrl: string,
  filename: string
): Promise<string | null> {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) return null;

  const res = await fetch(dataUrl);
  const blob = await res.blob();

  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 48) || 'file.jpg';
  const objectPath = `${session.user.id}/${Date.now()}-${safeName}`;

  const { error } = await supabase.storage
    .from('student-media')
    .upload(objectPath, blob, {
      contentType: blob.type || 'image/jpeg',
      upsert: true,
    });

  if (error) return null;

  const { data } = supabase.storage.from('student-media').getPublicUrl(objectPath);
  return data.publicUrl || null;
}
