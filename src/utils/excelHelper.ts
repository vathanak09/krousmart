import * as XLSX from 'xlsx';
import { Classroom, SchoolSettings, Student, StudentExamMeta } from '../types';
import {
  composeKhmerLocation,
  formatIsoDobToDmy,
  parseFlexibleDobToIso,
  resolveUpperSecondaryPresetId,
  sanitizeStoredPhotoUrl,
  SCHOOL_CANONICAL_SUBJECTS,
  SCORE_PERIODS,
  SUBJECT_PRESETS,
} from './constants';
import { normalizeStudentGender } from './seedData';
import {
  AgeDistributionRow,
  AnnualStudentRow,
  ClassStatistics,
  EnrollmentStats,
  round2,
  SemesterStudentRow,
  StudentAttendanceSummary,
  StudentPeriodResult,
  SubjectAnalysisRow,
} from './grading';

function parseExcelDobValue(raw: unknown): string {
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    // Excel serial date -> ISO YYYY-MM-DD
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(raw || '').trim();
  return parseFlexibleDobToIso(str) || str;
}

export const STUDENT_EXCEL_HEADERS_28 = [
  'អត្តលេខ',
  'គោត្តនាម និងនាម',
  'ភេទ',
  'ថ្ងៃខែឆ្នាំកំណើត',
  'ថ្នាក់ទី(បច្ចុប្បន្ន)',
  'មកពីថ្នាក់',
  'មកពីសាលា',
  'ភូមិកំណើត',
  'ឃុំ/សង្កាត់កំណើត',
  'ស្រុក/ក្រុង/ខណ្ឌកំណើត',
  'ខេត្ត/រាជធានីកំណើត',
  'ភូមិបច្ចុប្បន្ន',
  'ឃុំ/សង្កាត់បច្ចុប្បន្ន',
  'ស្រុក/ក្រុង/ខណ្ឌបច្ចុប្បន្ន',
  'ខេត្ត/រាជធានីបច្ចុប្បន្ន',
  'លេខទូរស័ព្ទសិស្ស',
  'ឈ្មោះឪពុក',
  'មុខរបរឪពុក',
  'លេខទូរស័ព្ទឪពុក',
  'ឈ្មោះម្ដាយ',
  'មុខរបរម្ដាយ',
  'លេខទូរស័ព្ទម្ដាយ',
  'ឈ្មោះអាណាព្យាបាល',
  'ភេទអាណាព្យាបាល',
  'មុខរបរអាណាព្យាបាល',
  'លេខទូរស័ព្ទអាណាព្យាបាល',
  'ផ្សេងៗ',
  'តួនាទីក្នុងថ្នាក់',
] as const;

/**
 * 1. Download Student List Excel Template (Exact 28-column intake template, no dummy rows)
 */
export function downloadStudentExcelTemplate(className = 'ទូទាំងសាលា') {
  const headers = [...STUDENT_EXCEL_HEADERS_28];

  const ws = XLSX.utils.aoa_to_sheet([headers]);
  ws['!cols'] = headers.map((_, i) => ({
    wch: i === 1 || i === 4 || i === 6 ? 24 : i >= 7 && i <= 14 ? 18 : 15,
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'បញ្ជីឈ្មោះសិស្ស');
  XLSX.writeFile(wb, `KrouSmart_គំរូបញ្ជីសិស្ស_${className}.xlsx`);
}

export function exportStudentsToExcel(
  students: Student[],
  classes: Classroom[],
  fileSuffix = 'ទូទាំងសាលា'
) {
  const classNameById = new Map(classes.map((c) => [c.id, c.name]));
  const rows = students.map((stu) => ({
    'អត្តលេខ': stu.studentCode || '',
    'គោត្តនាម និងនាម': stu.fullNameKh || '',
    'ភេទ': stu.gender || 'ស្រី',
    'ថ្ងៃខែឆ្នាំកំណើត': formatIsoDobToDmy(stu.dob) || stu.dob || '',
    'ថ្នាក់ទី(បច្ចុប្បន្ន)': classNameById.get(stu.classId) || '',
    'មកពីថ្នាក់': stu.previousGrade || '',
    'មកពីសាលា': stu.previousSchool || '',
    'ភូមិកំណើត': stu.pobVillage || '',
    'ឃុំ/សង្កាត់កំណើត': stu.pobCommune || '',
    'ស្រុក/ក្រុង/ខណ្ឌកំណើត': stu.pobDistrict || '',
    'ខេត្ត/រាជធានីកំណើត': stu.pobProvince || '',
    'ភូមិបច្ចុប្បន្ន': stu.addrVillage || '',
    'ឃុំ/សង្កាត់បច្ចុប្បន្ន': stu.addrCommune || '',
    'ស្រុក/ក្រុង/ខណ្ឌបច្ចុប្បន្ន': stu.addrDistrict || '',
    'ខេត្ត/រាជធានីបច្ចុប្បន្ន': stu.addrProvince || '',
    'លេខទូរស័ព្ទសិស្ស': stu.studentPhone || '',
    'ឈ្មោះឪពុក': stu.fatherName || '',
    'មុខរបរឪពុក': stu.fatherJob || '',
    'លេខទូរស័ព្ទឪពុក': stu.fatherPhone || '',
    'ឈ្មោះម្ដាយ': stu.motherName || '',
    'មុខរបរម្ដាយ': stu.motherJob || '',
    'លេខទូរស័ព្ទម្ដាយ': stu.motherPhone || '',
    'ឈ្មោះអាណាព្យាបាល': stu.guardianName || '',
    'ភេទអាណាព្យាបាល': stu.guardianName ? stu.guardianGender || 'ស្រី' : '',
    'មុខរបរអាណាព្យាបាល': stu.guardianJob || '',
    'លេខទូរស័ព្ទអាណាព្យាបាល': stu.guardianPhone || '',
    'ផ្សេងៗ': stu.otherNotes || '',
    'តួនាទីក្នុងថ្នាក់': stu.role || 'សិស្សធម្មតា',
  }));

  const headers = [...STUDENT_EXCEL_HEADERS_28];
  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows, { header: headers })
      : XLSX.utils.aoa_to_sheet([headers]);
  ws['!cols'] = headers.map((_, i) => ({
    wch: i === 1 || i === 4 || i === 6 ? 24 : i >= 7 && i <= 14 ? 18 : 15,
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'បញ្ជីឈ្មោះសិស្ស');
  XLSX.writeFile(wb, `KrouSmart_បញ្ជីសិស្ស_${fileSuffix}.xlsx`);
}

function readRowCell(row: Record<string, unknown>, candidates: string[]): string {
  for (const key of candidates) {
    if (key in row) {
      const val = String(row[key] ?? '').trim();
      if (val) return val;
    }
  }
  const normalizedMap = new Map<string, string>();
  Object.keys(row).forEach((k) => {
    const val = String(row[k] ?? '').trim();
    if (val) normalizedMap.set(normKey(k), val);
  });
  for (const key of candidates) {
    const match = normalizedMap.get(normKey(key));
    if (match) return match;
  }
  return '';
}

function hasAnyRowHeader(row: Record<string, unknown>, candidates: string[]): boolean {
  const rowNorms = new Set(Object.keys(row).map((k) => normKey(k)));
  return candidates.some((c) => rowNorms.has(normKey(c)));
}

function cleanImportedClassName(raw: string): string {
  return toAsciiDigits(raw)
    .trim()
    .replace(/^ថ្នាក់ទី\s*/i, '')
    .replace(/^ថ្នាក់\s*/i, '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

function buildAutoClassroomForClassName(
  rawClassName: string,
  settings: SchoolSettings,
  existingClassCount: number,
  usedCodes: Set<string>
): Classroom {
  const displayName = cleanImportedClassName(rawClassName) || rawClassName.trim();
  const ascii = toAsciiDigits(rawClassName).toUpperCase();
  const gradeMatch = ascii.match(/(12|11|10|9|8|7)/);
  const gradeNum = gradeMatch ? Number(gradeMatch[1]) : 12;
  const isSocial = /SS|SOC|សង្គម/i.test(rawClassName);

  const presetId =
    gradeNum === 7
      ? 'hssp_g7'
      : gradeNum === 8
      ? 'hssp_g8'
      : gradeNum === 9
      ? 'hssp_g9'
      : gradeNum === 10
      ? 'hssp_g10'
      : gradeNum === 11
      ? isSocial
        ? 'hssp_g11_soc'
        : 'hssp_g11_sci'
      : isSocial
      ? 'hssp_g12_soc'
      : 'hssp_g12_sci';

  const preset = SUBJECT_PRESETS.find((p) => p.id === presetId) || SUBJECT_PRESETS[0];

  const baseCode = `CLS-${displayName.replace(/[^A-Z0-9]/g, '').slice(0, 6) || existingClassCount + 1}`;
  let classCode = baseCode;
  let suffix = 2;
  while (usedCodes.has(classCode)) {
    classCode = `${baseCode}-${suffix++}`;
  }
  usedCodes.add(classCode);

  return {
    id: `cls_${Date.now()}_${existingClassCount}_${Math.random().toString(36).slice(2, 6)}`,
    name: displayName,
    gradeLevel: preset.defaultGradeLevel,
    track: preset.track,
    englishDeduction: preset.englishDeduction,
    classCode,
    academicYear: settings.academicYear || '២០២៦-២០២៧',
    roomNumber: '',
    homeroomTeacher: '',
    gradingScale: preset.gradingScale,
    attendanceMode: 'both',
    subjects: preset.subjects.map((s) => ({ ...s })),
    lockedPeriodIds: [],
    timetable: [],
    seatingCols: 5,
    seatingRows: 10,
    seatingMap: {},
    scheduleSummary: 'ចន្ទ - សៅរ៍',
    notes: 'បង្កើតស្វ័យប្រវត្តិពីការនាំចូលបញ្ជីសិស្ស Excel',
  };
}

export interface SchoolStudentImportResult {
  studentsToAdd: Student[];
  newClassesToCreate: Classroom[];
  classSummary: Array<{ className: string; count: number; created: boolean }>;
  skippedNoClassCount: number;
}

export interface StudentFieldDiff {
  label: string;
  oldValue: string;
  newValue: string;
}

export interface StudentImportConflict {
  id: string;
  studentCode: string;
  incomingStudent: Student;
  targetClassName: string;
  existingStudent?: Student;
  existingClassName?: string;
  duplicateInFile: boolean;
  reason: 'existing_same_class' | 'existing_other_class' | 'duplicate_in_file';
  diffs: StudentFieldDiff[];
}

export interface AnalyzedStudentImport {
  newStudents: Student[];
  conflicts: StudentImportConflict[];
  newClassesToCreate: Classroom[];
  classSummary: Array<{ className: string; count: number; created: boolean }>;
  skippedNoClassCount: number;
  totalParsedRows: number;
}

const GENERIC_SHEET_NAMES = new Set(
  ['បញ្ជីឈ្មោះសិស្ស', 'sheet1', 'sheet2', 'students', 'student', 'data'].map(normKey)
);

function computeStudentDiffs(
  oldStu: Student,
  newStu: Student,
  oldClassName: string,
  newClassName: string
): StudentFieldDiff[] {
  const fields: Array<[string, string, string]> = [
    ['គោត្តនាម និងនាម', oldStu.fullNameKh, newStu.fullNameKh],
    ['ភេទ', oldStu.gender, newStu.gender],
    ['ថ្ងៃខែឆ្នាំកំណើត', formatIsoDobToDmy(oldStu.dob) || oldStu.dob, formatIsoDobToDmy(newStu.dob) || newStu.dob],
    ['ថ្នាក់ទី(បច្ចុប្បន្ន)', oldClassName, newClassName],
    ['មកពីថ្នាក់', oldStu.previousGrade || '', newStu.previousGrade || ''],
    ['មកពីសាលា', oldStu.previousSchool || '', newStu.previousSchool || ''],
    ['ទីកន្លែងកំណើត', oldStu.pob || '', newStu.pob || ''],
    ['ទីលំនៅបច្ចុប្បន្ន', oldStu.address || '', newStu.address || ''],
    ['ទូរស័ព្ទសិស្ស', oldStu.studentPhone || '', newStu.studentPhone || ''],
    ['ឈ្មោះឪពុក', oldStu.fatherName || '', newStu.fatherName || ''],
    ['ទូរស័ព្ទឪពុក', oldStu.fatherPhone || '', newStu.fatherPhone || ''],
    ['ឈ្មោះម្ដាយ', oldStu.motherName || '', newStu.motherName || ''],
    ['ទូរស័ព្ទម្ដាយ', oldStu.motherPhone || '', newStu.motherPhone || ''],
    ['ឈ្មោះអាណាព្យាបាល', oldStu.guardianName || '', newStu.guardianName || ''],
    ['ទូរស័ព្ទអាណាព្យាបាល', oldStu.guardianPhone || '', newStu.guardianPhone || ''],
    ['ផ្សេងៗ', oldStu.otherNotes || '', newStu.otherNotes || ''],
    ['តួនាទីក្នុងថ្នាក់', oldStu.role, newStu.role],
  ];
  return fields
    .filter(([, oldVal, newVal]) => oldVal.trim() !== newVal.trim())
    .map(([label, oldValue, newValue]) => ({ label, oldValue, newValue }));
}

export function mergeStudentForUpdate(existing: Student, incoming: Student): Student {
  const existingPhoto = sanitizeStoredPhotoUrl(existing.photoUrl);
  return {
    ...existing,
    ...incoming,
    id: existing.id,
    bemisCode: incoming.bemisCode || existing.bemisCode || '',
    fullNameEn: incoming.fullNameEn || existing.fullNameEn || '',
    photoUrl: existingPhoto || sanitizeStoredPhotoUrl(incoming.photoUrl),
    status: existing.status || 'កំពុងសិក្សា',
    conductGrade: existing.conductGrade || incoming.conductGrade || 'ល្អណាស់',
    healthNotes: existing.healthNotes || incoming.healthNotes || '',
    behaviorNotes: existing.behaviorNotes || incoming.behaviorNotes || '',
  };
}

/**
 * Analyzes an Excel upload against existing classrooms & existing students (keyed by អត្តលេខ):
 * - Auto-detects target classroom from ថ្នាក់ទី(បច្ចុប្បន្ន) and prepares missing classes
 * - Separates clean new students from existing/duplicate studentCode conflicts for side-by-side review
 */
export async function analyzeSchoolStudentExcelImport(
  file: File,
  existingClasses: Classroom[],
  existingStudents: Student[],
  settings: SchoolSettings,
  options?: {
    fallbackClassId?: string;
  }
): Promise<AnalyzedStudentImport> {
  const fallbackClassId = options?.fallbackClassId;
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  const classByToken = new Map<string, Classroom>();
  const classNameById = new Map<string, string>();
  const usedCodes = new Set<string>();
  const createdClassIdSet = new Set<string>();

  existingClasses.forEach((c) => {
    classNameById.set(c.id, c.name);
    classByToken.set(normKey(c.name), c);
    classByToken.set(normClassToken(c.name), c);
    if (c.classCode) {
      usedCodes.add(c.classCode);
      classByToken.set(normKey(c.classCode), c);
      classByToken.set(normClassToken(c.classCode), c);
    }
  });

  const existingByCode = new Map<string, Student[]>();
  existingStudents.forEach((s) => {
    const k = normKey(s.studentCode);
    if (!k) return;
    const arr = existingByCode.get(k) || [];
    arr.push(s);
    existingByCode.set(k, arr);
  });

  const seenInExcelByCode = new Map<string, { student: Student; className: string }>();
  const newClassesToCreate: Classroom[] = [];
  const newStudents: Student[] = [];
  const conflicts: StudentImportConflict[] = [];
  const countByClassId = new Map<string, number>();
  let skippedNoClassCount = 0;
  let totalParsedRows = 0;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    if (rows.length === 0) continue;

    const firstRow = rows[0];
    const hasExplicitPrevGradeCol = hasAnyRowHeader(firstRow, [
      'មកពីថ្នាក់',
      'មកពី',
      'ថ្នាក់ទីដើម',
      'មកពីថ្នាក់ទី',
    ]);
    const sheetHint = !GENERIC_SHEET_NAMES.has(normKey(sheetName)) ? sheetName.trim() : '';

    rows.forEach((row, idx) => {
      const nameKh = readRowCell(row, [
        'គោត្តនាម និងនាម',
        'គោត្តនាមនិងនាម',
        'នាមត្រកូល និងនាមខ្លួន',
        'គោត្តនាម-នាម',
        'ឈ្មោះសិស្ស',
        'ឈ្មោះ',
        'Full Name',
        'Name',
      ]);
      if (!nameKh) return;
      totalParsedRows += 1;

      const explicitCurrentClass = readRowCell(row, [
        'ថ្នាក់ទី(បច្ចុប្បន្ន)',
        'ថ្នាក់ទី (បច្ចុប្បន្ន)',
        'ថ្នាក់ទីបច្ចុប្បន្ន',
        'ថ្នាក់បច្ចុប្បន្ន',
        'ថ្នាក់',
        'Current Class',
        'Class',
      ]);
      const implicitCurrentClass =
        explicitCurrentClass ||
        (!hasExplicitPrevGradeCol ? readRowCell(row, ['ថ្នាក់ទី']) : '') ||
        sheetHint;

      let targetClass: Classroom | undefined;
      if (implicitCurrentClass) {
        const keyA = normKey(implicitCurrentClass);
        const keyB = normClassToken(implicitCurrentClass);
        targetClass = classByToken.get(keyA) || classByToken.get(keyB);
        if (!targetClass) {
          targetClass = buildAutoClassroomForClassName(
            implicitCurrentClass,
            settings,
            existingClasses.length + newClassesToCreate.length,
            usedCodes
          );
          newClassesToCreate.push(targetClass);
          createdClassIdSet.add(targetClass.id);
          classNameById.set(targetClass.id, targetClass.name);
          classByToken.set(keyA, targetClass);
          classByToken.set(keyB, targetClass);
          classByToken.set(normClassToken(targetClass.name), targetClass);
        }
      } else if (fallbackClassId) {
        targetClass = existingClasses.find((c) => c.id === fallbackClassId);
      }

      if (!targetClass) {
        skippedNoClassCount += 1;
        return;
      }

      const gender = normalizeStudentGender(readRowCell(row, ['ភេទ', 'Gender']));
      const globalIdx = existingStudents.length + newStudents.length + conflicts.length;
      const explicitCode = readRowCell(row, ['អត្តលេខ', 'Code', 'ID']);
      const code = explicitCode || `ST-${String(globalIdx + 1).padStart(3, '0')}`;

      const roleRaw = readRowCell(row, ['តួនាទីក្នុងថ្នាក់', 'តួនាទី']) || 'សិស្សធម្មតា';
      const validRoles: Student['role'][] = [
        'សិស្សធម្មតា',
        'ប្រធានថ្នាក់',
        'អនុប្រធានទី១',
        'អនុប្រធានទី២',
        'ប្រធានក្រុម',
        'ហិរញ្ញិកថ្នាក់',
      ];
      const role = (validRoles.includes(roleRaw as Student['role'])
        ? roleRaw
        : 'សិស្សធម្មតា') as Student['role'];

      const pobProvince = readRowCell(row, ['ខេត្ត/រាជធានីកំណើត', 'ខេត្តកំណើត']);
      const pobVillage = readRowCell(row, ['ភូមិកំណើត']);
      const pobCommune = readRowCell(row, ['ឃុំ/សង្កាត់កំណើត']);
      const pobDistrict = readRowCell(row, ['ស្រុក/ក្រុង/ខណ្ឌកំណើត']);
      const rawPob = readRowCell(row, ['ទីកន្លែងកំណើត', 'POB']);
      const pob = composeKhmerLocation(pobVillage, pobCommune, pobDistrict, rawPob, pobProvince);

      const addrProvince = readRowCell(row, ['ខេត្ត/រាជធានីបច្ចុប្បន្ន', 'ខេត្តបច្ចុប្បន្ន']);
      const addrVillage = readRowCell(row, ['ភូមិបច្ចុប្បន្ន']);
      const addrCommune = readRowCell(row, ['ឃុំ/សង្កាត់បច្ចុប្បន្ន']);
      const addrDistrict = readRowCell(row, ['ស្រុក/ក្រុង/ខណ្ឌបច្ចុប្បន្ន']);
      const rawAddr = readRowCell(row, ['ទីលំនៅបច្ចុប្បន្ន', 'អាសយដ្ឋាន', 'Address']);
      const address = composeKhmerLocation(
        addrVillage,
        addrCommune,
        addrDistrict,
        rawAddr,
        addrProvince
      );

      const fatherPhone = readRowCell(row, ['លេខទូរស័ព្ទឪពុក', 'លេខទូសព្ទឪពុក']);
      const motherPhone = readRowCell(row, [
        'លេខទូរស័ព្ទម្ដាយ',
        'លេខទូរស័ព្ទម្តាយ',
        'លេខទូសព្ទម្ដាយ',
        'លេខទូសព្ទម្តាយ',
      ]);
      const guardianName = readRowCell(row, ['ឈ្មោះអាណាព្យាបាល', 'អាណាព្យាបាល']);
      const guardianGender = normalizeStudentGender(readRowCell(row, ['ភេទអាណាព្យាបាល']));
      const guardianJob = readRowCell(row, ['មុខរបរអាណាព្យាបាល']);
      const guardianPhone = readRowCell(row, [
        'លេខទូរស័ព្ទអាណាព្យាបាល',
        'លេខទូសព្ទអាណាព្យាបាល',
        'Phone',
      ]);

      const previousGrade = readRowCell(row, [
        'មកពីថ្នាក់',
        'ថ្នាក់ទីដើម',
        'មកពីថ្នាក់ទី',
        ...(hasExplicitPrevGradeCol ? ['ថ្នាក់ទី'] : []),
      ]);
      const enrollmentRaw = readRowCell(row, ['មកពី', 'ប្រភពសិស្ស']);
      const previousSchool = readRowCell(row, ['មកពីសាលា', 'សាលាដើម']);
      const enrollmentType: Student['enrollmentType'] =
        enrollmentRaw === 'ផ្ទេរចូល' ||
        enrollmentRaw === 'ត្រួតថ្នាក់' ||
        enrollmentRaw === 'ឡើងថ្នាក់'
          ? enrollmentRaw
          : previousSchool &&
            settings.schoolName &&
            !previousSchool.includes(settings.schoolName)
          ? 'ផ្ទេរចូល'
          : 'ឡើងថ្នាក់';

      const incomingStudent: Student = {
        id: `stu_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        classId: targetClass.id,
        studentCode: code,
        bemisCode: readRowCell(row, ['អត្តលេខ BEMIS', 'BEMIS']),
        fullNameKh: nameKh,
        fullNameEn: readRowCell(row, ['ឈ្មោះឡាតាំង', 'Latin Name']),
        gender,
        dob: parseExcelDobValue(row['ថ្ងៃខែឆ្នាំកំណើត'] || row['DOB']),
        pob,
        pobProvince,
        pobVillage,
        pobCommune,
        pobDistrict,
        address,
        addrProvince,
        addrVillage,
        addrCommune,
        addrDistrict,
        studentPhone: readRowCell(row, ['លេខទូរស័ព្ទសិស្ស', 'លេខទូសព្ទសិស្ស']),
        nationality: 'ខ្មែរ',
        ethnicity: 'ខ្មែរ',
        photoUrl: '',
        role,
        fatherName: readRowCell(row, ['ឈ្មោះឪពុក', 'Father']),
        fatherJob: readRowCell(row, ['មុខរបរឪពុក']),
        fatherPhone,
        motherName: readRowCell(row, ['ឈ្មោះម្ដាយ', 'ឈ្មោះម្តាយ', 'Mother']),
        motherJob: readRowCell(row, ['មុខរបរម្ដាយ', 'មុខរបរម្តាយ']),
        motherPhone,
        hasGuardian: Boolean(guardianName || guardianJob || guardianPhone),
        guardianName,
        guardianGender,
        guardianJob,
        guardianPhone: guardianPhone || fatherPhone || motherPhone,
        telegram: '',
        socialStatus:
          (readRowCell(row, ['ស្ថានភាពសង្គម']) as Student['socialStatus']) || 'ធម្មតា',
        enrollmentType,
        previousGrade,
        previousSchool,
        otherNotes: readRowCell(row, ['ផ្សេងៗ', 'កំណត់សម្គាល់']),
        conductGrade: 'ល្អណាស់',
        healthNotes: '',
        behaviorNotes: '',
        status: 'កំពុងសិក្សា',
      };

      const explicitKey = explicitCode ? normKey(explicitCode) : '';
      const dupSeen = explicitKey ? seenInExcelByCode.get(explicitKey) : undefined;
      const existingList = explicitKey ? existingByCode.get(explicitKey) : undefined;
      const existingMatch =
        existingList?.find((m) => m.classId === targetClass!.id) || existingList?.[0];

      if (dupSeen) {
        conflicts.push({
          id: `cfl_${Date.now()}_${conflicts.length}_${Math.random().toString(36).slice(2, 5)}`,
          studentCode: code,
          incomingStudent,
          targetClassName: targetClass.name,
          existingStudent: dupSeen.student,
          existingClassName: dupSeen.className,
          duplicateInFile: true,
          reason: 'duplicate_in_file',
          diffs: computeStudentDiffs(dupSeen.student, incomingStudent, dupSeen.className, targetClass.name),
        });
        return;
      }

      if (explicitKey) {
        seenInExcelByCode.set(explicitKey, {
          student: incomingStudent,
          className: targetClass.name,
        });
      }

      if (existingMatch) {
        const oldClassName = classNameById.get(existingMatch.classId) || '—';
        conflicts.push({
          id: `cfl_${Date.now()}_${conflicts.length}_${Math.random().toString(36).slice(2, 5)}`,
          studentCode: code,
          incomingStudent,
          targetClassName: targetClass.name,
          existingStudent: existingMatch,
          existingClassName: oldClassName,
          duplicateInFile: false,
          reason:
            existingMatch.classId === targetClass.id
              ? 'existing_same_class'
              : 'existing_other_class',
          diffs: computeStudentDiffs(existingMatch, incomingStudent, oldClassName, targetClass.name),
        });
        return;
      }

      newStudents.push(incomingStudent);
      countByClassId.set(targetClass.id, (countByClassId.get(targetClass.id) || 0) + 1);
    });
  }

  const allKnownClasses = [...existingClasses, ...newClassesToCreate];
  const classSummary = allKnownClasses
    .filter((c) => (countByClassId.get(c.id) || 0) > 0)
    .map((c) => ({
      className: c.name,
      count: countByClassId.get(c.id) || 0,
      created: createdClassIdSet.has(c.id),
    }));

  return {
    newStudents,
    conflicts,
    newClassesToCreate,
    classSummary,
    skippedNoClassCount,
    totalParsedRows,
  };
}

/**
 * School-wide OR Single-Class Excel Student Importer (simple non-interactive wrapper):
 */
export async function parseSchoolStudentsAndClassesFromExcel(
  file: File,
  existingClasses: Classroom[],
  settings: SchoolSettings,
  existingStudentCount: number,
  fallbackClassId?: string
): Promise<SchoolStudentImportResult> {
  const placeholderExisting: Student[] = Array.from({ length: existingStudentCount }).map(
    (_, i) =>
      ({
        id: `__count_${i}`,
        classId: '',
        studentCode: '',
        fullNameKh: '',
        fullNameEn: '',
        gender: 'ស្រី',
        dob: '',
        pob: '',
        address: '',
        photoUrl: '',
        role: 'សិស្សធម្មតា',
        fatherName: '',
        fatherJob: '',
        motherName: '',
        motherJob: '',
        guardianPhone: '',
        telegram: '',
        healthNotes: '',
        behaviorNotes: '',
        status: 'កំពុងសិក្សា',
      }) as Student
  );
  const res = await analyzeSchoolStudentExcelImport(
    file,
    existingClasses,
    placeholderExisting,
    settings,
    { fallbackClassId }
  );
  return {
    studentsToAdd: res.newStudents,
    newClassesToCreate: res.newClassesToCreate,
    classSummary: res.classSummary,
    skippedNoClassCount: res.skippedNoClassCount,
  };
}

export async function parseStudentsFromExcel(
  file: File,
  classId: string,
  startingCount: number
): Promise<Student[]> {
  const res = await parseSchoolStudentsAndClassesFromExcel(
    file,
    [
      {
        id: classId,
        name: classId,
        gradeLevel: 'ថ្នាក់ទី ១២',
        track: 'science',
        englishDeduction: 0,
        classCode: classId,
        academicYear: '',
        roomNumber: '',
        homeroomTeacher: '',
        gradingScale: 'scale_50',
        attendanceMode: 'both',
        subjects: [],
        lockedPeriodIds: [],
        timetable: [],
        seatingCols: 5,
        seatingRows: 10,
        seatingMap: {},
        scheduleSummary: '',
        notes: '',
      },
    ],
    {
      schoolName: '',
      departmentName: '',
      teacherName: '',
      teacherPhone: '',
      principalName: '',
      academicYear: '២០២៦-២០២៧',
      provinceOrCity: '',
    },
    startingCount,
    classId
  );
  return res.studentsToAdd;
}

/**
 * 2. Exact School Standard Monthly Score Excel Template (វិទ្យាល័យហ៊ុនសែនសំពៅពូន)
 * Columns match the user's exact specification:
 * ថ្នាក់ទី, អត្តលេខ, នាមត្រកូល និងនាមខ្លួន, ភេទ, លេខតុ, លេខបន្ទប់,
 * សរសេរតាមអាន, តែងសេចក្ដី, ល្បឿនអំណាន, ភាសាខ្មែរ, គណិតវិទ្យា, រូបវិទ្យា, គីមីវិទ្យា, ជីវវិទ្យា,
 * ប្រវត្តិវិទ្យា, ព័ត៌មានវិទ្យា, សីល-ពលរដ្ឋ, ផែនដីវិទ្យា, ភូមិវិទ្យា, គេហ, អប់រំកាយ, បំណិន, សេដ្ឋកិច្ច, សិល្បៈ, កសិកម្ម, ភាសាបរទេស
 */
export function downloadMonthlyScoreExcelTemplate(
  classroom: Classroom,
  students: Student[],
  periodLabel: string,
  existingScores?: Record<string, Record<string, number | null>>,
  existingMeta?: Record<string, StudentExamMeta>,
  includeAll20Columns = true
) {
  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');
  const subjectList = includeAll20Columns
    ? classroom.subjects.filter((s) => !s.isScheduleOnly)
    : classroom.subjects.filter((s) => !s.isScheduleOnly && s.maxScore > 0);

  const rows = activeStudents.map((stu, idx) => {
    const meta = existingMeta?.[stu.id];
    const row: Record<string, string | number> = {
      'ថ្នាក់ទី': classroom.name,
      'អត្តលេខ': stu.studentCode,
      'នាមត្រកូល និងនាមខ្លួន': stu.fullNameKh,
      'ភេទ': stu.gender,
      'លេខតុ': meta?.seatNumber || String(idx + 1).padStart(2, '0'),
      'លេខបន្ទប់': meta?.examRoom || classroom.roomNumber || '',
    };
    subjectList.forEach((sub) => {
      const val = existingScores?.[stu.id]?.[sub.id];
      row[sub.name] = typeof val === 'number' ? val : '';
    });
    return row;
  });

  const headers = [
    'ថ្នាក់ទី',
    'អត្តលេខ',
    'នាមត្រកូល និងនាមខ្លួន',
    'ភេទ',
    'លេខតុ',
    'លេខបន្ទប់',
    ...subjectList.map((s) => s.name),
  ];
  const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  ws['!cols'] = [
    { wch: 12 },
    { wch: 11 },
    { wch: 24 },
    { wch: 6 },
    { wch: 8 },
    { wch: 14 },
    ...subjectList.map(() => ({ wch: 13 })),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'តារាងពិន្ទុ');
  XLSX.writeFile(wb, `គំរូពិន្ទុ_${classroom.name}_${periodLabel}.xlsx`);
}

export interface ParsedMonthlyScoreResult {
  matchedStudentsCount: number;
  unmatchedRowNames: string[];
  matchedSubjectIds: string[];
  matchedSubjectNames: string[];
  scores: Record<string, Record<string, number | null>>;
  comments: Record<string, string>;
  examMeta: Record<string, StudentExamMeta>;
  suggestedTrack?: 'science' | 'social';
  suggestedPresetId?: string;
  trackMismatchNote?: string;
}

export interface ParsedClassMasterSlice {
  classroom: Classroom;
  matchedStudentsCount: number;
  totalActiveStudents: number;
  matchedSubjectIds: string[];
  matchedSubjectNames: string[];
  scores: Record<string, Record<string, number | null>>;
  comments: Record<string, string>;
  examMeta: Record<string, StudentExamMeta>;
  suggestedTrack?: 'science' | 'social';
  suggestedPresetId?: string;
  trackMismatchNote?: string;
}

export interface ParsedSchoolMasterResult {
  classesMatched: ParsedClassMasterSlice[];
  totalMatchedStudents: number;
  unmatchedRowNames: string[];
  sheetCount: number;
}

const KH_TO_LATIN_DIGITS: Record<string, string> = {
  '០': '0',
  '១': '1',
  '២': '2',
  '៣': '3',
  '៤': '4',
  '៥': '5',
  '៦': '6',
  '៧': '7',
  '៨': '8',
  '៩': '9',
};

function toAsciiDigits(str: string): string {
  return str.replace(/[០-៩]/g, (ch) => KH_TO_LATIN_DIGITS[ch] ?? ch);
}

function normKey(s: string): string {
  return toAsciiDigits(s)
    .replace(/\s+/g, '')
    .replace(/[()[\]៖:.\-_]/g, '')
    .toLowerCase();
}

function normClassToken(s: string): string {
  return normKey(s)
    .replace(/^ថ្នាក់ទី/, '')
    .replace(/^ថ្នាក់/, '')
    .replace(/^grade/, '')
    .replace(/^hssp/, '');
}

function isComputedScoreHeader(hNorm: string): boolean {
  return (
    hNorm.includes('eng25') ||
    hNorm.includes('eng2') ||
    hNorm.includes('ដកអង់គ្លេស') ||
    hNorm.includes('ពិន្ទុសរុប') ||
    hNorm.includes('មធ្យម') ||
    hNorm.includes('និទ្ទេស') ||
    hNorm.includes('ចំណាត់ថ្នាក់') ||
    hNorm.includes('ចំថ្នាក់')
  );
}

function matchHeadersToCanonical(headers: string[]) {
  const headerToCanon = new Map<string, (typeof SCHOOL_CANONICAL_SUBJECTS)[number]>();
  for (const header of headers) {
    const hNorm = normKey(header);
    if (!hNorm || isComputedScoreHeader(hNorm)) continue;
    const matched = SCHOOL_CANONICAL_SUBJECTS.find((canon) => {
      const candidates = [canon.name, canon.shortName, ...canon.aliases].map(normKey);
      return candidates.some(
        (cand) => cand && (hNorm === cand || hNorm.startsWith(cand) || (cand.length >= 4 && hNorm.includes(cand)))
      );
    });
    if (matched) headerToCanon.set(header, matched);
  }
  return headerToCanon;
}

function extractRowScoresAndMeta(
  row: Record<string, unknown>,
  headerToCanon: Map<string, (typeof SCHOOL_CANONICAL_SUBJECTS)[number]>,
  subjectsActuallyScored: Set<string>
): {
  stuScoreObj: Record<string, number | null>;
  hasAnyVal: boolean;
  meta?: StudentExamMeta;
  comment: string;
} {
  const seatNumber = String(row['លេខតុ'] || row['Seat'] || '').trim();
  const examRoom = String(row['លេខបន្ទប់'] || row['Room'] || '').trim();
  const meta = seatNumber || examRoom ? { seatNumber, examRoom } : undefined;

  const stuScoreObj: Record<string, number | null> = {};
  let hasAnyVal = false;

  headerToCanon.forEach((canon, headerKey) => {
    const rawCell = row[headerKey];
    if (rawCell === '' || rawCell === null || rawCell === undefined) return;
    const num = Number(String(rawCell).replace(',', '.').trim());
    if (!Number.isNaN(num)) {
      // Preserve exact numeric scores from Excel without silently truncating to stale caps
      stuScoreObj[canon.id] = round2(Math.max(0, num));
      subjectsActuallyScored.add(canon.id);
      hasAnyVal = true;
    }
  });

  if (
    stuScoreObj['sub_kh'] === undefined &&
    (typeof stuScoreObj['sub_dictation'] === 'number' || typeof stuScoreObj['sub_essay'] === 'number')
  ) {
    stuScoreObj['sub_kh'] = round2(
      (stuScoreObj['sub_dictation'] || 0) + (stuScoreObj['sub_essay'] || 0)
    );
    subjectsActuallyScored.add('sub_kh');
  }

  const comment = String(row['មតិយោបល់គ្រូ'] || row['មតិយោបល់'] || row['Comment'] || '').trim();
  return { stuScoreObj, hasAnyVal, meta, comment };
}

function detectUpperSecondaryTrackFromScores(
  classroom: Classroom,
  scores: Record<string, Record<string, number | null>>
): {
  suggestedTrack: 'science' | 'social';
  suggestedPresetId: string;
  trackMismatchNote: string;
} | null {
  const gAscii = toAsciiDigits(classroom.gradeLevel || classroom.name || '');
  const isUpper = gAscii.includes('11') || gAscii.includes('12');
  if (!isUpper || classroom.track === 'custom') return null;

  const maxBySub = new Map<string, number>();
  Object.values(scores).forEach((stuScores) => {
    Object.entries(stuScores).forEach(([subId, val]) => {
      if (typeof val === 'number' && !Number.isNaN(val)) {
        maxBySub.set(subId, Math.max(maxBySub.get(subId) ?? 0, val));
      }
    });
  });

  const maxKh = maxBySub.get('sub_kh') ?? 0;
  const maxMath = maxBySub.get('sub_math') ?? 0;
  const maxPhy = maxBySub.get('sub_phy') ?? 0;
  const maxChem = maxBySub.get('sub_chem') ?? 0;
  const maxBio = maxBySub.get('sub_bio') ?? 0;
  const maxHist = maxBySub.get('sub_hist') ?? 0;
  const maxMoral = maxBySub.get('sub_moral') ?? 0;
  const maxGeo = maxBySub.get('sub_geo') ?? 0;

  const hasSocialScores =
    (maxKh > 75 || maxHist > 50 || maxMoral > 50 || maxGeo > 50) &&
    maxMath <= 75 &&
    maxPhy <= 50 &&
    maxChem <= 50 &&
    maxBio <= 50;

  const hasScienceScores =
    (maxMath > 75 || maxPhy > 50 || maxChem > 50 || maxBio > 50) &&
    maxKh <= 75 &&
    maxHist <= 50 &&
    maxMoral <= 50 &&
    maxGeo <= 50;

  const khMax = classroom.subjects.find((s) => s.id === 'sub_kh')?.maxScore ?? 0;
  const mathMax = classroom.subjects.find((s) => s.id === 'sub_math')?.maxScore ?? 0;
  const histMax = classroom.subjects.find((s) => s.id === 'sub_hist')?.maxScore ?? 0;

  const staleSocialSubjects = classroom.track === 'social' && khMax === 75 && mathMax === 125;
  const staleScienceSubjects = classroom.track === 'science' && khMax === 125 && mathMax === 75;

  let targetTrack: 'science' | 'social' | null = null;
  if (hasSocialScores) targetTrack = 'social';
  else if (hasScienceScores) targetTrack = 'science';
  else if (staleSocialSubjects) targetTrack = 'social';
  else if (staleScienceSubjects) targetTrack = 'science';

  if (!targetTrack) return null;

  const expectedKh = targetTrack === 'social' ? 125 : 75;
  const expectedMath = targetTrack === 'social' ? 75 : 125;
  const expectedHist = targetTrack === 'social' ? 75 : 50;

  const needsUpdate =
    classroom.track !== targetTrack ||
    khMax !== expectedKh ||
    mathMax !== expectedMath ||
    histMax !== expectedHist;
  if (!needsUpdate) return null;

  return {
    suggestedTrack: targetTrack,
    suggestedPresetId: resolveUpperSecondaryPresetId(
      classroom.gradeLevel || classroom.name,
      targetTrack
    ),
    trackMismatchNote:
      targetTrack === 'social'
        ? 'រកឃើញពិន្ទុផ្នែកវិទ្យាសាស្ត្រសង្គម (ខ្មែរ 125, គណិត/ប្រវត្តិ/សីល/ភូមិ 75) — នឹងកែពិន្ទុពេញថ្នាក់ស្វ័យប្រវត្តិ'
        : 'រកឃើញពិន្ទុផ្នែកវិទ្យាសាស្ត្រពិត (គណិត 125, រូប/គីមី/ជីវៈ/ខ្មែរ 75) — នឹងកែពិន្ទុពេញថ្នាក់ស្វ័យប្រវត្តិ',
  };
}

/**
 * Download ONE School-Wide Master Excel Template covering ALL classes (Grades 7-12)
 */
export function downloadSchoolMasterScoreTemplate(
  classes: Classroom[],
  students: Student[],
  periodLabel: string,
  scoreSheets: Array<{
    classId: string;
    periodId: string;
    scores: Record<string, Record<string, number | null>>;
    examMeta?: Record<string, StudentExamMeta>;
  }>,
  periodId: string
) {
  const sheetByClassId = new Map(
    scoreSheets.filter((s) => s.periodId === periodId).map((s) => [s.classId, s])
  );

  const rows: Array<Record<string, string | number>> = [];
  classes.forEach((cls) => {
    const activeStudents = students.filter((s) => s.classId === cls.id && s.status === 'កំពុងសិក្សា');
    const existing = sheetByClassId.get(cls.id);
    activeStudents.forEach((stu, idx) => {
      const meta = existing?.examMeta?.[stu.id];
      const row: Record<string, string | number> = {
        'ថ្នាក់ទី': cls.name,
        'អត្តលេខ': stu.studentCode,
        'នាមត្រកូល និងនាមខ្លួន': stu.fullNameKh,
        'ភេទ': stu.gender,
        'លេខតុ': meta?.seatNumber || String(idx + 1).padStart(2, '0'),
        'លេខបន្ទប់': meta?.examRoom || cls.roomNumber || '',
      };
      SCHOOL_CANONICAL_SUBJECTS.forEach((canon) => {
        const val = existing?.scores?.[stu.id]?.[canon.id];
        row[canon.name] = typeof val === 'number' ? val : '';
      });
      rows.push(row);
    });
  });

  const headers = [
    'ថ្នាក់ទី',
    'អត្តលេខ',
    'នាមត្រកូល និងនាមខ្លួន',
    'ភេទ',
    'លេខតុ',
    'លេខបន្ទប់',
    ...SCHOOL_CANONICAL_SUBJECTS.map((c) => c.name),
  ];
  const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  ws['!cols'] = [
    { wch: 14 },
    { wch: 12 },
    { wch: 24 },
    { wch: 6 },
    { wch: 8 },
    { wch: 14 },
    ...SCHOOL_CANONICAL_SUBJECTS.map(() => ({ wch: 13 })),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'គ្រប់ថ្នាក់_៧-១២');
  XLSX.writeFile(wb, `គំរូពិន្ទុរួម_គ្រប់ថ្នាក់_៧-១២_${periodLabel}.xlsx`);
}

/**
 * School-Wide Multi-Class Excel Importer (Admin Uploads Grades 7-12 Together)
 * Supports BOTH:
 *  - Single sheet containing all Grades 7-12 rows with `ថ្នាក់ទី` column
 *  - Multiple sheets (e.g. 1 tab per class or grade) inside one Excel file
 */
export async function parseSchoolMasterScoresFromExcel(
  file: File,
  classes: Classroom[],
  students: Student[]
): Promise<ParsedSchoolMasterResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');
  const classById = new Map(classes.map((c) => [c.id, c]));

  // Class lookup by normalized name, short token (e.g. 12a), and classCode
  const classByToken = new Map<string, Classroom>();
  classes.forEach((c) => {
    classByToken.set(normKey(c.name), c);
    classByToken.set(normClassToken(c.name), c);
    if (c.classCode) {
      classByToken.set(normKey(c.classCode), c);
      classByToken.set(normClassToken(c.classCode), c);
    }
  });

  // Per-class student lookups + global unique studentCode lookup fallback
  const studentsByClassCode = new Map<string, Student>();
  const studentsByClassName = new Map<string, Student>();
  const globalByCode = new Map<string, Student | 'ambiguous'>();
  const globalByBemis = new Map<string, Student>();

  activeStudents.forEach((s) => {
    const codeKey = normKey(s.studentCode);
    const nameKey = normKey(s.fullNameKh);
    studentsByClassCode.set(`${s.classId}::${codeKey}`, s);
    studentsByClassName.set(`${s.classId}::${nameKey}`, s);
    if (codeKey) {
      globalByCode.set(codeKey, globalByCode.has(codeKey) ? 'ambiguous' : s);
    }
    if (s.bemisCode) {
      globalByBemis.set(normKey(s.bemisCode), s);
    }
  });

  const accumulators = new Map<
    string,
    {
      classroom: Classroom;
      scores: Record<string, Record<string, number | null>>;
      comments: Record<string, string>;
      examMeta: Record<string, StudentExamMeta>;
      subjectsScored: Set<string>;
      matchedStudentIds: Set<string>;
    }
  >();

  const getAcc = (cls: Classroom) => {
    let acc = accumulators.get(cls.id);
    if (!acc) {
      acc = {
        classroom: cls,
        scores: {},
        comments: {},
        examMeta: {},
        subjectsScored: new Set<string>(),
        matchedStudentIds: new Set<string>(),
      };
      accumulators.set(cls.id, acc);
    }
    return acc;
  };

  const unmatchedRowNames: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    if (rows.length === 0) continue;

    const headerToCanon = matchHeadersToCanonical(Object.keys(rows[0]));
    if (headerToCanon.size === 0) continue;

    const sheetClassHint =
      classByToken.get(normKey(sheetName)) || classByToken.get(normClassToken(sheetName));

    for (const row of rows) {
      const rawClass = String(
        row['ថ្នាក់ទី'] || row['ថ្នាក់'] || row['Class'] || row['Grade'] || ''
      ).trim();
      const rawCode = String(row['អត្តលេខ'] || row['Code'] || row['ID'] || '').trim();
      const rawBemis = String(row['អត្តលេខ BEMIS'] || row['BEMIS'] || '').trim();
      const rawName = String(
        row['នាមត្រកូល និងនាមខ្លួន'] ||
          row['គោត្តនាម-នាម'] ||
          row['ឈ្មោះសិស្ស'] ||
          row['ឈ្មោះ'] ||
          row['Full Name'] ||
          row['Name'] ||
          ''
      ).trim();

      if (!rawCode && !rawName) continue;
      if (rawName.startsWith('សង្ខេប') || rawName.startsWith('សរុប')) continue;

      let targetClass: Classroom | undefined =
        (rawClass ? classByToken.get(normKey(rawClass)) || classByToken.get(normClassToken(rawClass)) : undefined) ||
        sheetClassHint;

      let student: Student | undefined;
      if (targetClass) {
        student =
          (rawCode ? studentsByClassCode.get(`${targetClass.id}::${normKey(rawCode)}`) : undefined) ||
          (rawName ? studentsByClassName.get(`${targetClass.id}::${normKey(rawName)}`) : undefined);
      }

      // Fallback: unique code or BEMIS across entire school
      if (!student && rawBemis) {
        const byBemis = globalByBemis.get(normKey(rawBemis));
        if (byBemis) {
          student = byBemis;
          targetClass = classById.get(byBemis.classId);
        }
      }
      if (!student && rawCode) {
        const byCode = globalByCode.get(normKey(rawCode));
        if (byCode && byCode !== 'ambiguous') {
          student = byCode;
          targetClass = classById.get(byCode.classId);
        }
      }

      if (!student || !targetClass) {
        if (rawName || rawCode) {
          unmatchedRowNames.push(rawClass ? `${rawClass}: ${rawName || rawCode}` : rawName || rawCode);
        }
        continue;
      }

      const acc = getAcc(targetClass);
      const { stuScoreObj, hasAnyVal, meta, comment } = extractRowScoresAndMeta(
        row,
        headerToCanon,
        acc.subjectsScored
      );

      if (meta) acc.examMeta[student.id] = meta;
      if (comment) acc.comments[student.id] = comment;
      if (hasAnyVal) {
        acc.scores[student.id] = { ...(acc.scores[student.id] || {}), ...stuScoreObj };
        acc.matchedStudentIds.add(student.id);
      }
    }
  }

  const classesMatched: ParsedClassMasterSlice[] = classes
    .filter((c) => accumulators.has(c.id))
    .map((c) => {
      const acc = accumulators.get(c.id)!;
      const totalActiveStudents = activeStudents.filter((s) => s.classId === c.id).length;
      const matchedSubjectIds = Array.from(acc.subjectsScored);
      const matchedSubjectNames = c.subjects
        .filter((s) => acc.subjectsScored.has(s.id))
        .map((s) => s.name);
      const trackFix = detectUpperSecondaryTrackFromScores(c, acc.scores);
      return {
        classroom: c,
        matchedStudentsCount: acc.matchedStudentIds.size,
        totalActiveStudents,
        matchedSubjectIds,
        matchedSubjectNames,
        scores: acc.scores,
        comments: acc.comments,
        examMeta: acc.examMeta,
        ...(trackFix || {}),
      };
    });

  const totalMatchedStudents = classesMatched.reduce((sum, item) => sum + item.matchedStudentsCount, 0);

  return {
    classesMatched,
    totalMatchedStudents,
    unmatchedRowNames,
    sheetCount: wb.SheetNames.length,
  };
}

/**
 * Smart Monthly Excel Importer matching វិទ្យាល័យហ៊ុនសែនសំពៅពូន's EXACT columns & Khmer spelling variants:
 * - Matches student by អត្តលេខ OR នាមត្រកូល និងនាមខ្លួន (or គោត្តនាម-នាម)
 * - Matches all 20 canonical subjects including typos like សរសរតាមអាន, ប្រវិត្តវិទ្យា, គេហ, បំណិន, សីល-ពលរដ្ឋ
 * - Imports លេខតុ & លេខបន្ទប់
 * - Auto-derives ភាសាខ្មែរ = សរសេរតាមអាន + តែងសេចក្ដី if ភាសាខ្មែរ column is blank
 */
export async function parseMonthlyScoresFromExcel(
  file: File,
  classroom: Classroom,
  students: Student[]
): Promise<ParsedMonthlyScoreResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');
  const studentByCode = new Map(activeStudents.map((s) => [normKey(s.studentCode), s]));
  const studentByName = new Map(activeStudents.map((s) => [normKey(s.fullNameKh), s]));

  const allHeaders = rows.length > 0 ? Object.keys(rows[0]) : [];
  const headerToCanon = matchHeadersToCanonical(allHeaders);

  const scores: Record<string, Record<string, number | null>> = {};
  const comments: Record<string, string> = {};
  const examMeta: Record<string, StudentExamMeta> = {};
  const unmatchedRowNames: string[] = [];
  const subjectsActuallyScored = new Set<string>();
  let matchedStudentsCount = 0;

  for (const row of rows) {
    const rawCode = String(row['អត្តលេខ'] || row['Code'] || row['ID'] || '').trim();
    const rawName = String(
      row['នាមត្រកូល និងនាមខ្លួន'] ||
        row['គោត្តនាម-នាម'] ||
        row['ឈ្មោះសិស្ស'] ||
        row['ឈ្មោះ'] ||
        row['Full Name'] ||
        row['Name'] ||
        ''
    ).trim();

    if (!rawCode && !rawName) continue;
    if (rawName.startsWith('សង្ខេប') || rawName.startsWith('សរុប')) continue;

    const student =
      (rawCode ? studentByCode.get(normKey(rawCode)) : undefined) ||
      (rawName ? studentByName.get(normKey(rawName)) : undefined);

    if (!student) {
      if (rawName) unmatchedRowNames.push(rawName);
      continue;
    }

    const { stuScoreObj, hasAnyVal, meta, comment } = extractRowScoresAndMeta(
      row,
      headerToCanon,
      subjectsActuallyScored
    );

    if (meta) examMeta[student.id] = meta;
    if (comment) comments[student.id] = comment;

    if (hasAnyVal) {
      scores[student.id] = stuScoreObj;
      matchedStudentsCount += 1;
    }
  }

  const matchedSubjectIds = Array.from(subjectsActuallyScored);
  const matchedSubjectNames = classroom.subjects
    .filter((s) => subjectsActuallyScored.has(s.id))
    .map((s) => s.name);

  const trackFix = detectUpperSecondaryTrackFromScores(classroom, scores);

  return {
    matchedStudentsCount,
    unmatchedRowNames,
    matchedSubjectIds,
    matchedSubjectNames,
    scores,
    comments,
    examMeta,
    ...(trackFix || {}),
  };
}

/**
 * 3. Export Period / Semester Exam Results matching the EXACT School Columns
 */
export function exportPeriodScoreSheetToExcel(
  classroom: Classroom,
  periodLabel: string,
  results: StudentPeriodResult[],
  stats: ClassStatistics,
  visibleSubjectIds?: string[],
  semesterRowsMap?: Map<string, SemesterStudentRow>
) {
  const subjectsToExport = visibleSubjectIds
    ? classroom.subjects.filter((s) => !s.isScheduleOnly && visibleSubjectIds.includes(s.id))
    : classroom.subjects.filter((s) => !s.isScheduleOnly && (s.maxScore > 0 || stats.activeSubjectIds.includes(s.id)));

  const rows = results.map((r) => {
    const row: Record<string, string | number> = {
      'ថ្នាក់ទី': classroom.name,
      'អត្តលេខ': r.student.studentCode,
      'នាមត្រកូល និងនាមខ្លួន': r.student.fullNameKh,
      'ភេទ': r.student.gender,
      'លេខតុ': r.seatNumber || '',
      'លេខបន្ទប់': r.examRoom || '',
    };

    subjectsToExport.forEach((sub) => {
      const val = r.scoresBySubject[sub.id];
      row[sub.name] = val !== null && val !== undefined ? val : '';
    });

    if (stats.englishDeductionUsed > 0) {
      row['ENG - 25'] = r.hasAnyScore ? r.englishBonus : '';
    }
    row['ពិន្ទុសរុប(គណនា)'] = r.hasAnyScore ? r.totalScore : '';
    row['ពិន្ទុសរុប(ជាក់ស្តែង)'] = r.hasAnyScore ? r.actualTotalScore : '';
    row['មធ្យមភាគ'] = r.hasAnyScore ? r.average : '';
    row['និទ្ទេស'] = r.hasAnyScore ? r.grade.letter : '';
    row['ចំ.ថ្នាក់'] = r.rank ?? '';

    if (semesterRowsMap) {
      const semRow = semesterRowsMap.get(r.student.id);
      row['មធ្យមខែឆមាស'] = semRow?.monthsAverage ?? '';
      row['ម.ប្រចាំឆមាស'] = semRow?.semesterAverage ?? '';
      row['និទ្ទេស (ឆមាស)'] = semRow?.hasData ? semRow.grade.letter : '';
      row['ចំណាត់ថ្នាក់ (ឆមាស)'] = semRow?.rank ?? '';
    }

    return row;
  });

  rows.push({
    'ថ្នាក់ទី': '',
    'អត្តលេខ': '',
    'នាមត្រកូល និងនាមខ្លួន': `សង្ខេប៖ សរុប ${stats.totalStudents} (ស្រី ${stats.femaleStudents}) • មេគុណ ${stats.totalCoefficient} (សរុប ${stats.totalMaxForDivisor}) • ជាប់ ${stats.passedTotal} (${stats.passRate}%)`,
    'ភេទ': '',
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'តារាងលទ្ធផល');
  XLSX.writeFile(wb, `KrouSmart_លទ្ធផល_${classroom.name}_${periodLabel}.xlsx`);
}

export function exportSemesterSummaryToExcel(
  classroom: Classroom,
  semester: 1 | 2,
  activeMonthIds: string[],
  rowsData: SemesterStudentRow[]
) {
  const rows = rowsData.map((r, idx) => {
    const row: Record<string, string | number> = {
      'ល.រ': idx + 1,
      'អត្តលេខ': r.student.studentCode,
      'នាមត្រកូល និងនាមខ្លួន': r.student.fullNameKh,
      'ភេទ': r.student.gender,
    };
    activeMonthIds.forEach((mId) => {
      const pDef = SCORE_PERIODS.find((p) => p.id === mId);
      const val = r.monthlyAverages[mId];
      row[pDef?.shortLabel || mId] = val !== null && val !== undefined ? val : '';
    });
    row['មធ្យមខែឆមាស'] = r.monthsAverage ?? '';
    row[`ប្រឡងឆមាស ${semester}`] = r.examAverage ?? '';
    row['ម.ប្រចាំឆមាស'] = r.semesterAverage ?? '';
    row['និទ្ទេស'] = r.hasData ? r.grade.letter : '';
    row['ចំណាត់ថ្នាក់'] = r.rank ?? '';
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `ឆមាសទី${semester}`);
  XLSX.writeFile(wb, `KrouSmart_លទ្ធផលឆមាសទី${semester}_${classroom.name}.xlsx`);
}

export function exportAnnualSummaryToExcel(
  classroom: Classroom,
  rowsData: AnnualStudentRow[],
  subjectAnalysis?: SubjectAnalysisRow[]
) {
  const rows = rowsData.map((r, idx) => ({
    'ល.រ': idx + 1,
    'អត្តលេខ': r.student.studentCode,
    'នាមត្រកូល និងនាមខ្លួន': r.student.fullNameKh,
    'ភេទ': r.student.gender,
    'ម.ប្រចាំឆមាសទី១': r.sem1Average ?? '',
    'ម.ប្រចាំឆមាសទី២': r.sem2Average ?? '',
    'មធ្យមភាគប្រចាំឆ្នាំ': r.annualAverage ?? '',
    'ចំណាត់ថ្នាក់': r.rank ?? '',
    'និទ្ទេស': r.hasData ? r.grade.letter : '',
    'លទ្ធផលដំណាច់ឆ្នាំ': r.outcome,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'លទ្ធផលប្រចាំឆ្នាំ');

  if (subjectAnalysis && subjectAnalysis.length > 0) {
    const subRows = subjectAnalysis.map((s, idx) => ({
      'ល.រ': idx + 1,
      'មុខវិជ្ជា': s.subjectName,
      'ពិន្ទុអតិបរមា': s.maxScore,
      'ចំនួនសិស្សមានពិន្ទុ': s.gradedCount,
      'ជាប់ (សរុប)': s.passedTotal,
      'ជាប់ (ស្រី)': s.passedFemale,
      'ធ្លាក់ (សរុប)': s.failedTotal,
      'ធ្លាក់ (ស្រី)': s.failedFemale,
      'ភាគរយជាប់ (%)': s.passRate,
      'មធ្យមភាគពិន្ទុ': s.avgScore,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(subRows), 'វិភាគតាមមុខវិជ្ជា');
  }

  XLSX.writeFile(wb, `KrouSmart_លទ្ធផលដំណាច់ឆ្នាំ_${classroom.name}.xlsx`);
}

export function exportEnrollmentAndAttendanceToExcel(
  classroom: Classroom,
  enrollment: EnrollmentStats,
  attRows: StudentAttendanceSummary[],
  monthLabel: string
) {
  const wb = XLSX.utils.book_new();
  const summaryRows = [
    { 'បរិយាយស្ថានភាពសិស្ស': 'សិស្សដើមឆ្នាំ / សរុបក្នុងបញ្ជី', 'សរុប': enrollment.initialTotal, 'ស្រី': enrollment.initialFemale },
    { 'បរិយាយស្ថានភាពសិស្ស': 'សិស្សឡើងថ្នាក់', 'សរុប': enrollment.promotedInTotal, 'ស្រី': enrollment.promotedInFemale },
    { 'បរិយាយស្ថានភាពសិស្ស': 'សិស្សត្រួតថ្នាក់', 'សរុប': enrollment.repeatersTotal, 'ស្រី': enrollment.repeatersFemale },
    { 'បរិយាយស្ថានភាពសិស្ស': 'សិស្សផ្ទេរចូល', 'សរុប': enrollment.transferInTotal, 'ស្រី': enrollment.transferInFemale },
    { 'បរិយាយស្ថានភាពសិស្ស': 'សិស្សផ្ទេរចេញ', 'សរុប': enrollment.transferOutTotal, 'ស្រី': enrollment.transferOutFemale },
    { 'បរិយាយស្ថានភាពសិស្ស': 'សិស្សបោះបង់ការសិក្សា', 'សរុប': enrollment.dropoutTotal, 'ស្រី': enrollment.dropoutFemale },
    { 'បរិយាយស្ថានភាពសិស្ស': 'សិស្សកំពុងសិក្សាបច្ចុប្បន្ន', 'សរុប': enrollment.currentTotal, 'ស្រី': enrollment.currentFemale },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'ស្ថានភាពចូលរៀន');

  const attExport = attRows.map((r, idx) => ({
    'ល.រ': idx + 1,
    'អត្តលេខ': r.student.studentCode,
    'នាមត្រកូល និងនាមខ្លួន': r.student.fullNameKh,
    'ភេទ': r.student.gender,
    'មករៀន': r.present,
    'ច្បាប់ (P)': r.permission,
    'អត់ច្បាប់ (A)': r.absent,
    'មកយឺត (L)': r.late,
    'អត្រាវត្តមាន (%)': r.attendanceRate,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attExport), 'សង្ខេបវត្តមាន');

  XLSX.writeFile(wb, `KrouSmart_ស្ថានភាពចូលរៀន_${classroom.name}_${monthLabel}.xlsx`);
}

export function exportAgeAndSocialStatsToExcel(
  classroom: Classroom,
  ageRows: AgeDistributionRow[],
  students: Student[]
) {
  const wb = XLSX.utils.book_new();
  const ageExport = ageRows.map((r) => ({
    'កម្រិតអាយុ': r.ageLabel,
    'សរុប': r.total,
    'ប្រុស': r.male,
    'ស្រី': r.female,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ageExport), 'ស្ថិតិតាមអាយុ');

  const socialExport = students
    .filter((s) => s.status === 'កំពុងសិក្សា')
    .map((s, idx) => ({
      'ល.រ': idx + 1,
      'អត្តលេខ': s.studentCode,
      'អត្តលេខ BEMIS': s.bemisCode || '',
      'នាមត្រកូល និងនាមខ្លួន': s.fullNameKh,
      'ភេទ': s.gender,
      'ថ្ងៃខែឆ្នាំកំណើត': s.dob,
      'ស្ថានភាពសង្គម': s.socialStatus || 'ធម្មតា',
      'ប្រភពសិស្ស': s.enrollmentType || 'ឡើងថ្នាក់',
      'ទូរស័ព្ទអាណាព្យាបាល': s.guardianPhone,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(socialExport), 'បញ្ជីស្ថានភាពសង្គម');

  XLSX.writeFile(wb, `KrouSmart_ស្ថិតិអាយុ_សង្គម_${classroom.name}.xlsx`);
}
