import {
  AcademicYearPack,
  AppDatabase,
  Classroom,
  PriorYearTranscript,
  Student,
  TeacherAccount,
} from '../types';
import { SUBJECT_PRESETS } from './constants';
import { calculateAnnualSummary, calculateAttendanceSummaries } from './grading';

const KH_TO_ASCII: Record<string, string> = {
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

const ASCII_TO_KH: Record<string, string> = {
  '0': '០',
  '1': '១',
  '2': '២',
  '3': '៣',
  '4': '៤',
  '5': '៥',
  '6': '៦',
  '7': '៧',
  '8': '៨',
  '9': '៩',
};

export function toAsciiYearDigits(raw: string): string {
  return String(raw || '').replace(/[០-៩]/g, (ch) => KH_TO_ASCII[ch] ?? ch);
}

export function toKhmerYearDigits(raw: string): string {
  return String(raw || '').replace(/[0-9]/g, (ch) => ASCII_TO_KH[ch] ?? ch);
}

/**
 * Normalizes any year label (`២០២៦-២០២៧`, `2026 - 2027`) into a canonical ASCII slug (`2026-2027`).
 */
export function normalizeAcademicYearId(raw?: string): string {
  const ascii = toAsciiYearDigits(raw || '').trim();
  const match = ascii.match(/(\d{4})\s*[-–/]\s*(\d{4})/);
  if (match) return `${match[1]}-${match[2]}`;
  const cleaned = ascii.replace(/[^a-zA-Z0-9\-_]/g, '');
  return cleaned || '2026-2027';
}

export function suggestNextAcademicYear(existingYears: AcademicYearPack[]): {
  id: string;
  label: string;
} {
  let maxStart = 2026;
  existingYears.forEach((y) => {
    const m = normalizeAcademicYearId(y.id).match(/^(\d{4})-(\d{4})$/);
    if (m) {
      const start = Number(m[1]);
      if (start >= maxStart) maxStart = start + 1;
    }
  });
  const id = `${maxStart}-${maxStart + 1}`;
  return { id, label: toKhmerYearDigits(id) };
}

export type NewYearCopyMode = 'fresh' | 'copy_structure' | 'promote';

export interface PromotionClassPreview {
  sourceClassId: string;
  sourceClassName: string;
  targetClassName: string | null; // null => graduated Grade 12
  promotedCount: number;
  graduatedCount: number;
}

function getNextGradeClassName(
  className: string,
  gradeLevel: string
): { nextGrade: number | null; nextName: string | null; nextGradeLabel: string | null } {
  const asciiName = toAsciiYearDigits(className).trim();
  const asciiGrade = toAsciiYearDigits(gradeLevel).trim();
  const numMatch = asciiName.match(/(12|11|10|9|8|7)/) || asciiGrade.match(/(12|11|10|9|8|7)/);
  if (!numMatch) {
    return { nextGrade: null, nextName: className, nextGradeLabel: gradeLevel };
  }
  const cur = Number(numMatch[1]);
  if (cur >= 12) {
    return { nextGrade: null, nextName: null, nextGradeLabel: null };
  }
  const next = cur + 1;
  const suffix = asciiName.replace(/^ថ្នាក់ទី\s*/i, '').replace(/^(12|11|10|9|8|7)/, '');
  const nextName = `${next}${suffix}`.trim() || `${next}`;
  return {
    nextGrade: next,
    nextName,
    nextGradeLabel: `ថ្នាក់ទី ${toKhmerYearDigits(String(next))}`,
  };
}

function resolvePresetForNextGrade(
  nextGrade: number | null,
  sourceClass: Classroom,
  grade11TrackChoice: 'science' | 'social'
) {
  if (nextGrade === 7) return SUBJECT_PRESETS.find((p) => p.id === 'hssp_g7');
  if (nextGrade === 8) return SUBJECT_PRESETS.find((p) => p.id === 'hssp_g8');
  if (nextGrade === 9) return SUBJECT_PRESETS.find((p) => p.id === 'hssp_g9');
  if (nextGrade === 10) return SUBJECT_PRESETS.find((p) => p.id === 'hssp_g10');
  if (nextGrade === 11) {
    const tr =
      sourceClass.track === 'social' || sourceClass.track === 'science'
        ? sourceClass.track
        : grade11TrackChoice;
    return SUBJECT_PRESETS.find((p) => p.id === (tr === 'social' ? 'hssp_g11_soc' : 'hssp_g11_sci'));
  }
  if (nextGrade === 12) {
    const tr = sourceClass.track === 'social' ? 'social' : 'science';
    return SUBJECT_PRESETS.find((p) => p.id === (tr === 'social' ? 'hssp_g12_soc' : 'hssp_g12_sci'));
  }
  return undefined;
}

export function previewAcademicYearTransition(
  sourceDb: AppDatabase,
  mode: NewYearCopyMode
): PromotionClassPreview[] {
  if (mode === 'fresh') return [];
  return sourceDb.classes.map((cls) => {
    const activeCount = sourceDb.students.filter(
      (s) => s.classId === cls.id && s.status === 'កំពុងសិក្សា'
    ).length;
    if (mode === 'copy_structure') {
      return {
        sourceClassId: cls.id,
        sourceClassName: cls.name,
        targetClassName: cls.name,
        promotedCount: 0,
        graduatedCount: 0,
      };
    }
    const { nextName } = getNextGradeClassName(cls.name, cls.gradeLevel);
    return {
      sourceClassId: cls.id,
      sourceClassName: cls.name,
      targetClassName: nextName,
      promotedCount: nextName ? activeCount : 0,
      graduatedCount: nextName ? 0 : activeCount,
    };
  });
}

function makeScopedId(yearId: string, prefix: string, seedIdx: number): string {
  const safeYear = yearId.replace(/[^a-zA-Z0-9]/g, '_');
  return `${prefix}_${safeYear}_${Date.now()}_${seedIdx}_${Math.random().toString(36).slice(2, 5)}`;
}

/**
 * Builds a complete, ID-safe Academic Year Pack (`AppDatabase`) for a brand-new school year
 * without mutating or colliding with the source year's DB primary keys.
 */
export function buildNewAcademicYearDatabase(params: {
  sourceDb: AppDatabase;
  newYearId: string;
  newYearLabel: string;
  mode: NewYearCopyMode;
  lockSourceYear: boolean;
  grade11TrackChoice?: 'science' | 'social';
}): AppDatabase {
  const {
    sourceDb,
    newYearId,
    newYearLabel,
    mode,
    lockSourceYear,
    grade11TrackChoice = 'science',
  } = params;

  const updatedYears: AcademicYearPack[] = [
    ...sourceDb.academicYears.map((y) =>
      y.id === sourceDb.activeAcademicYearId && lockSourceYear ? { ...y, locked: true } : y
    ),
    {
      id: newYearId,
      label: newYearLabel,
      locked: false,
      activeClassId: '',
      createdAt: new Date().toISOString(),
    },
  ];

  // Snapshot source teachers' assignments safely into sourceDb year key first
  const sourceYearId = sourceDb.activeAcademicYearId;
  const resetTeachers: TeacherAccount[] = sourceDb.teachers.map((t) => ({
    ...t,
    yearClassAssignments: {
      ...(t.yearClassAssignments || {}),
      [sourceYearId]: {
        homeroomClassId: t.homeroomClassId || '',
        teachingClassIds: t.teachingClassIds || [],
        assignedClassIds: t.assignedClassIds || [],
      },
    },
    homeroomClassId: '',
    teachingClassIds: [],
    assignedClassIds: [],
  }));

  if (mode === 'fresh') {
    return {
      activeAcademicYearId: newYearId,
      academicYears: updatedYears,
      settings: {
        ...sourceDb.settings,
        academicYear: newYearLabel,
      },
      activeClassId: '',
      teachers: resetTeachers,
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

  const classIdMap = new Map<string, string>(); // oldClassId -> newClassId
  const newClasses: Classroom[] = [];

  sourceDb.classes.forEach((cls, idx) => {
    if (mode === 'copy_structure') {
      const newClsId = makeScopedId(newYearId, 'cls', idx);
      classIdMap.set(cls.id, newClsId);
      newClasses.push({
        ...cls,
        id: newClsId,
        academicYear: newYearLabel,
        homeroomTeacher: '',
        homeroomTeacherId: undefined,
        seatingMap: {},
        timetable: [],
        lockedPeriodIds: [],
        subjects: cls.subjects.map((s) => ({ ...s })),
      });
      return;
    }

    // Smart Grade Promotion mode
    const { nextGrade, nextName, nextGradeLabel } = getNextGradeClassName(cls.name, cls.gradeLevel);
    if (!nextName || !nextGradeLabel) {
      // Grade 12 students graduated -> do not carry empty Grade 12 roster forward
      return;
    }
    const newClsId = makeScopedId(newYearId, 'cls', idx);
    classIdMap.set(cls.id, newClsId);
    const preset = resolvePresetForNextGrade(nextGrade, cls, grade11TrackChoice);
    newClasses.push({
      ...cls,
      id: newClsId,
      name: nextName,
      gradeLevel: nextGradeLabel,
      track: preset?.track || cls.track,
      englishDeduction: preset ? preset.englishDeduction : cls.englishDeduction,
      gradingScale: preset ? preset.gradingScale : cls.gradingScale,
      classCode: `CLS-${nextName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || idx + 1}`,
      academicYear: newYearLabel,
      homeroomTeacher: '',
      homeroomTeacherId: undefined,
      subjects: (preset?.subjects || cls.subjects).map((s) => ({ ...s })),
      seatingMap: {},
      timetable: [],
      lockedPeriodIds: [],
      notes: `ឡើងថ្នាក់ស្វ័យប្រវត្តិពី ${cls.name} (${sourceDb.settings.academicYear})`,
    });
  });

  const newStudents: Student[] = [];
  const newPriorTranscripts: PriorYearTranscript[] = [];

  if (mode === 'promote') {
    sourceDb.classes.forEach((oldCls) => {
      const newClsId = classIdMap.get(oldCls.id);
      if (!newClsId) return;

      const oldClassStudents = sourceDb.students.filter(
        (s) => s.classId === oldCls.id && s.status === 'កំពុងសិក្សា'
      );
      if (oldClassStudents.length === 0) return;

      const annualCalc = calculateAnnualSummary(oldCls, oldClassStudents, sourceDb.scoreSheets);
      const annualRowByStuId = new Map(annualCalc.rows.map((r) => [r.student.id, r]));
      const oldAtt = sourceDb.attendanceRecords.filter((r) => r.classId === oldCls.id);
      const attSummaries = calculateAttendanceSummaries(oldClassStudents, oldAtt);
      const attByStuId = new Map(attSummaries.rows.map((a) => [a.student.id, a]));

      oldClassStudents.forEach((stu, stuIdx) => {
        const newStuId = makeScopedId(newYearId, 'stu', newStudents.length + stuIdx);
        newStudents.push({
          ...stu,
          id: newStuId,
          classId: newClsId,
          role: 'សិស្សធម្មតា',
          enrollmentType: 'ឡើងថ្នាក់',
          previousGrade: oldCls.name,
          previousSchool: sourceDb.settings.schoolName || stu.previousSchool || '',
          status: 'កំពុងសិក្សា',
          statusDate: '',
          statusReason: '',
        });

        // Preserve any prior transcripts and add the source year's official annual record
        const existingPriors = sourceDb.priorTranscripts.filter((p) => p.studentId === stu.id);
        existingPriors.forEach((p, pIdx) => {
          newPriorTranscripts.push({
            ...p,
            id: makeScopedId(newYearId, 'ptr', newPriorTranscripts.length + pIdx),
            studentId: newStuId,
          });
        });

        const ann = annualRowByStuId.get(stu.id);
        const att = attByStuId.get(stu.id);
        newPriorTranscripts.push({
          id: makeScopedId(newYearId, 'ptr_auto', newPriorTranscripts.length),
          studentId: newStuId,
          academicYear: sourceDb.settings.academicYear || sourceYearId,
          gradeLevel: `${oldCls.gradeLevel} (${oldCls.name})`,
          schoolName: sourceDb.settings.schoolName || '',
          trackLabel: oldCls.track,
          sem1Average: ann?.sem1Average ?? null,
          sem2Average: ann?.sem2Average ?? null,
          annualAverage: ann?.annualAverage ?? null,
          rank: ann?.rank ?? null,
          gradeLetter: ann?.hasData ? ann.grade.letter : '',
          absentPermission: att?.permission || 0,
          absentUnexcused: att?.absent || 0,
          conduct: stu.conductGrade || 'ល្អណាស់',
          outcome: 'ឡើងថ្នាក់',
          teacherNote: '',
        });
      });
    });
  }

  const firstClassId = newClasses[0]?.id || '';
  const finalYears = updatedYears.map((y) =>
    y.id === newYearId ? { ...y, activeClassId: firstClassId } : y
  );

  return {
    activeAcademicYearId: newYearId,
    academicYears: finalYears,
    settings: {
      ...sourceDb.settings,
      academicYear: newYearLabel,
    },
    activeClassId: firstClassId,
    teachers: resetTeachers,
    classes: newClasses,
    students: newStudents,
    teachingLogs: [],
    attendanceRecords: [],
    assignments: [],
    submissions: [],
    scoreSheets: [],
    accessAccounts: [],
    behaviorLogs: [],
    classDailyLogs: [],
    priorTranscripts: newPriorTranscripts,
    homeroomReports: [],
  };
}
