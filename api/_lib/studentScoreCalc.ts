// Self-contained server-side score calculation for Student self-service portal.
// Mirrors src/utils/grading.ts calculatePeriodResults so classmates' names/scores NEVER leave the server.

export interface RawSubject {
  id: string;
  name: string;
  shortName?: string;
  maxScore?: number;
  isSubComponentOf?: string;
  isForeignLanguage?: boolean;
  isScheduleOnly?: boolean;
}

export interface StudentPortalResultServer {
  periodId: string;
  periodLabel: string;
  scoresBySubject: Record<string, number | null>;
  subjects: Array<{
    id: string;
    name: string;
    shortName: string;
    maxScore: number;
    score: number | null;
    isSubComponentOf?: string;
    isForeignLanguage?: boolean;
  }>;
  englishBonus: number;
  totalScore: number;
  actualTotalScore: number;
  maxPossibleScore: number;
  divisor: number;
  average: number;
  percentage: number;
  rank: number | null;
  totalStudents: number;
  gradeLetter: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  gradeLabel: string;
  passed: boolean;
  comment: string;
  updatedAt?: string;
}

const PERIOD_LABELS: Record<string, string> = {
  start_year: 'ដើមឆ្នាំ',
  m_oct: 'ខែតុលា',
  m_nov: 'ខែវិច្ឆិកា',
  m_dec: 'ខែធ្នូ',
  m_jan: 'ខែមករា',
  m_feb: 'ខែកុម្ភៈ',
  oct: 'តុលា',
  nov: 'វិច្ឆិកា',
  dec: 'ធ្នូ',
  jan: 'មករា',
  feb: 'កុម្ភៈ',
  sem1_exam: 'ប្រឡងឆមាសទី១',
  m_mar: 'ខែមីនា',
  m_apr_may: 'ខែមេសា-ឧសភា',
  m_jun: 'ខែមិថុនា',
  m_jul: 'ខែកក្កដា',
  m_aug: 'ខែសីហា',
  mar: 'មីនា',
  apr: 'មេសា',
  may: 'ឧសភា',
  jun: 'មិថុនា',
  jul: 'កក្កដា',
  sem2_exam: 'ប្រឡងឆមាសទី២',
  end_year: 'ដំណាច់ឆ្នាំ',
  sem1: 'ឆមាសទី១',
  sem2: 'ឆមាសទី២',
  annual: 'ប្រចាំឆ្នាំ',
};

const PERIOD_ORDER = [
  'start_year',
  'm_oct',
  'm_nov',
  'm_dec',
  'm_jan',
  'm_feb',
  'oct',
  'nov',
  'dec',
  'jan',
  'feb',
  'sem1_exam',
  'm_mar',
  'm_apr_may',
  'm_jun',
  'm_jul',
  'm_aug',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'sem2_exam',
  'end_year',
  'sem1',
  'sem2',
  'annual',
];

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function getScaleMax(gradingScale: unknown): number {
  if (gradingScale === 'scale_10') return 10;
  if (gradingScale === 'scale_100') return 100;
  return 50;
}

function isKhmerSub(sub: RawSubject): boolean {
  return Boolean(sub.isSubComponentOf) || sub.id === 'sub_dictation' || sub.id === 'sub_essay';
}

function isEnglish(sub: RawSubject): boolean {
  return Boolean(sub.isForeignLanguage) || sub.id === 'sub_eng';
}

function evaluateGrade(pct: number): {
  letter: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  label: string;
  passed: boolean;
} {
  if (pct >= 90) return { letter: 'A', label: 'ល្អប្រសើរ', passed: true };
  if (pct >= 80) return { letter: 'B', label: 'ល្អណាស់', passed: true };
  if (pct >= 70) return { letter: 'C', label: 'ល្អបង្គួរ', passed: true };
  if (pct >= 60) return { letter: 'D', label: 'មធ្យម', passed: true };
  if (pct >= 50) return { letter: 'E', label: 'មធ្យម (ជាប់)', passed: true };
  return { letter: 'F', label: 'ខ្សោយ (ធ្លាក់)', passed: false };
}

function resolveEnglishDeduction(
  classroomRow: Record<string, unknown>,
  periodConfig: Record<string, unknown> | null
): number {
  if (periodConfig && typeof periodConfig.englishDeduction === 'number') {
    return periodConfig.englishDeduction;
  }
  if (typeof classroomRow.english_deduction === 'number') {
    return classroomRow.english_deduction;
  }
  const g = String(classroomRow.grade_level || classroomRow.name || '');
  if (g.includes('៩') || g.includes('9') || g.includes('១២') || g.includes('12')) {
    return 25;
  }
  return 0;
}

export function computeStudentPortalResults(
  classroomRow: Record<string, unknown>,
  activeStudentIds: string[],
  sheetRows: Record<string, unknown>[],
  targetStudentId: string
): StudentPortalResultServer[] {
  const subjects: RawSubject[] = Array.isArray(classroomRow.subjects)
    ? (classroomRow.subjects as RawSubject[])
    : [];
  const scaleMax = getScaleMax(classroomRow.grading_scale);
  const results: StudentPortalResultServer[] = [];

  for (const sheet of sheetRows) {
    const periodId = String(sheet.period_id || '');
    if (!periodId) continue;
    const scoresMap =
      sheet.scores && typeof sheet.scores === 'object'
        ? (sheet.scores as Record<string, Record<string, unknown>>)
        : {};
    const commentsMap =
      sheet.comments && typeof sheet.comments === 'object'
        ? (sheet.comments as Record<string, unknown>)
        : {};
    const periodConfig =
      sheet.period_config && typeof sheet.period_config === 'object'
        ? (sheet.period_config as Record<string, unknown>)
        : null;
    const maxOverrides =
      periodConfig?.subjectMaxOverrides && typeof periodConfig.subjectMaxOverrides === 'object'
        ? (periodConfig.subjectMaxOverrides as Record<string, unknown>)
        : {};
    const englishDeduction = resolveEnglishDeduction(classroomRow, periodConfig);

    // Resolve scores for all active students (in memory on server only)
    const resolvedByStu = new Map<string, Record<string, number | null>>();
    for (const sid of activeStudentIds) {
      const raw = scoresMap[sid] || {};
      const resolved: Record<string, number | null> = {};
      for (const sub of subjects) {
        const v = raw[sub.id];
        resolved[sub.id] = typeof v === 'number' && !Number.isNaN(v) ? v : null;
      }
      if (resolved.sub_kh === null) {
        const dict = resolved.sub_dictation;
        const essay = resolved.sub_essay;
        if (dict !== null || essay !== null) {
          resolved.sub_kh = round2((dict || 0) + (essay || 0));
        }
      }
      resolvedByStu.set(sid, resolved);
    }

    const subjectsWithData = subjects.filter(
      (sub) =>
        !sub.isScheduleOnly &&
        activeStudentIds.some((sid) => {
          const v = resolvedByStu.get(sid)?.[sub.id];
          return typeof v === 'number' && !Number.isNaN(v);
        })
    );

    let activeCoreSubjects: RawSubject[];
    if (periodConfig?.mode === 'manual' && Array.isArray(periodConfig.includedSubjectIds)) {
      const allowedSet = new Set(periodConfig.includedSubjectIds.map(String));
      activeCoreSubjects = subjects.filter(
        (sub) =>
          !sub.isScheduleOnly &&
          (sub.maxScore || 0) > 0 &&
          allowedSet.has(sub.id) &&
          !isKhmerSub(sub)
      );
    } else {
      const testedNonSub = subjectsWithData.filter((sub) => !isKhmerSub(sub));
      activeCoreSubjects =
        testedNonSub.length > 0
          ? testedNonSub
          : subjects.filter((sub) => !sub.isScheduleOnly && (sub.maxScore || 0) > 0 && !isKhmerSub(sub));
    }

    const getEffectiveMax = (sub: RawSubject): number => {
      const ov = maxOverrides[sub.id];
      if (typeof ov === 'number' && ov > 0) return ov;
      return sub.maxScore && sub.maxScore > 0 ? sub.maxScore : 50;
    };

    const divisorSubjects = activeCoreSubjects.filter(
      (sub) => !(englishDeduction > 0 && isEnglish(sub))
    );
    const maxPossibleScore = divisorSubjects.reduce((sum, sub) => sum + getEffectiveMax(sub), 0);
    const divisor = maxPossibleScore > 0 ? round2(maxPossibleScore / scaleMax) : 1;
    const activeIdSet = new Set(activeCoreSubjects.map((s) => s.id));

    const computed = activeStudentIds.map((sid) => {
      const scoresBySubject = resolvedByStu.get(sid) || {};
      let coreSumWithoutEng = 0;
      let rawEngScore: number | null = null;
      let gradedCount = 0;

      for (const sub of subjects) {
        if (isKhmerSub(sub)) continue;
        if (!activeIdSet.has(sub.id) && periodConfig?.mode === 'manual') continue;
        const val = scoresBySubject[sub.id];
        if (typeof val === 'number' && !Number.isNaN(val)) {
          gradedCount += 1;
          if (isEnglish(sub)) {
            rawEngScore = val;
          } else {
            coreSumWithoutEng += val;
          }
        }
      }

      const hasAnyScore = gradedCount > 0;
      const englishBonus =
        englishDeduction > 0 && rawEngScore !== null
          ? round2(Math.max(0, rawEngScore - englishDeduction))
          : 0;
      const totalScore =
        englishDeduction > 0
          ? round2(coreSumWithoutEng + englishBonus)
          : round2(coreSumWithoutEng + (rawEngScore || 0));
      const actualTotalScore = round2(coreSumWithoutEng + (rawEngScore || 0));

      let average = 0;
      let percentage = 0;
      if (hasAnyScore && divisor > 0) {
        average = round2(totalScore / divisor);
        percentage = round2((average / scaleMax) * 100);
      }

      return {
        sid,
        scoresBySubject,
        englishBonus,
        totalScore,
        actualTotalScore,
        average,
        percentage,
        hasAnyScore,
        rank: null as number | null,
      };
    });

    const scored = computed
      .filter((r) => r.hasAnyScore)
      .sort((a, b) => b.average - a.average || b.totalScore - a.totalScore);
    let currentRank = 1;
    for (let i = 0; i < scored.length; i++) {
      if (i > 0 && scored[i].average < scored[i - 1].average) {
        currentRank = i + 1;
      }
      scored[i].rank = currentRank;
    }

    const mine = computed.find((r) => r.sid === targetStudentId);
    if (!mine || !mine.hasAnyScore) continue;

    const grade = evaluateGrade(mine.percentage);
    const displaySubjects = subjects
      .filter((sub) => !sub.isScheduleOnly && (isKhmerSub(sub) || activeIdSet.has(sub.id) || mine.scoresBySubject[sub.id] !== null))
      .map((sub) => ({
        id: sub.id,
        name: sub.name,
        shortName: sub.shortName || sub.name,
        maxScore: getEffectiveMax(sub),
        score: mine.scoresBySubject[sub.id] ?? null,
        isSubComponentOf: sub.isSubComponentOf,
        isForeignLanguage: isEnglish(sub),
      }));

    results.push({
      periodId,
      periodLabel: PERIOD_LABELS[periodId] || periodId,
      scoresBySubject: mine.scoresBySubject,
      subjects: displaySubjects,
      englishBonus: mine.englishBonus,
      totalScore: mine.totalScore,
      actualTotalScore: mine.actualTotalScore,
      maxPossibleScore,
      divisor,
      average: mine.average,
      percentage: mine.percentage,
      rank: mine.rank,
      totalStudents: scored.length,
      gradeLetter: grade.letter,
      gradeLabel: grade.label,
      passed: grade.passed,
      comment: String(commentsMap[targetStudentId] || ''),
      updatedAt: sheet.updated_at ? String(sheet.updated_at) : undefined,
    });
  }

  results.sort((a, b) => {
    const ia = PERIOD_ORDER.indexOf(a.periodId);
    const ib = PERIOD_ORDER.indexOf(b.periodId);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return results;
}
