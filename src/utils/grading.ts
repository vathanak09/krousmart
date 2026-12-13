import {
  Assignment,
  AssignmentSubmission,
  AttendanceRecord,
  Classroom,
  ClassScoreSheet,
  Student,
  SubjectConfig,
} from '../types';
import {
  calculateAgeFromDob,
  getScaleMaxNumber,
  SCHOOL_CANONICAL_SUBJECTS,
  SCORE_PERIODS,
} from './constants';

export interface GradeInfo {
  letter: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  khmerLabel: string;
  passed: boolean;
  badgeClass: string;
}

export function evaluateGradeFromPercentage(pct: number): GradeInfo {
  if (pct >= 90) {
    return {
      letter: 'A',
      khmerLabel: 'ល្អប្រសើរ',
      passed: true,
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    };
  }
  if (pct >= 80) {
    return {
      letter: 'B',
      khmerLabel: 'ល្អណាស់',
      passed: true,
      badgeClass: 'bg-teal-100 text-teal-800 border-teal-300',
    };
  }
  if (pct >= 70) {
    return {
      letter: 'C',
      khmerLabel: 'ល្អបង្គួរ',
      passed: true,
      badgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
    };
  }
  if (pct >= 60) {
    return {
      letter: 'D',
      khmerLabel: 'មធ្យម',
      passed: true,
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    };
  }
  if (pct >= 50) {
    return {
      letter: 'E',
      khmerLabel: 'មធ្យម (ជាប់)',
      passed: true,
      badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
    };
  }
  return {
    letter: 'F',
    khmerLabel: 'ខ្សោយ (ធ្លាក់)',
    passed: false,
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
  };
}

export interface StudentPeriodResult {
  student: Student;
  seatNumber: string;
  examRoom: string;
  scoresBySubject: Record<string, number | null>;
  gradedSubjectsCount: number;
  /** ENG - 25 bonus points (for Grade 9 & 12: eng > 25 ? eng - 25 : 0) */
  englishBonus: number;
  /** ពិន្ទុសរុប(គណនា): core subjects + englishBonus (used to divide by មេគុណ) */
  totalScore: number;
  /** ពិន្ទុសរុប(ជាក់ស្តែង): raw sum of ALL scored subjects including full English */
  actualTotalScore: number;
  /** Max sum of active divisor-contributing subjects */
  maxPossibleScore: number;
  /** មេគុណ = maxPossibleScore / scaleMax */
  divisor: number;
  average: number;
  percentage: number;
  rank: number | null;
  grade: GradeInfo;
  hasAnyScore: boolean;
  comment: string;
}

export interface ClassStatistics {
  totalStudents: number;
  femaleStudents: number;
  gradedStudents: number;
  passedTotal: number;
  passedFemale: number;
  failedTotal: number;
  failedFemale: number;
  passRate: number;
  classAverage: number;
  highestAverage: number;
  lowestAverage: number;
  scaleMax: number;
  totalMaxForDivisor: number;
  totalCoefficient: number;
  englishDeductionUsed: number;
  activeSubjectIds: string[];
  gradeCounts: Record<'A' | 'B' | 'C' | 'D' | 'E' | 'F', number>;
  gradeCountsFemale: Record<'A' | 'B' | 'C' | 'D' | 'E' | 'F', number>;
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function getDefaultMaxForSubject(sub: SubjectConfig): number {
  if (sub.maxScore > 0) return sub.maxScore;
  const canonical = SCHOOL_CANONICAL_SUBJECTS.find((c) => c.id === sub.id);
  return canonical?.defaultMax || 50;
}

function isKhmerSubComponent(sub: SubjectConfig): boolean {
  return Boolean(sub.isSubComponentOf) || sub.id === 'sub_dictation' || sub.id === 'sub_essay';
}

function isEnglishSubject(sub: SubjectConfig): boolean {
  return Boolean(sub.isForeignLanguage) || sub.id === 'sub_eng';
}

/**
 * Resolves effective englishDeduction (25 for Grade 9 & 12, 0 for Grade 7, 8, 10, 11)
 * respecting per-month periodConfig overrides!
 */
export function resolveEnglishDeduction(
  classroom: Classroom,
  sheet?: ClassScoreSheet
): number {
  if (sheet?.periodConfig && typeof sheet.periodConfig.englishDeduction === 'number') {
    return sheet.periodConfig.englishDeduction;
  }
  if (typeof classroom.englishDeduction === 'number') {
    return classroom.englishDeduction;
  }
  const g = classroom.gradeLevel || classroom.name || '';
  if (g.includes('៩') || g.includes('9') || g.includes('១២') || g.includes('12')) {
    return 25;
  }
  return 0;
}

export function getEffectiveSubjectMax(
  sub: SubjectConfig,
  sheet?: ClassScoreSheet
): number {
  const override = sheet?.periodConfig?.subjectMaxOverrides?.[sub.id];
  if (typeof override === 'number' && override > 0) return override;
  return sub.maxScore;
}

export function getClassTotalCoefficient(classroom: Classroom): number {
  const scaleMax = getScaleMaxNumber(classroom.gradingScale);
  const engDed = resolveEnglishDeduction(classroom);
  const sumMax = classroom.subjects
    .filter((s) => !s.isScheduleOnly && s.maxScore > 0 && !isKhmerSubComponent(s) && !(engDed > 0 && isEnglishSubject(s)))
    .reduce((acc, s) => acc + s.maxScore, 0);
  if (sumMax <= 0) return 1;
  return round2(sumMax / scaleMax);
}

/**
 * Calculates ranked results for a single ScoreSheet (monthly or semester exam).
 * Implements វិទ្យាល័យហ៊ុនសែនសំពៅពូន's EXACT official formulas:
 * 1. Auto-sums សរសេរតាមអាន + តែងសេចក្ដី into ភាសាខ្មែរ if ភាសាខ្មែរ cell is empty (never double-counted).
 * 2. Per-month dynamic subject & divisor calculation:
 *    - In 'auto' mode: only subjects that actually have scores imported in THIS month count toward មេគុណ
 *      (e.g., if ព័ត៌មានវិទ្យា IT has no scores in Dec, divisor auto-drops by 1.0!).
 *    - In 'manual' mode: uses the exact checkboxes & maxScore overrides saved in sheet.periodConfig!
 * 3. ENG - 25 rule (Grade 9 & 12):
 *    - englishBonus = engScore > 25 ? engScore - 25 : 0
 *    - ពិន្ទុសរុប(គណនា) = coreSubjectsSum + englishBonus
 *    - ពិន្ទុសរុប(ជាក់ស្តែង) = coreSubjectsSum + rawEngScore
 *    - មេគុណ excludes ភាសាបរទេស's maxScore (50), matching Grade 9 = 420 (8.4) & Grade 12 = 675 (13.5)!
 */
export function calculatePeriodResults(
  classroom: Classroom,
  students: Student[],
  sheet: ClassScoreSheet | undefined
): { results: StudentPeriodResult[]; stats: ClassStatistics } {
  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');
  const scaleMax = getScaleMaxNumber(classroom.gradingScale);
  const englishDeduction = resolveEnglishDeduction(classroom, sheet);
  const periodConfig = sheet?.periodConfig;

  // Step A: Build resolved scores per student (auto-summing សរសេរតាមអាន + តែងសេចក្ដី -> ភាសាខ្មែរ when needed)
  const resolvedScoresMap = new Map<string, Record<string, number | null>>();
  for (const stu of activeStudents) {
    const raw = sheet?.scores?.[stu.id] || {};
    const resolved: Record<string, number | null> = {};
    for (const sub of classroom.subjects) {
      const v = raw[sub.id];
      resolved[sub.id] = typeof v === 'number' && !Number.isNaN(v) ? v : null;
    }
    // Auto-derive ភាសាខ្មែរ from សរសេរតាមអាន + តែងសេចក្ដី if ភាសាខ្មែរ is blank
    if (resolved['sub_kh'] === null) {
      const dict = resolved['sub_dictation'];
      const essay = resolved['sub_essay'];
      if (dict !== null || essay !== null) {
        resolved['sub_kh'] = round2((dict || 0) + (essay || 0));
      }
    }
    resolvedScoresMap.set(stu.id, resolved);
  }

  // Step B: Determine which subjects are ACTIVE for this month's មេគុណ!
  const subjectsWithData = classroom.subjects.filter(
    (sub) =>
      !sub.isScheduleOnly &&
      activeStudents.some((stu) => {
        const v = resolvedScoresMap.get(stu.id)?.[sub.id];
        return typeof v === 'number' && !Number.isNaN(v);
      })
  );

  let activeCoreSubjects: SubjectConfig[];
  if (periodConfig?.mode === 'manual' && Array.isArray(periodConfig.includedSubjectIds)) {
    const allowedSet = new Set(periodConfig.includedSubjectIds);
    activeCoreSubjects = classroom.subjects.filter(
      (sub) => !sub.isScheduleOnly && sub.maxScore > 0 && allowedSet.has(sub.id) && !isKhmerSubComponent(sub)
    );
  } else {
    // Auto mode: use subjects actually present in this month's imported data; fallback to default maxScore > 0
    const testedNonSub = subjectsWithData.filter((sub) => !isKhmerSubComponent(sub));
    activeCoreSubjects =
      testedNonSub.length > 0
        ? testedNonSub
        : classroom.subjects.filter((sub) => !sub.isScheduleOnly && sub.maxScore > 0 && !isKhmerSubComponent(sub));
  }

  // Step C: Calculate exact មេគុណ (Divisor) for this specific month
  // If englishDeduction > 0 (Grade 9 & 12), ភាសាបរទេស is a bonus subject and NOT included in maxTotalForDivisor!
  const divisorSubjects = activeCoreSubjects.filter(
    (sub) => !(englishDeduction > 0 && isEnglishSubject(sub))
  );

  const effectiveMaxForDivisor = divisorSubjects.reduce((sum, sub) => {
    const m = getEffectiveSubjectMax(sub, sheet);
    return sum + (m > 0 ? m : getDefaultMaxForSubject(sub));
  }, 0);

  const effectiveDivisor = effectiveMaxForDivisor > 0 ? round2(effectiveMaxForDivisor / scaleMax) : 1;

  // Step D: Compute per-student totals, ENG-25 bonus, actual total, average, grade
  const activeSubjectIdSet = new Set(activeCoreSubjects.map((s) => s.id));
  const rawResults: StudentPeriodResult[] = activeStudents.map((student) => {
    const scoresBySubject = resolvedScoresMap.get(student.id) || {};
    let coreSumWithoutEng = 0;
    let rawEngScore: number | null = null;
    let gradedCount = 0;

    for (const sub of classroom.subjects) {
      if (isKhmerSubComponent(sub)) continue;
      if (!activeSubjectIdSet.has(sub.id) && periodConfig?.mode === 'manual') continue;
      const val = scoresBySubject[sub.id];
      if (typeof val === 'number' && !Number.isNaN(val)) {
        gradedCount += 1;
        if (isEnglishSubject(sub)) {
          rawEngScore = val;
        } else {
          coreSumWithoutEng += val;
        }
      }
    }

    const hasAnyScore = gradedCount > 0;

    // ENG - 25 rule for Grade 9 & 12
    const englishBonus =
      englishDeduction > 0 && rawEngScore !== null
        ? round2(Math.max(0, rawEngScore - englishDeduction))
        : 0;

    const calculatedTotal =
      englishDeduction > 0
        ? round2(coreSumWithoutEng + englishBonus)
        : round2(coreSumWithoutEng + (rawEngScore || 0));

    const actualTotal = round2(coreSumWithoutEng + (rawEngScore || 0));

    let average = 0;
    let percentage = 0;
    let grade = evaluateGradeFromPercentage(0);

    if (hasAnyScore && effectiveDivisor > 0) {
      average = round2(calculatedTotal / effectiveDivisor);
      percentage = round2((average / scaleMax) * 100);
      grade = evaluateGradeFromPercentage(percentage);
    }

    const meta = sheet?.examMeta?.[student.id];
    return {
      student,
      seatNumber: meta?.seatNumber || '',
      examRoom: meta?.examRoom || classroom.roomNumber || '',
      scoresBySubject,
      gradedSubjectsCount: gradedCount,
      englishBonus,
      totalScore: calculatedTotal,
      actualTotalScore: actualTotal,
      maxPossibleScore: effectiveMaxForDivisor,
      divisor: effectiveDivisor,
      average,
      percentage,
      rank: null,
      grade,
      hasAnyScore,
      comment: sheet?.comments?.[student.id] || '',
    };
  });

  // Step E: Competition Ranking ("1, 2, 2, 4")
  const scoredSorted = [...rawResults]
    .filter((r) => r.hasAnyScore)
    .sort((a, b) => b.average - a.average || b.totalScore - a.totalScore);

  let currentRank = 1;
  for (let i = 0; i < scoredSorted.length; i++) {
    if (i > 0 && scoredSorted[i].average < scoredSorted[i - 1].average) {
      currentRank = i + 1;
    }
    scoredSorted[i].rank = currentRank;
  }

  const stats = buildClassStats(
    rawResults,
    scaleMax,
    effectiveMaxForDivisor,
    effectiveDivisor,
    englishDeduction,
    activeCoreSubjects.map((s) => s.id)
  );
  return { results: rawResults, stats };
}

function buildClassStats(
  results: StudentPeriodResult[],
  scaleMax: number,
  totalMaxForDivisor: number,
  totalCoefficient: number,
  englishDeductionUsed: number,
  activeSubjectIds: string[]
): ClassStatistics {
  const totalStudents = results.length;
  const femaleStudents = results.filter((r) => r.student.gender === 'ស្រី').length;
  const graded = results.filter((r) => r.hasAnyScore);
  const gradedStudents = graded.length;

  const passed = graded.filter((r) => r.grade.passed);
  const failed = graded.filter((r) => !r.grade.passed);

  const gradeCounts: Record<'A' | 'B' | 'C' | 'D' | 'E' | 'F', number> = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    F: 0,
  };
  const gradeCountsFemale: Record<'A' | 'B' | 'C' | 'D' | 'E' | 'F', number> = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    F: 0,
  };
  for (const g of graded) {
    gradeCounts[g.grade.letter] += 1;
    if (g.student.gender === 'ស្រី') {
      gradeCountsFemale[g.grade.letter] += 1;
    }
  }

  const averages = graded.map((g) => g.average);
  const classAverage =
    averages.length > 0 ? round2(averages.reduce((a, b) => a + b, 0) / averages.length) : 0;

  return {
    totalStudents,
    femaleStudents,
    gradedStudents,
    passedTotal: passed.length,
    passedFemale: passed.filter((r) => r.student.gender === 'ស្រី').length,
    failedTotal: failed.length,
    failedFemale: failed.filter((r) => r.student.gender === 'ស្រី').length,
    passRate: gradedStudents > 0 ? round2((passed.length / gradedStudents) * 100) : 0,
    classAverage,
    highestAverage: averages.length > 0 ? Math.max(...averages) : 0,
    lowestAverage: averages.length > 0 ? Math.min(...averages) : 0,
    scaleMax,
    totalMaxForDivisor,
    totalCoefficient,
    englishDeductionUsed,
    activeSubjectIds,
    gradeCounts,
    gradeCountsFemale,
  };
}

export interface SemesterStudentRow {
  student: Student;
  monthlyAverages: Record<string, number | null>;
  monthsAverage: number | null;
  examAverage: number | null;
  semesterAverage: number | null;
  percentage: number;
  rank: number | null;
  grade: GradeInfo;
  hasData: boolean;
}

export function calculateSemesterSummary(
  classroom: Classroom,
  students: Student[],
  scoreSheets: ClassScoreSheet[],
  semester: 1 | 2
): {
  rows: SemesterStudentRow[];
  activeMonthIds: string[];
  examPeriodId: string;
  stats: ClassStatistics;
} {
  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');
  const scaleMax = getScaleMaxNumber(classroom.gradingScale);
  const semMonths = SCORE_PERIODS.filter((p) => p.semester === semester && p.kind === 'month');
  const examPeriod = SCORE_PERIODS.find(
    (p) => p.semester === semester && p.kind === 'semester_exam'
  )!;

  const monthResultMap: Record<string, Map<string, StudentPeriodResult>> = {};
  const activeMonthIds: string[] = [];

  for (const m of semMonths) {
    const sheet = scoreSheets.find((s) => s.classId === classroom.id && s.periodId === m.id);
    const { results, stats } = calculatePeriodResults(classroom, activeStudents, sheet);
    if (stats.gradedStudents > 0) {
      activeMonthIds.push(m.id);
      monthResultMap[m.id] = new Map(results.map((r) => [r.student.id, r]));
    }
  }

  const examSheet = scoreSheets.find(
    (s) => s.classId === classroom.id && s.periodId === examPeriod.id
  );
  const examCalc = calculatePeriodResults(classroom, activeStudents, examSheet);
  const examMap = new Map(examCalc.results.map((r) => [r.student.id, r]));

  const rows: SemesterStudentRow[] = activeStudents.map((student) => {
    const monthlyAverages: Record<string, number | null> = {};
    const validMonthlyVals: number[] = [];

    for (const mId of activeMonthIds) {
      const res = monthResultMap[mId]?.get(student.id);
      if (res && res.hasAnyScore) {
        monthlyAverages[mId] = res.average;
        validMonthlyVals.push(res.average);
      } else {
        monthlyAverages[mId] = null;
      }
    }

    const monthsAverage =
      validMonthlyVals.length > 0
        ? round2(validMonthlyVals.reduce((a, b) => a + b, 0) / validMonthlyVals.length)
        : null;

    const examRes = examMap.get(student.id);
    const examAverage = examRes && examRes.hasAnyScore ? examRes.average : null;

    let semesterAverage: number | null = null;
    if (monthsAverage !== null && examAverage !== null) {
      semesterAverage = round2((monthsAverage + examAverage) / 2);
    } else if (monthsAverage !== null) {
      semesterAverage = monthsAverage;
    } else if (examAverage !== null) {
      semesterAverage = examAverage;
    }

    const hasData = semesterAverage !== null;
    const pct = hasData ? round2((semesterAverage! / scaleMax) * 100) : 0;

    return {
      student,
      monthlyAverages,
      monthsAverage,
      examAverage,
      semesterAverage,
      percentage: pct,
      rank: null,
      grade: evaluateGradeFromPercentage(pct),
      hasData,
    };
  });

  const sorted = [...rows]
    .filter((r) => r.hasData)
    .sort((a, b) => (b.semesterAverage || 0) - (a.semesterAverage || 0));

  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && (sorted[i].semesterAverage || 0) < (sorted[i - 1].semesterAverage || 0)) {
      rank = i + 1;
    }
    sorted[i].rank = rank;
  }

  const pseudoResults: StudentPeriodResult[] = rows.map((r) => ({
    student: r.student,
    seatNumber: '',
    examRoom: classroom.roomNumber || '',
    scoresBySubject: {},
    gradedSubjectsCount: r.hasData ? 1 : 0,
    englishBonus: 0,
    totalScore: r.semesterAverage || 0,
    actualTotalScore: r.semesterAverage || 0,
    maxPossibleScore: scaleMax,
    divisor: 1,
    average: r.semesterAverage || 0,
    percentage: r.percentage,
    rank: r.rank,
    grade: r.grade,
    hasAnyScore: r.hasData,
    comment: '',
  }));

  const coeff = getClassTotalCoefficient(classroom);
  return {
    rows,
    activeMonthIds,
    examPeriodId: examPeriod.id,
    stats: buildClassStats(
      pseudoResults,
      scaleMax,
      round2(coeff * scaleMax),
      coeff,
      resolveEnglishDeduction(classroom),
      []
    ),
  };
}

export interface AnnualStudentRow {
  student: Student;
  sem1Average: number | null;
  sem2Average: number | null;
  annualAverage: number | null;
  percentage: number;
  rank: number | null;
  grade: GradeInfo;
  outcome: 'ឡើងថ្នាក់' | 'ត្រួតថ្នាក់' | 'មិនទាន់គ្រប់ទិន្នន័យ';
  hasData: boolean;
}

export function calculateAnnualSummary(
  classroom: Classroom,
  students: Student[],
  scoreSheets: ClassScoreSheet[]
): { rows: AnnualStudentRow[]; stats: ClassStatistics } {
  const scaleMax = getScaleMaxNumber(classroom.gradingScale);
  const sem1 = calculateSemesterSummary(classroom, students, scoreSheets, 1);
  const sem2 = calculateSemesterSummary(classroom, students, scoreSheets, 2);

  const sem1Map = new Map(sem1.rows.map((r) => [r.student.id, r]));
  const sem2Map = new Map(sem2.rows.map((r) => [r.student.id, r]));
  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');

  const rows: AnnualStudentRow[] = activeStudents.map((student) => {
    const s1 = sem1Map.get(student.id)?.semesterAverage ?? null;
    const s2 = sem2Map.get(student.id)?.semesterAverage ?? null;

    let annualAverage: number | null = null;
    if (s1 !== null && s2 !== null) {
      annualAverage = round2((s1 + s2) / 2);
    } else if (s1 !== null) {
      annualAverage = s1;
    } else if (s2 !== null) {
      annualAverage = s2;
    }

    const hasData = annualAverage !== null;
    const pct = hasData ? round2((annualAverage! / scaleMax) * 100) : 0;
    const grade = evaluateGradeFromPercentage(pct);

    return {
      student,
      sem1Average: s1,
      sem2Average: s2,
      annualAverage,
      percentage: pct,
      rank: null,
      grade,
      outcome: !hasData ? 'មិនទាន់គ្រប់ទិន្នន័យ' : grade.passed ? 'ឡើងថ្នាក់' : 'ត្រួតថ្នាក់',
      hasData,
    };
  });

  const sorted = [...rows]
    .filter((r) => r.hasData)
    .sort((a, b) => (b.annualAverage || 0) - (a.annualAverage || 0));

  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && (sorted[i].annualAverage || 0) < (sorted[i - 1].annualAverage || 0)) {
      rank = i + 1;
    }
    sorted[i].rank = rank;
  }

  const pseudoResults: StudentPeriodResult[] = rows.map((r) => ({
    student: r.student,
    seatNumber: '',
    examRoom: classroom.roomNumber || '',
    scoresBySubject: {},
    gradedSubjectsCount: r.hasData ? 1 : 0,
    englishBonus: 0,
    totalScore: r.annualAverage || 0,
    actualTotalScore: r.annualAverage || 0,
    maxPossibleScore: scaleMax,
    divisor: 1,
    average: r.annualAverage || 0,
    percentage: r.percentage,
    rank: r.rank,
    grade: r.grade,
    hasAnyScore: r.hasData,
    comment: '',
  }));

  const coeff = getClassTotalCoefficient(classroom);
  return {
    rows,
    stats: buildClassStats(
      pseudoResults,
      scaleMax,
      round2(coeff * scaleMax),
      coeff,
      resolveEnglishDeduction(classroom),
      []
    ),
  };
}

export interface StudentSubjectAnnualScore {
  subjectId: string;
  subjectName: string;
  maxScore: number;
  sem1Score: number | null;
  sem2Score: number | null;
  annualScore: number | null;
  annualPct: number | null;
}

export function calculateStudentSubjectAnnualBreakdown(
  classroom: Classroom,
  studentId: string,
  scoreSheets: ClassScoreSheet[]
): StudentSubjectAnnualScore[] {
  const classSheets = scoreSheets.filter((s) => s.classId === classroom.id);
  const sem1MonthIds = SCORE_PERIODS.filter((p) => p.semester === 1 && p.kind === 'month').map((p) => p.id);
  const sem2MonthIds = SCORE_PERIODS.filter((p) => p.semester === 2 && p.kind === 'month').map((p) => p.id);

  const avgForPeriods = (periodIds: string[], subjectId: string): number | null => {
    const vals: number[] = [];
    for (const pid of periodIds) {
      const sh = classSheets.find((s) => s.periodId === pid);
      const v = sh?.scores?.[studentId]?.[subjectId];
      if (typeof v === 'number' && !Number.isNaN(v)) vals.push(v);
    }
    if (vals.length === 0) return null;
    return round2(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  const singleScore = (periodId: string, subjectId: string): number | null => {
    const v = classSheets.find((s) => s.periodId === periodId)?.scores?.[studentId]?.[subjectId];
    return typeof v === 'number' && !Number.isNaN(v) ? v : null;
  };

  // Only display active core subjects (maxScore > 0 and not sub-components)
  return classroom.subjects
    .filter((sub) => sub.maxScore > 0 && !isKhmerSubComponent(sub))
    .map((sub) => {
      const s1Months = avgForPeriods(sem1MonthIds, sub.id);
      const s1Exam = singleScore('sem1_exam', sub.id);
      const sem1Score =
        s1Months !== null && s1Exam !== null
          ? round2((s1Months + s1Exam) / 2)
          : s1Months ?? s1Exam;

      const s2Months = avgForPeriods(sem2MonthIds, sub.id);
      const s2Exam = singleScore('sem2_exam', sub.id);
      const sem2Score =
        s2Months !== null && s2Exam !== null
          ? round2((s2Months + s2Exam) / 2)
          : s2Months ?? s2Exam;

      const annualScore =
        sem1Score !== null && sem2Score !== null
          ? round2((sem1Score + sem2Score) / 2)
          : sem1Score ?? sem2Score;

      const annualPct =
        annualScore !== null && sub.maxScore > 0
          ? round2((annualScore / sub.maxScore) * 100)
          : null;

      return {
        subjectId: sub.id,
        subjectName: sub.name,
        maxScore: sub.maxScore,
        sem1Score,
        sem2Score,
        annualScore,
        annualPct,
      };
    });
}

export interface SubjectAnalysisRow {
  subjectId: string;
  subjectName: string;
  maxScore: number;
  gradedCount: number;
  passedTotal: number;
  passedFemale: number;
  failedTotal: number;
  failedFemale: number;
  passRate: number;
  avgScore: number;
  avgPct: number;
}

export function calculateSubjectPassAnalysis(
  classroom: Classroom,
  students: Student[],
  scoreSheets: ClassScoreSheet[],
  scope: 'annual' | 'sem1' | 'sem2' | string
): SubjectAnalysisRow[] {
  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');

  return classroom.subjects
    .filter((sub) => sub.maxScore > 0 && !isKhmerSubComponent(sub))
    .map((sub) => {
      let gradedCount = 0;
      let passedTotal = 0;
      let passedFemale = 0;
      let failedTotal = 0;
      let failedFemale = 0;
      let sumScore = 0;

      for (const stu of activeStudents) {
        let val: number | null = null;
        if (scope === 'annual' || scope === 'sem1' || scope === 'sem2') {
          const bd = calculateStudentSubjectAnnualBreakdown(classroom, stu.id, scoreSheets);
          const item = bd.find((x) => x.subjectId === sub.id);
          val =
            scope === 'sem1'
              ? item?.sem1Score ?? null
              : scope === 'sem2'
              ? item?.sem2Score ?? null
              : item?.annualScore ?? null;
        } else {
          const sh = scoreSheets.find((s) => s.classId === classroom.id && s.periodId === scope);
          const raw = sh?.scores?.[stu.id]?.[sub.id];
          val = typeof raw === 'number' && !Number.isNaN(raw) ? raw : null;
        }

        if (val !== null) {
          gradedCount += 1;
          sumScore += val;
          const passed = sub.maxScore > 0 ? val / sub.maxScore >= 0.5 : true;
          if (passed) {
            passedTotal += 1;
            if (stu.gender === 'ស្រី') passedFemale += 1;
          } else {
            failedTotal += 1;
            if (stu.gender === 'ស្រី') failedFemale += 1;
          }
        }
      }

      const avgScore = gradedCount > 0 ? round2(sumScore / gradedCount) : 0;
      const avgPct = gradedCount > 0 && sub.maxScore > 0 ? round2((avgScore / sub.maxScore) * 100) : 0;
      const passRate = gradedCount > 0 ? round2((passedTotal / gradedCount) * 100) : 0;

      return {
        subjectId: sub.id,
        subjectName: sub.name,
        maxScore: sub.maxScore,
        gradedCount,
        passedTotal,
        passedFemale,
        failedTotal,
        failedFemale,
        passRate,
        avgScore,
        avgPct,
      };
    });
}

export interface StudentAttendanceSummary {
  student: Student;
  present: number;
  permission: number;
  absent: number;
  late: number;
  totalSessions: number;
  attendanceRate: number;
  isAtRisk: boolean;
}

export function calculateAttendanceSummaries(
  students: Student[],
  records: AttendanceRecord[],
  monthPrefix?: string
): {
  rows: StudentAttendanceSummary[];
  totalRecords: number;
  overallAttendanceRate: number;
  atRiskStudents: StudentAttendanceSummary[];
} {
  const filtered = records.filter((r) => (monthPrefix ? r.date.startsWith(monthPrefix) : true));
  const activeStudents = students.filter((s) => s.status === 'កំពុងសិក្សា');

  let totalPresentAndLate = 0;
  let totalAllSlots = 0;

  const rows: StudentAttendanceSummary[] = activeStudents.map((stu) => {
    let present = 0;
    let permission = 0;
    let absent = 0;
    let late = 0;

    for (const rec of filtered) {
      const st = rec.entries?.[stu.id]?.status || 'present';
      if (st === 'present') present += 1;
      else if (st === 'permission') permission += 1;
      else if (st === 'absent') absent += 1;
      else if (st === 'late') late += 1;
    }

    const totalSessions = present + permission + absent + late;
    totalPresentAndLate += present + late;
    totalAllSlots += totalSessions;

    const attendanceRate =
      totalSessions > 0 ? round2(((present + late) / totalSessions) * 100) : 100;

    return {
      student: stu,
      present,
      permission,
      absent,
      late,
      totalSessions,
      attendanceRate,
      isAtRisk: absent >= 3 || permission + absent >= 5,
    };
  });

  const overallAttendanceRate =
    totalAllSlots > 0 ? round2((totalPresentAndLate / totalAllSlots) * 100) : 100;

  return {
    rows,
    totalRecords: filtered.length,
    overallAttendanceRate,
    atRiskStudents: rows.filter((r) => r.isAtRisk),
  };
}

export interface EnrollmentStats {
  initialTotal: number;
  initialFemale: number;
  promotedInTotal: number;
  promotedInFemale: number;
  repeatersTotal: number;
  repeatersFemale: number;
  transferInTotal: number;
  transferInFemale: number;
  transferOutTotal: number;
  transferOutFemale: number;
  dropoutTotal: number;
  dropoutFemale: number;
  currentTotal: number;
  currentFemale: number;
  retentionRate: number;
  dropoutRate: number;
}

export function calculateEnrollmentStats(students: Student[]): EnrollmentStats {
  const count = (pred: (s: Student) => boolean) => ({
    total: students.filter(pred).length,
    female: students.filter((s) => pred(s) && s.gender === 'ស្រី').length,
  });

  const initial = count(() => true);
  const promotedIn = count((s) => (s.enrollmentType || 'ឡើងថ្នាក់') === 'ឡើងថ្នាក់');
  const repeaters = count((s) => s.enrollmentType === 'ត្រួតថ្នាក់');
  const transferIn = count((s) => s.enrollmentType === 'ផ្ទេរចូល');
  const transferOut = count((s) => s.status === 'ផ្ទេរចេញ');
  const dropout = count((s) => s.status === 'ឈប់រៀន');
  const current = count((s) => s.status === 'កំពុងសិក្សា');

  const retentionRate = initial.total > 0 ? round2((current.total / initial.total) * 100) : 100;
  const dropoutRate = initial.total > 0 ? round2((dropout.total / initial.total) * 100) : 0;

  return {
    initialTotal: initial.total,
    initialFemale: initial.female,
    promotedInTotal: promotedIn.total,
    promotedInFemale: promotedIn.female,
    repeatersTotal: repeaters.total,
    repeatersFemale: repeaters.female,
    transferInTotal: transferIn.total,
    transferInFemale: transferIn.female,
    transferOutTotal: transferOut.total,
    transferOutFemale: transferOut.female,
    dropoutTotal: dropout.total,
    dropoutFemale: dropout.female,
    currentTotal: current.total,
    currentFemale: current.female,
    retentionRate,
    dropoutRate,
  };
}

export interface AgeDistributionRow {
  ageLabel: string;
  total: number;
  male: number;
  female: number;
}

export function calculateAgeDistribution(
  students: Student[],
  refYear = new Date().getFullYear()
): AgeDistributionRow[] {
  const active = students.filter((s) => s.status === 'កំពុងសិក្សា');
  const buckets: Array<{ label: string; min: number; max: number }> = [
    { label: 'ក្រោម ១៣ ឆ្នាំ', min: 0, max: 12 },
    { label: '១៣ ឆ្នាំ', min: 13, max: 13 },
    { label: '១៤ ឆ្នាំ', min: 14, max: 14 },
    { label: '១៥ ឆ្នាំ', min: 15, max: 15 },
    { label: '១៦ ឆ្នាំ', min: 16, max: 16 },
    { label: '១៧ ឆ្នាំ', min: 17, max: 17 },
    { label: '១៨ ឆ្នាំ', min: 18, max: 18 },
    { label: '១៩ ឆ្នាំឡើងទៅ', min: 19, max: 99 },
  ];

  const rows: AgeDistributionRow[] = buckets.map((b) => {
    const matched = active.filter((s) => {
      const age = calculateAgeFromDob(s.dob, refYear);
      return age !== null && age >= b.min && age <= b.max;
    });
    const female = matched.filter((s) => s.gender === 'ស្រី').length;
    return { ageLabel: b.label, total: matched.length, male: matched.length - female, female };
  });

  const unknown = active.filter((s) => calculateAgeFromDob(s.dob, refYear) === null);
  if (unknown.length > 0) {
    const female = unknown.filter((s) => s.gender === 'ស្រី').length;
    rows.push({
      ageLabel: 'មិនទាន់បំពេញថ្ងៃកំណើត',
      total: unknown.length,
      male: unknown.length - female,
      female,
    });
  }

  return rows;
}

export function computeAssignmentSubjectScores(
  students: Student[],
  assignments: Assignment[],
  submissions: AssignmentSubmission[],
  subjectMaxScore: number
): Record<string, number> {
  const result: Record<string, number> = {};
  if (assignments.length === 0) return result;

  const totalAssignmentMax = assignments.reduce((s, a) => s + a.maxScore, 0);
  if (totalAssignmentMax <= 0) return result;

  for (const stu of students) {
    let earned = 0;
    let hasScored = false;
    for (const asg of assignments) {
      const sub = submissions.find((x) => x.assignmentId === asg.id && x.studentId === stu.id);
      if (sub && typeof sub.score === 'number') {
        earned += sub.score;
        hasScored = true;
      }
    }
    if (hasScored) {
      result[stu.id] = round2((earned / totalAssignmentMax) * subjectMaxScore);
    }
  }
  return result;
}
