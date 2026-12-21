import {
  AcademicYearPack,
  AppDatabase,
  ClassAccessAccount,
  Classroom,
  Student,
  StudentGender,
  StudentStatus,
  TeacherAccount,
  TeacherYearAssignment,
} from '../types';
import {
  normalizeAcademicYearId,
  toKhmerYearDigits,
} from './academicYear';
import { sanitizeStoredPhotoUrl } from './constants';

export function normalizeStudentGender(raw: unknown): StudentGender {
  const clean = String(raw ?? '')
    .replace(/[\s\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase();
  if (
    clean === 'ប្រុស' ||
    clean.includes('ប្រុស') ||
    clean === 'ប' ||
    clean === 'm' ||
    clean === 'male' ||
    clean === 'boy'
  ) {
    return 'ប្រុស';
  }
  return 'ស្រី';
}

export function normalizeStudentStatus(raw: unknown): StudentStatus {
  const clean = String(raw ?? '')
    .replace(/[\s\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase();
  if (clean.includes('ផ្ទេរ')) return 'ផ្ទេរចេញ';
  if (clean.includes('ឈប់') || clean.includes('បោះបង់')) return 'ឈប់រៀន';
  return 'កំពុងសិក្សា';
}

/**
 * Creates a clean, empty database ready for real school, classroom, teacher,
 * student, attendance, and score data (no dummy or sample records).
 */
import {
  DEFAULT_APP_TYPOGRAPHY,
  normalizeAppTypography,
} from './khmerFonts';
import { normalizeEditLocksConfig } from './editLocks';
import { normalizeNavMenuConfig } from './navMenuConfig';
export function createEmptyDatabase(
  yearId = '2026-2027',
  yearLabel = toKhmerYearDigits(yearId)
): AppDatabase {
  const cleanId = normalizeAcademicYearId(yearId);
  return {
    activeAcademicYearId: cleanId,
    academicYears: [
      {
        id: cleanId,
        label: yearLabel || toKhmerYearDigits(cleanId),
        locked: false,
        activeClassId: '',
        createdAt: new Date().toISOString(),
      },
    ],
    settings: {
      schoolName: '',
      departmentName: '',
      teacherName: '',
      teacherPhone: '',
      principalName: '',
      academicYear: yearLabel || toKhmerYearDigits(cleanId),
      provinceOrCity: '',
      typography: DEFAULT_APP_TYPOGRAPHY,
    },
    activeClassId: '',
    teachers: [],
    classes: [],
    students: [],
    teachingLogs: [],
    attendanceRecords: [],
    assignments: [],
    submissions: [],
    scoreSheets: [],
    accessAccounts: [],
    behaviorLogs: [],
    classDailyLogs: [],
    priorTranscripts: [],
    homeroomReports: [],
  };
}

/**
 * Normalizes a TeacherAccount so `homeroomClassId` (1 homeroom class for admin docs)
 * and `teachingClassIds` (additional teaching classes) stay consistent with `assignedClassIds`
 * for the active academic year while preserving assignments for all other academic years.
 */
export function normalizeTeacherAccount(
  t: TeacherAccount,
  validClassIds?: Set<string>,
  activeYearId?: string,
  preferTopLevelFields = false,
  preserveYearAssignments = false
): TeacherAccount {
  const filterValid = (id: string) => !validClassIds || validClassIds.has(id);
  const existingMap = t.yearClassAssignments && typeof t.yearClassAssignments === 'object'
    ? t.yearClassAssignments
    : undefined;
  const yearEntry =
    !preferTopLevelFields &&
    activeYearId &&
    existingMap &&
    Object.prototype.hasOwnProperty.call(existingMap, activeYearId)
      ? existingMap[activeYearId]
      : undefined;

  const sourceHomeroom = yearEntry ? yearEntry.homeroomClassId : t.homeroomClassId;
  const sourceTeaching = yearEntry ? yearEntry.teachingClassIds : t.teachingClassIds;
  const sourceAssigned = yearEntry ? yearEntry.assignedClassIds : t.assignedClassIds;

  const rawAssigned = Array.isArray(sourceAssigned) ? sourceAssigned.filter(filterValid) : [];
  const hasExplicitHomeroom = typeof sourceHomeroom === 'string';
  const candidateHomeroom = hasExplicitHomeroom ? sourceHomeroom!.trim() : rawAssigned[0] || '';
  const homeroomClassId = candidateHomeroom && filterValid(candidateHomeroom) ? candidateHomeroom : '';

  const baseTeaching = Array.isArray(sourceTeaching)
    ? sourceTeaching
    : hasExplicitHomeroom
    ? rawAssigned
    : rawAssigned.slice(1);

  const teachingClassIds = Array.from(
    new Set(baseTeaching.filter((id) => Boolean(id) && id !== homeroomClassId && filterValid(id)))
  );

  const extraAssigned = rawAssigned.filter((id) => id !== homeroomClassId && !teachingClassIds.includes(id));
  const finalTeaching = [...teachingClassIds, ...extraAssigned];
  const assignedClassIds = [
    ...(homeroomClassId ? [homeroomClassId] : []),
    ...finalTeaching,
  ];

  const hasExplicitAppAcc = typeof t.hasAppAccount === 'boolean';
  const hasAppAccount = hasExplicitAppAcc
    ? t.hasAppAccount!
    : Boolean((t.accessCode || '').trim() && (t.pin || '').trim());

  const nextYearAssignments: Record<string, TeacherYearAssignment> = {
    ...(existingMap || {}),
  };
  if (
    activeYearId &&
    (!preserveYearAssignments || !Object.prototype.hasOwnProperty.call(nextYearAssignments, activeYearId))
  ) {
    nextYearAssignments[activeYearId] = {
      homeroomClassId,
      teachingClassIds: finalTeaching,
      assignedClassIds,
    };
  }

  return {
    ...t,
    photoUrl: sanitizeStoredPhotoUrl(t.photoUrl),
    hasAppAccount,
    accessCode: t.accessCode || '',
    pin: t.pin || '',
    homeroomClassId,
    teachingClassIds: finalTeaching,
    teachingSubjects: t.teachingSubjects || '',
    scheduleCode: t.scheduleCode || '',
    extraHours: typeof t.extraHours === 'number' ? t.extraHours : 0,
    assignedClassIds,
    yearClassAssignments: nextYearAssignments,
  };
}

/**
 * Safely normalizes any stored or imported database without injecting dummy data.
 */
export function normalizeDatabase(raw: Partial<AppDatabase> | null | undefined): AppDatabase {
  if (!raw || typeof raw !== 'object') {
    return createEmptyDatabase();
  }

  const activeAcademicYearId = normalizeAcademicYearId(
    raw.activeAcademicYearId || raw.settings?.academicYear || '2026-2027'
  );

  const rawClasses = Array.isArray(raw.classes) ? raw.classes : [];
  const classes: Classroom[] = rawClasses.map((c, idx) => {
    const g = c.gradeLevel || c.name || '';
    const defaultDed = g.includes('៩') || g.includes('9') || g.includes('១២') || g.includes('12') ? 25 : 0;
    return {
      ...c,
      track: c.track || (g.includes('១២') || g.includes('១១') ? 'science' : 'lower_sec'),
      englishDeduction: typeof c.englishDeduction === 'number' ? c.englishDeduction : defaultDed,
      classCode: c.classCode || `CLS-${idx + 1}`,
      attendanceMode: c.attendanceMode || 'both',
      lockedPeriodIds: Array.isArray(c.lockedPeriodIds) ? c.lockedPeriodIds : [],
      timetable: Array.isArray(c.timetable) ? c.timetable : [],
      seatingCols: c.seatingCols || 5,
      seatingRows: c.seatingRows || 10,
      seatingMap: c.seatingMap || {},
      subjects: Array.isArray(c.subjects) ? c.subjects : [],
    };
  });

  const validClassIdSet = new Set(classes.map((c) => c.id));
  const rawTeachers: TeacherAccount[] = Array.isArray(raw.teachers) ? raw.teachers : [];
  const teachers: TeacherAccount[] = rawTeachers.map((t) =>
    normalizeTeacherAccount(t, validClassIdSet, activeAcademicYearId)
  );

  const rawAccessAccounts: ClassAccessAccount[] = (Array.isArray(raw.accessAccounts) ? raw.accessAccounts : [])
    .filter((a) => a && (a.role === 'class_leader' || (a as { role: string }).role === 'class_president'))
    .map((a, idx) => ({
      id: a.id,
      classId: a.classId,
      role: 'class_leader' as const,
      leaderPosition: a.leaderPosition || (idx === 0 ? 'ប្រធានថ្នាក់' : idx === 1 ? 'អនុប្រធានទី១' : 'អនុប្រធានទី២'),
      displayName: a.displayName,
      phone: a.phone || '',
      studentId: a.studentId || '',
      accessCode: a.accessCode,
      pin: a.pin,
      active: a.active !== false,
      createdAt: a.createdAt || new Date().toISOString(),
    }));
  const accessBySlot = new Map<string, ClassAccessAccount>();
  rawAccessAccounts.forEach((a) => {
    accessBySlot.set(`${a.classId}::${a.leaderPosition}`, a);
  });
  const accessAccounts: ClassAccessAccount[] = Array.from(accessBySlot.values());

  const students: Student[] = (Array.isArray(raw.students) ? raw.students : []).map((s) => ({
    ...s,
    gender: normalizeStudentGender(s.gender),
    status: normalizeStudentStatus(s.status),
    bemisCode: s.bemisCode || '',
    pobProvince: s.pobProvince || '',
    pobVillage: s.pobVillage || '',
    pobCommune: s.pobCommune || '',
    pobDistrict: s.pobDistrict || '',
    addrProvince: s.addrProvince || '',
    addrVillage: s.addrVillage || '',
    addrCommune: s.addrCommune || '',
    addrDistrict: s.addrDistrict || '',
    studentPhone: s.studentPhone || '',
    fatherPhone: s.fatherPhone || '',
    motherPhone: s.motherPhone || '',
    hasGuardian: Boolean(s.hasGuardian || s.guardianName),
    guardianName: s.guardianName || '',
    guardianGender: normalizeStudentGender(s.guardianGender),
    guardianJob: s.guardianJob || '',
    previousGrade: s.previousGrade || '',
    otherNotes: s.otherNotes || '',
    nationality: s.nationality || 'ខ្មែរ',
    ethnicity: s.ethnicity || 'ខ្មែរ',
    photoUrl: sanitizeStoredPhotoUrl(s.photoUrl),
    socialStatus: s.socialStatus || 'ធម្មតា',
    enrollmentType: s.enrollmentType || 'ឡើងថ្នាក់',
    previousSchool: s.previousSchool || '',
    statusDate: s.statusDate || '',
    statusReason: s.statusReason || '',
    conductGrade: s.conductGrade || 'ល្អណាស់',
  }));

  const attendanceRecords = (Array.isArray(raw.attendanceRecords) ? raw.attendanceRecords : []).map((r) => ({
    ...r,
    periodSlot: r.periodSlot || 'session',
    recordedByRole: (r.recordedByRole === 'admin' || r.recordedByRole === 'teacher' || r.recordedByRole === 'class_leader'
      ? r.recordedByRole
      : 'teacher') as 'admin' | 'teacher' | 'class_leader',
    recordedByName: r.recordedByName || raw.settings?.teacherName || '',
    approvalStatus: r.approvalStatus || 'approved',
  }));

  const activeClassId =
    raw.activeClassId && classes.some((c) => c.id === raw.activeClassId)
      ? raw.activeClassId
      : classes[0]?.id || '';

  const rawYears = Array.isArray(raw.academicYears) ? raw.academicYears : [];
  const yearMap = new Map<string, AcademicYearPack>();
  rawYears.forEach((y) => {
    if (!y || !y.id) return;
    const id = normalizeAcademicYearId(y.id);
    yearMap.set(id, {
      id,
      label: String(y.label || toKhmerYearDigits(id)),
      locked: Boolean(y.locked),
      activeClassId: y.id === activeAcademicYearId ? activeClassId : y.activeClassId || '',
      createdAt: y.createdAt || new Date().toISOString(),
    });
  });
  if (!yearMap.has(activeAcademicYearId)) {
    yearMap.set(activeAcademicYearId, {
      id: activeAcademicYearId,
      label: raw.settings?.academicYear || toKhmerYearDigits(activeAcademicYearId),
      locked: false,
      activeClassId,
      createdAt: new Date().toISOString(),
    });
  }
  const academicYears = Array.from(yearMap.values());
  const activeYearPack = yearMap.get(activeAcademicYearId)!;

  return {
    activeAcademicYearId,
    academicYears,
    settings: {
      schoolName: raw.settings?.schoolName || '',
      departmentName: raw.settings?.departmentName || '',
      teacherName: raw.settings?.teacherName || '',
      teacherPhone: raw.settings?.teacherPhone || '',
      principalName: raw.settings?.principalName || '',
      academicYear: activeYearPack.label || raw.settings?.academicYear || toKhmerYearDigits(activeAcademicYearId),
      provinceOrCity: raw.settings?.provinceOrCity || '',
      typography: normalizeAppTypography(raw.settings?.typography),
      ...(raw.settings?.navMenu ? { navMenu: normalizeNavMenuConfig(raw.settings.navMenu) } : {}),
      ...(raw.settings?.editLocks ? { editLocks: normalizeEditLocksConfig(raw.settings.editLocks) } : {}),
    },
    activeClassId,
    teachers,
    classes,
    students,
    teachingLogs: Array.isArray(raw.teachingLogs) ? raw.teachingLogs : [],
    attendanceRecords,
    assignments: Array.isArray(raw.assignments) ? raw.assignments : [],
    submissions: Array.isArray(raw.submissions) ? raw.submissions : [],
    scoreSheets: Array.isArray(raw.scoreSheets) ? raw.scoreSheets : [],
    accessAccounts,
    behaviorLogs: Array.isArray(raw.behaviorLogs) ? raw.behaviorLogs : [],
    classDailyLogs: Array.isArray(raw.classDailyLogs) ? raw.classDailyLogs : [],
    priorTranscripts: Array.isArray(raw.priorTranscripts) ? raw.priorTranscripts : [],
    homeroomReports: Array.isArray(raw.homeroomReports) ? raw.homeroomReports : [],
  };
}
