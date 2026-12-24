import {
  AcademicYearPack,
  AppDatabase,
  Assignment,
  AssignmentSubmission,
  AttendanceRecord,
  BehaviorLog,
  ClassAccessAccount,
  ClassDailyLog,
  Classroom,
  ClassScoreSheet,
  HomeroomNarrativeReport,
  PriorYearTranscript,
  Student,
  StudentPortalResult,
  TeacherAccount,
  TeachingLog,
} from '../types';
import { normalizeAcademicYearId, toKhmerYearDigits } from './academicYear';
import { extractEditLocksFromProfileJson } from './editLocks';
import { normalizeAppTypography } from './khmerFonts';
import { extractNavMenuFromProfileJson } from './navMenuConfig';
import {
  accessAccountCoreRow,
  attendanceCoreRow,
  behaviorLogCoreRow,
  buildSyncSignatureState,
  classDailyLogCoreRow,
  classroomCoreRow,
  CloudSessionMeta,
  CloudSyncHeader,
  CloudSyncResult,
  CORE_LOADED_TABLES,
  filterChangedItems,
  getDedupedValidSlices,
  getQueuedCloudDeletes,
  homeroomReportCoreRow,
  mapAcademicYearRow,
  mapAccessAccountRow,
  mapAssignmentRow,
  mapAttendanceRow,
  mapBehaviorLogRow,
  mapClassDailyLogRow,
  mapClassroomRow,
  mapHomeroomReportRow,
  mapPriorTranscriptRow,
  mapScoreSheetRow,
  mapStudentRow,
  mapSubmissionRow,
  mapTeacherRow,
  mapTeachingLogRow,
  OPTIONAL_YEAR_TABLES,
  priorTranscriptCoreRow,
  removeQueuedCloudDeletes,
  SAFE_DELETE_ORDER,
  scoreSheetCoreRow,
  studentCoreRow,
  SyncSignatureState,
  teachingLogCoreRow,
} from './supabaseSync';

export type StaffRole = 'teacher' | 'class_leader' | 'student' | 'guest';

export interface StaffAuthSession {
  role: StaffRole;
  ownerTeacherId: string;
  accountId: string;
  classId?: string;
  displayName: string;
  leaderPosition?: string;
  homeroomClassId?: string;
  teachingClassIds: string[];
  assignedClassIds: string[];
  schoolName: string;
}

export interface PublicClassOption {
  id: string;
  ownerTeacherId: string;
  schoolName: string;
  name: string;
  gradeLevel: string;
  academicYear: string;
  roomNumber: string;
}

export interface StaffLoginRequest {
  role: StaffRole;
  username?: string;
  pin?: string;
  classId?: string;
  ownerTeacherId?: string;
}

export class StaffApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'StaffApiError';
    this.status = status;
  }
}

const staffSignaturesByKey = new Map<string, SyncSignatureState>();
const staffLoadedTablesByKey = new Map<string, Set<string>>();
const staffMetaByKey = new Map<string, CloudSessionMeta>();

export function getStaffCloudKey(session: StaffAuthSession): string {
  return `staff_${session.ownerTeacherId}_${session.accountId}`;
}

function getSnapshotKey(cloudKey: string, yearId: string): string {
  return `${cloudKey}::${normalizeAcademicYearId(yearId)}`;
}

export function getStaffSessionMeta(cloudKey: string, yearId: string): CloudSessionMeta | null {
  return staffMetaByKey.get(getSnapshotKey(cloudKey, yearId)) || null;
}

export function clearStaffSyncMemory(cloudKey?: string): void {
  if (!cloudKey) {
    staffSignaturesByKey.clear();
    staffLoadedTablesByKey.clear();
    staffMetaByKey.clear();
    return;
  }
  const prefix = `${cloudKey}::`;
  for (const k of Array.from(staffSignaturesByKey.keys())) {
    if (k.startsWith(prefix)) staffSignaturesByKey.delete(k);
  }
  for (const k of Array.from(staffLoadedTablesByKey.keys())) {
    if (k.startsWith(prefix)) staffLoadedTablesByKey.delete(k);
  }
  for (const k of Array.from(staffMetaByKey.keys())) {
    if (k.startsWith(prefix)) staffMetaByKey.delete(k);
  }
}

function recordStaffSyncedState(
  session: StaffAuthSession,
  yearId: string,
  db: AppDatabase,
  options?: {
    loadedTables?: Iterable<string>;
    cloudUpdatedAt?: string;
    precomputedState?: SyncSignatureState;
  }
): void {
  const cloudKey = getStaffCloudKey(session);
  const key = getSnapshotKey(cloudKey, yearId);
  const prevState = staffSignaturesByKey.get(key);
  staffSignaturesByKey.set(
    key,
    options?.precomputedState ||
      buildSyncSignatureState(session.ownerTeacherId, yearId, db, prevState)
  );

  let loadedSet = staffLoadedTablesByKey.get(key);
  if (options?.loadedTables) {
    loadedSet = new Set(options.loadedTables);
    staffLoadedTablesByKey.set(key, loadedSet);
  } else if (!loadedSet) {
    loadedSet = new Set([...CORE_LOADED_TABLES, ...OPTIONAL_YEAR_TABLES]);
    staffLoadedTablesByKey.set(key, loadedSet);
  }

  const prevMeta = staffMetaByKey.get(key);
  staffMetaByKey.set(key, {
    cloudUpdatedAt:
      options?.cloudUpdatedAt !== undefined
        ? options.cloudUpdatedAt
        : prevMeta?.cloudUpdatedAt || '',
    loadedTables: Array.from(loadedSet),
  });
}

export function seedStaffSyncBaseline(
  session: StaffAuthSession,
  yearId: string,
  db: AppDatabase,
  cloudUpdatedAt: string,
  loadedTables: string[]
): void {
  const cleanYear = normalizeAcademicYearId(yearId || db.activeAcademicYearId);
  recordStaffSyncedState(session, cleanYear, db, {
    cloudUpdatedAt,
    loadedTables: loadedTables.length > 0 ? loadedTables : [...CORE_LOADED_TABLES],
  });
}

/** Keeps cached table array references aligned after `normalizeDatabase()` creates fresh array wrappers. */
export function syncStaffBaselineRefs(session: StaffAuthSession, db: AppDatabase): void {
  const cloudKey = getStaffCloudKey(session);
  const yearId = normalizeAcademicYearId(db.activeAcademicYearId || db.settings.academicYear);
  const state = staffSignaturesByKey.get(getSnapshotKey(cloudKey, yearId));
  if (!state) return;
  state.classesRef = db.classes;
  state.studentsRef = db.students;
  state.tableRefs = {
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
  };
}

const STAFF_FETCH_TIMEOUT_MS = 12_000;

async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), STAFF_FETCH_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new StaffApiError('ការភ្ជាប់ Server យឺតហួសកំណត់ (Timeout 20s)។ សូមសាកល្បងម្ដងទៀត។', 504);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) return null;
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function fetchPublicClasses(): Promise<PublicClassOption[]> {
  const res = await fetch('/api/staff/classes', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const payload = await parseJsonSafe(res);
  if (!payload) {
    throw new StaffApiError(
      'មិនអាចទាញបញ្ជីថ្នាក់រៀនបានទេ (ដំណើរការនៅលើ Vercel ឬ `vercel dev`)។',
      res.status || 503
    );
  }
  if (!res.ok || !payload.ok || !Array.isArray(payload.classes)) {
    throw new StaffApiError(
      String(payload.error || 'មិនអាចទាញបញ្ជីថ្នាក់រៀនបានទេ។'),
      res.status || 500
    );
  }
  return payload.classes as PublicClassOption[];
}

export async function staffLogin(req: StaffLoginRequest): Promise<StaffAuthSession> {
  const res = await fetch('/api/staff/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });

  const payload = await parseJsonSafe(res);
  if (!payload) {
    const isLocalDevFallback = res.status === 404 || res.status === 200;
    const vercelErr = res.headers.get('x-vercel-error');
    throw new StaffApiError(
      isLocalDevFallback
        ? 'មិនអាចភ្ជាប់ /api/staff/login បានទេ។ មុខងារចូលផ្ទាល់សម្រាប់គ្រូ/ប្រធានថ្នាក់ដំណើរការនៅលើ Vercel (ឬ `vercel dev`) ដែលបានកំណត់ SUPABASE_SERVICE_ROLE_KEY។'
        : `មានបញ្ហានៅលើ Server (/api/staff/login HTTP ${res.status}${
            vercelErr ? `: ${vercelErr}` : ''
          })។ សូមពិនិត្យ Vercel Logs ឬ Deployment ចុងក្រោយ។`,
      res.status || 503
    );
  }

  if (!res.ok || !payload.session) {
    throw new StaffApiError(
      String(payload.error || 'ឈ្មោះអ្នកប្រើ/កូដ ឬ PIN មិនត្រឹមត្រូវទេ។'),
      res.status || 401
    );
  }

  return payload.session as StaffAuthSession;
}

export async function fetchStaffSession(): Promise<StaffAuthSession | null> {
  try {
    const res = await fetch('/api/staff/me', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const payload = await parseJsonSafe(res);
    if (!payload?.ok || !payload.session) return null;
    return payload.session as StaffAuthSession;
  } catch {
    return null;
  }
}

export async function staffLogout(): Promise<void> {
  clearStaffSyncMemory();
  await fetch('/api/staff/logout', {
    method: 'POST',
    credentials: 'same-origin',
  }).catch(() => {});
}

export async function fetchStaffCloudHeader(): Promise<CloudSyncHeader | null> {
  try {
    const res = await fetch('/api/staff/data?action=header', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 401) {
      throw new StaffApiError('សម័យចូលគណនីបានផុតកំណត់ ឬ PIN ត្រូវបានប្តូរ។ សូមចូលម្ដងទៀត។', 401);
    }
    if (!res.ok) return null;
    const payload = await parseJsonSafe(res);
    if (!payload?.ok) return null;
    return {
      updatedAt: String(payload.updatedAt || ''),
      activeAcademicYearId: normalizeAcademicYearId(String(payload.activeAcademicYearId || '2026-2027')),
    };
  } catch (err) {
    if (err instanceof StaffApiError) throw err;
    return null;
  }
}

export interface FetchStaffDatabaseOptions {
  tables?: string[];
  fallbackBaseDb?: AppDatabase | null;
  /** Optional ISO timestamp to trigger server-side Delta Sync (only rows modified since then). */
  sinceUpdatedAt?: string;
}

function mergeRowsById<T extends { id: string }>(base: T[], incoming: T[]): T[] {
  if (incoming.length === 0) return base;
  const next = [...base];
  const idxMap = new Map<string, number>();
  for (let i = 0; i < next.length; i++) idxMap.set(next[i].id, i);
  for (const item of incoming) {
    const existing = idxMap.get(item.id);
    if (existing !== undefined) next[existing] = item;
    else {
      idxMap.set(item.id, next.length);
      next.push(item);
    }
  }
  return next;
}

export async function fetchStaffDatabase(
  session: StaffAuthSession,
  _requestedYearId?: string,
  options?: FetchStaffDatabaseOptions
): Promise<AppDatabase | null> {
  const qs = new URLSearchParams();
  if (options?.tables) {
    qs.set('tables', options.tables.join(','));
  }
  const canTryDelta = Boolean(
    options?.sinceUpdatedAt &&
      options?.fallbackBaseDb &&
      (session.role === 'teacher' || session.role === 'class_leader')
  );
  if (canTryDelta && options?.sinceUpdatedAt) {
    qs.set('since', options.sinceUpdatedAt);
  }
  const url = `/api/staff/data${qs.toString() ? `?${qs.toString()}` : ''}`;
  const res = await fetchWithTimeout(url, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const payload = await parseJsonSafe(res);
  if (res.status === 401) {
    throw new StaffApiError('សម័យចូលគណនីបានផុតកំណត់ ឬ PIN ត្រូវបានប្តូរ។ សូមចូលម្ដងទៀត។', 401);
  }
  if (!res.ok || !payload?.ok) {
    throw new StaffApiError(
      String(payload?.error || 'មិនអាចទាញទិន្នន័យពី Server បានទេ។'),
      res.status || 500
    );
  }

  const prof = (payload.profile || null) as Record<string, unknown> | null;
  const rawYearRows = Array.isArray(payload.academicYears)
    ? (payload.academicYears as Record<string, unknown>[])
    : [];
  const academicYears: AcademicYearPack[] = rawYearRows.map(mapAcademicYearRow);

  const resolvedActiveYearId = normalizeAcademicYearId(
    String(payload.activeAcademicYearId || prof?.active_academic_year_id || '2026-2027')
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

  const fb =
    options?.fallbackBaseDb &&
    normalizeAcademicYearId(options.fallbackBaseDb.activeAcademicYearId) === resolvedActiveYearId
      ? options.fallbackBaseDb
      : null;

  const hasLoaded = (table: string) =>
    Array.isArray(payload.loadedTables)
      ? (payload.loadedTables as string[]).includes(table)
      : table in payload;

  const classRows = Array.isArray(payload.classrooms)
    ? (payload.classrooms as Record<string, unknown>[])
    : [];
  const classes: Classroom[] = classRows.map((row, idx) => mapClassroomRow(row, idx));
  const validClassIdSet = new Set(classes.map((c) => c.id));

  const teacherRows = Array.isArray(payload.teachers)
    ? (payload.teachers as Record<string, unknown>[])
    : [];
  const teachers: TeacherAccount[] = teacherRows.map((row) =>
    mapTeacherRow(row, validClassIdSet, resolvedActiveYearId, true)
  );

  const isDelta = Boolean(payload.deltaMode && fb);
  const counts = (payload.counts || null) as {
    students?: number | null;
    attendance_records?: number | null;
    class_score_sheets?: number | null;
  } | null;

  // If 0-byte count checks reveal remote deletions on heavy tables, transparently rerun a clean full fetch
  if (isDelta && counts && fb) {
    const stuDeleted = typeof counts.students === 'number' && counts.students < fb.students.length;
    const attDeleted =
      hasLoaded('attendance_records') &&
      typeof counts.attendance_records === 'number' &&
      counts.attendance_records < fb.attendanceRecords.length;
    const sheetDeleted =
      hasLoaded('class_score_sheets') &&
      typeof counts.class_score_sheets === 'number' &&
      counts.class_score_sheets < fb.scoreSheets.length;
    if (stuDeleted || attDeleted || sheetDeleted) {
      return fetchStaffDatabase(session, _requestedYearId, {
        tables: options?.tables,
        fallbackBaseDb: fb,
      });
    }
  }

  const incomingStudents: Student[] = Array.isArray(payload.students)
    ? (payload.students as Record<string, unknown>[]).map(mapStudentRow)
    : [];
  const students: Student[] =
    isDelta && fb ? mergeRowsById(fb.students, incomingStudents) : incomingStudents;

  const mergeOpt = <T extends { id: string }>(
    tbl: string,
    rawKey: string,
    base: T[],
    mapper: (row: Record<string, unknown>) => T
  ): T[] => {
    if (!hasLoaded(tbl)) return base;
    const incoming = ((payload[rawKey] || []) as Record<string, unknown>[]).map(mapper);
    return isDelta && fb ? mergeRowsById(base, incoming) : incoming;
  };

  const teachingLogs: TeachingLog[] = mergeOpt(
    'teaching_logs',
    'teaching_logs',
    fb?.teachingLogs || [],
    mapTeachingLogRow
  );
  const attendanceRecords: AttendanceRecord[] = mergeOpt(
    'attendance_records',
    'attendance_records',
    fb?.attendanceRecords || [],
    mapAttendanceRow
  );
  const assignments: Assignment[] = mergeOpt(
    'assignments',
    'assignments',
    fb?.assignments || [],
    mapAssignmentRow
  );
  const submissions: AssignmentSubmission[] = hasLoaded('assignment_submissions')
    ? ((payload.assignment_submissions || []) as Record<string, unknown>[]).map(mapSubmissionRow)
    : fb?.submissions || [];
  const scoreSheets: ClassScoreSheet[] = mergeOpt(
    'class_score_sheets',
    'class_score_sheets',
    fb?.scoreSheets || [],
    mapScoreSheetRow
  );
  const accessAccounts: ClassAccessAccount[] = Array.isArray(payload.accessAccounts)
    ? (payload.accessAccounts as Record<string, unknown>[]).map(mapAccessAccountRow)
    : [];
  const behaviorLogs: BehaviorLog[] = hasLoaded('behavior_logs')
    ? ((payload.behavior_logs || []) as Record<string, unknown>[]).map(mapBehaviorLogRow)
    : fb?.behaviorLogs || [];
  const classDailyLogs: ClassDailyLog[] = hasLoaded('class_daily_logs')
    ? ((payload.class_daily_logs || []) as Record<string, unknown>[]).map(mapClassDailyLogRow)
    : fb?.classDailyLogs || [];
  const priorTranscripts: PriorYearTranscript[] = hasLoaded('student_prior_transcripts')
    ? ((payload.student_prior_transcripts || []) as Record<string, unknown>[]).map(
        mapPriorTranscriptRow
      )
    : fb?.priorTranscripts || [];
  const homeroomReports: HomeroomNarrativeReport[] = hasLoaded('homeroom_narrative_reports')
    ? ((payload.homeroom_narrative_reports || []) as Record<string, unknown>[]).map(
        mapHomeroomReportRow
      )
    : fb?.homeroomReports || [];

  const activeYearMeta = academicYears.find((y) => y.id === resolvedActiveYearId);
  const preferredClass =
    (session.homeroomClassId && classes.some((c) => c.id === session.homeroomClassId)
      ? session.homeroomClassId
      : '') ||
    (session.assignedClassIds[0] && classes.some((c) => c.id === session.assignedClassIds[0])
      ? session.assignedClassIds[0]
      : '') ||
    classes[0]?.id ||
    '';

  const result: AppDatabase = {
    activeAcademicYearId: resolvedActiveYearId,
    academicYears: academicYears.map((y) =>
      y.id === resolvedActiveYearId ? { ...y, activeClassId: preferredClass } : y
    ),
    settings: {
      schoolName: String(prof?.school_name || session.schoolName || ''),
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
      navMenu: extractNavMenuFromProfileJson(prof?.typography_settings),
      editLocks: extractEditLocksFromProfileJson(prof?.typography_settings),
    },
    activeClassId: preferredClass,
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
    studentResults: Array.isArray(payload.studentResults)
      ? (payload.studentResults as StudentPortalResult[])
      : undefined,
  };

  const loadedTables = Array.isArray(payload.loadedTables)
    ? (payload.loadedTables as string[])
    : [...CORE_LOADED_TABLES, ...OPTIONAL_YEAR_TABLES];

  recordStaffSyncedState(session, resolvedActiveYearId, result, {
    loadedTables,
    cloudUpdatedAt: String(prof?.updated_at || ''),
  });

  return result;
}

export async function fetchStaffMissingTables(
  session: StaffAuthSession,
  currentDb: AppDatabase,
  requiredTables: string[]
): Promise<{ db: AppDatabase; fetchedTables: string[] }> {
  if (requiredTables.length === 0) {
    return { db: currentDb, fetchedTables: [] };
  }
  const cloudKey = getStaffCloudKey(session);
  const yearId = normalizeAcademicYearId(currentDb.activeAcademicYearId || currentDb.settings.academicYear);
  const key = getSnapshotKey(cloudKey, yearId);
  const loadedSet = staffLoadedTablesByKey.get(key) || new Set<string>(CORE_LOADED_TABLES);
  const missing = Array.from(new Set(requiredTables)).filter((t) => !loadedSet.has(t));
  if (missing.length === 0) {
    return { db: currentDb, fetchedTables: [] };
  }

  const qs = new URLSearchParams({
    lazy: '1',
    tables: missing.join(','),
  });
  const res = await fetch(`/api/staff/data?${qs.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const payload = await parseJsonSafe(res);
  if (res.status === 401) {
    throw new StaffApiError('សម័យចូលគណនីបានផុតកំណត់ ឬ PIN ត្រូវបានប្តូរ។ សូមចូលម្ដងទៀត។', 401);
  }
  if (!res.ok || !payload?.ok) {
    throw new StaffApiError(String(payload?.error || 'មិនអាចទាញតារាងបន្ថែមបានទេ។'), res.status || 500);
  }

  const nextDb: AppDatabase = { ...currentDb };
  for (const tbl of missing) {
    const rows = Array.isArray(payload[tbl]) ? (payload[tbl] as Record<string, unknown>[]) : [];
    switch (tbl) {
      case 'teaching_logs':
        nextDb.teachingLogs = rows.map(mapTeachingLogRow);
        break;
      case 'attendance_records':
        nextDb.attendanceRecords = rows.map(mapAttendanceRow);
        break;
      case 'assignments':
        nextDb.assignments = rows.map(mapAssignmentRow);
        break;
      case 'assignment_submissions':
        nextDb.submissions = rows.map(mapSubmissionRow);
        break;
      case 'class_score_sheets':
        nextDb.scoreSheets = rows.map(mapScoreSheetRow);
        break;
      case 'behavior_logs':
        nextDb.behaviorLogs = rows.map(mapBehaviorLogRow);
        break;
      case 'class_daily_logs':
        nextDb.classDailyLogs = rows.map(mapClassDailyLogRow);
        break;
      case 'student_prior_transcripts':
        nextDb.priorTranscripts = rows.map(mapPriorTranscriptRow);
        break;
      case 'homeroom_narrative_reports':
        nextDb.homeroomReports = rows.map(mapHomeroomReportRow);
        break;
      default:
        break;
    }
    loadedSet.add(tbl);
  }

  recordStaffSyncedState(session, yearId, nextDb, { loadedTables: loadedSet });
  return { db: nextDb, fetchedTables: missing };
}

export async function fetchStaffScopedClass(
  session: StaffAuthSession,
  yearId: string,
  classId: string,
  currentDb: AppDatabase
): Promise<{ db: AppDatabase; sheetsCount: number } | null> {
  const qs = new URLSearchParams({
    scoped: '1',
    classId,
    yearId: normalizeAcademicYearId(yearId),
  });
  const res = await fetch(`/api/staff/data?${qs.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const payload = await parseJsonSafe(res);
  if (res.status === 401) {
    throw new StaffApiError('សម័យចូលគណនីបានផុតកំណត់ ឬ PIN ត្រូវបានប្តូរ។ សូមចូលម្ដងទៀត។', 401);
  }
  if (!res.ok || !payload?.ok) {
    return null;
  }

  const nextClasses = payload.classroom
    ? currentDb.classes.map((c, idx) =>
        c.id === classId ? mapClassroomRow(payload.classroom as Record<string, unknown>, idx) : c
      )
    : currentDb.classes;

  const incomingStudents = Array.isArray(payload.students)
    ? (payload.students as Record<string, unknown>[]).map(mapStudentRow)
    : [];
  const nextStudents = [
    ...currentDb.students.filter((s) => s.classId !== classId),
    ...incomingStudents,
  ];

  const incomingSheets = Array.isArray(payload.scoreSheets)
    ? (payload.scoreSheets as Record<string, unknown>[]).map(mapScoreSheetRow)
    : [];
  const nextSheets = [
    ...currentDb.scoreSheets.filter((s) => s.classId !== classId),
    ...incomingSheets,
  ];

  const nextDb: AppDatabase = {
    ...currentDb,
    classes: nextClasses,
    students: nextStudents,
    scoreSheets: nextSheets,
  };

  const existingLoaded = staffLoadedTablesByKey.get(
    getSnapshotKey(getStaffCloudKey(session), currentDb.activeAcademicYearId)
  );
  const nextLoaded = existingLoaded
    ? new Set([...existingLoaded, 'class_score_sheets'])
    : new Set<string>([...CORE_LOADED_TABLES, 'class_score_sheets']);
  recordStaffSyncedState(session, currentDb.activeAcademicYearId, nextDb, {
    loadedTables: nextLoaded,
  });
  return { db: nextDb, sheetsCount: incomingSheets.length };
}

export async function syncStaffDatabaseToCloud(
  session: StaffAuthSession,
  db: AppDatabase,
  options?: { forceFull?: boolean }
): Promise<CloudSyncResult> {
  const ownerId = session.ownerTeacherId;
  const cloudKey = getStaffCloudKey(session);
  const yearId = normalizeAcademicYearId(db.activeAcademicYearId || db.settings.academicYear);
  const snapshotKey = getSnapshotKey(cloudKey, yearId);
  const prevState = options?.forceFull ? undefined : staffSignaturesByKey.get(snapshotKey);
  const loadedSet =
    staffLoadedTablesByKey.get(snapshotKey) || new Set<string>(CORE_LOADED_TABLES);
  const forceFull = Boolean(options?.forceFull || !prevState);
  const nowIso = new Date().toISOString();

  const slices = getDedupedValidSlices(db, yearId, nowIso);
  const nextState = buildSyncSignatureState(ownerId, yearId, db, prevState, slices);
  const queuedDeletes = getQueuedCloudDeletes(cloudKey, yearId);

  const allowedSet = new Set(session.assignedClassIds);
  const homeroomId = session.role === 'teacher' ? session.homeroomClassId || '' : '';
  const homeroomStudentIds = new Set(
    slices.validStudents.filter((s) => s.classId === homeroomId).map((s) => s.id)
  );

  // Guest is strictly read-only — never send writes
  if (session.role === 'guest') {
    const prevMeta = staffMetaByKey.get(snapshotKey);
    return {
      wroteAnything: false,
      cloudUpdatedAt: prevMeta?.cloudUpdatedAt || '',
      loadedTables: Array.from(loadedSet),
    };
  }

  // Student can ONLY update their own profile fields via `selfStudent`
  if (session.role === 'student') {
    const selfStu = slices.validStudents.find((s) => s.id === session.accountId);
    const prevSelfSig = selfStu ? prevState?.tables.students?.get(selfStu.id) : undefined;
    const nextSelfSig = selfStu ? nextState.tables.students?.get(selfStu.id) : undefined;
    if (!selfStu || (prevSelfSig !== undefined && prevSelfSig === nextSelfSig)) {
      const prevMeta = staffMetaByKey.get(snapshotKey);
      return {
        wroteAnything: false,
        cloudUpdatedAt: prevMeta?.cloudUpdatedAt || '',
        loadedTables: Array.from(loadedSet),
      };
    }

    const selfStudentPayload: Record<string, unknown> = {
      id: selfStu.id,
      full_name_en: selfStu.fullNameEn,
      dob: selfStu.dob || '',
      nationality: selfStu.nationality || 'ខ្មែរ',
      ethnicity: selfStu.ethnicity || 'ខ្មែរ',
      previous_grade: selfStu.previousGrade || '',
      previous_school: selfStu.previousSchool || '',
      photo_url: selfStu.photoUrl || '',
      student_phone: selfStu.studentPhone || '',
      telegram: selfStu.telegram || '',
      pob: selfStu.pob || '',
      pob_province: selfStu.pobProvince || '',
      pob_district: selfStu.pobDistrict || '',
      pob_commune: selfStu.pobCommune || '',
      pob_village: selfStu.pobVillage || '',
      address: selfStu.address || '',
      addr_province: selfStu.addrProvince || '',
      addr_district: selfStu.addrDistrict || '',
      addr_commune: selfStu.addrCommune || '',
      addr_village: selfStu.addrVillage || '',
      father_name: selfStu.fatherName || '',
      father_job: selfStu.fatherJob || '',
      father_phone: selfStu.fatherPhone || '',
      mother_name: selfStu.motherName || '',
      mother_job: selfStu.motherJob || '',
      mother_phone: selfStu.motherPhone || '',
      has_guardian: Boolean(selfStu.hasGuardian),
      guardian_name: selfStu.guardianName || '',
      guardian_gender: selfStu.guardianGender || 'ប្រុស',
      guardian_job: selfStu.guardianJob || '',
      guardian_phone: selfStu.guardianPhone || '',
      health_notes: selfStu.healthNotes || '',
    };

    const bodyJson = JSON.stringify({ yearId, selfStudent: selfStudentPayload });
    const res = await fetch('/api/staff/data', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: bodyJson,
      keepalive: bodyJson.length < 60_000,
    });
    const payload = await parseJsonSafe(res);
    if (res.status === 401) {
      throw new StaffApiError('សម័យចូលគណនីបានផុតកំណត់ ឬ PIN ត្រូវបានប្តូរ។ សូមចូលម្ដងទៀត។', 401);
    }
    if (!res.ok || !payload?.ok) {
      throw new StaffApiError(
        String(payload?.error || 'មិនអាចរក្សាទុកព័ត៌មានផ្ទាល់ខ្លួនបានទេ។'),
        res.status || 500
      );
    }
    const wroteAnything = Boolean(payload.wroteAnything);
    const prevMeta = staffMetaByKey.get(snapshotKey);
    const cloudUpdatedAt = String(payload.cloudUpdatedAt || prevMeta?.cloudUpdatedAt || '');
    recordStaffSyncedState(session, yearId, db, {
      loadedTables: loadedSet,
      cloudUpdatedAt,
      precomputedState: nextState,
    });
    return {
      wroteAnything,
      cloudUpdatedAt,
      loadedTables: Array.from(loadedSet),
    };
  }

  const changes: Record<string, Record<string, unknown>[]> = {};
  const deletes: Record<string, string[]> = {};

  const collectDiff = <T extends { id: string }>(
    table: string,
    items: T[],
    toRow: (item: T) => Record<string, unknown>,
    skipDeletes = false
  ) => {
    const changed = filterChangedItems(
      items,
      nextState.tables[table],
      prevState?.tables[table],
      forceFull
    );
    if (changed.length > 0) {
      changes[table] = changed.map(toRow);
    }
    // Only delete IDs explicitly queued by user Delete actions (never infer deletes by diffing)
    if (!skipDeletes && queuedDeletes[table] && queuedDeletes[table].length > 0) {
      deletes[table] = queuedDeletes[table];
    }
  };

  // Shared write tables (for both teacher & class_leader within assigned classes)
  collectDiff(
    'attendance_records',
    slices.validAtt.filter((r) => allowedSet.has(r.classId)),
    (r) => attendanceCoreRow(ownerId, r)
  );
  collectDiff(
    'class_daily_logs',
    slices.validDaily.filter((d) => allowedSet.has(d.classId)),
    (d) => classDailyLogCoreRow(ownerId, d)
  );
  collectDiff(
    'teaching_logs',
    slices.validLogs.filter((l) => allowedSet.has(l.classId)),
    (l) => teachingLogCoreRow(ownerId, l)
  );

  // Class leaders may update ONLY timetable & seating chart fields on their own class
  if (session.role === 'class_leader') {
    const leaderClassId = session.assignedClassIds[0];
    const leaderCls = leaderClassId
      ? slices.classes.find((c) => c.id === leaderClassId)
      : undefined;
    if (leaderCls) {
      const prevSig = prevState?.tables.classrooms?.get(leaderCls.id);
      const nextSig = nextState.tables.classrooms?.get(leaderCls.id);
      if (forceFull || (prevSig !== undefined && prevSig !== nextSig)) {
        changes.classrooms = [
          {
            id: leaderCls.id,
            class_id: leaderCls.id,
            timetable: leaderCls.timetable || [],
            seating_rows: Math.max(6, Math.min(9, Number(leaderCls.seatingRows) || 6)),
            seating_cols: leaderCls.seatingCols || 4,
            seating_map: leaderCls.seatingMap || {},
          },
        ];
      }
    }
  }

  let selfTeacherPayload: Record<string, unknown> | undefined;

  if (session.role === 'teacher') {
    const selfRow = slices.teachers.find((t) => t.id === session.accountId);
    if (selfRow) {
      const prevSelfSig = prevState?.tables.school_teacher_accounts?.get(selfRow.id);
      const nextSelfSig = nextState.tables.school_teacher_accounts?.get(selfRow.id);
      if (forceFull || (prevSelfSig !== undefined && prevSelfSig !== nextSelfSig)) {
        selfTeacherPayload = {
          id: selfRow.id,
          full_name: selfRow.fullName,
          phone: selfRow.phone,
          email: selfRow.email || '',
          photo_url: selfRow.photoUrl || '',
          teaching_subjects: selfRow.teachingSubjects || '',
          schedule_code: selfRow.scheduleCode || '',
          extra_hours: selfRow.extraHours || 0,
        };
        if (selfRow.pin && selfRow.pin.trim().length > 0) {
          selfTeacherPayload.pin_code = selfRow.pin.trim();
        }
      }
    }

    if (homeroomId) {
      collectDiff(
        'classrooms',
        slices.classes.filter((c) => c.id === homeroomId),
        (c) => classroomCoreRow(ownerId, c),
        true
      );
      collectDiff(
        'students',
        slices.validStudents.filter((s) => s.classId === homeroomId),
        (s) => studentCoreRow(ownerId, s)
      );
      collectDiff(
        'behavior_logs',
        slices.validBehavior.filter((b) => b.classId === homeroomId),
        (b) => behaviorLogCoreRow(ownerId, b)
      );
      collectDiff(
        'class_score_sheets',
        slices.validSheets.filter((sh) => sh.classId === homeroomId),
        (sh) => scoreSheetCoreRow(ownerId, sh)
      );
      collectDiff(
        'class_access_accounts',
        slices.validAccounts.filter((a) => a.classId === homeroomId),
        (a) => accessAccountCoreRow(ownerId, a)
      );
      collectDiff(
        'student_prior_transcripts',
        slices.validPrior.filter((p) => homeroomStudentIds.has(p.studentId)),
        (p) => priorTranscriptCoreRow(ownerId, p)
      );
      collectDiff(
        'homeroom_narrative_reports',
        slices.validReports.filter((r) => r.classId === homeroomId),
        (r) => homeroomReportCoreRow(ownerId, r)
      );
    }
  }

  const hasChanges =
    Object.keys(changes).length > 0 ||
    Object.keys(deletes).length > 0 ||
    Boolean(selfTeacherPayload);

  if (!hasChanges) {
    const prevMeta = staffMetaByKey.get(snapshotKey);
    return {
      wroteAnything: false,
      cloudUpdatedAt: prevMeta?.cloudUpdatedAt || '',
      loadedTables: Array.from(loadedSet),
    };
  }

  const bodyJson = JSON.stringify({
    yearId,
    changes,
    deletes,
    selfTeacher: selfTeacherPayload,
  });
  const res = await fetchWithTimeout('/api/staff/data', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: bodyJson,
    keepalive: bodyJson.length < 60_000,
  });

  const payload = await parseJsonSafe(res);
  if (res.status === 401) {
    throw new StaffApiError('សម័យចូលគណនីបានផុតកំណត់ ឬ PIN ត្រូវបានប្តូរ។ សូមចូលម្ដងទៀត។', 401);
  }
  if (!res.ok || !payload?.ok) {
    throw new StaffApiError(
      String(payload?.error || 'មិនអាចរក្សាទុកទិន្នន័យទៅ Server បានទេ។'),
      res.status || 500
    );
  }

  const wroteAnything = Boolean(payload.wroteAnything);
  const prevMeta = staffMetaByKey.get(snapshotKey);
  const cloudUpdatedAt = String(payload.cloudUpdatedAt || prevMeta?.cloudUpdatedAt || '');

  // Clear explicitly deleted IDs only after server confirmed success
  for (const tbl of SAFE_DELETE_ORDER) {
    if (deletes[tbl] && deletes[tbl].length > 0) {
      removeQueuedCloudDeletes(cloudKey, yearId, tbl, deletes[tbl]);
    }
  }

  recordStaffSyncedState(session, yearId, db, {
    loadedTables: loadedSet,
    cloudUpdatedAt,
  });

  return {
    wroteAnything,
    cloudUpdatedAt,
    loadedTables: Array.from(loadedSet),
  };
}

/**
 * Allows a Homeroom Teacher (when Admin has not locked teachers globally) to toggle
 * editing access for their own homeroom class's Class Leaders.
 */
export async function toggleStaffClassLeaderEditLock(
  classId: string,
  locked: boolean
): Promise<{ cloudUpdatedAt: string; editLocks?: unknown }> {
  const res = await fetch('/api/staff/data', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      classLeaderEditLock: { classId, locked },
    }),
  });
  const payload = await parseJsonSafe(res);
  if (res.status === 401) {
    throw new StaffApiError('សម័យចូលគណនីបានផុតកំណត់ ឬ PIN ត្រូវបានប្តូរ។ សូមចូលម្ដងទៀត។', 401);
  }
  if (!res.ok || !payload?.ok) {
    throw new StaffApiError(
      String(payload?.error || 'មិនអាចកែសិទ្ធិប្រធានថ្នាក់បានទេ។'),
      res.status || 500
    );
  }
  return {
    cloudUpdatedAt: String(payload.cloudUpdatedAt || ''),
    editLocks: payload.editLocks,
  };
}
