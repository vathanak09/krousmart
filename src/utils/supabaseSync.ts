import { supabase } from '../lib/supabase';
import { normalizeAcademicYearId, toKhmerYearDigits } from './academicYear';
import { sanitizeStoredPhotoUrl } from './constants';
import { extractEditLocksFromProfileJson } from './editLocks';
import { normalizeAppTypography } from './khmerFonts';
import {
  extractDepartmentLine2FromProfileJson,
  extractNavMenuFromProfileJson,
  serializeProfileTypographyJson,
} from './navMenuConfig';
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

export interface CloudRealtimeEvent {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newRow?: Record<string, unknown>;
  oldRow?: Record<string, unknown>;
}

export interface CloudSyncHeader {
  updatedAt: string;
  activeAcademicYearId: string;
}

export interface CloudSessionMeta {
  cloudUpdatedAt: string;
  loadedTables: string[];
}

export interface CloudSyncResult {
  wroteAnything: boolean;
  cloudUpdatedAt: string;
  loadedTables: string[];
}

/**
 * Supabase Realtime streams are intentionally disabled (0 GB Realtime egress).
 * Devices stay in sync via ~150-byte `fetchCloudSyncHeader` version checks and on-demand pulls.
 */
export const REALTIME_CLOUD_TABLES = [] as const;

export const OPTIONAL_YEAR_TABLES = [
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

export const CORE_LOADED_TABLES = [
  'school_academic_years',
  'school_teacher_accounts',
  'classrooms',
  'students',
  'class_access_accounts',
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

/** Child-before-parent delete sequence to prevent FK cascade deadlocks & HTTP 500 errors. */
export const SAFE_DELETE_ORDER = [
  'assignment_submissions',
  'behavior_logs',
  'student_prior_transcripts',
  'class_daily_logs',
  'attendance_records',
  'teaching_logs',
  'assignments',
  'class_score_sheets',
  'class_access_accounts',
  'homeroom_narrative_reports',
  'students',
  'classrooms',
  'school_teacher_accounts',
  'school_academic_years',
] as const;

const DELETE_CHUNK_SIZE = 50;

export function getDeleteQueueStorageKey(userId: string, yearId: string): string {
  return `krou_smart_delete_queue_${userId}_y_${normalizeAcademicYearId(yearId)}`;
}

function readDeleteQueue(userId: string, yearId: string): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(getDeleteQueueStorageKey(userId, yearId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, string[]> = {};
    for (const [table, ids] of Object.entries(parsed)) {
      if (Array.isArray(ids)) {
        const list = Array.from(new Set(ids.map(String).filter(Boolean)));
        if (list.length > 0) clean[table] = list;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeDeleteQueue(userId: string, yearId: string, queue: Record<string, string[]>): void {
  const key = getDeleteQueueStorageKey(userId, yearId);
  try {
    const hasAny = Object.values(queue).some((arr) => arr.length > 0);
    if (!hasAny) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(queue));
    }
  } catch {
    // ignore quota issues
  }
}

/**
 * Records explicit user-initiated row deletions so background diff sync NEVER
 * deletes cloud rows merely because a tab/cache has missing or stale data.
 */
export function enqueueCloudDeletes(
  userId: string,
  yearId: string,
  entries: Array<{ table: string; ids: string[] }>
): void {
  if (!userId) return;
  const cleanYear = normalizeAcademicYearId(yearId);
  const queue = readDeleteQueue(userId, cleanYear);
  let changed = false;
  for (const { table, ids } of entries) {
    const valid = ids.map(String).filter(Boolean);
    if (!table || valid.length === 0) continue;
    const merged = Array.from(new Set([...(queue[table] || []), ...valid]));
    if (merged.length !== (queue[table]?.length || 0)) {
      queue[table] = merged;
      changed = true;
    }
  }
  if (changed) {
    writeDeleteQueue(userId, cleanYear, queue);
  }
}

export function getQueuedCloudDeletes(userId: string, yearId: string): Record<string, string[]> {
  if (!userId) return {};
  return readDeleteQueue(userId, normalizeAcademicYearId(yearId));
}

export function hasQueuedCloudDeletes(userId: string, yearId: string): boolean {
  const queue = getQueuedCloudDeletes(userId, yearId);
  return Object.values(queue).some((arr) => arr.length > 0);
}

export function removeQueuedCloudDeletes(
  userId: string,
  yearId: string,
  table: string,
  deletedIds: string[]
): void {
  if (!userId || deletedIds.length === 0) return;
  const cleanYear = normalizeAcademicYearId(yearId);
  const queue = readDeleteQueue(userId, cleanYear);
  const current = queue[table];
  if (!current || current.length === 0) return;
  const removeSet = new Set(deletedIds.map(String));
  const next = current.filter((id) => !removeSet.has(id));
  if (next.length > 0) {
    queue[table] = next;
  } else {
    delete queue[table];
  }
  writeDeleteQueue(userId, cleanYear, queue);
}

export function clearQueuedCloudDeletesForUser(userId?: string): void {
  if (!userId) return;
  try {
    const prefix = `krou_smart_delete_queue_${userId}_`;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

function isTransientSupabaseError(error: { code?: string; message?: string; status?: number } | null | undefined): boolean {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || '');
  // Never retry hard timeouts/aborts: fail immediately so the user sees the error toast instead of waiting 45s+.
  if (
    code === '57014' ||
    msg.includes('signal is aborted') ||
    msg.includes('aborterror') ||
    msg.includes('statement timeout') ||
    msg.includes('timeout 15s') ||
    msg.includes('timeout 30s')
  ) {
    return false;
  }
  return (
    (typeof error.status === 'number' && (error.status >= 500 || error.status === 429)) ||
    code === '40P01' ||
    code === '40001' ||
    msg.includes('fetch') ||
    msg.includes('network') ||
    msg.includes('gateway') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504')
  );
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithTransientRetry<T extends { error: { message: string; code?: string } | null }>(
  fn: () => PromiseLike<T>,
  attempts = 3
): Promise<T> {
  let lastRes: T | null = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const res = await fn();
    if (!res.error || !isTransientSupabaseError(res.error) || attempt === attempts - 1) {
      return res;
    }
    lastRes = res;
    await sleepMs(attempt === 0 ? 300 : 800);
  }
  return lastRes!;
}

export interface SyncSignatureState {
  profileSig: string;
  tables: Record<string, Map<string, string>>;
  tableRefs?: Record<string, readonly unknown[]>;
  classesRef?: readonly unknown[];
  studentsRef?: readonly unknown[];
}

const lastSyncedStateByUser = new Map<string, SyncSignatureState>();
const loadedTablesByUser = new Map<string, Set<string>>();
const cloudMetaByUser = new Map<string, CloudSessionMeta>();

export function getCloudSessionMeta(userId: string, yearId: string): CloudSessionMeta | null {
  return cloudMetaByUser.get(getSnapshotKey(userId, yearId)) || null;
}

export function clearCloudSyncMemory(userId?: string): void {
  if (!userId) {
    lastSyncedStateByUser.clear();
    loadedTablesByUser.clear();
    cloudMetaByUser.clear();
    return;
  }
  const prefix = `${userId}::`;
  for (const map of [lastSyncedStateByUser, loadedTablesByUser, cloudMetaByUser]) {
    for (const k of Array.from(map.keys())) {
      if (k.startsWith(prefix)) map.delete(k);
    }
  }
}

function getSnapshotKey(userId: string, yearId: string): string {
  return `${userId}::${normalizeAcademicYearId(yearId)}`;
}

function stableStringify(val: unknown): string {
  if (val === null || val === undefined) return 'null';
  if (typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) {
    return `[${val.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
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
  ascending = true,
  sinceUpdatedAt?: string
): Promise<{ data: Record<string, unknown>[]; error: { message: string; code?: string } | null }> {
  if (!supabase) return { data: [], error: null };
  const pageSize = 1000;

  const fetchAllPages = async (filterByYear: boolean, filterSince: boolean) => {
    const allRows: Record<string, unknown>[] = [];
    for (let page = 0; page < 50; page++) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      const res = await runWithTransientRetry(() => {
        let q = supabase!.from(table).select('*').eq('teacher_id', userId);
        if (filterByYear) q = q.eq('academic_year_id', yearId);
        if (filterSince && sinceUpdatedAt) q = q.gte('updated_at', sinceUpdatedAt);
        if (orderCol) q = q.order(orderCol, { ascending });
        // Ensure deterministic pagination when ordering column has ties
        if (orderCol !== 'id') q = q.order('id', { ascending: true });
        return q.range(from, to);
      });
      if (res.error) {
        // Never return partial rows as if fetch succeeded
        return { data: [], error: res.error };
      }
      const batch = (res.data || []) as Record<string, unknown>[];
      allRows.push(...batch);
      if (batch.length < pageSize) break;
    }
    return { data: allRows, error: null };
  };

  const useSince = Boolean(sinceUpdatedAt);
  const res = await fetchAllPages(true, useSince);
  if (!res.error) return res;
  if (isMissingYearColumnError(res.error)) {
    const noYear = await fetchAllPages(false, useSince);
    if (!noYear.error || !useSince || !isSchemaColumnMismatchError(noYear.error)) {
      return noYear;
    }
    return await fetchAllPages(false, false);
  }
  if (useSince && isSchemaColumnMismatchError(res.error)) {
    return await fetchAllPages(true, false);
  }
  return res;
}

/**
 * 0-byte-row HEAD count check to detect remote deletions during Delta Sync.
 */
async function fetchYearCount(
  table: string,
  userId: string,
  yearId: string
): Promise<number | null> {
  if (!supabase) return null;
  const runCount = async (filterByYear: boolean) => {
    let q = supabase!
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('teacher_id', userId);
    if (filterByYear) q = q.eq('academic_year_id', yearId);
    return await q;
  };
  let res = await runCount(true);
  if (res.error && isMissingYearColumnError(res.error)) {
    res = await runCount(false);
  }
  if (res.error || typeof res.count !== 'number') return null;
  return res.count;
}

const DELTA_CLOCK_SKEW_MS = 120_000;

function computeSafeSinceIso(sinceIso?: string): string | null {
  if (!sinceIso) return null;
  const ms = Date.parse(sinceIso);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return new Date(Math.max(0, ms - DELTA_CLOCK_SKEW_MS)).toISOString();
}

function mergeById<T extends { id: string }>(base: T[], incoming: T[]): T[] {
  if (incoming.length === 0) return base;
  const next = [...base];
  const idxMap = new Map<string, number>();
  for (let i = 0; i < next.length; i++) {
    idxMap.set(next[i].id, i);
  }
  for (const item of incoming) {
    const existingIdx = idxMap.get(item.id);
    if (existingIdx !== undefined) {
      next[existingIdx] = item;
    } else {
      idxMap.set(item.id, next.length);
      next.push(item);
    }
  }
  return next;
}

function isSchemaColumnMismatchError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('could not find the') ||
    msg.includes('column') && msg.includes('does not exist')
  );
}

async function upsertChunks(
  table: string,
  rows: Record<string, unknown>[],
  yearId: string | null
) {
  if (!supabase || rows.length === 0) return null;
  const chunkSize = 250;
  const chunks: Record<string, unknown>[][] = [];
  for (let i = 0; i < rows.length; i += chunkSize) {
    chunks.push(rows.slice(i, i + chunkSize));
  }
  // Upload up to 3 chunks concurrently so large student/score imports finish much faster
  const concurrency = 3;
  for (let i = 0; i < chunks.length; i += concurrency) {
    const batch = chunks.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (chunk) => {
        const payload = yearId ? chunk.map((r) => ({ ...r, academic_year_id: yearId })) : chunk;
        const res = await runWithTransientRetry(() =>
          supabase!.from(table).upsert(payload, { onConflict: 'teacher_id,id' })
        );
        if (!res.error) return null;
        if (yearId && isMissingYearColumnError(res.error)) {
          const fallback = await runWithTransientRetry(() =>
            supabase!.from(table).upsert(chunk, { onConflict: 'teacher_id,id' })
          );
          return fallback.error || null;
        }
        return res.error;
      })
    );
    const firstErr = results.find(Boolean);
    if (firstErr) return firstErr;
  }
  return null;
}

/**
 * Upserts rows with optional legacy schema fallbacks.
 * STRICTLY falls back ONLY on missing-column schema mismatch errors (42703 / PGRST204)
 * so transient 5xx/network/RLS errors never silently strip photo_url or assignment columns.
 */
async function upsertItemsWithFallbacks<T>(
  table: string,
  items: T[],
  yearId: string | null,
  mappers: Array<(item: T) => Record<string, unknown>>
): Promise<void> {
  if (!supabase || items.length === 0) return;
  let lastError: { message: string; code?: string } | null = null;
  for (let idx = 0; idx < mappers.length; idx++) {
    const mapper = mappers[idx];
    const error = await upsertChunks(table, items.map(mapper), yearId);
    if (!error) return;
    lastError = error;
    if (!isSchemaColumnMismatchError(error)) {
      break;
    }
    if (idx < mappers.length - 1) {
      console.warn(
        `[supabaseSync] Schema mismatch on ${table} (attempt ${idx + 1}), trying legacy fallback:`,
        error.code,
        error.message
      );
    }
  }
  assertNoSupabaseError(lastError, table);
}

function assertNoSupabaseError(
  error: { message: string; code?: string } | null | undefined,
  table: string
): void {
  if (error) {
    throw new Error(`${table}: ${error.message}${error.code ? ` (${error.code})` : ''}`);
  }
}

// ==================== SHARED DB ROW MAPPERS ====================

export function mapAcademicYearRow(y: Record<string, unknown>): AcademicYearPack {
  const id = normalizeAcademicYearId(String(y.id || '2026-2027'));
  return {
    id,
    label: String(y.label || toKhmerYearDigits(id)),
    locked: Boolean(y.locked),
    activeClassId: String(y.active_class_id || ''),
    createdAt: String(y.created_at || ''),
  };
}

export function mapClassroomRow(row: Record<string, unknown>, idx: number): Classroom {
  return {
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
  };
}

export function mapTeacherRow(
  row: Record<string, unknown>,
  validClassIdSet: Set<string>,
  yearId: string,
  preserveYearAssignments = false
): TeacherAccount {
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
    photoUrl: sanitizeStoredPhotoUrl(String(row.photo_url || '')),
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
  return normalizeTeacherAccount(
    rawTeacher,
    validClassIdSet,
    yearId,
    false,
    preserveYearAssignments
  );
}

export function mapStudentRow(row: Record<string, unknown>): Student {
  return {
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
    photoUrl: sanitizeStoredPhotoUrl(String(row.photo_url || '')),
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
    loginPin: String(row.login_pin || ''),
  };
}

export function mapTeachingLogRow(row: Record<string, unknown>): TeachingLog {
  return {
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
  };
}

export function mapAttendanceRow(row: Record<string, unknown>): AttendanceRecord {
  return {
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
  };
}

export function mapAssignmentRow(row: Record<string, unknown>): Assignment {
  return {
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
  };
}

export function mapSubmissionRow(row: Record<string, unknown>): AssignmentSubmission {
  return {
    id: String(row.id),
    assignmentId: String(row.assignment_id),
    studentId: String(row.student_id),
    status: (row.status || 'missing') as SubmissionStatus,
    score: row.score !== null && row.score !== undefined ? Number(row.score) : null,
    feedback: String(row.feedback || ''),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapScoreSheetRow(row: Record<string, unknown>): ClassScoreSheet {
  return {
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
  };
}

export function mapAccessAccountRow(row: Record<string, unknown>): ClassAccessAccount {
  return {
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
  };
}

export function mapBehaviorLogRow(row: Record<string, unknown>): BehaviorLog {
  return {
    id: String(row.id),
    classId: String(row.class_id),
    studentId: String(row.student_id),
    date: String(row.log_date || ''),
    type: (row.log_type || 'praise') as BehaviorLog['type'],
    title: String(row.title || ''),
    description: String(row.description || ''),
    recordedBy: String(row.recorded_by || ''),
  };
}

export function mapClassDailyLogRow(row: Record<string, unknown>): ClassDailyLog {
  return {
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
  };
}

export function mapPriorTranscriptRow(row: Record<string, unknown>): PriorYearTranscript {
  return {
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
  };
}

export function mapHomeroomReportRow(row: Record<string, unknown>): HomeroomNarrativeReport {
  return {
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
  };
}

// ==================== CANONICAL SYNC SIGNATURES & PAYLOADS ====================

function buildProfileCore(db: AppDatabase, yearId: string) {
  return {
    school_name: db.settings.schoolName,
    department_name: db.settings.departmentName,
    teacher_name: db.settings.teacherName,
    teacher_phone: db.settings.teacherPhone,
    principal_name: db.settings.principalName,
    academic_year: db.settings.academicYear,
    province_or_city: db.settings.provinceOrCity,
    active_academic_year_id: yearId,
    typography_settings: serializeProfileTypographyJson(
      db.settings.typography,
      db.settings.navMenu,
      db.settings.editLocks,
      db.settings.departmentLine2
    ),
  };
}

export function classroomCoreRow(userId: string, c: Classroom) {
  return {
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
  };
}

export function studentCoreRow(userId: string, s: Student) {
  return {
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
    photo_url: sanitizeStoredPhotoUrl(s.photoUrl),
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
    login_pin: s.loginPin || '',
  };
}

export function teacherCoreRow(userId: string, t: TeacherAccount) {
  return {
    teacher_id: userId,
    id: t.id,
    full_name: t.fullName,
    phone: t.phone,
    email: t.email || '',
    photo_url: sanitizeStoredPhotoUrl(t.photoUrl),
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
  };
}

function assignmentCoreRow(userId: string, a: Assignment) {
  return {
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
  };
}

function submissionCoreRow(userId: string, s: AssignmentSubmission) {
  return {
    teacher_id: userId,
    id: s.id,
    assignment_id: s.assignmentId,
    student_id: s.studentId,
    status: s.status,
    score: s.score,
    feedback: s.feedback,
  };
}

export function teachingLogCoreRow(userId: string, l: TeachingLog) {
  return {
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
  };
}

export function attendanceCoreRow(userId: string, r: AttendanceRecord) {
  return {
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
    recorded_at: r.recordedAt || '',
    approval_status: r.approvalStatus || 'approved',
    approved_by: r.approvedBy || '',
    approved_at: r.approvedAt || null,
    class_note: r.classNote || '',
  };
}

export function scoreSheetCoreRow(userId: string, sh: ClassScoreSheet) {
  return {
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
  };
}

export function accessAccountCoreRow(userId: string, a: ClassAccessAccount) {
  return {
    teacher_id: userId,
    id: a.id,
    class_id: a.classId,
    role: 'class_leader' as const,
    leader_position: a.leaderPosition,
    display_name: a.displayName,
    phone: a.phone || '',
    student_id: a.studentId || '',
    access_code: a.accessCode,
    pin_code: a.pin,
    active: a.active,
  };
}

export function behaviorLogCoreRow(userId: string, b: BehaviorLog) {
  return {
    teacher_id: userId,
    id: b.id,
    class_id: b.classId,
    student_id: b.studentId,
    log_date: b.date,
    log_type: b.type,
    title: b.title,
    description: b.description,
    recorded_by: b.recordedBy,
  };
}

export function classDailyLogCoreRow(userId: string, d: ClassDailyLog) {
  return {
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
  };
}

export function priorTranscriptCoreRow(userId: string, p: PriorYearTranscript) {
  return {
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
  };
}

export function homeroomReportCoreRow(userId: string, r: HomeroomNarrativeReport) {
  return {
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
  };
}

function buildYearSignatures<T extends { id: string }>(
  items: T[],
  toCore: (item: T) => Record<string, unknown>
): Map<string, string> {
  const map = new Map<string, string>();
  items.forEach((item) => {
    map.set(item.id, stableStringify(toCore(item)));
  });
  return map;
}

export function getDedupedValidSlices(db: AppDatabase, yearId: string, nowIso = '') {
  const yearList: AcademicYearPack[] =
    (db.academicYears || []).length > 0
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

  const classIds = new Set(db.classes.map((c) => c.id));
  const validStudents = db.students.filter((s) => classIds.has(s.classId));
  const studentIds = new Set(validStudents.map((s) => s.id));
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

  return {
    yearList,
    classes: db.classes,
    validStudents,
    validLogs,
    validAtt,
    validSheets,
    teachers: db.teachers,
    validAccounts,
    validBehavior,
    validDaily,
    validPrior,
    validReports,
    validAssignments,
    validSubmissions,
  };
}

export function buildSyncSignatureState(
  userId: string,
  yearId: string,
  db: AppDatabase,
  prevState?: SyncSignatureState,
  precomputedSlices?: ReturnType<typeof getDedupedValidSlices>
): SyncSignatureState {
  const s = precomputedSlices || getDedupedValidSlices(db, yearId);
  const prevRefs = prevState?.tableRefs;
  const classesUnchanged = Boolean(prevState && prevState.classesRef === db.classes);
  const studentsUnchanged = Boolean(prevState && prevState.studentsRef === db.students);

  const reuseOrBuild = <T extends { id: string }>(
    table: string,
    rawRef: readonly unknown[],
    items: T[],
    depsOk: boolean,
    toCore: (item: T) => Record<string, unknown>
  ): Map<string, string> => {
    if (prevState && depsOk && prevRefs && prevRefs[table] === rawRef && prevState.tables[table]) {
      return prevState.tables[table];
    }
    return buildYearSignatures(items, toCore);
  };

  return {
    profileSig: stableStringify(buildProfileCore(db, yearId)),
    classesRef: db.classes,
    studentsRef: db.students,
    tableRefs: {
      school_academic_years: db.academicYears,
      classrooms: db.classes,
      students: db.students,
      assignments: db.assignments,
      assignment_submissions: db.submissions,
      teaching_logs: db.teachingLogs,
      attendance_records: db.attendanceRecords,
      class_score_sheets: db.scoreSheets,
      school_teacher_accounts: db.teachers,
      class_access_accounts: db.accessAccounts,
      behavior_logs: db.behaviorLogs,
      class_daily_logs: db.classDailyLogs,
      student_prior_transcripts: db.priorTranscripts,
      homeroom_narrative_reports: db.homeroomReports,
    },
    tables: {
      school_academic_years: reuseOrBuild('school_academic_years', db.academicYears, s.yearList, true, (y) => ({
        id: y.id,
        label: y.label,
        locked: Boolean(y.locked),
      })),
      classrooms: reuseOrBuild('classrooms', db.classes, s.classes, true, (c) => classroomCoreRow(userId, c)),
      students: reuseOrBuild('students', db.students, s.validStudents, classesUnchanged, (st) => studentCoreRow(userId, st)),
      assignments: reuseOrBuild('assignments', db.assignments, s.validAssignments, classesUnchanged, (a) => assignmentCoreRow(userId, a)),
      assignment_submissions: reuseOrBuild('assignment_submissions', db.submissions, s.validSubmissions, classesUnchanged && studentsUnchanged, (sub) => submissionCoreRow(userId, sub)),
      teaching_logs: reuseOrBuild('teaching_logs', db.teachingLogs, s.validLogs, classesUnchanged, (l) => teachingLogCoreRow(userId, l)),
      attendance_records: reuseOrBuild('attendance_records', db.attendanceRecords, s.validAtt, classesUnchanged, (r) => attendanceCoreRow(userId, r)),
      class_score_sheets: reuseOrBuild('class_score_sheets', db.scoreSheets, s.validSheets, classesUnchanged, (sh) => scoreSheetCoreRow(userId, sh)),
      school_teacher_accounts: reuseOrBuild('school_teacher_accounts', db.teachers, s.teachers, true, (t) => teacherCoreRow(userId, t)),
      class_access_accounts: reuseOrBuild('class_access_accounts', db.accessAccounts, s.validAccounts, classesUnchanged, (a) => accessAccountCoreRow(userId, a)),
      behavior_logs: reuseOrBuild('behavior_logs', db.behaviorLogs, s.validBehavior, classesUnchanged && studentsUnchanged, (b) => behaviorLogCoreRow(userId, b)),
      class_daily_logs: reuseOrBuild('class_daily_logs', db.classDailyLogs, s.validDaily, classesUnchanged, (d) => classDailyLogCoreRow(userId, d)),
      student_prior_transcripts: reuseOrBuild('student_prior_transcripts', db.priorTranscripts, s.validPrior, classesUnchanged && studentsUnchanged, (p) => priorTranscriptCoreRow(userId, p)),
      homeroom_narrative_reports: reuseOrBuild('homeroom_narrative_reports', db.homeroomReports, s.validReports, classesUnchanged, (r) => homeroomReportCoreRow(userId, r)),
    },
  };
}

export function snapshotDatabaseCloudIds(db: AppDatabase, yearId: string): Record<string, Set<string>> {
  const s = getDedupedValidSlices(db, yearId);
  return {
    school_academic_years: new Set(s.yearList.map((x) => x.id)),
    classrooms: new Set(s.classes.map((x) => x.id)),
    students: new Set(s.validStudents.map((x) => x.id)),
    teaching_logs: new Set(s.validLogs.map((x) => x.id)),
    attendance_records: new Set(s.validAtt.map((x) => x.id)),
    assignments: new Set(s.validAssignments.map((x) => x.id)),
    assignment_submissions: new Set(s.validSubmissions.map((x) => x.id)),
    class_score_sheets: new Set(s.validSheets.map((x) => x.id)),
    school_teacher_accounts: new Set(s.teachers.map((x) => x.id)),
    class_access_accounts: new Set(s.validAccounts.map((x) => x.id)),
    behavior_logs: new Set(s.validBehavior.map((x) => x.id)),
    class_daily_logs: new Set(s.validDaily.map((x) => x.id)),
    student_prior_transcripts: new Set(s.validPrior.map((x) => x.id)),
    homeroom_narrative_reports: new Set(s.validReports.map((x) => x.id)),
  };
}

function recordSyncedState(
  userId: string,
  yearId: string,
  db: AppDatabase,
  options?: {
    loadedTables?: Iterable<string>;
    cloudUpdatedAt?: string;
    precomputedState?: SyncSignatureState;
  }
): void {
  const key = getSnapshotKey(userId, yearId);
  const prevState = lastSyncedStateByUser.get(key);
  lastSyncedStateByUser.set(
    key,
    options?.precomputedState || buildSyncSignatureState(userId, yearId, db, prevState)
  );

  let loadedSet = loadedTablesByUser.get(key);
  if (options?.loadedTables) {
    loadedSet = new Set(options.loadedTables);
    loadedTablesByUser.set(key, loadedSet);
  } else if (!loadedSet) {
    loadedSet = new Set([...CORE_LOADED_TABLES, ...OPTIONAL_YEAR_TABLES]);
    loadedTablesByUser.set(key, loadedSet);
  }

  const prevMeta = cloudMetaByUser.get(key);
  cloudMetaByUser.set(key, {
    cloudUpdatedAt:
      options?.cloudUpdatedAt !== undefined
        ? options.cloudUpdatedAt
        : prevMeta?.cloudUpdatedAt || '',
    loadedTables: Array.from(loadedSet),
  });
}

/**
 * Seeds diff-sync and lazy-load tracking directly from validated localStorage cache
 * when `fetchCloudSyncHeader` proves no remote changes occurred (0 data-table egress).
 */
export function seedCloudSyncBaseline(
  userId: string,
  yearId: string,
  db: AppDatabase,
  cloudUpdatedAt: string,
  loadedTables: string[]
): void {
  const cleanYear = normalizeAcademicYearId(yearId || db.activeAcademicYearId);
  recordSyncedState(userId, cleanYear, db, {
    cloudUpdatedAt,
    loadedTables: loadedTables.length > 0 ? loadedTables : [...CORE_LOADED_TABLES],
  });
}

export function filterChangedItems<T extends { id: string }>(
  items: T[],
  nextSigs: Map<string, string>,
  prevSigs: Map<string, string> | undefined,
  forceFull: boolean
): T[] {
  if (forceFull || !prevSigs) return items;
  return items.filter((item) => prevSigs.get(item.id) !== nextSigs.get(item.id));
}

/**
 * Executes ONLY explicitly user-initiated deletions from the persistent delete queue,
 * sequentially in child-before-parent order and chunked at 50 IDs per request.
 * Never infers deletions by diffing snapshots, so stale tabs/partial caches can never wipe cloud data.
 */
async function flushExplicitCloudDeletes(
  userId: string,
  yearId: string
): Promise<boolean> {
  if (!supabase) return false;
  const queue = readDeleteQueue(userId, yearId);
  const queuedTables = Object.keys(queue).filter((tbl) => (queue[tbl] || []).length > 0);
  if (queuedTables.length === 0) return false;

  const orderedTables = [
    ...SAFE_DELETE_ORDER.filter((t) => queuedTables.includes(t)),
    ...queuedTables.filter((t) => !(SAFE_DELETE_ORDER as readonly string[]).includes(t)),
  ];

  let deletedAny = false;
  for (const table of orderedTables) {
    const ids = Array.from(new Set((queue[table] || []).map(String).filter(Boolean)));
    for (let i = 0; i < ids.length; i += DELETE_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + DELETE_CHUNK_SIZE);
      if (YEAR_SCOPED_TABLES.has(table)) {
        const res = await runWithTransientRetry(() =>
          supabase!
            .from(table)
            .delete()
            .eq('teacher_id', userId)
            .eq('academic_year_id', yearId)
            .in('id', chunk)
        );
        if (isMissingYearColumnError(res.error)) {
          const fb = await runWithTransientRetry(() =>
            supabase!.from(table).delete().eq('teacher_id', userId).in('id', chunk)
          );
          if (isMissingTableError(fb.error)) {
            removeQueuedCloudDeletes(userId, yearId, table, chunk);
            continue;
          }
          assertNoSupabaseError(fb.error, `${table} delete`);
        } else if (isMissingTableError(res.error)) {
          removeQueuedCloudDeletes(userId, yearId, table, chunk);
          continue;
        } else {
          assertNoSupabaseError(res.error, `${table} delete`);
        }
      } else {
        const res = await runWithTransientRetry(() =>
          supabase!.from(table).delete().eq('teacher_id', userId).in('id', chunk)
        );
        if (table === 'school_academic_years' && isMissingTableError(res.error)) {
          removeQueuedCloudDeletes(userId, yearId, table, chunk);
          continue;
        }
        assertNoSupabaseError(res.error, `${table} delete`);
      }
      deletedAny = true;
      removeQueuedCloudDeletes(userId, yearId, table, chunk);
    }
  }

  return deletedAny;
}

// ==================== REALTIME SUBSCRIPTION & INCREMENTAL PATCHING ====================

/**
 * Realtime WebSocket streaming is intentionally disabled to prevent Postgres CDC egress spikes.
 * Sync relies on lightweight version-header checks, incremental diff pushes, and explicit pulls.
 */
export function subscribeToCloudRealtime(
  _userId: string,
  _onRemoteChange: (event: CloudRealtimeEvent) => void,
  onStatusChange?: (status: CloudRealtimeStatus) => void
): () => void {
  onStatusChange?.('disconnected');
  return () => {};
}

function upsertById<T extends { id: string }>(list: T[], nextItem: T): T[] {
  const idx = list.findIndex((item) => item.id === nextItem.id);
  if (idx === -1) return [...list, nextItem];
  const copy = [...list];
  copy[idx] = nextItem;
  return copy;
}

function removeById<T extends { id: string }>(list: T[], id: string): { next: T[]; removed: boolean } {
  const next = list.filter((item) => item.id !== id);
  return { next, removed: next.length !== list.length };
}

async function fetchSingleTableSlice(
  table: string,
  userId: string,
  yearId: string,
  nextDb: AppDatabase
): Promise<AppDatabase> {
  if (!supabase) return nextDb;
  if (table === 'teacher_profiles') {
    const { data, error } = await supabase
      .from('teacher_profiles')
      .select('*')
      .eq('teacher_id', userId)
      .maybeSingle();
    if (!error && data) {
      return {
        ...nextDb,
        settings: {
          ...nextDb.settings,
          schoolName: String(data.school_name || ''),
          departmentName: String(data.department_name || ''),
          departmentLine2:
            extractDepartmentLine2FromProfileJson(data.typography_settings) ??
            nextDb.settings.departmentLine2,
          teacherName: String(data.teacher_name || ''),
          teacherPhone: String(data.teacher_phone || ''),
          principalName: String(data.principal_name || ''),
          provinceOrCity: String(data.province_or_city || ''),
          typography: normalizeAppTypography(
            data.typography_settings as AppDatabase['settings']['typography']
          ),
          navMenu: extractNavMenuFromProfileJson(data.typography_settings) ?? nextDb.settings.navMenu,
          editLocks: extractEditLocksFromProfileJson(data.typography_settings) ?? nextDb.settings.editLocks,
        },
      };
    }
    return nextDb;
  }

  if (table === 'school_academic_years') {
    const res = await runWithTransientRetry(() =>
      supabase!.from('school_academic_years').select('*').eq('teacher_id', userId).order('created_at')
    );
    if (res.error) {
      if (isMissingTableError(res.error)) return nextDb;
      assertNoSupabaseError(res.error, 'school_academic_years');
    }
    if (Array.isArray(res.data)) {
      return { ...nextDb, academicYears: res.data.map((r) => mapAcademicYearRow(r)) };
    }
    return nextDb;
  }

  if (table === 'school_teacher_accounts') {
    const res = await runWithTransientRetry(() =>
      supabase!.from('school_teacher_accounts').select('*').eq('teacher_id', userId)
    );
    if (res.error) {
      if (isMissingTableError(res.error)) return nextDb;
      assertNoSupabaseError(res.error, 'school_teacher_accounts');
    }
    if (Array.isArray(res.data)) {
      const validIds = new Set(nextDb.classes.map((c) => c.id));
      return { ...nextDb, teachers: res.data.map((r) => mapTeacherRow(r, validIds, yearId)) };
    }
    return nextDb;
  }

  const orderMap: Record<string, [string | undefined, boolean]> = {
    classrooms: ['created_at', true],
    students: ['created_at', true],
    teaching_logs: ['taught_date', false],
    attendance_records: ['att_date', false],
    assignments: ['due_date', false],
    behavior_logs: ['log_date', false],
    class_daily_logs: ['log_date', false],
  };
  const [orderCol, asc] = orderMap[table] || [undefined, true];
  const res = await fetchYearRows(table, userId, yearId, orderCol, asc);
  if (res.error) {
    if (isMissingTableError(res.error)) return nextDb;
    assertNoSupabaseError(res.error, table);
  }
  const rows = res.data || [];

  switch (table) {
    case 'classrooms':
      return { ...nextDb, classes: rows.map((r, idx) => mapClassroomRow(r, idx)) };
    case 'students':
      return { ...nextDb, students: rows.map(mapStudentRow) };
    case 'teaching_logs':
      return { ...nextDb, teachingLogs: rows.map(mapTeachingLogRow) };
    case 'attendance_records':
      return { ...nextDb, attendanceRecords: rows.map(mapAttendanceRow) };
    case 'assignments':
      return { ...nextDb, assignments: rows.map(mapAssignmentRow) };
    case 'assignment_submissions':
      return { ...nextDb, submissions: rows.map(mapSubmissionRow) };
    case 'class_score_sheets':
      return { ...nextDb, scoreSheets: rows.map(mapScoreSheetRow) };
    case 'class_access_accounts':
      return { ...nextDb, accessAccounts: rows.map(mapAccessAccountRow) };
    case 'behavior_logs':
      return { ...nextDb, behaviorLogs: rows.map(mapBehaviorLogRow) };
    case 'class_daily_logs':
      return { ...nextDb, classDailyLogs: rows.map(mapClassDailyLogRow) };
    case 'student_prior_transcripts':
      return { ...nextDb, priorTranscripts: rows.map(mapPriorTranscriptRow) };
    case 'homeroom_narrative_reports':
      return { ...nextDb, homeroomReports: rows.map(mapHomeroomReportRow) };
    default:
      return nextDb;
  }
}

/**
 * Applies buffered Supabase Realtime row events directly to `currentDb` in memory.
 * Only falls back to refetching the single affected table when a payload is incomplete,
 * avoiding full 15-table `fetchCloudDatabase()` downloads on every change.
 */
export async function applyCloudRealtimeEvents(
  userId: string,
  currentDb: AppDatabase,
  events: CloudRealtimeEvent[]
): Promise<{ db: AppDatabase; changed: boolean }> {
  if (events.length === 0) return { db: currentDb, changed: false };

  const yearId = normalizeAcademicYearId(currentDb.activeAcademicYearId || currentDb.settings.academicYear);
  const snapshotKey = getSnapshotKey(userId, yearId);
  const prevState = lastSyncedStateByUser.get(snapshotKey);
  const loadedSet = loadedTablesByUser.get(snapshotKey);
  let nextDb: AppDatabase = { ...currentDb };
  let changed = false;
  const fallbackTables = new Set<string>();
  const validClassIdSet = new Set(nextDb.classes.map((c) => c.id));

  for (const ev of events) {
    const { table, eventType, newRow, oldRow } = ev;
    if (
      loadedSet &&
      (OPTIONAL_YEAR_TABLES as readonly string[]).includes(table) &&
      !loadedSet.has(table)
    ) {
      continue;
    }

    if (eventType === 'DELETE') {
      const deletedId = oldRow?.id ? String(oldRow.id) : '';
      if (!deletedId) {
        if (table !== 'teacher_profiles') fallbackTables.add(table);
        continue;
      }
      let res: { next: unknown[]; removed: boolean } = { next: [], removed: false };
      switch (table) {
        case 'school_academic_years': {
          const r = removeById(nextDb.academicYears, deletedId);
          nextDb.academicYears = r.next;
          res = r;
          break;
        }
        case 'school_teacher_accounts': {
          const r = removeById(nextDb.teachers, deletedId);
          nextDb.teachers = r.next;
          res = r;
          break;
        }
        case 'classrooms': {
          const r = removeById(nextDb.classes, deletedId);
          nextDb.classes = r.next;
          validClassIdSet.delete(deletedId);
          res = r;
          break;
        }
        case 'students': {
          const r = removeById(nextDb.students, deletedId);
          nextDb.students = r.next;
          res = r;
          break;
        }
        case 'teaching_logs': {
          const r = removeById(nextDb.teachingLogs, deletedId);
          nextDb.teachingLogs = r.next;
          res = r;
          break;
        }
        case 'attendance_records': {
          const r = removeById(nextDb.attendanceRecords, deletedId);
          nextDb.attendanceRecords = r.next;
          res = r;
          break;
        }
        case 'assignments': {
          const r = removeById(nextDb.assignments, deletedId);
          nextDb.assignments = r.next;
          res = r;
          break;
        }
        case 'assignment_submissions': {
          const r = removeById(nextDb.submissions, deletedId);
          nextDb.submissions = r.next;
          res = r;
          break;
        }
        case 'class_score_sheets': {
          const r = removeById(nextDb.scoreSheets, deletedId);
          nextDb.scoreSheets = r.next;
          res = r;
          break;
        }
        case 'class_access_accounts': {
          const r = removeById(nextDb.accessAccounts, deletedId);
          nextDb.accessAccounts = r.next;
          res = r;
          break;
        }
        case 'behavior_logs': {
          const r = removeById(nextDb.behaviorLogs, deletedId);
          nextDb.behaviorLogs = r.next;
          res = r;
          break;
        }
        case 'class_daily_logs': {
          const r = removeById(nextDb.classDailyLogs, deletedId);
          nextDb.classDailyLogs = r.next;
          res = r;
          break;
        }
        case 'student_prior_transcripts': {
          const r = removeById(nextDb.priorTranscripts, deletedId);
          nextDb.priorTranscripts = r.next;
          res = r;
          break;
        }
        case 'homeroom_narrative_reports': {
          const r = removeById(nextDb.homeroomReports, deletedId);
          nextDb.homeroomReports = r.next;
          res = r;
          break;
        }
        default:
          break;
      }
      if (res.removed) changed = true;
      continue;
    }

    if (!newRow || Object.keys(newRow).length === 0) {
      fallbackTables.add(table);
      continue;
    }

    if (
      YEAR_SCOPED_TABLES.has(table) &&
      newRow.academic_year_id &&
      normalizeAcademicYearId(String(newRow.academic_year_id)) !== yearId
    ) {
      continue;
    }

    if (table === 'teacher_profiles') {
      const activeMeta = nextDb.academicYears.find((y) => y.id === yearId);
      const nextSettings = {
        ...nextDb.settings,
        schoolName: String(newRow.school_name || ''),
        departmentName: String(newRow.department_name || ''),
        departmentLine2:
          extractDepartmentLine2FromProfileJson(newRow.typography_settings) ??
          nextDb.settings.departmentLine2,
        teacherName: String(newRow.teacher_name || ''),
        teacherPhone: String(newRow.teacher_phone || ''),
        principalName: String(newRow.principal_name || ''),
        academicYear:
          activeMeta?.label ||
          String(newRow.academic_year || toKhmerYearDigits(yearId)),
        provinceOrCity: String(newRow.province_or_city || ''),
        typography: normalizeAppTypography(
          newRow.typography_settings as AppDatabase['settings']['typography']
        ),
        navMenu: extractNavMenuFromProfileJson(newRow.typography_settings) ?? nextDb.settings.navMenu,
        editLocks: extractEditLocksFromProfileJson(newRow.typography_settings) ?? nextDb.settings.editLocks,
      };
      const candidateProfileSig = stableStringify(
        buildProfileCore({ ...nextDb, settings: nextSettings }, yearId)
      );
      if (prevState && prevState.profileSig === candidateProfileSig) continue;
      nextDb.settings = nextSettings;
      changed = true;
      continue;
    }

    const rowId = String(newRow.id || '');
    if (!rowId) {
      fallbackTables.add(table);
      continue;
    }
    const prevTableSigs = prevState?.tables[table];

    switch (table) {
      case 'school_academic_years': {
        const mapped = mapAcademicYearRow(newRow);
        const sig = stableStringify({ id: mapped.id, label: mapped.label, locked: Boolean(mapped.locked) });
        if (prevTableSigs?.get(rowId) === sig) break;
        const existing = nextDb.academicYears.find((y) => y.id === mapped.id);
        nextDb.academicYears = upsertById(nextDb.academicYears, {
          ...mapped,
          activeClassId: existing?.activeClassId ?? mapped.activeClassId,
        });
        changed = true;
        break;
      }
      case 'school_teacher_accounts': {
        const mapped = mapTeacherRow(newRow, validClassIdSet, yearId);
        const sig = stableStringify(teacherCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.teachers = upsertById(nextDb.teachers, mapped);
        changed = true;
        break;
      }
      case 'classrooms': {
        const existingIdx = nextDb.classes.findIndex((c) => c.id === rowId);
        const mapped = mapClassroomRow(newRow, existingIdx >= 0 ? existingIdx : nextDb.classes.length);
        const sig = stableStringify(classroomCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.classes = upsertById(nextDb.classes, mapped);
        validClassIdSet.add(mapped.id);
        changed = true;
        break;
      }
      case 'students': {
        const mapped = mapStudentRow(newRow);
        const sig = stableStringify(studentCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.students = upsertById(nextDb.students, mapped);
        changed = true;
        break;
      }
      case 'teaching_logs': {
        const mapped = mapTeachingLogRow(newRow);
        const sig = stableStringify(teachingLogCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.teachingLogs = upsertById(nextDb.teachingLogs, mapped);
        changed = true;
        break;
      }
      case 'attendance_records': {
        const mapped = mapAttendanceRow(newRow);
        const sig = stableStringify(attendanceCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.attendanceRecords = upsertById(nextDb.attendanceRecords, mapped);
        changed = true;
        break;
      }
      case 'assignments': {
        const mapped = mapAssignmentRow(newRow);
        const sig = stableStringify(assignmentCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.assignments = upsertById(nextDb.assignments, mapped);
        changed = true;
        break;
      }
      case 'assignment_submissions': {
        const mapped = mapSubmissionRow(newRow);
        const sig = stableStringify(submissionCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.submissions = upsertById(nextDb.submissions, mapped);
        changed = true;
        break;
      }
      case 'class_score_sheets': {
        const mapped = mapScoreSheetRow(newRow);
        const sig = stableStringify(scoreSheetCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.scoreSheets = upsertById(nextDb.scoreSheets, mapped);
        changed = true;
        break;
      }
      case 'class_access_accounts': {
        const mapped = mapAccessAccountRow(newRow);
        const sig = stableStringify(accessAccountCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        const filtered = nextDb.accessAccounts.filter(
          (a) =>
            a.id === mapped.id ||
            !(a.classId === mapped.classId && a.leaderPosition === mapped.leaderPosition)
        );
        nextDb.accessAccounts = upsertById(filtered, mapped);
        changed = true;
        break;
      }
      case 'behavior_logs': {
        const mapped = mapBehaviorLogRow(newRow);
        const sig = stableStringify(behaviorLogCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.behaviorLogs = upsertById(nextDb.behaviorLogs, mapped);
        changed = true;
        break;
      }
      case 'class_daily_logs': {
        const mapped = mapClassDailyLogRow(newRow);
        const sig = stableStringify(classDailyLogCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.classDailyLogs = upsertById(nextDb.classDailyLogs, mapped);
        changed = true;
        break;
      }
      case 'student_prior_transcripts': {
        const mapped = mapPriorTranscriptRow(newRow);
        const sig = stableStringify(priorTranscriptCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.priorTranscripts = upsertById(nextDb.priorTranscripts, mapped);
        changed = true;
        break;
      }
      case 'homeroom_narrative_reports': {
        const mapped = mapHomeroomReportRow(newRow);
        const sig = stableStringify(homeroomReportCoreRow(userId, mapped));
        if (prevTableSigs?.get(rowId) === sig) break;
        nextDb.homeroomReports = upsertById(nextDb.homeroomReports, mapped);
        changed = true;
        break;
      }
      default:
        break;
    }
  }

  for (const tbl of fallbackTables) {
    nextDb = await fetchSingleTableSlice(tbl, userId, yearId, nextDb);
    changed = true;
  }

  if (changed) {
    recordSyncedState(userId, yearId, nextDb);
  }
  return { db: nextDb, changed };
}

/**
 * Ultra-lightweight (~150 bytes) version header check on `teacher_profiles`
 * so page reloads with unchanged cloud state avoid re-fetching all data tables.
 */
export async function fetchCloudSyncHeader(userId: string): Promise<CloudSyncHeader | null> {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) return null;

  const { data, error } = await supabase
    .from('teacher_profiles')
    .select('active_academic_year_id, updated_at')
    .eq('teacher_id', userId)
    .maybeSingle();

  if (error && (error.code === '42703' || error.message?.includes('active_academic_year_id'))) {
    const fb = await supabase
      .from('teacher_profiles')
      .select('updated_at')
      .eq('teacher_id', userId)
      .maybeSingle();
    if (fb.error || !fb.data) return null;
    return {
      updatedAt: String(fb.data.updated_at || ''),
      activeAcademicYearId: '',
    };
  }
  if (error || !data) return null;

  return {
    updatedAt: String(data.updated_at || ''),
    activeAcademicYearId: data.active_academic_year_id
      ? normalizeAcademicYearId(String(data.active_academic_year_id))
      : '',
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

export interface FetchCloudDatabaseOptions {
  /** Optional subset of OPTIONAL_YEAR_TABLES to fetch now; omitted lazy tables keep fallback/empty slices until opened. */
  tables?: string[];
  /** Existing cached database used to preserve unloaded lazy table slices in memory without losing local cache. */
  fallbackBaseDb?: AppDatabase | null;
}

export async function fetchCloudDatabase(
  userId: string,
  requestedYearId?: string,
  options?: FetchCloudDatabaseOptions
): Promise<AppDatabase | null> {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('សម័យចូលគណនី Supabase Auth មិនត្រឹមត្រូវ ឬផុតកំណត់។ សូមចេញហើយចូលគណនីម្ដងទៀត។');
  }

  const [profileRes, yearsRes, teachersRes] = await Promise.all([
    runWithTransientRetry(() =>
      supabase!.from('teacher_profiles').select('*').eq('teacher_id', userId).maybeSingle()
    ),
    runWithTransientRetry(() =>
      supabase!.from('school_academic_years').select('*').eq('teacher_id', userId).order('created_at')
    ),
    runWithTransientRetry(() =>
      supabase!.from('school_teacher_accounts').select('*').eq('teacher_id', userId)
    ),
  ]);

  if (profileRes.error && profileRes.error.code !== 'PGRST116') {
    assertNoSupabaseError(profileRes.error, 'teacher_profiles');
  }
  if (yearsRes.error && !isMissingTableError(yearsRes.error)) {
    assertNoSupabaseError(yearsRes.error, 'school_academic_years');
  }
  if (teachersRes.error && !isMissingTableError(teachersRes.error)) {
    assertNoSupabaseError(teachersRes.error, 'school_teacher_accounts');
  }

  const prof = profileRes.data;
  const rawYearRows = !yearsRes.error && Array.isArray(yearsRes.data) ? yearsRes.data : [];
  const academicYears: AcademicYearPack[] = rawYearRows.map((y) => mapAcademicYearRow(y));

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

  const requestedSet = options?.tables ? new Set(options.tables) : null;
  const shouldLoad = (table: string) => !requestedSet || requestedSet.has(table);
  const emptyRes = { data: [] as Record<string, unknown>[], error: null };

  // Merged Wave 2 + Wave 3 into ONE single parallel round-trip
  const [
    classesRes,
    studentsRes,
    logsRes,
    attRes,
    asgRes,
    subRes,
    sheetsRes,
    accRes,
    behRes,
    dailyRes,
    priorRes,
    hrRes,
  ] = await Promise.all([
    fetchYearRows('classrooms', userId, resolvedActiveYearId, 'created_at', true),
    fetchYearRows('students', userId, resolvedActiveYearId, 'created_at', true),
    shouldLoad('teaching_logs')
      ? fetchYearRows('teaching_logs', userId, resolvedActiveYearId, 'taught_date', false)
      : Promise.resolve(emptyRes),
    shouldLoad('attendance_records')
      ? fetchYearRows('attendance_records', userId, resolvedActiveYearId, 'att_date', false)
      : Promise.resolve(emptyRes),
    shouldLoad('assignments')
      ? fetchYearRows('assignments', userId, resolvedActiveYearId, 'due_date', false)
      : Promise.resolve(emptyRes),
    shouldLoad('assignment_submissions')
      ? fetchYearRows('assignment_submissions', userId, resolvedActiveYearId)
      : Promise.resolve(emptyRes),
    shouldLoad('class_score_sheets')
      ? fetchYearRows('class_score_sheets', userId, resolvedActiveYearId)
      : Promise.resolve(emptyRes),
    fetchYearRows('class_access_accounts', userId, resolvedActiveYearId),
    shouldLoad('behavior_logs')
      ? fetchYearRows('behavior_logs', userId, resolvedActiveYearId, 'log_date', false)
      : Promise.resolve(emptyRes),
    shouldLoad('class_daily_logs')
      ? fetchYearRows('class_daily_logs', userId, resolvedActiveYearId, 'log_date', false)
      : Promise.resolve(emptyRes),
    shouldLoad('student_prior_transcripts')
      ? fetchYearRows('student_prior_transcripts', userId, resolvedActiveYearId)
      : Promise.resolve(emptyRes),
    shouldLoad('homeroom_narrative_reports')
      ? fetchYearRows('homeroom_narrative_reports', userId, resolvedActiveYearId)
      : Promise.resolve(emptyRes),
  ]);

  assertNoSupabaseError(classesRes.error, 'classrooms');
  assertNoSupabaseError(studentsRes.error, 'students');
  if (accRes.error && !isMissingTableError(accRes.error)) {
    assertNoSupabaseError(accRes.error, 'class_access_accounts');
  }
  const optionalChecks: Array<[string, { error: { message: string; code?: string } | null }]> = [
    ['teaching_logs', logsRes],
    ['attendance_records', attRes],
    ['assignments', asgRes],
    ['assignment_submissions', subRes],
    ['class_score_sheets', sheetsRes],
    ['behavior_logs', behRes],
    ['class_daily_logs', dailyRes],
    ['student_prior_transcripts', priorRes],
    ['homeroom_narrative_reports', hrRes],
  ];
  for (const [tbl, res] of optionalChecks) {
    if (shouldLoad(tbl) && res.error && !isMissingTableError(res.error)) {
      assertNoSupabaseError(res.error, tbl);
    }
  }
  const classRows = classesRes.data ?? [];
  const hasAnyCloudData =
    Boolean(prof) ||
    classRows.length > 0 ||
    rawYearRows.length > 0 ||
    Boolean(!teachersRes.error && teachersRes.data && teachersRes.data.length > 0);
  if (!hasAnyCloudData) {
    return null;
  }

  const fb =
    options?.fallbackBaseDb &&
    normalizeAcademicYearId(options.fallbackBaseDb.activeAcademicYearId) === resolvedActiveYearId
      ? options.fallbackBaseDb
      : null;

  const classes: Classroom[] = classRows.map((row, idx) => mapClassroomRow(row, idx));
  const validClassIdSet = new Set(classes.map((c) => c.id));
  const teachers: TeacherAccount[] = (!teachersRes.error && teachersRes.data ? teachersRes.data : []).map((row) =>
    mapTeacherRow(row, validClassIdSet, resolvedActiveYearId)
  );
  const students: Student[] = (studentsRes.data || []).map(mapStudentRow);
  const teachingLogs: TeachingLog[] = shouldLoad('teaching_logs')
    ? (logsRes.data || []).map(mapTeachingLogRow)
    : fb?.teachingLogs || [];
  const attendanceRecords: AttendanceRecord[] = shouldLoad('attendance_records')
    ? (attRes.data || []).map(mapAttendanceRow)
    : fb?.attendanceRecords || [];
  const assignments: Assignment[] = shouldLoad('assignments')
    ? (asgRes.data || []).map(mapAssignmentRow)
    : fb?.assignments || [];
  const submissions: AssignmentSubmission[] = shouldLoad('assignment_submissions')
    ? (subRes.data || []).map(mapSubmissionRow)
    : fb?.submissions || [];
  const scoreSheets: ClassScoreSheet[] = shouldLoad('class_score_sheets')
    ? (sheetsRes.data || []).map(mapScoreSheetRow)
    : fb?.scoreSheets || [];
  const accessAccounts: ClassAccessAccount[] = (!accRes.error && accRes.data ? accRes.data : []).map(
    mapAccessAccountRow
  );
  const behaviorLogs: BehaviorLog[] = shouldLoad('behavior_logs')
    ? (!behRes.error && behRes.data ? behRes.data : []).map(mapBehaviorLogRow)
    : fb?.behaviorLogs || [];
  const classDailyLogs: ClassDailyLog[] = shouldLoad('class_daily_logs')
    ? (!dailyRes.error && dailyRes.data ? dailyRes.data : []).map(mapClassDailyLogRow)
    : fb?.classDailyLogs || [];
  const priorTranscripts: PriorYearTranscript[] = shouldLoad('student_prior_transcripts')
    ? (!priorRes.error && priorRes.data ? priorRes.data : []).map(mapPriorTranscriptRow)
    : fb?.priorTranscripts || [];
  const homeroomReports: HomeroomNarrativeReport[] = shouldLoad('homeroom_narrative_reports')
    ? (!hrRes.error && hrRes.data ? hrRes.data : []).map(mapHomeroomReportRow)
    : fb?.homeroomReports || [];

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
      departmentLine2: extractDepartmentLine2FromProfileJson(prof?.typography_settings),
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
      navMenu: extractNavMenuFromProfileJson(prof?.typography_settings),
      editLocks: extractEditLocksFromProfileJson(prof?.typography_settings),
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

  const loadedTables = [
    ...CORE_LOADED_TABLES,
    ...OPTIONAL_YEAR_TABLES.filter((t) => shouldLoad(t)),
  ];
  recordSyncedState(userId, resolvedActiveYearId, result, {
    loadedTables,
    cloudUpdatedAt: String(prof?.updated_at || ''),
  });
  return result;
}

/**
 * Single-wave Delta Sync for fast reloads & focus refreshes:
 * Fetches small structural tables + ONLY rows modified since `sinceUpdatedAt` (minus 2m clock cushion),
 * using 0-byte HEAD count checks on heavy tables to detect remote deletions automatically.
 */
export async function fetchCloudDeltaUpdate(
  userId: string,
  baseDb: AppDatabase,
  sinceUpdatedAt: string,
  requiredTables: string[] = [],
  knownLoadedTables: string[] = []
): Promise<AppDatabase | null> {
  if (!supabase) return null;
  const safeSinceIso = computeSafeSinceIso(sinceUpdatedAt);
  if (!safeSinceIso) {
    return fetchCloudDatabase(userId, baseDb.activeAcademicYearId, {
      tables: requiredTables,
      fallbackBaseDb: baseDb,
    });
  }

  const yearId = normalizeAcademicYearId(
    baseDb.activeAcademicYearId || baseDb.settings.academicYear
  );
  const loadedBefore = new Set<string>([...CORE_LOADED_TABLES, ...knownLoadedTables]);
  const targetOptional = new Set<string>([
    ...knownLoadedTables.filter((t) => (OPTIONAL_YEAR_TABLES as readonly string[]).includes(t)),
    ...requiredTables.filter((t) => (OPTIONAL_YEAR_TABLES as readonly string[]).includes(t)),
  ]);
  const emptyRes = { data: [] as Record<string, unknown>[], error: null };

  const shouldDelta = (tbl: string) => targetOptional.has(tbl) && loadedBefore.has(tbl);
  const shouldFullOptional = (tbl: string) => targetOptional.has(tbl) && !loadedBefore.has(tbl);
  const loadOpt = (tbl: string, orderCol?: string, ascending = true) =>
    shouldDelta(tbl)
      ? fetchYearRows(tbl, userId, yearId, orderCol, ascending, safeSinceIso)
      : shouldFullOptional(tbl)
      ? fetchYearRows(tbl, userId, yearId, orderCol, ascending)
      : Promise.resolve(emptyRes);

  const [
    profileRes,
    yearsRes,
    teachersRes,
    classesRes,
    accRes,
    studentsDeltaRes,
    studentsCount,
    attRes,
    attCount,
    sheetsRes,
    sheetsCount,
    logsRes,
    asgRes,
    subRes,
    behRes,
    dailyRes,
    priorRes,
    hrRes,
  ] = await Promise.all([
    runWithTransientRetry(() =>
      supabase!.from('teacher_profiles').select('*').eq('teacher_id', userId).maybeSingle()
    ),
    runWithTransientRetry(() =>
      supabase!.from('school_academic_years').select('*').eq('teacher_id', userId).order('created_at')
    ),
    runWithTransientRetry(() =>
      supabase!.from('school_teacher_accounts').select('*').eq('teacher_id', userId)
    ),
    fetchYearRows('classrooms', userId, yearId, 'created_at', true),
    fetchYearRows('class_access_accounts', userId, yearId),
    fetchYearRows('students', userId, yearId, 'created_at', true, safeSinceIso),
    fetchYearCount('students', userId, yearId),
    loadOpt('attendance_records', 'att_date', false),
    shouldDelta('attendance_records')
      ? fetchYearCount('attendance_records', userId, yearId)
      : Promise.resolve(null),
    loadOpt('class_score_sheets'),
    shouldDelta('class_score_sheets')
      ? fetchYearCount('class_score_sheets', userId, yearId)
      : Promise.resolve(null),
    loadOpt('teaching_logs', 'taught_date', false),
    loadOpt('assignments', 'due_date', false),
    loadOpt('assignment_submissions'),
    // behavior_logs & class_daily_logs have no updated_at column -> fetch directly when loaded/needed
    targetOptional.has('behavior_logs')
      ? fetchYearRows('behavior_logs', userId, yearId, 'log_date', false)
      : Promise.resolve(emptyRes),
    targetOptional.has('class_daily_logs')
      ? fetchYearRows('class_daily_logs', userId, yearId, 'log_date', false)
      : Promise.resolve(emptyRes),
    loadOpt('student_prior_transcripts'),
    loadOpt('homeroom_narrative_reports'),
  ]);

  if (profileRes.error && profileRes.error.code !== 'PGRST116') {
    assertNoSupabaseError(profileRes.error, 'teacher_profiles');
  }
  const prof = profileRes.data;
  const remoteActiveYearId = normalizeAcademicYearId(
    String(prof?.active_academic_year_id || yearId)
  );
  // If Admin switched the active academic year from another device, run a clean full load
  if (remoteActiveYearId !== yearId) {
    return fetchCloudDatabase(userId, remoteActiveYearId, {
      tables: requiredTables,
    });
  }

  assertNoSupabaseError(classesRes.error, 'classrooms');
  assertNoSupabaseError(studentsDeltaRes.error, 'students');

  // If 0-byte count checks reveal remote deletions on heavy tables, refetch ONLY those tables in full
  const needFullStudents =
    typeof studentsCount === 'number' && studentsCount < baseDb.students.length;
  const needFullAtt =
    shouldDelta('attendance_records') &&
    typeof attCount === 'number' &&
    attCount < baseDb.attendanceRecords.length;
  const needFullSheets =
    shouldDelta('class_score_sheets') &&
    typeof sheetsCount === 'number' &&
    sheetsCount < baseDb.scoreSheets.length;

  const [fullStudentsRes, fullAttRes, fullSheetsRes] = await Promise.all([
    needFullStudents
      ? fetchYearRows('students', userId, yearId, 'created_at', true)
      : Promise.resolve(null),
    needFullAtt
      ? fetchYearRows('attendance_records', userId, yearId, 'att_date', false)
      : Promise.resolve(null),
    needFullSheets
      ? fetchYearRows('class_score_sheets', userId, yearId)
      : Promise.resolve(null),
  ]);

  const rawYearRows = !yearsRes.error && Array.isArray(yearsRes.data) ? yearsRes.data : [];
  const academicYears: AcademicYearPack[] =
    rawYearRows.length > 0 ? rawYearRows.map(mapAcademicYearRow) : baseDb.academicYears;
  const classes: Classroom[] = (classesRes.data || []).map((row, idx) => mapClassroomRow(row, idx));
  const validClassIdSet = new Set(classes.map((c) => c.id));
  const teachers: TeacherAccount[] =
    !teachersRes.error && Array.isArray(teachersRes.data)
      ? teachersRes.data.map((row) => mapTeacherRow(row, validClassIdSet, yearId))
      : baseDb.teachers;
  const accessAccounts: ClassAccessAccount[] =
    !accRes.error && Array.isArray(accRes.data)
      ? accRes.data.map(mapAccessAccountRow)
      : baseDb.accessAccounts;

  const students: Student[] = fullStudentsRes
    ? (fullStudentsRes.data || []).map(mapStudentRow)
    : mergeById(baseDb.students, (studentsDeltaRes.data || []).map(mapStudentRow));

  const mergeOpt = <T extends { id: string }>(
    tbl: string,
    base: T[],
    rows: Record<string, unknown>[],
    mapper: (row: Record<string, unknown>) => T
  ): T[] => {
    if (!targetOptional.has(tbl)) return base;
    const mapped = rows.map(mapper);
    return loadedBefore.has(tbl) ? mergeById(base, mapped) : mapped;
  };

  const attendanceRecords: AttendanceRecord[] = fullAttRes
    ? (fullAttRes.data || []).map(mapAttendanceRow)
    : mergeOpt('attendance_records', baseDb.attendanceRecords, attRes.data || [], mapAttendanceRow);

  const scoreSheets: ClassScoreSheet[] = fullSheetsRes
    ? (fullSheetsRes.data || []).map(mapScoreSheetRow)
    : mergeOpt('class_score_sheets', baseDb.scoreSheets, sheetsRes.data || [], mapScoreSheetRow);

  const teachingLogs = mergeOpt('teaching_logs', baseDb.teachingLogs, logsRes.data || [], mapTeachingLogRow);
  const assignments = mergeOpt('assignments', baseDb.assignments, asgRes.data || [], mapAssignmentRow);
  const submissions = mergeOpt(
    'assignment_submissions',
    baseDb.submissions,
    subRes.data || [],
    mapSubmissionRow
  );
  const behaviorLogs = targetOptional.has('behavior_logs') && !behRes.error
    ? (behRes.data || []).map(mapBehaviorLogRow)
    : baseDb.behaviorLogs;
  const classDailyLogs = targetOptional.has('class_daily_logs') && !dailyRes.error
    ? (dailyRes.data || []).map(mapClassDailyLogRow)
    : baseDb.classDailyLogs;
  const priorTranscripts = mergeOpt(
    'student_prior_transcripts',
    baseDb.priorTranscripts,
    priorRes.data || [],
    mapPriorTranscriptRow
  );
  const homeroomReports = mergeOpt(
    'homeroom_narrative_reports',
    baseDb.homeroomReports,
    hrRes.data || [],
    mapHomeroomReportRow
  );

  const activeYearMeta = academicYears.find((y) => y.id === yearId);
  const activeClassId =
    baseDb.activeClassId && classes.some((c) => c.id === baseDb.activeClassId)
      ? baseDb.activeClassId
      : classes[0]?.id || '';

  const merged: AppDatabase = {
    activeAcademicYearId: yearId,
    academicYears: academicYears.map((y) =>
      y.id === yearId ? { ...y, activeClassId } : y
    ),
    settings: prof
      ? {
          schoolName: String(prof.school_name || ''),
          departmentName: String(prof.department_name || ''),
          departmentLine2: extractDepartmentLine2FromProfileJson(prof.typography_settings),
          teacherName: String(prof.teacher_name || ''),
          teacherPhone: String(prof.teacher_phone || ''),
          principalName: String(prof.principal_name || ''),
          academicYear:
            activeYearMeta?.label || String(prof.academic_year || toKhmerYearDigits(yearId)),
          provinceOrCity: String(prof.province_or_city || ''),
          typography: normalizeAppTypography(
            prof.typography_settings as AppDatabase['settings']['typography']
          ),
          navMenu: extractNavMenuFromProfileJson(prof.typography_settings),
          editLocks: extractEditLocksFromProfileJson(prof.typography_settings),
        }
      : baseDb.settings,
    activeClassId,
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

  const nextLoaded = Array.from(new Set([...loadedBefore, ...targetOptional]));
  recordSyncedState(userId, yearId, merged, {
    loadedTables: nextLoaded,
    cloudUpdatedAt: String(prof?.updated_at || sinceUpdatedAt),
  });
  return merged;
}

/**
 * Lazy-loads only the requested optional tables not yet hydrated for `(userId, yearId)`.
 */
export async function fetchMissingCloudTables(
  userId: string,
  currentDb: AppDatabase,
  requiredTables: string[]
): Promise<{ db: AppDatabase; fetchedTables: string[] }> {
  if (!supabase || requiredTables.length === 0) {
    return { db: currentDb, fetchedTables: [] };
  }
  const yearId = normalizeAcademicYearId(currentDb.activeAcademicYearId || currentDb.settings.academicYear);
  const key = getSnapshotKey(userId, yearId);
  const loadedSet = loadedTablesByUser.get(key) || new Set<string>(CORE_LOADED_TABLES);
  const missing = Array.from(new Set(requiredTables)).filter((t) => !loadedSet.has(t));
  if (missing.length === 0) {
    return { db: currentDb, fetchedTables: [] };
  }

  let nextDb: AppDatabase = { ...currentDb };
  const results = await Promise.all(
    missing.map(async (tbl) => ({
      table: tbl,
      patched: await fetchSingleTableSlice(tbl, userId, yearId, nextDb),
    }))
  );

  for (const { table, patched } of results) {
    switch (table) {
      case 'teaching_logs':
        nextDb.teachingLogs = patched.teachingLogs;
        break;
      case 'attendance_records':
        nextDb.attendanceRecords = patched.attendanceRecords;
        break;
      case 'assignments':
        nextDb.assignments = patched.assignments;
        break;
      case 'assignment_submissions':
        nextDb.submissions = patched.submissions;
        break;
      case 'class_score_sheets':
        nextDb.scoreSheets = patched.scoreSheets;
        break;
      case 'behavior_logs':
        nextDb.behaviorLogs = patched.behaviorLogs;
        break;
      case 'class_daily_logs':
        nextDb.classDailyLogs = patched.classDailyLogs;
        break;
      case 'student_prior_transcripts':
        nextDb.priorTranscripts = patched.priorTranscripts;
        break;
      case 'homeroom_narrative_reports':
        nextDb.homeroomReports = patched.homeroomReports;
        break;
      default:
        break;
    }
    loadedSet.add(table);
  }

  recordSyncedState(userId, yearId, nextDb, { loadedTables: loadedSet });
  return { db: nextDb, fetchedTables: missing };
}

/**
 * Class-scoped pull used by "ទាញទិន្នន័យថ្នាក់ពី DB" — fetches ONLY the target classroom's
 * row, students, and score sheets instead of downloading all 15 school tables.
 */
export async function fetchScopedClassUpdate(
  userId: string,
  requestedYearId: string | undefined,
  classId: string,
  currentDb: AppDatabase
): Promise<{ db: AppDatabase; sheetsCount: number } | null> {
  if (!supabase || !classId) return null;
  const yearId = normalizeAcademicYearId(
    requestedYearId || currentDb.activeAcademicYearId || currentDb.settings.academicYear
  );

  const fetchScopedByClass = async (table: 'students' | 'class_score_sheets') => {
    const first = await supabase!
      .from(table)
      .select('*')
      .eq('teacher_id', userId)
      .eq('academic_year_id', yearId)
      .eq('class_id', classId);
    if (!first.error || !isMissingYearColumnError(first.error)) return first;
    return await supabase!
      .from(table)
      .select('*')
      .eq('teacher_id', userId)
      .eq('class_id', classId);
  };

  const [clsRes, stuRes, sheetsRes] = await Promise.all([
    supabase
      .from('classrooms')
      .select('*')
      .eq('teacher_id', userId)
      .eq('id', classId)
      .maybeSingle(),
    fetchScopedByClass('students'),
    fetchScopedByClass('class_score_sheets'),
  ]);

  if (clsRes.error && clsRes.error.code !== 'PGRST116') {
    assertNoSupabaseError(clsRes.error, 'classrooms scoped fetch');
  }
  assertNoSupabaseError(stuRes.error, 'students scoped fetch');
  assertNoSupabaseError(sheetsRes.error, 'class_score_sheets scoped fetch');

  const clsRow = clsRes.data as Record<string, unknown> | null;
  const stuRows = (stuRes.data || []) as Record<string, unknown>[];
  const sheetRows = (sheetsRes.data || []) as Record<string, unknown>[];

  const existingIdx = currentDb.classes.findIndex((c) => c.id === classId);
  const nextClasses = clsRow
    ? upsertById(
        currentDb.classes,
        mapClassroomRow(clsRow, existingIdx >= 0 ? existingIdx : currentDb.classes.length)
      )
    : currentDb.classes;

  const classStudents = stuRows.map(mapStudentRow);
  const nextStudents = [
    ...currentDb.students.filter((s) => s.classId !== classId),
    ...classStudents,
  ];

  const classSheets = sheetRows.map(mapScoreSheetRow);
  const nextScoreSheets = [
    ...currentDb.scoreSheets.filter((s) => s.classId !== classId),
    ...classSheets,
  ];

  const nextDb: AppDatabase = {
    ...currentDb,
    classes: nextClasses,
    students: nextStudents,
    scoreSheets: nextScoreSheets,
  };

  const existingLoaded = loadedTablesByUser.get(getSnapshotKey(userId, yearId));
  const nextLoaded = existingLoaded
    ? new Set([...existingLoaded, 'class_score_sheets'])
    : new Set<string>([...CORE_LOADED_TABLES, 'class_score_sheets']);
  recordSyncedState(userId, yearId, nextDb, { loadedTables: nextLoaded });
  return { db: nextDb, sheetsCount: classSheets.length };
}

/**
 * Syncs only changed rows & tables to Supabase unless `options.forceFull` is true
 * or no baseline snapshot exists yet for `(userId, activeAcademicYearId)`.
 * When `options.onlyTables` is provided, only those tables are upserted (explicit deletes still flush safely).
 */
export async function syncDatabaseToCloud(
  userId: string,
  db: AppDatabase,
  options?: { forceFull?: boolean; onlyTables?: string[] }
): Promise<CloudSyncResult> {
  if (!supabase) {
    return { wroteAnything: false, cloudUpdatedAt: '', loadedTables: [] };
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('សម័យចូលគណនី Supabase Auth បានផុតកំណត់។ សូមចេញហើយចូលគណនីម្ដងទៀត។');
  }

  const nowIso = new Date().toISOString();
  const yearId = normalizeAcademicYearId(db.activeAcademicYearId || db.settings.academicYear);
  const snapshotKey = getSnapshotKey(userId, yearId);
  const forceFull = Boolean(options?.forceFull);
  const onlySet =
    !forceFull && Array.isArray(options?.onlyTables) && options!.onlyTables!.length > 0
      ? new Set(options!.onlyTables)
      : null;
  const shouldSyncTable = (tbl: string) => !onlySet || onlySet.has(tbl);
  const prevState = !forceFull ? lastSyncedStateByUser.get(snapshotKey) : undefined;
  const loadedSet = forceFull
    ? new Set<string>([...CORE_LOADED_TABLES, ...OPTIONAL_YEAR_TABLES])
    : new Set<string>(
        loadedTablesByUser.get(snapshotKey) || [...CORE_LOADED_TABLES, ...OPTIONAL_YEAR_TABLES]
      );
  const slices = getDedupedValidSlices(db, yearId, nowIso);
  const nextState = buildSyncSignatureState(userId, yearId, db, prevState, slices);

  let wroteProfile = false;
  let wroteOtherTables = false;

  // 1. teacher_profiles (upsert only if settings/activeYear changed)
  if (
    shouldSyncTable('teacher_profiles') &&
    (forceFull || !prevState || prevState.profileSig !== nextState.profileSig)
  ) {
    wroteProfile = true;
    const { error: profErr } = await supabase.from('teacher_profiles').upsert(
      {
        teacher_id: userId,
        ...buildProfileCore(db, yearId),
        active_class_id: db.activeClassId,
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
  }

  // 2. school_academic_years (only changed year packs)
  const changedYears = shouldSyncTable('school_academic_years')
    ? filterChangedItems(
        slices.yearList,
        nextState.tables.school_academic_years,
        prevState?.tables.school_academic_years,
        forceFull
      )
    : [];
  if (changedYears.length > 0) {
    const { error: yrErr } = await supabase.from('school_academic_years').upsert(
      changedYears.map((y) => ({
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

  // 3. classrooms & students (must precede child tables referencing class_id / student_id)
  const changedClasses = shouldSyncTable('classrooms')
    ? filterChangedItems(
        slices.classes,
        nextState.tables.classrooms,
        prevState?.tables.classrooms,
        forceFull
      )
    : [];
  await upsertItemsWithFallbacks('classrooms', changedClasses, yearId, [
    (c) => ({ ...classroomCoreRow(userId, c), updated_at: nowIso }),
    (c) => ({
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
    }),
    (c) => ({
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
    }),
  ]);

  const changedStudents = shouldSyncTable('students')
    ? filterChangedItems(
        slices.validStudents,
        nextState.tables.students,
        prevState?.tables.students,
        forceFull
      )
    : [];
  await upsertItemsWithFallbacks('students', changedStudents, yearId, [
    (s) => ({ ...studentCoreRow(userId, s), updated_at: nowIso }),
    (s) => {
      const { login_pin: _lp, ...withoutPin } = studentCoreRow(userId, s);
      return { ...withoutPin, updated_at: nowIso };
    },
    (s) => ({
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
      photo_url: sanitizeStoredPhotoUrl(s.photoUrl),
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
    }),
  ]);

  // 4. Child & independent tables (parallel, changed rows only)
  const changedAssignments = shouldSyncTable('assignments')
    ? filterChangedItems(
        slices.validAssignments,
        nextState.tables.assignments,
        prevState?.tables.assignments,
        forceFull
      )
    : [];
  const changedSubmissions = shouldSyncTable('assignment_submissions')
    ? filterChangedItems(
        slices.validSubmissions,
        nextState.tables.assignment_submissions,
        prevState?.tables.assignment_submissions,
        forceFull
      )
    : [];
  const changedLogs = shouldSyncTable('teaching_logs')
    ? filterChangedItems(
        slices.validLogs,
        nextState.tables.teaching_logs,
        prevState?.tables.teaching_logs,
        forceFull
      )
    : [];
  const changedAtt = shouldSyncTable('attendance_records')
    ? filterChangedItems(
        slices.validAtt,
        nextState.tables.attendance_records,
        prevState?.tables.attendance_records,
        forceFull
      )
    : [];
  const changedSheets = shouldSyncTable('class_score_sheets')
    ? filterChangedItems(
        slices.validSheets,
        nextState.tables.class_score_sheets,
        prevState?.tables.class_score_sheets,
        forceFull
      )
    : [];
  const changedTeachers = shouldSyncTable('school_teacher_accounts')
    ? filterChangedItems(
        slices.teachers,
        nextState.tables.school_teacher_accounts,
        prevState?.tables.school_teacher_accounts,
        forceFull
      )
    : [];
  const changedAccounts = shouldSyncTable('class_access_accounts')
    ? filterChangedItems(
        slices.validAccounts,
        nextState.tables.class_access_accounts,
        prevState?.tables.class_access_accounts,
        forceFull
      )
    : [];
  const changedBehavior = shouldSyncTable('behavior_logs')
    ? filterChangedItems(
        slices.validBehavior,
        nextState.tables.behavior_logs,
        prevState?.tables.behavior_logs,
        forceFull
      )
    : [];
  const changedDaily = shouldSyncTable('class_daily_logs')
    ? filterChangedItems(
        slices.validDaily,
        nextState.tables.class_daily_logs,
        prevState?.tables.class_daily_logs,
        forceFull
      )
    : [];
  const changedPrior = shouldSyncTable('student_prior_transcripts')
    ? filterChangedItems(
        slices.validPrior,
        nextState.tables.student_prior_transcripts,
        prevState?.tables.student_prior_transcripts,
        forceFull
      )
    : [];
  const changedReports = shouldSyncTable('homeroom_narrative_reports')
    ? filterChangedItems(
        slices.validReports,
        nextState.tables.homeroom_narrative_reports,
        prevState?.tables.homeroom_narrative_reports,
        forceFull
      )
    : [];

  const settledResults = await Promise.allSettled([
    upsertItemsWithFallbacks('assignments', changedAssignments, yearId, [
      (a) => ({ ...assignmentCoreRow(userId, a), updated_at: nowIso }),
    ]),
    upsertItemsWithFallbacks('assignment_submissions', changedSubmissions, yearId, [
      (s) => ({ ...submissionCoreRow(userId, s), updated_at: s.updatedAt || nowIso }),
    ]),
    upsertItemsWithFallbacks('teaching_logs', changedLogs, yearId, [
      (l) => ({ ...teachingLogCoreRow(userId, l), updated_at: nowIso }),
    ]),
    upsertItemsWithFallbacks('attendance_records', changedAtt, yearId, [
      (r) => ({ ...attendanceCoreRow(userId, r), recorded_at: r.recordedAt || nowIso, updated_at: nowIso }),
      (r) => ({
        teacher_id: userId,
        id: r.id,
        class_id: r.classId,
        att_date: r.date,
        session: r.session,
        entries: r.entries,
        updated_at: nowIso,
      }),
    ]),
    upsertItemsWithFallbacks('class_score_sheets', changedSheets, yearId, [
      (sh) => ({ ...scoreSheetCoreRow(userId, sh), updated_at: nowIso }),
      (sh) => ({
        teacher_id: userId,
        id: sh.id,
        class_id: sh.classId,
        period_id: sh.periodId,
        scores: sh.scores,
        comments: sh.comments,
        updated_at: nowIso,
      }),
    ]),
    upsertItemsWithFallbacks('school_teacher_accounts', changedTeachers, null, [
      (t) => ({ ...teacherCoreRow(userId, t), updated_at: nowIso }),
      (t) => ({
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
      }),
      (t) => ({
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
      }),
    ]),
    changedAccounts.length > 0
      ? (async () => {
          // Prevent 23505 duplicate key error on unique(teacher_id, class_id, leader_position)
          const { data: existingRows, error: fetchAccErr } = await supabase!
            .from('class_access_accounts')
            .select('id, class_id, leader_position')
            .eq('teacher_id', userId);
          if (!fetchAccErr && Array.isArray(existingRows) && existingRows.length > 0) {
            const targetBySlot = new Map(
              slices.validAccounts.map((a) => [`${a.classId}::${a.leaderPosition}`, a.id])
            );
            const targetById = new Map(
              slices.validAccounts.map((a) => [a.id, `${a.classId}::${a.leaderPosition}`])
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

          await upsertItemsWithFallbacks('class_access_accounts', changedAccounts, yearId, [
            (a) => ({ ...accessAccountCoreRow(userId, a), updated_at: nowIso }),
          ]);
        })()
      : Promise.resolve(),
    upsertItemsWithFallbacks('behavior_logs', changedBehavior, yearId, [
      (b) => behaviorLogCoreRow(userId, b),
    ]),
    upsertItemsWithFallbacks('class_daily_logs', changedDaily, yearId, [
      (d) => classDailyLogCoreRow(userId, d),
    ]),
    upsertItemsWithFallbacks('student_prior_transcripts', changedPrior, yearId, [
      (p) => ({ ...priorTranscriptCoreRow(userId, p), updated_at: nowIso }),
    ]),
    upsertItemsWithFallbacks('homeroom_narrative_reports', changedReports, yearId, [
      (r) => ({ ...homeroomReportCoreRow(userId, r), updated_at: nowIso }),
    ]),
  ]);

  const failures = settledResults
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));
  if (failures.length > 0) {
    throw new Error(failures[0]);
  }

  const deletedAny = await flushExplicitCloudDeletes(userId, yearId);

  if (
    changedYears.length > 0 ||
    changedClasses.length > 0 ||
    changedStudents.length > 0 ||
    changedAssignments.length > 0 ||
    changedSubmissions.length > 0 ||
    changedLogs.length > 0 ||
    changedAtt.length > 0 ||
    changedSheets.length > 0 ||
    changedTeachers.length > 0 ||
    changedAccounts.length > 0 ||
    changedBehavior.length > 0 ||
    changedDaily.length > 0 ||
    changedPrior.length > 0 ||
    changedReports.length > 0 ||
    deletedAny
  ) {
    wroteOtherTables = true;
  }

  // Bump teacher_profiles.updated_at by 1 lightweight field whenever any table wrote/deleted rows
  // so refresh version checks (`fetchCloudSyncHeader`) remain accurate without downloading full tables.
  if (wroteOtherTables && !wroteProfile) {
    await supabase
      .from('teacher_profiles')
      .update({ updated_at: nowIso })
      .eq('teacher_id', userId);
  }

  const wroteAnything = wroteProfile || wroteOtherTables;
  const prevMeta = cloudMetaByUser.get(snapshotKey);
  const cloudUpdatedAt = wroteAnything ? nowIso : prevMeta?.cloudUpdatedAt || '';

  // Only replace the full diff baseline when all tables were evaluated (never on a scoped boot recovery without prevState).
  if (!onlySet || prevState) {
    recordSyncedState(userId, yearId, db, {
      loadedTables: loadedSet,
      cloudUpdatedAt,
      precomputedState: nextState,
    });
  } else {
    const prevLoaded = loadedTablesByUser.get(snapshotKey) || loadedSet;
    cloudMetaByUser.set(snapshotKey, {
      cloudUpdatedAt,
      loadedTables: Array.from(prevLoaded),
    });
  }

  return {
    wroteAnything,
    cloudUpdatedAt,
    loadedTables: Array.from(loadedSet),
  };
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
      cacheControl: '31536000',
      upsert: true,
    });

  if (error) return null;

  const { data } = supabase.storage.from('student-media').getPublicUrl(objectPath);
  return data.publicUrl || null;
}
