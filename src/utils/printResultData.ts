import type {
  PrintChartObject,
  PrintChartPaletteId,
  PrintLiveDataField,
} from './printConfig';
import { toKhmerDigits } from './khmerDate';

export type GradeLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export const GRADE_LETTERS: readonly GradeLetter[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export interface ResultStatItem {
  gender: string;
  hasData: boolean;
  average: number;
  gradeLetter: GradeLetter;
  passed: boolean;
}

export interface DetailedResultStats {
  totalStudents: number;
  femaleStudents: number;
  maleStudents: number;
  gradedStudents: number;
  gradedFemale: number;
  gradedMale: number;
  ungradedStudents: number;
  ungradedFemale: number;
  ungradedMale: number;
  passedTotal: number;
  passedFemale: number;
  passedMale: number;
  failedTotal: number;
  failedFemale: number;
  failedMale: number;
  passRate: number;
  failRate: number;
  /** passedFemale / gradedFemale * 100 */
  passRateFemale: number;
  /** passedFemale / gradedStudents * 100 */
  passRateFemaleOfTotal: number;
  /** passedFemale / passedTotal * 100 */
  passRateFemaleOfPassed: number;
  /** passedMale / gradedMale * 100 */
  passRateMale: number;
  /** failedFemale / gradedFemale * 100 */
  failRateFemale: number;
  /** failedFemale / gradedStudents * 100 */
  failRateFemaleOfTotal: number;
  /** failedFemale / failedTotal * 100 */
  failRateFemaleOfFailed: number;
  /** failedMale / gradedMale * 100 */
  failRateMale: number;
  femalePct: number;
  malePct: number;
  classAverage: number;
  classAverageFemale: number;
  classAverageMale: number;
  highestAverage: number;
  lowestAverage: number;
  scaleMax: number;
  totalCoefficient: number;
  totalSubjects: number;
  gradeCounts: Record<GradeLetter, number>;
  gradeCountsFemale: Record<GradeLetter, number>;
  gradeCountsMale: Record<GradeLetter, number>;
}

export interface PrintLiveChartSubjectRow {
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

export interface PrintLiveChartDataset {
  stats: DetailedResultStats;
  subjects?: PrintLiveChartSubjectRow[];
  periodLabel?: string;
  className?: string;
}

export interface PrintChartPoint {
  label: string;
  values: number[];
  pct?: number;
  /** Per-point fallback color used for pie/donut slices or single-series bars */
  color?: string;
}

export interface PrintChartSeriesResult {
  categories: string[];
  seriesNames: string[];
  seriesColors: string[];
  points: PrintChartPoint[];
  unitSuffix: string;
  maxValue: number;
  isEmpty: boolean;
  emptyReason?: string;
}

export const PRINT_CHART_PALETTES: Record<
  PrintChartPaletteId,
  { id: PrintChartPaletteId; label: string; colors: string[] }
> = {
  official: {
    id: 'official',
    label: 'ផ្លូវការ (ខៀវ/ផ្កាឈូក)',
    colors: ['#1d4ed8', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#84cc16'],
  },
  emerald: {
    id: 'emerald',
    label: 'បៃតងស្រស់',
    colors: ['#047857', '#f43f5e', '#10b981', '#0d9488', '#f59e0b', '#34d399', '#059669', '#6ee7b7'],
  },
  ocean: {
    id: 'ocean',
    label: 'សមុទ្រខៀវ',
    colors: ['#0369a1', '#fb7185', '#0284c7', '#14b8a6', '#6366f1', '#38bdf8', '#f97316', '#0ea5e9'],
  },
  sunset: {
    id: 'sunset',
    label: 'ថ្ងៃលិចកក់ក្ដៅ',
    colors: ['#ea580c', '#db2777', '#f59e0b', '#e11d48', '#9333ea', '#f97316', '#fbbf24', '#ef4444'],
  },
  violet: {
    id: 'violet',
    label: 'ស្វាយទំនើប',
    colors: ['#6d28d9', '#ec4899', '#8b5cf6', '#3b82f6', '#06b6d4', '#a855f7', '#6366f1', '#f43f5e'],
  },
  bw_pattern: {
    id: 'bw_pattern',
    label: 'ខ្មៅ-ស (Hatch Pattern)',
    colors: ['#111827', '#6b7280', '#374151', '#9ca3af', '#4b5563', '#d1d5db', '#1f2937', '#e5e7eb'],
  },
};

function safeFinite(n: number): number {
  return Number.isFinite(n) ? n : 0;
}

function safeRound2(n: number): number {
  const v = safeFinite(n);
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function safePct(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  return safeRound2((numerator / denominator) * 100);
}

function fmtPct(pct: number): string {
  return `${safeFinite(pct).toFixed(2)}%`;
}

function emptyGradeRecord(): Record<GradeLetter, number> {
  return { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 };
}

function isFemaleGender(gender: string): boolean {
  return gender === 'ស្រី';
}

export function computeDetailedResultStats(
  items: ResultStatItem[],
  options?: {
    scaleMax?: number;
    totalCoefficient?: number;
    totalSubjects?: number;
  }
): DetailedResultStats {
  const list = Array.isArray(items) ? items : [];
  const totalStudents = list.length;
  const femaleList = list.filter((x) => isFemaleGender(x.gender));
  const maleList = list.filter((x) => !isFemaleGender(x.gender));

  const femaleStudents = femaleList.length;
  const maleStudents = maleList.length;

  const graded = list.filter((x) => x.hasData && Number.isFinite(x.average));
  const gradedFemaleList = graded.filter((x) => isFemaleGender(x.gender));
  const gradedMaleList = graded.filter((x) => !isFemaleGender(x.gender));

  const gradedStudents = graded.length;
  const gradedFemale = gradedFemaleList.length;
  const gradedMale = gradedMaleList.length;

  const ungradedStudents = Math.max(0, totalStudents - gradedStudents);
  const ungradedFemale = Math.max(0, femaleStudents - gradedFemale);
  const ungradedMale = Math.max(0, maleStudents - gradedMale);

  const passed = graded.filter((x) => x.passed);
  const failed = graded.filter((x) => !x.passed);

  const passedTotal = passed.length;
  const passedFemale = passed.filter((x) => isFemaleGender(x.gender)).length;
  const passedMale = Math.max(0, passedTotal - passedFemale);

  const failedTotal = failed.length;
  const failedFemale = failed.filter((x) => isFemaleGender(x.gender)).length;
  const failedMale = Math.max(0, failedTotal - failedFemale);

  const gradeCounts = emptyGradeRecord();
  const gradeCountsFemale = emptyGradeRecord();
  const gradeCountsMale = emptyGradeRecord();

  for (const row of graded) {
    const g = GRADE_LETTERS.includes(row.gradeLetter) ? row.gradeLetter : 'F';
    gradeCounts[g] += 1;
    if (isFemaleGender(row.gender)) gradeCountsFemale[g] += 1;
    else gradeCountsMale[g] += 1;
  }

  const avgOf = (rows: ResultStatItem[]): number => {
    if (rows.length === 0) return 0;
    const sum = rows.reduce((acc, r) => acc + safeFinite(r.average), 0);
    return safeRound2(sum / rows.length);
  };

  const allAverages = graded.map((x) => safeFinite(x.average));
  const highestAverage = allAverages.length > 0 ? safeRound2(Math.max(...allAverages)) : 0;
  const lowestAverage = allAverages.length > 0 ? safeRound2(Math.min(...allAverages)) : 0;

  return {
    totalStudents,
    femaleStudents,
    maleStudents,
    gradedStudents,
    gradedFemale,
    gradedMale,
    ungradedStudents,
    ungradedFemale,
    ungradedMale,
    passedTotal,
    passedFemale,
    passedMale,
    failedTotal,
    failedFemale,
    failedMale,
    passRate: safePct(passedTotal, gradedStudents),
    failRate: safePct(failedTotal, gradedStudents),
    passRateFemale: safePct(passedFemale, gradedFemale),
    passRateFemaleOfTotal: safePct(passedFemale, gradedStudents),
    passRateFemaleOfPassed: safePct(passedFemale, passedTotal),
    passRateMale: safePct(passedMale, gradedMale),
    failRateFemale: safePct(failedFemale, gradedFemale),
    failRateFemaleOfTotal: safePct(failedFemale, gradedStudents),
    failRateFemaleOfFailed: safePct(failedFemale, failedTotal),
    failRateMale: safePct(failedMale, gradedMale),
    femalePct: safePct(femaleStudents, totalStudents),
    malePct: safePct(maleStudents, totalStudents),
    classAverage: avgOf(graded),
    classAverageFemale: avgOf(gradedFemaleList),
    classAverageMale: avgOf(gradedMaleList),
    highestAverage,
    lowestAverage,
    scaleMax: safeFinite(options?.scaleMax ?? 10) > 0 ? safeFinite(options?.scaleMax ?? 10) : 10,
    totalCoefficient: safeRound2(options?.totalCoefficient ?? 0),
    totalSubjects: Math.max(0, Math.round(safeFinite(options?.totalSubjects ?? 0))),
    gradeCounts,
    gradeCountsFemale,
    gradeCountsMale,
  };
}

export interface ResultLiveDataMeta {
  className: string;
  gradeLevel?: string;
  roomNumber?: string;
  trackLabel?: string;
  periodLabel?: string;
  totalCoefficient?: number;
  totalSubjects?: number;
  averageLabel?: string;
  passRateLabel?: string;
  passedLabel?: string;
  failedLabel?: string;
  totalStudentsLabel?: string;
}

export function buildResultLiveDataFields(
  meta: ResultLiveDataMeta,
  stats: DetailedResultStats,
  subjects?: PrintLiveChartSubjectRow[]
): PrintLiveDataField[] {
  const fields: PrintLiveDataField[] = [];
  const kmFields: PrintLiveDataField[] = [];

  const push = (
    key: string,
    label: string,
    group: string,
    value: string,
    withKm = false
  ) => {
    fields.push({ key, label, group, value });
    if (withKm) {
      kmFields.push({
        key: `${key}_km`,
        label: `${label} (ខ្មែរ)`,
        group: 'លេខខ្មែរ (_km)',
        value: toKhmerDigits(value),
      });
    }
  };

  // School & Class metadata (preserves legacy keys)
  push('class_name', 'ឈ្មោះថ្នាក់', 'សាលា & ថ្នាក់', meta.className || '');
  if (meta.gradeLevel !== undefined) {
    push('grade_level', 'កម្រិតថ្នាក់', 'សាលា & ថ្នាក់', meta.gradeLevel);
  }
  if (meta.roomNumber !== undefined) {
    push('room_number', 'លេខបន្ទប់', 'សាលា & ថ្នាក់', meta.roomNumber || '—');
  }
  if (meta.trackLabel !== undefined) {
    push('track_label', 'ថ្នាក់/ផ្នែក', 'សាលា & ថ្នាក់', meta.trackLabel);
  }
  if (meta.periodLabel !== undefined) {
    push('period_label', 'ខែ / វគ្គសិក្សា', 'របាយការណ៍ & ថ្ងៃខែ', meta.periodLabel);
  }

  // Students & Gender
  push('total_students', meta.totalStudentsLabel || 'សិស្សសរុប', 'សិស្ស & ភេទ', String(stats.totalStudents), true);
  push('female_students', 'សិស្សស្រី', 'សិស្ស & ភេទ', String(stats.femaleStudents), true);
  push('male_students', 'សិស្សប្រុស', 'សិស្ស & ភេទ', String(stats.maleStudents), true);
  push('female_pct', 'ភាគរយសិស្សស្រី', 'សិស្ស & ភេទ', fmtPct(stats.femalePct), true);
  push('male_pct', 'ភាគរយសិស្សប្រុស', 'សិស្ស & ភេទ', fmtPct(stats.malePct), true);
  push('graded_students', 'សិស្សមានពិន្ទុ', 'សិស្ស & ភេទ', String(stats.gradedStudents), true);
  push('graded_female', 'ស្រីមានពិន្ទុ', 'សិស្ស & ភេទ', String(stats.gradedFemale), true);
  push('graded_male', 'ប្រុសមានពិន្ទុ', 'សិស្ស & ភេទ', String(stats.gradedMale), true);
  push('ungraded_students', 'អត់ពិន្ទុ/អវត្តមាន', 'សិស្ស & ភេទ', String(stats.ungradedStudents), true);
  push('ungraded_female', 'ស្រីអត់ពិន្ទុ', 'សិស្ស & ភេទ', String(stats.ungradedFemale));
  push('ungraded_male', 'ប្រុសអត់ពិន្ទុ', 'សិស្ស & ភេទ', String(stats.ungradedMale));

  // Pass / Fail (with % ស្រី ÷ gradedFemale as primary + variants)
  push('passed_total', meta.passedLabel || 'សិស្សជាប់', 'ជាប់/ធ្លាក់', String(stats.passedTotal), true);
  push('passed_female', 'ជាប់ (ស្រី)', 'ជាប់/ធ្លាក់', String(stats.passedFemale), true);
  push('passed_male', 'ជាប់ (ប្រុស)', 'ជាប់/ធ្លាក់', String(stats.passedMale), true);
  push('pass_rate', meta.passRateLabel || 'អត្រាជាប់ (%)', 'ជាប់/ធ្លាក់', fmtPct(stats.passRate), true);
  push('pass_rate_female', 'អត្រាជាប់ស្រី (÷ស្រី)', 'ជាប់/ធ្លាក់', fmtPct(stats.passRateFemale), true);
  push('pass_rate_female_of_total', 'ជាប់ស្រី (÷សរុប)', 'ជាប់/ធ្លាក់', fmtPct(stats.passRateFemaleOfTotal));
  push('pass_rate_female_of_passed', 'ចំណែកស្រីក្នុងអ្នកជាប់', 'ជាប់/ធ្លាក់', fmtPct(stats.passRateFemaleOfPassed));
  push('pass_rate_male', 'អត្រាជាប់ប្រុស (÷ប្រុស)', 'ជាប់/ធ្លាក់', fmtPct(stats.passRateMale), true);

  push('failed_total', meta.failedLabel || 'សិស្សធ្លាក់', 'ជាប់/ធ្លាក់', String(stats.failedTotal), true);
  push('failed_female', 'ធ្លាក់ (ស្រី)', 'ជាប់/ធ្លាក់', String(stats.failedFemale), true);
  push('failed_male', 'ធ្លាក់ (ប្រុស)', 'ជាប់/ធ្លាក់', String(stats.failedMale), true);
  push('fail_rate', 'អត្រាធ្លាក់ (%)', 'ជាប់/ធ្លាក់', fmtPct(stats.failRate), true);
  push('fail_rate_female', 'អត្រាធ្លាក់ស្រី (÷ស្រី)', 'ជាប់/ធ្លាក់', fmtPct(stats.failRateFemale), true);
  push('fail_rate_female_of_total', 'ធ្លាក់ស្រី (÷សរុប)', 'ជាប់/ធ្លាក់', fmtPct(stats.failRateFemaleOfTotal));
  push('fail_rate_female_of_failed', 'ចំណែកស្រីក្នុងអ្នកធ្លាក់', 'ជាប់/ធ្លាក់', fmtPct(stats.failRateFemaleOfFailed));
  push('fail_rate_male', 'អត្រាធ្លាក់ប្រុស (÷ប្រុស)', 'ជាប់/ធ្លាក់', fmtPct(stats.failRateMale), true);

  // Averages & Scale
  push('class_average', meta.averageLabel || 'មធ្យមភាគថ្នាក់', 'មធ្យមភាគ', safeFinite(stats.classAverage).toFixed(2), true);
  push('class_average_female', 'មធ្យមភាគស្រី', 'មធ្យមភាគ', safeFinite(stats.classAverageFemale).toFixed(2), true);
  push('class_average_male', 'មធ្យមភាគប្រុស', 'មធ្យមភាគ', safeFinite(stats.classAverageMale).toFixed(2), true);
  push('highest_average', 'មធ្យមភាគខ្ពស់បំផុត', 'មធ្យមភាគ', safeFinite(stats.highestAverage).toFixed(2), true);
  push('lowest_average', 'មធ្យមភាគទាបបំផុត', 'មធ្យមភាគ', safeFinite(stats.lowestAverage).toFixed(2), true);
  push('scale_max', 'ខ្នាតពិន្ទុអតិបរមា', 'មធ្យមភាគ', String(stats.scaleMax), true);

  const coefVal = meta.totalCoefficient ?? stats.totalCoefficient;
  if (coefVal > 0 || meta.totalCoefficient !== undefined) {
    push('total_coef', 'មេគុណសរុប', 'មធ្យមភាគ', String(safeRound2(coefVal)), true);
  }
  const subjCount = meta.totalSubjects ?? (subjects ? subjects.length : stats.totalSubjects);
  if (subjCount > 0 || meta.totalSubjects !== undefined) {
    push('total_subjects', 'ចំនួនមុខវិជ្ជា', 'មធ្យមភាគ', String(subjCount), true);
  }

  // Grades A–F (counts + male + % + % female ÷ gradedFemale + _of_total + _share_pct)
  for (const g of GRADE_LETTERS) {
    const gl = g.toLowerCase();
    const totalG = stats.gradeCounts[g] || 0;
    const femG = stats.gradeCountsFemale[g] || 0;
    const maleG = stats.gradeCountsMale[g] || 0;

    push(`grade_${gl}`, `និទ្ទេស ${g}`, 'និទ្ទេស (A–F)', String(totalG), true);
    push(`grade_${gl}_female`, `និទ្ទេស ${g} (ស្រី)`, 'និទ្ទេស (A–F)', String(femG), true);
    push(`grade_${gl}_male`, `និទ្ទេស ${g} (ប្រុស)`, 'និទ្ទេស (A–F)', String(maleG), true);
    push(`grade_${gl}_pct`, `និទ្ទេស ${g} (%)`, 'និទ្ទេស (A–F)', fmtPct(safePct(totalG, stats.gradedStudents)), true);
    push(`grade_${gl}_female_pct`, `និទ្ទេស ${g} ស្រី (÷ស្រី)`, 'និទ្ទេស (A–F)', fmtPct(safePct(femG, stats.gradedFemale)), true);
    push(`grade_${gl}_female_of_total_pct`, `និទ្ទេស ${g} ស្រី (÷សរុប)`, 'និទ្ទេស (A–F)', fmtPct(safePct(femG, stats.gradedStudents)));
    push(`grade_${gl}_female_share_pct`, `ចំណែកស្រីក្នុងនិទ្ទេស ${g}`, 'និទ្ទេស (A–F)', fmtPct(safePct(femG, totalG)));
  }

  return [...fields, ...kmFields];
}

function resolvePaletteColors(chart: PrintChartObject): string[] {
  const base = PRINT_CHART_PALETTES[chart.paletteId]?.colors || PRINT_CHART_PALETTES.official.colors;
  if (!Array.isArray(chart.customColors) || chart.customColors.length === 0) return base;
  return base.map((c, idx) => chart.customColors?.[idx] || c);
}

export function buildChartSeriesFromDataset(
  chart: PrintChartObject,
  dataset: PrintLiveChartDataset | undefined
): PrintChartSeriesResult {
  const palette = resolvePaletteColors(chart);
  const c0 = palette[0] || '#1d4ed8';
  const c1 = palette[1] || '#ec4899';

  // Manual source works even without live dataset
  if (chart.dataSource === 'manual') {
    const manual = (chart.manualPoints || []).slice(0, 20);
    if (manual.length === 0) {
      return {
        categories: [],
        seriesNames: [],
        seriesColors: [],
        points: [],
        unitSuffix: '',
        maxValue: 1,
        isEmpty: true,
        emptyReason: 'មិនទាន់មានទិន្នន័យ Manual ទេ',
      };
    }
    const useSecond =
      chart.type === 'grouped_bar' &&
      manual.some((pt) => typeof pt.value2 === 'number' && Number.isFinite(pt.value2));
    const points: PrintChartPoint[] = manual.map((pt, idx) => ({
      label: pt.label || `ធាតុ ${idx + 1}`,
      values: useSecond
        ? [safeFinite(pt.value), safeFinite(pt.value2 ?? 0)]
        : [safeFinite(pt.value)],
      color: pt.color || palette[idx % palette.length],
    }));
    const allVals = points.flatMap((p) => p.values);
    const sumTotal = points.reduce((acc, p) => acc + Math.max(0, p.values[0] || 0), 0);
    points.forEach((p) => {
      p.pct = sumTotal > 0 ? safePct(Math.max(0, p.values[0] || 0), sumTotal) : 0;
    });
    const maxValue = Math.max(1, ...allVals.map((v) => Math.max(0, v)));
    return {
      categories: points.map((p) => p.label),
      seriesNames: useSecond ? ['ស៊េរីទី ១', 'ស៊េរីទី ២'] : ['តម្លៃ'],
      seriesColors: useSecond ? [c0, c1] : [c0],
      points,
      unitSuffix: '',
      maxValue,
      isEmpty: false,
    };
  }

  if (!dataset?.stats) {
    return {
      categories: [],
      seriesNames: [],
      seriesColors: [],
      points: [],
      unitSuffix: '',
      maxValue: 1,
      isEmpty: true,
      emptyReason: 'របាយការណ៍នេះមិនទាន់មានទិន្នន័យស្ថិតិរស់ទេ',
    };
  }

  const s = dataset.stats;
  const scope = chart.genderScope || 'total_vs_female';
  const isGrouped = chart.type === 'grouped_bar';

  if (chart.dataSource === 'grades' || chart.dataSource === 'grades_percent') {
    const isPct = chart.dataSource === 'grades_percent';
    const unitSuffix = isPct ? '%' : '';
    const categories = GRADE_LETTERS.map((g) => g);

    const valFor = (g: GradeLetter, bucket: 'total' | 'female' | 'male'): number => {
      const count =
        bucket === 'female'
          ? s.gradeCountsFemale[g] || 0
          : bucket === 'male'
          ? s.gradeCountsMale[g] || 0
          : s.gradeCounts[g] || 0;
      if (!isPct) return count;
      const denom =
        bucket === 'female'
          ? s.gradedFemale
          : bucket === 'male'
          ? s.gradedMale
          : s.gradedStudents;
      return safePct(count, denom);
    };

    const twoSeries =
      isGrouped && (scope === 'total_vs_female' || scope === 'male_vs_female');
    const points: PrintChartPoint[] = GRADE_LETTERS.map((g, idx) => {
      let values: number[];
      if (twoSeries) {
        values =
          scope === 'male_vs_female'
            ? [valFor(g, 'male'), valFor(g, 'female')]
            : [valFor(g, 'total'), valFor(g, 'female')];
      } else if (scope === 'female') {
        values = [valFor(g, 'female')];
      } else if (scope === 'male') {
        values = [valFor(g, 'male')];
      } else {
        values = [valFor(g, 'total')];
      }
      const pct =
        scope === 'female'
          ? safePct(s.gradeCountsFemale[g] || 0, s.gradedFemale)
          : scope === 'male'
          ? safePct(s.gradeCountsMale[g] || 0, s.gradedMale)
          : safePct(s.gradeCounts[g] || 0, s.gradedStudents);
      return {
        label: g,
        values,
        pct,
        color: palette[idx % palette.length],
      };
    });

    const seriesNames = twoSeries
      ? scope === 'male_vs_female'
        ? ['ប្រុស', 'ស្រី']
        : ['សរុប', 'ស្រី']
      : scope === 'female'
      ? ['ស្រី']
      : scope === 'male'
      ? ['ប្រុស']
      : ['សរុប'];

    const seriesColors = twoSeries ? [c0, c1] : [scope === 'female' ? c1 : c0];
    const allVals = points.flatMap((p) => p.values);
    const hasAny = allVals.some((v) => v > 0);
    return {
      categories,
      seriesNames,
      seriesColors,
      points,
      unitSuffix,
      maxValue: isPct ? Math.max(10, ...allVals) : Math.max(1, ...allVals),
      isEmpty: !hasAny,
      emptyReason: hasAny ? undefined : 'មិនទាន់មានទិន្នន័យនិទ្ទេស',
    };
  }

  if (chart.dataSource === 'pass_fail') {
    const twoSeries =
      isGrouped && (scope === 'total_vs_female' || scope === 'male_vs_female');
    const getPair = (pass: boolean): number[] => {
      if (twoSeries) {
        if (scope === 'male_vs_female') {
          return pass ? [s.passedMale, s.passedFemale] : [s.failedMale, s.failedFemale];
        }
        return pass ? [s.passedTotal, s.passedFemale] : [s.failedTotal, s.failedFemale];
      }
      if (scope === 'female') return [pass ? s.passedFemale : s.failedFemale];
      if (scope === 'male') return [pass ? s.passedMale : s.failedMale];
      return [pass ? s.passedTotal : s.failedTotal];
    };
    const passPct =
      scope === 'female'
        ? s.passRateFemale
        : scope === 'male'
        ? s.passRateMale
        : s.passRate;
    const failPct =
      scope === 'female'
        ? s.failRateFemale
        : scope === 'male'
        ? s.failRateMale
        : s.failRate;

    const passColor = chart.paletteId === 'bw_pattern' ? palette[0] : chart.customColors?.[0] || '#10b981';
    const failColor = chart.paletteId === 'bw_pattern' ? palette[1] : chart.customColors?.[1] || '#ef4444';

    const points: PrintChartPoint[] = [
      { label: 'ជាប់', values: getPair(true), pct: passPct, color: passColor },
      { label: 'ធ្លាក់', values: getPair(false), pct: failPct, color: failColor },
    ];
    const allVals = points.flatMap((p) => p.values);
    const hasAny = allVals.some((v) => v > 0);
    return {
      categories: ['ជាប់', 'ធ្លាក់'],
      seriesNames: twoSeries
        ? scope === 'male_vs_female'
          ? ['ប្រុស', 'ស្រី']
          : ['សរុប', 'ស្រី']
        : scope === 'female'
        ? ['ស្រី']
        : scope === 'male'
        ? ['ប្រុស']
        : ['សរុប'],
      seriesColors: twoSeries ? [c0, c1] : [passColor, failColor],
      points,
      unitSuffix: '',
      maxValue: Math.max(1, ...allVals),
      isEmpty: !hasAny,
      emptyReason: hasAny ? undefined : 'មិនទាន់មានទិន្នន័យជាប់/ធ្លាក់',
    };
  }

  if (chart.dataSource === 'gender') {
    const maleColor = palette[0] || '#1d4ed8';
    const femaleColor = palette[1] || '#ec4899';
    const points: PrintChartPoint[] = [
      { label: 'ប្រុស', values: [s.maleStudents], pct: s.malePct, color: maleColor },
      { label: 'ស្រី', values: [s.femaleStudents], pct: s.femalePct, color: femaleColor },
    ];
    const hasAny = s.totalStudents > 0;
    return {
      categories: ['ប្រុស', 'ស្រី'],
      seriesNames: ['ចំនួនសិស្ស'],
      seriesColors: [maleColor, femaleColor],
      points,
      unitSuffix: '',
      maxValue: Math.max(1, s.maleStudents, s.femaleStudents),
      isEmpty: !hasAny,
      emptyReason: hasAny ? undefined : 'មិនទាន់មានទិន្នន័យសិស្ស',
    };
  }

  // subject_avg
  const subjects = (dataset.subjects || []).filter((sub) => sub.gradedCount > 0 || sub.avgScore > 0);
  if (subjects.length === 0) {
    return {
      categories: [],
      seriesNames: [],
      seriesColors: [],
      points: [],
      unitSuffix: '',
      maxValue: 1,
      isEmpty: true,
      emptyReason: 'មិនទាន់មានពិន្ទុតាមមុខវិជ្ជាទេ',
    };
  }
  const points: PrintChartPoint[] = subjects.slice(0, 20).map((sub, idx) => ({
    label: sub.subjectName,
    values: [safeRound2(sub.avgScore)],
    pct: safeRound2(sub.avgPct),
    color: palette[idx % palette.length],
  }));
  const maxVal = Math.max(
    1,
    ...subjects.slice(0, 20).map((sub) => Math.max(sub.avgScore, 0))
  );
  return {
    categories: points.map((p) => p.label),
    seriesNames: ['មធ្យមភាគ'],
    seriesColors: [c0],
    points,
    unitSuffix: '',
    maxValue: maxVal,
    isEmpty: false,
  };
}
