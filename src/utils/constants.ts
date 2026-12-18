import {
  ConductGrade,
  GradingScaleType,
  HighSchoolTrack,
  LeaderPosition,
  ScorePeriodDef,
  StudentEnrollmentType,
  StudentSocialStatus,
  SubjectConfig,
} from '../types';

export interface SubjectPreset {
  id: string;
  label: string;
  description: string;
  track: HighSchoolTrack;
  defaultGradeLevel: string;
  gradingScale: GradingScaleType;
  englishDeduction: number; // 25 for Grade 9 & 12, 0 for Grade 7, 8, 10, 11
  defaultMaxTotal: number;
  defaultDivisor: number;
  subjects: SubjectConfig[];
}

export const GRADE_LEVELS_7_TO_12 = [
  'ថ្នាក់ទី ៧',
  'ថ្នាក់ទី ៨',
  'ថ្នាក់ទី ៩',
  'ថ្នាក់ទី ១០',
  'ថ្នាក់ទី ១១',
  'ថ្នាក់ទី ១២',
] as const;

export const LEADER_POSITIONS: LeaderPosition[] = [
  'ប្រធានថ្នាក់',
  'អនុប្រធានទី១',
  'អនុប្រធានទី២',
];

/**
 * Canonical 20 subject columns in the EXACT order of វិទ្យាល័យហ៊ុនសែនសំពៅពូន's school Excel sheet!
 */
export interface CanonicalSubjectDef {
  id: string;
  name: string;
  shortName: string;
  defaultMax: number;
  aliases: string[];
  isSubComponentOf?: string;
  isForeignLanguage?: boolean;
  isOptional?: boolean;
}

export const SCHOOL_CANONICAL_SUBJECTS: CanonicalSubjectDef[] = [
  {
    id: 'sub_dictation',
    name: 'សរសេរតាមអាន',
    shortName: 'ស.អាន',
    defaultMax: 40,
    aliases: ['សរសេរតាមអាន', 'សរសរតាមអាន', 'ស.អាន'],
    isSubComponentOf: 'sub_kh',
    isOptional: true,
  },
  {
    id: 'sub_essay',
    name: 'តែងសេចក្ដី',
    shortName: 'តែងសេចក្ដី',
    defaultMax: 60,
    aliases: ['តែងសេចក្ដី', 'តែងសេចក្តី'],
    isSubComponentOf: 'sub_kh',
    isOptional: true,
  },
  {
    id: 'sub_reading_speed',
    name: 'ល្បឿនអំណាន',
    shortName: 'ល្បឿនអំណាន',
    defaultMax: 50,
    aliases: ['ល្បឿនអំណាន', 'អំណាន'],
    isOptional: true,
  },
  {
    id: 'sub_kh',
    name: 'ភាសាខ្មែរ',
    shortName: 'ខ្មែរ',
    defaultMax: 100,
    aliases: ['ភាសាខ្មែរ', 'ខ្មែរ', 'khmer'],
  },
  {
    id: 'sub_math',
    name: 'គណិតវិទ្យា',
    shortName: 'គណិត',
    defaultMax: 100,
    aliases: ['គណិតវិទ្យា', 'គណិត', 'math'],
  },
  {
    id: 'sub_phy',
    name: 'រូបវិទ្យា',
    shortName: 'រូប',
    defaultMax: 50,
    aliases: ['រូបវិទ្យា', 'រូប', 'physics'],
  },
  {
    id: 'sub_chem',
    name: 'គីមីវិទ្យា',
    shortName: 'គីមី',
    defaultMax: 50,
    aliases: ['គីមីវិទ្យា', 'គីមី', 'chemistry'],
  },
  {
    id: 'sub_bio',
    name: 'ជីវវិទ្យា',
    shortName: 'ជីវៈ',
    defaultMax: 50,
    aliases: ['ជីវវិទ្យា', 'ជីវៈ', 'biology'],
  },
  {
    id: 'sub_hist',
    name: 'ប្រវត្តិវិទ្យា',
    shortName: 'ប្រវត្តិ',
    defaultMax: 50,
    aliases: ['ប្រវត្តិវិទ្យា', 'ប្រវិត្តវិទ្យា', 'ប្រវត្តិ', 'history'],
  },
  {
    id: 'sub_ict',
    name: 'ព័ត៌មានវិទ្យា',
    shortName: 'ព័ត៌មាន/IT',
    defaultMax: 50,
    aliases: ['ព័ត៌មានវិទ្យា', 'បច្ចេកវិទ្យាព័ត៌មាន', 'ព័ត៌មាន', 'ict', 'it'],
    isOptional: true,
  },
  {
    id: 'sub_moral',
    name: 'សីល-ពលរដ្ឋ',
    shortName: 'សីល-ពលរដ្ឋ',
    defaultMax: 50,
    aliases: ['សីល-ពលរដ្ឋ', 'សីលពលរដ្ឋ', 'សីលធម៌-ពលរដ្ឋវិជ្ជា', 'សីលធម៌', 'ពលរដ្ឋ'],
  },
  {
    id: 'sub_earth',
    name: 'ផែនដីវិទ្យា',
    shortName: 'ផែនដី',
    defaultMax: 50,
    aliases: ['ផែនដីវិទ្យា', 'ផែនដី-បរិស្ថាន', 'ផែនដី និងបរិស្ថានវិទ្យា', 'ផែនដី'],
  },
  {
    id: 'sub_geo',
    name: 'ភូមិវិទ្យា',
    shortName: 'ភូមិ',
    defaultMax: 50,
    aliases: ['ភូមិវិទ្យា', 'ភូមិ', 'geography'],
  },
  {
    id: 'sub_home_econ',
    name: 'គេហវិទ្យា',
    shortName: 'គេហ',
    defaultMax: 50,
    aliases: ['គេហវិទ្យា', 'គេហ'],
    isOptional: true,
  },
  {
    id: 'sub_sport',
    name: 'អប់រំកាយ',
    shortName: 'អប់រំកាយ',
    defaultMax: 50,
    aliases: ['អប់រំកាយ', 'អប់រំកាយ និងកីឡា', 'កីឡា'],
    isOptional: true,
  },
  {
    id: 'sub_life_skills',
    name: 'បំណិនជីវិត',
    shortName: 'បំណិន',
    defaultMax: 50,
    aliases: ['បំណិនជីវិត', 'បំណិន'],
    isOptional: true,
  },
  {
    id: 'sub_econ',
    name: 'សេដ្ឋកិច្ច',
    shortName: 'សេដ្ឋកិច្ច',
    defaultMax: 50,
    aliases: ['សេដ្ឋកិច្ច', 'economics'],
    isOptional: true,
  },
  {
    id: 'sub_art',
    name: 'សិល្បៈ',
    shortName: 'សិល្បៈ',
    defaultMax: 50,
    aliases: ['សិល្បៈ', 'art'],
    isOptional: true,
  },
  {
    id: 'sub_agri',
    name: 'កសិកម្ម',
    shortName: 'កសិកម្ម',
    defaultMax: 50,
    aliases: ['កសិកម្ម', 'agriculture'],
    isOptional: true,
  },
  {
    id: 'sub_eng',
    name: 'ភាសាបរទេស',
    shortName: 'អង់គ្លេស',
    defaultMax: 50,
    aliases: ['ភាសាបរទេស', 'ភាសាអង់គ្លេស', 'អង់គ្លេស', 'english', 'eng'],
    isForeignLanguage: true,
  },
];

function buildSubjectsFromScores(maxById: Record<string, number>): SubjectConfig[] {
  return SCHOOL_CANONICAL_SUBJECTS.map((def) => ({
    id: def.id,
    name: def.name,
    shortName: def.shortName,
    maxScore: maxById[def.id] ?? 0, // 0 means optional/inactive unless imported or turned on in monthly setting
    isSubComponentOf: def.isSubComponentOf,
    isForeignLanguage: def.isForeignLanguage,
    isOptional: def.isOptional || !(def.id in maxById),
  }));
}

/**
 * Exact 8 Grade-Level Matrices matching វិទ្យាល័យហ៊ុនសែនសំពៅពូន's official grading table!
 */
export const SUBJECT_PRESETS: SubjectPreset[] = [
  {
    id: 'hssp_g7',
    label: 'ថ្នាក់ទី ៧ (សរុប ៦០០ • មេគុណ ១២ • ដកអង់គ្លេស ០)',
    description: 'ស.អាន 40 + តែងសេចក្ដី 60 = ខ្មែរ 100 • គណិត 100 • រូប/គីមី/ជីវៈ/ប្រវត្តិ/សីល/ផែនដី/ភូមិ/បរទេស 50',
    track: 'lower_sec',
    defaultGradeLevel: 'ថ្នាក់ទី ៧',
    gradingScale: 'scale_50',
    englishDeduction: 0,
    defaultMaxTotal: 600,
    defaultDivisor: 12,
    subjects: buildSubjectsFromScores({
      sub_dictation: 40,
      sub_essay: 60,
      sub_kh: 100,
      sub_math: 100,
      sub_phy: 50,
      sub_chem: 50,
      sub_bio: 50,
      sub_hist: 50,
      sub_moral: 50,
      sub_earth: 50,
      sub_geo: 50,
      sub_eng: 50,
    }),
  },
  {
    id: 'hssp_g8',
    label: 'ថ្នាក់ទី ៨ (សរុប ៦០០ • មេគុណ ១២ • ដកអង់គ្លេស ០)',
    description: 'ស.អាន 40 + តែងសេចក្ដី 60 = ខ្មែរ 100 • គណិត 100 • រូប/គីមី/ជីវៈ/ប្រវត្តិ/សីល/ផែនដី/ភូមិ/បរទេស 50',
    track: 'lower_sec',
    defaultGradeLevel: 'ថ្នាក់ទី ៨',
    gradingScale: 'scale_50',
    englishDeduction: 0,
    defaultMaxTotal: 600,
    defaultDivisor: 12,
    subjects: buildSubjectsFromScores({
      sub_dictation: 40,
      sub_essay: 60,
      sub_kh: 100,
      sub_math: 100,
      sub_phy: 50,
      sub_chem: 50,
      sub_bio: 50,
      sub_hist: 50,
      sub_moral: 50,
      sub_earth: 50,
      sub_geo: 50,
      sub_eng: 50,
    }),
  },
  {
    id: 'hssp_g9',
    label: 'ថ្នាក់ទី ៩ (សរុប ៤២០ • មេគុណ ៨.៤ • ENG - 25)',
    description: 'ខ្មែរ 100 (40+60), គណិត 100, រូប 35, គីមី 25, ជីវៈ 35, ប្រវត្តិ 33, សីល 35, ផែនដី 25, ភូមិ 32 • អង់គ្លេស 50 (ដក 25)',
    track: 'lower_sec',
    defaultGradeLevel: 'ថ្នាក់ទី ៩',
    gradingScale: 'scale_50',
    englishDeduction: 25,
    defaultMaxTotal: 420,
    defaultDivisor: 8.4,
    subjects: buildSubjectsFromScores({
      sub_dictation: 40,
      sub_essay: 60,
      sub_kh: 100,
      sub_math: 100,
      sub_phy: 35,
      sub_chem: 25,
      sub_bio: 35,
      sub_hist: 33,
      sub_moral: 35,
      sub_earth: 25,
      sub_geo: 32,
      sub_eng: 50,
    }),
  },
  {
    id: 'hssp_g10',
    label: 'ថ្នាក់ទី ១០ (សរុប ៧១៣ • មេគុណ ១៤.២៦ • ដកអង់គ្លេស ០)',
    description: 'ខ្មែរ 150, គណិត 150, រូប 50, គីមី 37, ជីវៈ 38, ប្រវត្តិ 37, IT 50, សីល 38, ផែនដី 25, ភូមិ 38, បរទេស 100',
    track: 'general_10',
    defaultGradeLevel: 'ថ្នាក់ទី ១០',
    gradingScale: 'scale_50',
    englishDeduction: 0,
    defaultMaxTotal: 713,
    defaultDivisor: 14.26,
    subjects: buildSubjectsFromScores({
      sub_kh: 150,
      sub_math: 150,
      sub_phy: 50,
      sub_chem: 37,
      sub_bio: 38,
      sub_hist: 37,
      sub_ict: 50,
      sub_moral: 38,
      sub_earth: 25,
      sub_geo: 38,
      sub_eng: 100,
    }),
  },
  {
    id: 'hssp_g11_sci',
    label: 'ថ្នាក់ទី ១១ វិទ្យាសាស្ត្រពិត (សរុប ៧២៥ • មេគុណ ១៤.៥)',
    description: 'ខ្មែរ 75, គណិត 125, រូប/គីមី/ជីវៈ 75, ប្រវត្តិ/IT/សីល/ផែនដី/ភូមិ/បរទេស 50',
    track: 'science',
    defaultGradeLevel: 'ថ្នាក់ទី ១១',
    gradingScale: 'scale_50',
    englishDeduction: 0,
    defaultMaxTotal: 725,
    defaultDivisor: 14.5,
    subjects: buildSubjectsFromScores({
      sub_kh: 75,
      sub_math: 125,
      sub_phy: 75,
      sub_chem: 75,
      sub_bio: 75,
      sub_hist: 50,
      sub_ict: 50,
      sub_moral: 50,
      sub_earth: 50,
      sub_geo: 50,
      sub_eng: 50,
    }),
  },
  {
    id: 'hssp_g11_soc',
    label: 'ថ្នាក់ទី ១១ វិទ្យាសាស្ត្រសង្គម (សរុប ៧២៥ • មេគុណ ១៤.៥)',
    description: 'ខ្មែរ 125, គណិត/ប្រវត្តិ/សីល/ភូមិ 75, រូប/គីមី/ជីវៈ/IT/ផែនដី/បរទេស 50',
    track: 'social',
    defaultGradeLevel: 'ថ្នាក់ទី ១១',
    gradingScale: 'scale_50',
    englishDeduction: 0,
    defaultMaxTotal: 725,
    defaultDivisor: 14.5,
    subjects: buildSubjectsFromScores({
      sub_kh: 125,
      sub_math: 75,
      sub_phy: 50,
      sub_chem: 50,
      sub_bio: 50,
      sub_hist: 75,
      sub_ict: 50,
      sub_moral: 75,
      sub_earth: 50,
      sub_geo: 75,
      sub_eng: 50,
    }),
  },
  {
    id: 'hssp_g12_sci',
    label: 'ថ្នាក់ទី ១២ វិទ្យាសាស្ត្រពិត (សរុប ៦៧៥ • មេគុណ ១៣.៥ • ENG - 25)',
    description: 'ខ្មែរ 75, គណិត 125, រូប/គីមី/ជីវៈ 75, ប្រវត្តិ/IT/សីល/ផែនដី/ភូមិ 50 • អង់គ្លេស 50 (ដក 25)',
    track: 'science',
    defaultGradeLevel: 'ថ្នាក់ទី ១២',
    gradingScale: 'scale_50',
    englishDeduction: 25,
    defaultMaxTotal: 675,
    defaultDivisor: 13.5,
    subjects: buildSubjectsFromScores({
      sub_kh: 75,
      sub_math: 125,
      sub_phy: 75,
      sub_chem: 75,
      sub_bio: 75,
      sub_hist: 50,
      sub_ict: 50,
      sub_moral: 50,
      sub_earth: 50,
      sub_geo: 50,
      sub_eng: 50,
    }),
  },
  {
    id: 'hssp_g12_soc',
    label: 'ថ្នាក់ទី ១២ វិទ្យាសាស្ត្រសង្គម (សរុប ៦៧៥ • មេគុណ ១៣.៥ • ENG - 25)',
    description: 'ខ្មែរ 125, គណិត/ប្រវត្តិ/សីល/ភូមិ 75, រូប/គីមី/ជីវៈ/IT/ផែនដី 50 • អង់គ្លេស 50 (ដក 25)',
    track: 'social',
    defaultGradeLevel: 'ថ្នាក់ទី ១២',
    gradingScale: 'scale_50',
    englishDeduction: 25,
    defaultMaxTotal: 675,
    defaultDivisor: 13.5,
    subjects: buildSubjectsFromScores({
      sub_kh: 125,
      sub_math: 75,
      sub_phy: 50,
      sub_chem: 50,
      sub_bio: 50,
      sub_hist: 75,
      sub_ict: 50,
      sub_moral: 75,
      sub_earth: 50,
      sub_geo: 75,
      sub_eng: 50,
    }),
  },
];

export const TRACK_LABEL_MAP: Record<HighSchoolTrack, string> = {
  lower_sec: 'កម្រិតបឋមភូមិ (៧–៩)',
  general_10: 'ថ្នាក់ទី ១០ ទូទៅ',
  science: 'វិទ្យាសាស្ត្រពិត',
  social: 'វិទ្យាសាស្ត្រសង្គម',
  custom: 'ថ្នាក់កំណត់ផ្ទាល់ខ្លួន',
};

export function resolveUpperSecondaryPresetId(
  gradeLevel: string,
  track: 'science' | 'social'
): string {
  const isGrade11 = gradeLevel.includes('១១') || gradeLevel.includes('11');
  if (isGrade11) {
    return track === 'social' ? 'hssp_g11_soc' : 'hssp_g11_sci';
  }
  return track === 'social' ? 'hssp_g12_soc' : 'hssp_g12_sci';
}

/**
 * Updates exam subject maxScores to match a preset while preserving custom shortNames
 * and non-exam (`isScheduleOnly`) schedule subjects.
 */
export function applyPresetMaxScoresToSubjects(
  existingSubjects: SubjectConfig[],
  presetId: string
): SubjectConfig[] {
  const preset = SUBJECT_PRESETS.find((p) => p.id === presetId);
  if (!preset) return existingSubjects;
  const presetById = new Map(preset.subjects.map((s) => [s.id, s]));
  const existingIds = new Set(existingSubjects.map((s) => s.id));
  const updated = existingSubjects.map((s) => {
    if (s.isScheduleOnly) return s;
    const target = presetById.get(s.id);
    return target ? { ...s, maxScore: target.maxScore } : s;
  });
  for (const pSub of preset.subjects) {
    if (!existingIds.has(pSub.id)) {
      updated.push({ ...pSub });
    }
  }
  return updated;
}

export const SCORE_PERIODS: ScorePeriodDef[] = [
  { id: 'start_year', label: 'ដើមឆ្នាំ', shortLabel: 'ដើមឆ្នាំ', semester: 'annual', kind: 'special' },
  { id: 'm_oct', label: 'ខែតុលា', shortLabel: 'តុលា', semester: 1, kind: 'month', monthNumber: 10 },
  { id: 'm_nov', label: 'ខែវិច្ឆិកា', shortLabel: 'វិច្ឆិកា', semester: 1, kind: 'month', monthNumber: 11 },
  { id: 'm_dec', label: 'ខែធ្នូ', shortLabel: 'ធ្នូ', semester: 1, kind: 'month', monthNumber: 12 },
  { id: 'm_jan', label: 'ខែមករា', shortLabel: 'មករា', semester: 1, kind: 'month', monthNumber: 1 },
  { id: 'm_feb', label: 'ខែកុម្ភៈ', shortLabel: 'កុម្ភៈ', semester: 1, kind: 'month', monthNumber: 2 },
  { id: 'sem1_exam', label: 'ប្រឡងឆមាសទី ១', shortLabel: 'ប្រឡងឆមាស ១', semester: 1, kind: 'semester_exam' },
  { id: 'm_mar', label: 'ខែមីនា', shortLabel: 'មីនា', semester: 2, kind: 'month', monthNumber: 3 },
  { id: 'm_apr_may', label: 'ខែមេសា-ឧសភា', shortLabel: 'មេសា-ឧសភា', semester: 2, kind: 'month', monthNumber: 5 },
  { id: 'm_jun', label: 'ខែមិថុនា', shortLabel: 'មិថុនា', semester: 2, kind: 'month', monthNumber: 6 },
  { id: 'm_jul', label: 'ខែកក្កដា', shortLabel: 'កក្កដា', semester: 2, kind: 'month', monthNumber: 7 },
  { id: 'm_aug', label: 'ខែសីហា', shortLabel: 'សីហា', semester: 2, kind: 'month', monthNumber: 8 },
  { id: 'sem2_exam', label: 'ប្រឡងឆមាសទី ២', shortLabel: 'ប្រឡងឆមាស ២', semester: 2, kind: 'semester_exam' },
  { id: 'end_year', label: 'ដំណាច់ឆ្នាំ', shortLabel: 'ដំណាច់ឆ្នាំ', semester: 'annual', kind: 'special' },
];

export function getScorePeriodGroupLabel(period: ScorePeriodDef): string {
  if (period.semester === 1) return 'ឆមាសទី ១';
  if (period.semester === 2) return 'ឆមាសទី ២';
  return period.id === 'start_year' ? 'ដើមឆ្នាំ' : 'ដំណាច់ឆ្នាំ';
}

export interface TimetablePeriodRowDef {
  periodIndex: number;
  timeLabel: string;
  session: 'ព្រឹក' | 'រសៀល';
  slotId: string;
}

/**
 * Exact 8 weekly timetable hour rows matching the school schedule table:
 * Morning (ព្រឹក): 7h-8h, 8h-9h, 9h-10h, 10h-11h
 * Afternoon (រសៀល): 1h-2h, 2h-3h, 3h-4h, 4h-5h
 */
export const TIMETABLE_PERIOD_ROWS: TimetablePeriodRowDef[] = [
  { periodIndex: 1, timeLabel: '7h-8h', session: 'ព្រឹក', slotId: '7h-8h' },
  { periodIndex: 2, timeLabel: '8h-9h', session: 'ព្រឹក', slotId: '8h-9h' },
  { periodIndex: 3, timeLabel: '9h-10h', session: 'ព្រឹក', slotId: '9h-10h' },
  { periodIndex: 4, timeLabel: '10h-11h', session: 'ព្រឹក', slotId: '10h-11h' },
  { periodIndex: 5, timeLabel: '1h-2h', session: 'រសៀល', slotId: '1h-2h' },
  { periodIndex: 6, timeLabel: '2h-3h', session: 'រសៀល', slotId: '2h-3h' },
  { periodIndex: 7, timeLabel: '3h-4h', session: 'រសៀល', slotId: '3h-4h' },
  { periodIndex: 8, timeLabel: '4h-5h', session: 'រសៀល', slotId: '4h-5h' },
];

export const PERIOD_SLOTS = [
  { id: 'session', label: 'ពេញពេល (ព្រឹក/រសៀល)', short: 'ពេញពេល' },
  { id: '7h-8h', label: '7h-8h (ម៉ោងទី ១ • ព្រឹក)', short: '7h-8h' },
  { id: '8h-9h', label: '8h-9h (ម៉ោងទី ២ • ព្រឹក)', short: '8h-9h' },
  { id: '9h-10h', label: '9h-10h (ម៉ោងទី ៣ • ព្រឹក)', short: '9h-10h' },
  { id: '10h-11h', label: '10h-11h (ម៉ោងទី ៤ • ព្រឹក)', short: '10h-11h' },
  { id: '1h-2h', label: '1h-2h (ម៉ោងទី ១ • រសៀល)', short: '1h-2h' },
  { id: '2h-3h', label: '2h-3h (ម៉ោងទី ២ • រសៀល)', short: '2h-3h' },
  { id: '3h-4h', label: '3h-4h (ម៉ោងទី ៣ • រសៀល)', short: '3h-4h' },
  { id: '4h-5h', label: '4h-5h (ម៉ោងទី ៤ • រសៀល)', short: '4h-5h' },
] as const;

/** Maps ISO YYYY-MM-DD date to Khmer timetable day (1=ចន្ទ..6=សៅរ៍, or null for Sunday) */
export function getKhmerDayFromIsoDate(isoDate: string): (1 | 2 | 3 | 4 | 5 | 6) | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const jsDay = d.getDay(); // 0=Sun, 1=Mon .. 6=Sat
  if (jsDay === 0) return null;
  return jsDay as 1 | 2 | 3 | 4 | 5 | 6;
}

/** Matches a TimetableSlot to a canonical TIMETABLE_PERIOD_ROWS entry */
export function resolveTimetableRowForSlot(slot: {
  periodIndex?: number;
  timeLabel?: string;
  session?: 'ព្រឹក' | 'រសៀល';
}): TimetablePeriodRowDef {
  const lbl = (slot.timeLabel || '').replace(/\s+/g, '').toLowerCase();
  if (lbl === '5h-6h' || lbl === '05:00-06:00' || lbl === '04:00-05:00') {
    return TIMETABLE_PERIOD_ROWS[7];
  }
  const byLabel = TIMETABLE_PERIOD_ROWS.find(
    (r) => r.timeLabel.replace(/\s+/g, '').toLowerCase() === lbl
  );
  if (byLabel) return byLabel;
  if (typeof slot.periodIndex === 'number') {
    if (slot.session === 'រសៀល' && slot.periodIndex >= 1 && slot.periodIndex <= 4) {
      return TIMETABLE_PERIOD_ROWS[slot.periodIndex + 3];
    }
    const byIndex = TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === slot.periodIndex);
    if (byIndex) return byIndex;
  }
  return slot.session === 'រសៀល' ? TIMETABLE_PERIOD_ROWS[4] : TIMETABLE_PERIOD_ROWS[0];
}

export const DAYS_OF_WEEK_KH: Array<{ id: 1 | 2 | 3 | 4 | 5 | 6; label: string; short: string }> = [
  { id: 1, label: 'ថ្ងៃចន្ទ', short: 'ចន្ទ' },
  { id: 2, label: 'ថ្ងៃអង្គារ', short: 'អង្គារ' },
  { id: 3, label: 'ថ្ងៃពុធ', short: 'ពុធ' },
  { id: 4, label: 'ថ្ងៃព្រហស្បតិ៍', short: 'ព្រហ' },
  { id: 5, label: 'ថ្ងៃសុក្រ', short: 'សុក្រ' },
  { id: 6, label: 'ថ្ងៃសៅរ៍', short: 'សៅរ៍' },
];

export const SOCIAL_STATUS_OPTIONS: StudentSocialStatus[] = [
  'ធម្មតា',
  'ប័ណ្ណក្រីក្រ',
  'អាហារូបករណ៍',
  'កំព្រា',
  'ពិការភាព',
  'ជនជាតិដើមភាគតិច',
];

export const ENROLLMENT_TYPE_OPTIONS: StudentEnrollmentType[] = [
  'ឡើងថ្នាក់',
  'ត្រួតថ្នាក់',
  'ផ្ទេរចូល',
];

export const OCCUPATION_OPTIONS = [
  'កសិករ',
  'អាជីវករ / លក់ដូរ',
  'មន្ត្រីរាជការ',
  'កម្មករ / បុគ្គលិកក្រុមហ៊ុន',
  'គ្រូបង្រៀន',
  'មេផ្ទះ / នៅផ្ទះ',
] as const;

export const KHMER_MONTH_NAMES = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
] as const;

export const CONDUCT_GRADE_OPTIONS: ConductGrade[] = [
  'ល្អប្រសើរ',
  'ល្អណាស់',
  'ល្អ',
  'មធ្យម',
  'ខ្សោយ',
];

export const ASSIGNMENT_CATEGORY_MAP = {
  homework: { label: 'កិច្ចការផ្ទះ', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  classwork: { label: 'លំហាត់ក្នុងថ្នាក់', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  quiz: { label: 'តេស្តខ្លី / សំណួរ', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  project: { label: 'កិច្ចការស្រាវជ្រាវ/ក្រុម', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
} as const;

export const ATTENDANCE_STATUS_MAP = {
  present: {
    label: 'មករៀន',
    short: 'វត្តមាន',
    code: '✓',
    color: 'bg-emerald-600 text-white',
    soft: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  permission: {
    label: 'ច្បាប់ (P)',
    short: 'ច្បាប់',
    code: 'P',
    color: 'bg-amber-500 text-white',
    soft: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  absent: {
    label: 'អត់ច្បាប់ (A)',
    short: 'អត់ច្បាប់',
    code: 'A',
    color: 'bg-rose-600 text-white',
    soft: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  late: {
    label: 'មកយឺត (L)',
    short: 'យឺត',
    code: 'L',
    color: 'bg-indigo-500 text-white',
    soft: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
} as const;

export const APPROVAL_STATUS_MAP = {
  draft: { label: 'សេចក្ដីព្រាង', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  submitted: { label: 'រង់ចាំគ្រូអនុម័ត', badge: 'bg-amber-50 text-amber-800 border-amber-300' },
  approved: { label: 'បានអនុម័តរួច', badge: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
} as const;

export const BEHAVIOR_TYPE_MAP = {
  praise: { label: 'សរសើរ / គំរូល្អ', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  warning: { label: 'ដាស់តឿន / វិន័យ', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  parent_meeting: { label: 'ជួបអាណាព្យាបាល', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  counseling: { label: 'ប្រឹក្សា និងជួយបំប៉ន', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
} as const;

export const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];

export function toKhmerDigits(val: number | string): string {
  return String(val).replace(/\d/g, (d) => KHMER_DIGITS[Number(d)]);
}

export function getScaleMaxNumber(scale: GradingScaleType): number {
  if (scale === 'scale_10') return 10;
  if (scale === 'scale_100') return 100;
  return 50;
}

const KH_TO_ASCII_DIGITS: Record<string, string> = {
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

function normalizeDigits(s: string): string {
  return s.replace(/[០-៩]/g, (c) => KH_TO_ASCII_DIGITS[c] ?? c);
}

/**
 * Parses `dd/mm/yyyy`, `d/m/yyyy`, `dd-mm-yyyy`, or `yyyy-mm-dd` into canonical `YYYY-MM-DD`.
 * Returns '' if invalid or incomplete.
 */
export function parseFlexibleDobToIso(raw: string): string {
  const clean = normalizeDigits(raw || '').trim();
  if (!clean) return '';

  const isoMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1980 && y <= 2030 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dmyMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (y >= 1980 && y <= 2030 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const check = new Date(y, m - 1, d);
      if (check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
  }

  return '';
}

/** Formats canonical `YYYY-MM-DD` (or any valid DOB) as `dd/mm/yyyy` for display & typing */
export function formatIsoDobToDmy(dob: string): string {
  const iso = parseFlexibleDobToIso(dob);
  if (!iso) return dob || '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function composeKhmerLocation(
  village?: string,
  commune?: string,
  district?: string,
  fallback = '',
  province?: string
): string {
  const parts: string[] = [];
  if (village?.trim()) parts.push(`ភូមិ ${village.trim()}`);
  if (commune?.trim()) parts.push(`ឃុំ/សង្កាត់ ${commune.trim()}`);
  if (district?.trim()) parts.push(`ស្រុក/ក្រុង ${district.trim()}`);
  if (province?.trim()) parts.push(`ខេត្ត/រាជធានី ${province.trim()}`);
  return parts.length > 0 ? parts.join(' ') : fallback;
}

export function getStudentPrimaryContactPhone(stu: {
  guardianPhone?: string;
  motherPhone?: string;
  fatherPhone?: string;
  studentPhone?: string;
}): string {
  return (
    stu.guardianPhone?.trim() ||
    stu.motherPhone?.trim() ||
    stu.fatherPhone?.trim() ||
    stu.studentPhone?.trim() ||
    ''
  );
}

export function calculateAgeFromDob(dob: string, refYear = new Date().getFullYear()): number | null {
  if (!dob) return null;
  const iso = parseFlexibleDobToIso(dob);
  const parsed = new Date(iso || dob);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.max(5, refYear - parsed.getFullYear());
}

export function generateSmartTeacherComment(
  gradeLetter: 'A' | 'B' | 'C' | 'D' | 'E' | 'F',
  absentUnexcused = 0
): string {
  const attNote =
    absentUnexcused >= 3
      ? ' សូមអាណាព្យាបាលជួយតាមដានការមករៀនឱ្យបានទៀងទាត់ជាងមុន។'
      : '';
  switch (gradeLetter) {
    case 'A':
      return `សិស្សពូកែ ឧស្សាហ៍ព្យាយាម និងមានវិន័យល្អប្រសើរ។ សូមបន្តខិតខំរក្សាលទ្ធផលដ៏ល្អនេះ!${attNote}`;
    case 'B':
      return `ការសិក្សាល្អណាស់ យកចិត្តទុកដាក់ក្នុងថ្នាក់។ ខិតខំបន្ថែមបន្តិចទៀតដើម្បីឈានដល់និទ្ទេស A!${attNote}`;
    case 'C':
      return `ការសិក្សាល្អបង្គួរ។ សូមបង្កើនការអនុវត្តលំហាត់ និងរំលឹកមេរៀនឱ្យបានទៀងទាត់។${attNote}`;
    case 'D':
      return `ការសិក្សាមធ្យម ត្រូវខិតខំប្រឹងប្រែង និងសួរនាំគ្រូបន្ថែមលើមុខវិជ្ជាដែលនៅខ្សោយ។${attNote}`;
    case 'E':
      return `ជាប់កម្រិតមធ្យម ត្រូវយកចិត្តទុកដាក់រៀនសូត្រ និងធ្វើកិច្ចការផ្ទះឱ្យបានគ្រប់គ្រាន់។${attNote}`;
    default:
      return `លទ្ធផលនៅខ្សោយ ត្រូវការជំនួយបំប៉នបន្ថែម និងកិច្ចសហការជិតស្និទ្ធពីអាណាព្យាបាល។${attNote}`;
  }
}

const AVATAR_PALETTES = [
  ['#1e3a8a', '#dbeafe'],
  ['#0f766e', '#ccfbf1'],
  ['#4338ca', '#e0e7ff'],
  ['#b45309', '#fef3c7'],
  ['#be185d', '#fce7f3'],
  ['#6d28d9', '#ede9fe'],
  ['#0369a1', '#e0f2fe'],
  ['#c2410c', '#ffedd5'],
];

const AVATAR_SVG_CACHE = new Map<string, string>();

export function sanitizeStoredPhotoUrl(photoUrl?: string | null): string {
  if (typeof photoUrl !== 'string') return '';
  const trimmed = photoUrl.trim();
  if (!trimmed || trimmed.startsWith('data:image/svg+xml')) return '';
  return trimmed;
}

/**
 * Derives the untouched full-resolution original photo URL from a stored sibling thumbnail URL.
 * Naming contract: `...-thumb-<origExt>.<thumbExt>` -> `...-orig.<origExt>`.
 * Legacy URLs without `-thumb-` return unchanged.
 */
export function resolveOriginalPhotoUrl(photoUrl?: string | null): string {
  const clean = sanitizeStoredPhotoUrl(photoUrl);
  if (!clean) return '';
  return clean.replace(/-thumb-(jpg|png|webp)\.(webp|jpg|png)(\?.*)?$/i, '-orig.$1$3');
}

export function generateAvatarSvgDataUrl(name: string, gender: 'ប្រុស' | 'ស្រី', indexSeed: number | null = 0): string {
  const paletteIdx = Math.abs(indexSeed ?? 0) % AVATAR_PALETTES.length;
  const cleanParts = name.trim().split(/\s+/);
  const lastPart = cleanParts[cleanParts.length - 1] || name || 'ស';
  const firstChar = Array.from(lastPart)[0] || 'ស';
  const cacheKey = `${firstChar}|${gender}|${paletteIdx}`;
  const cached = AVATAR_SVG_CACHE.get(cacheKey);
  if (cached) return cached;

  const palette = AVATAR_PALETTES[paletteIdx];
  const primary = palette[0];
  const bg = palette[1];
  const hairPath =
    gender === 'ស្រី'
      ? `<path d="M36 48 C36 26, 84 26, 84 48 C88 64, 86 82, 80 88 C78 72, 78 62, 76 54 C68 46, 52 46, 44 54 C42 62, 42 72, 40 88 C34 82, 32 64, 36 48 Z" fill="#1e293b"/>`
      : `<path d="M40 46 C40 28, 80 28, 80 46 C76 38, 44 38, 40 46 Z" fill="#1e293b"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">
    <rect width="120" height="120" rx="24" fill="${bg}"/>
    <circle cx="60" cy="52" r="20" fill="#fde68a"/>
    ${hairPath}
    <path d="M26 114 C28 86, 92 86, 94 114 Z" fill="${primary}"/>
    <path d="M50 88 L60 102 L70 88 Z" fill="#ffffff"/>
    <circle cx="96" cy="24" r="14" fill="${primary}"/>
    <text x="96" y="29" text-anchor="middle" font-size="13" font-family="sans-serif" font-weight="bold" fill="#ffffff">${firstChar}</text>
  </svg>`;

  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  if (AVATAR_SVG_CACHE.size >= 500) {
    AVATAR_SVG_CACHE.clear();
  }
  AVATAR_SVG_CACHE.set(cacheKey, url);
  return url;
}

export function resolveStudentAvatarUrl(
  photoUrl: string | undefined | null,
  name: string,
  gender: 'ប្រុស' | 'ស្រី',
  indexSeed: number | null = 0
): string {
  const real = sanitizeStoredPhotoUrl(photoUrl);
  return real || generateAvatarSvgDataUrl(name, gender, indexSeed ?? 0);
}
