import {
  AppDatabase,
  ClassAccessAccount,
  Classroom,
  PriorYearTranscript,
  Student,
  TeacherAccount,
  TimetableSlot,
} from '../types';
import { generateAvatarSvgDataUrl, SUBJECT_PRESETS } from './constants';

const KHMER_SURNAMES = [
  'សុខ', 'លី', 'ជា', 'មាស', 'កែវ', 'ហេង', 'វង្ស', 'ប្រាក់', 'ញ៉ែម', 'អ៊ុក',
  'គឹម', 'សេង', 'រស់', 'តាំង', 'ចាន់', 'ស៊ុន', 'ឈឹម', 'ប៉ែន', 'ឌួង', 'ឆាយ',
  'ទៀង', 'ណុប', 'គង់', 'អៀង', 'ហ៊ុន', 'យឹម', 'នួន', 'សំ', 'ពៅ', 'ទូច',
];

const FEMALE_GIVEN = [
  'ចាន់ធីតា', 'សុវណ្ណារី', 'រចនា', 'ស្រីពេជ្រ', 'សុខលីនដា', 'ម៉ូនីកា', 'ស្រីនិច្ច',
  'លក្ខិណា', 'ស្រីម៉ៅ', 'ច័ន្ទមណី', 'ស្រីល័ក្ខ', 'សុជាតា', 'ម៉ាលីស', 'ដានី', 'សុភា',
  'ស្រីនាង', 'បុប្ផា', 'កញ្ញា', 'វិច្ឆិកា', 'ស្រីរ័ត្ន', 'នីតា', 'សុខណា', 'ពិសី', 'សុខុម', 'ចិន្ដា',
];

const MALE_GIVEN = [
  'ឧត្តមវិបុល', 'ពិសិដ្ឋ', 'សុភ័ក្រ្តា', 'ចាន់រតនៈ', 'វិសាល', 'បញ្ញា', 'សុខជា',
  'ដារ៉ាវុធ', 'សុខម៉េង', 'ដាវីត', 'សម្បត្តិ', 'វឌ្ឍនា', 'ប៊ុនលាភ', 'វុទ្ធី', 'សំណាង',
  'រតនា', 'ដារ៉ា', 'សារឿន', 'សុផល', 'វណ្ណារិទ្ធ', 'ម៉េងហួរ', 'រិទ្ធី', 'វិរៈ', 'សុវណ្ណ', 'ភារម្យ',
];

const COMMUNES_SAMPOV_POUN = [
  'សំពៅពូន',
  'ព្រែកជ្រៃ',
  'ឈើខ្មៅ',
  'ជ្រោយតាកែវ',
  'ព្រែកស្ដី',
];

function generateClassStudents(
  classId: string,
  codePrefix: string,
  count: number,
  birthYearBase: number,
  includeTwoMovedOut = false
): Student[] {
  const list: Student[] = [];
  for (let i = 0; i < count; i++) {
    const isFemale = i % 2 === 0;
    const gender: 'ប្រុស' | 'ស្រី' = isFemale ? 'ស្រី' : 'ប្រុស';
    const surname = KHMER_SURNAMES[(i * 3 + classId.length) % KHMER_SURNAMES.length];
    const given = isFemale
      ? FEMALE_GIVEN[Math.floor(i / 2) % FEMALE_GIVEN.length]
      : MALE_GIVEN[Math.floor(i / 2) % MALE_GIVEN.length];
    const fullNameKh = `${surname} ${given}`;
    const numStr = String(i + 1).padStart(3, '0');
    const month = String((i % 12) + 1).padStart(2, '0');
    const day = String(((i * 5) % 27) + 1).padStart(2, '0');
    const birthYear = birthYearBase - (i % 9 === 0 ? 1 : 0);

    const role: Student['role'] =
      i === 0
        ? 'ប្រធានថ្នាក់'
        : i === 1
        ? 'អនុប្រធានទី១'
        : i === 2
        ? 'អនុប្រធានទី២'
        : i === 3
        ? 'ហិរញ្ញិកថ្នាក់'
        : i === 4 || i === 5
        ? 'ប្រធានក្រុម'
        : 'សិស្សធម្មតា';

    let status: Student['status'] = 'កំពុងសិក្សា';
    let statusDate = '';
    let statusReason = '';
    if (includeTwoMovedOut && i === count - 2) {
      status = 'ផ្ទេរចេញ';
      statusDate = '2026-11-10';
      statusReason = 'ប្ដូរទីលំនៅតាមគ្រួសារ';
    } else if (includeTwoMovedOut && i === count - 1) {
      status = 'ឈប់រៀន';
      statusDate = '2026-12-01';
      statusReason = 'ជីវភាពគ្រួសារខ្វះខាត ចេញជួយរកចំណូល';
    }

    const socialStatus: NonNullable<Student['socialStatus']> =
      i % 13 === 4
        ? 'ប័ណ្ណក្រីក្រ'
        : i % 11 === 2
        ? 'អាហារូបករណ៍'
        : i === 19
        ? 'កំព្រា'
        : 'ធម្មតា';

    const province = 'កណ្ដាល';
    const district = 'សំពៅពូន';
    const commune = COMMUNES_SAMPOV_POUN[i % COMMUNES_SAMPOV_POUN.length];
    const village = '';
    const fatherTel = `0${12 + (i % 7)} ${310 + i * 7} ${100 + i * 11}`.slice(0, 11);
    const motherTel = `0${88 + (i % 5)} ${220 + i * 5} ${200 + i * 9}`.slice(0, 11);

    list.push({
      id: `stu_${classId}_${i + 1}`,
      classId,
      studentCode: `${codePrefix}-${numStr}`,
      bemisCode: `KH-KD-${codePrefix}-${numStr}`,
      fullNameKh,
      fullNameEn: `STUDENT ${codePrefix} ${numStr}`,
      gender,
      dob: `${birthYear}-${month}-${day}`,
      pob: `ឃុំ/សង្កាត់ ${commune} ស្រុក/ក្រុង ${district} ខេត្ត/រាជធានី ${province}`,
      pobProvince: province,
      pobDistrict: district,
      pobCommune: commune,
      pobVillage: village,
      address: `ឃុំ/សង្កាត់ ${commune} ស្រុក/ក្រុង ${district} ខេត្ត/រាជធានី ${province}`,
      addrProvince: province,
      addrDistrict: district,
      addrCommune: commune,
      addrVillage: village,
      studentPhone: i % 3 === 0 ? `097 ${410 + i * 3} ${150 + i * 7}`.slice(0, 11) : '',
      nationality: 'ខ្មែរ',
      ethnicity: 'ខ្មែរ',
      photoUrl: generateAvatarSvgDataUrl(fullNameKh, gender, i),
      role,
      fatherName: `${surname} សុផល`,
      fatherJob: i % 3 === 0 ? 'កសិករ' : i % 3 === 1 ? 'អាជីវករ' : 'មន្ត្រីរាជការ',
      fatherPhone: fatherTel,
      motherName: `${KHMER_SURNAMES[(i + 7) % KHMER_SURNAMES.length]} សុភា`,
      motherJob: i % 2 === 0 ? 'កសិករ' : 'លក់ដូរ',
      motherPhone: motherTel,
      hasGuardian: false,
      guardianName: '',
      guardianGender: 'ស្រី',
      guardianJob: '',
      guardianPhone: fatherTel,
      telegram: '',
      socialStatus,
      enrollmentType: i === 12 ? 'ត្រួតថ្នាក់' : i === 17 ? 'ផ្ទេរចូល' : 'ឡើងថ្នាក់',
      previousGrade: codePrefix.startsWith('7') ? 'ថ្នាក់ទី ៦' : `ថ្នាក់មុន (${codePrefix})`,
      previousSchool: 'វិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      otherNotes: '',
      statusDate,
      statusReason,
      conductGrade: i === 9 ? 'មធ្យម' : i < 10 ? 'ល្អប្រសើរ' : 'ល្អណាស់',
      healthNotes: 'ធម្មតា',
      behaviorNotes:
        i < 3
          ? `${role} សកម្មជួយស្រង់វត្តមាន និងកត់ត្រាមេរៀនប្រចាំថ្ងៃ`
          : 'គោរពវិន័យសាលាបានល្អ',
      status,
    });
  }
  return list;
}

/**
 * Normalizes a TeacherAccount so `homeroomClassId` (1 homeroom class for admin docs)
 * and `teachingClassIds` (3-4+ teaching classes) stay consistent with `assignedClassIds`.
 */
export function normalizeTeacherAccount(
  t: TeacherAccount,
  validClassIds?: Set<string>
): TeacherAccount {
  const filterValid = (id: string) => !validClassIds || validClassIds.has(id);
  const rawAssigned = Array.isArray(t.assignedClassIds) ? t.assignedClassIds.filter(filterValid) : [];
  const hasExplicitHomeroom = typeof t.homeroomClassId === 'string';
  const candidateHomeroom = hasExplicitHomeroom ? t.homeroomClassId!.trim() : rawAssigned[0] || '';
  const homeroomClassId = candidateHomeroom && filterValid(candidateHomeroom) ? candidateHomeroom : '';

  const baseTeaching = Array.isArray(t.teachingClassIds)
    ? t.teachingClassIds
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

  return {
    ...t,
    homeroomClassId,
    teachingClassIds: finalTeaching,
    teachingSubjects: t.teachingSubjects || '',
    assignedClassIds,
  };
}

/**
 * Safely upgrades any older stored database to the Hun Sen Sampov Poun v3 multi-role schema.
 */
export function normalizeDatabase(raw: Partial<AppDatabase> | null | undefined): AppDatabase {
  if (!raw || !Array.isArray(raw.classes) || raw.classes.length === 0) {
    return createInitialSeedDatabase();
  }

  const classes: Classroom[] = raw.classes.map((c, idx) => {
    const g = c.gradeLevel || c.name || '';
    const defaultDed = g.includes('៩') || g.includes('9') || g.includes('១២') || g.includes('12') ? 25 : 0;
    return {
      ...c,
      track: c.track || (g.includes('១២') || g.includes('១១') ? 'science' : 'lower_sec'),
      englishDeduction: typeof c.englishDeduction === 'number' ? c.englishDeduction : defaultDed,
      classCode: c.classCode || `HSSP-${idx + 1}`,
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
  const rawTeachers: TeacherAccount[] =
    Array.isArray(raw.teachers) && raw.teachers.length > 0
      ? raw.teachers
      : classes.map((c, idx) => ({
          id: c.homeroomTeacherId || `tch_${c.id}`,
          fullName: c.homeroomTeacher || raw.settings?.teacherName || `គ្រូបន្ទុក ${c.name}`,
          phone: raw.settings?.teacherPhone || '012 889 456',
          accessCode: c.classCode,
          pin: String(111100 + idx + 1).slice(0, 6),
          homeroomClassId: c.id,
          teachingClassIds: [],
          assignedClassIds: [c.id],
          active: true,
          createdAt: new Date().toISOString(),
        }));
  const teachers: TeacherAccount[] = rawTeachers.map((t) =>
    normalizeTeacherAccount(t, validClassIdSet)
  );

  const accessAccounts: ClassAccessAccount[] = (raw.accessAccounts || [])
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

  const students: Student[] = (raw.students || []).map((s) => ({
    ...s,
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
    guardianGender: s.guardianGender || 'ស្រី',
    guardianJob: s.guardianJob || '',
    previousGrade: s.previousGrade || '',
    otherNotes: s.otherNotes || '',
    nationality: s.nationality || 'ខ្មែរ',
    ethnicity: s.ethnicity || 'ខ្មែរ',
    socialStatus: s.socialStatus || 'ធម្មតា',
    enrollmentType: s.enrollmentType || 'ឡើងថ្នាក់',
    previousSchool: s.previousSchool || 'វិទ្យាល័យហ៊ុនសែនសំពៅពូន',
    statusDate: s.statusDate || '',
    statusReason: s.statusReason || '',
    conductGrade: s.conductGrade || 'ល្អណាស់',
  }));

  const attendanceRecords = (raw.attendanceRecords || []).map((r) => ({
    ...r,
    periodSlot: r.periodSlot || 'session',
    recordedByRole: (r.recordedByRole === 'admin' || r.recordedByRole === 'teacher' || r.recordedByRole === 'class_leader'
      ? r.recordedByRole
      : 'teacher') as 'admin' | 'teacher' | 'class_leader',
    recordedByName: r.recordedByName || raw.settings?.teacherName || 'គ្រូបន្ទុកថ្នាក់',
    approvalStatus: r.approvalStatus || 'approved',
  }));

  const activeClassId =
    raw.activeClassId && classes.some((c) => c.id === raw.activeClassId)
      ? raw.activeClassId
      : classes[0].id;

  return {
    settings: {
      schoolName: raw.settings?.schoolName || 'វិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      departmentName: raw.settings?.departmentName || 'មន្ទីរអប់រំ យុវជន និងកីឡា ខេត្តកណ្ដាល',
      teacherName: raw.settings?.teacherName || 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      teacherPhone: raw.settings?.teacherPhone || '012 889 456',
      principalName: raw.settings?.principalName || 'លោកនាយកវិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      academicYear: raw.settings?.academicYear || '២០២៦-២០២៧',
      provinceOrCity: raw.settings?.provinceOrCity || 'ក្រុងសំពៅពូន ខេត្តកណ្ដាល',
    },
    activeClassId,
    teachers,
    classes,
    students,
    teachingLogs: raw.teachingLogs || [],
    attendanceRecords,
    assignments: raw.assignments || [],
    submissions: raw.submissions || [],
    scoreSheets: raw.scoreSheets || [],
    accessAccounts,
    behaviorLogs: Array.isArray(raw.behaviorLogs) ? raw.behaviorLogs : [],
    classDailyLogs: Array.isArray(raw.classDailyLogs) ? raw.classDailyLogs : [],
    priorTranscripts: Array.isArray(raw.priorTranscripts) ? raw.priorTranscripts : [],
    homeroomReports: Array.isArray(raw.homeroomReports) ? raw.homeroomReports : [],
  };
}

/**
 * Default Seed Database specifically tailored for:
 * វិទ្យាល័យហ៊ុនសែនសំពៅពូន — Grades 7 to 12, 45–60 students/class, 3 Class Leaders per class
 */
export function createInitialSeedDatabase(): AppDatabase {
  const g7Preset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g7')!;
  const g8Preset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g8')!;
  const g9Preset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g9')!;
  const g10Preset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g10')!;
  const g11SocPreset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g11_soc')!;
  const g12SciPreset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g12_sci')!;

  // Representative classes across Grades 7 to 12 (with realistic 48-52 students in main classes!)
  const cls12A = 'cls_12a';
  const cls11B = 'cls_11b';
  const cls10A = 'cls_10a';
  const cls9A = 'cls_9a';
  const cls8A = 'cls_8a';
  const cls7A = 'cls_7a';

  const students12A = generateClassStudents(cls12A, '12A', 52, 2009, true); // 50 active + 2 moved/dropout
  const students11B = generateClassStudents(cls11B, '11B', 48, 2010, false);
  const students10A = generateClassStudents(cls10A, '10A', 50, 2011, false);
  const students9A = generateClassStudents(cls9A, '9A', 46, 2012, false);
  const students8A = generateClassStudents(cls8A, '8A', 48, 2013, false);
  const students7A = generateClassStudents(cls7A, '7A', 50, 2014, false);

  const allStudents = [
    ...students12A,
    ...students11B,
    ...students10A,
    ...students9A,
    ...students8A,
    ...students7A,
  ];

  // Homeroom Teacher Accounts across Grades 7–12 (1 Homeroom + 3-4 Teaching classes, Admin can Act-As any in 1 tap!)
  const teachers: TeacherAccount[] = [
    {
      id: 'tch_12a',
      fullName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      phone: '012 889 456',
      accessCode: 'HSSP-12A',
      pin: '111111',
      homeroomClassId: cls12A,
      teachingClassIds: [cls11B, cls10A, cls9A],
      teachingSubjects: 'រូបវិទ្យា & គីមីវិទ្យា',
      assignedClassIds: [cls12A, cls11B, cls10A, cls9A],
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
    {
      id: 'tch_11b',
      fullName: 'អ្នកគ្រូ លី ម៉ាលី',
      phone: '017 456 789',
      accessCode: 'HSSP-11B',
      pin: '222222',
      homeroomClassId: cls11B,
      teachingClassIds: [cls12A, cls10A, cls8A],
      teachingSubjects: 'ភាសាខ្មែរ',
      assignedClassIds: [cls11B, cls12A, cls10A, cls8A],
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
    {
      id: 'tch_10a',
      fullName: 'លោកគ្រូ ហេង វុទ្ធី',
      phone: '098 334 556',
      accessCode: 'HSSP-10A',
      pin: '333333',
      homeroomClassId: cls10A,
      teachingClassIds: [cls12A, cls9A, cls7A],
      teachingSubjects: 'គណិតវិទ្យា',
      assignedClassIds: [cls10A, cls12A, cls9A, cls7A],
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
    {
      id: 'tch_9a',
      fullName: 'អ្នកគ្រូ ចាន់ សុភា',
      phone: '011 223 445',
      accessCode: 'HSSP-9A',
      pin: '444444',
      homeroomClassId: cls9A,
      teachingClassIds: [cls8A, cls7A],
      teachingSubjects: 'ជីវវិទ្យា',
      assignedClassIds: [cls9A, cls8A, cls7A],
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
    {
      id: 'tch_8a',
      fullName: 'លោកគ្រូ មាស សំណាង',
      phone: '016 778 889',
      accessCode: 'HSSP-8A',
      pin: '555555',
      homeroomClassId: cls8A,
      teachingClassIds: [cls12A, cls9A, cls7A],
      teachingSubjects: 'ភាសាអង់គ្លេស',
      assignedClassIds: [cls8A, cls12A, cls9A, cls7A],
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
    {
      id: 'tch_7a',
      fullName: 'អ្នកគ្រូ កែវ ស្រីមុំ',
      phone: '092 667 778',
      accessCode: 'HSSP-7A',
      pin: '666666',
      homeroomClassId: cls7A,
      teachingClassIds: [cls8A, cls9A],
      teachingSubjects: 'ភូមិវិទ្យា & ប្រវត្តិវិទ្យា',
      assignedClassIds: [cls7A, cls8A, cls9A],
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
  ];

  // 3 Class Leaders per class (ប្រធានថ្នាក់, អនុប្រធានទី១, អនុប្រធានទី២) for 12A & 7A as ready-to-test accounts
  const buildThreeLeaders = (
    classId: string,
    classCode: string,
    stuList: Student[],
    pinBase: number
  ): ClassAccessAccount[] => [
    {
      id: `ldr_${classId}_1`,
      classId,
      role: 'class_leader',
      leaderPosition: 'ប្រធានថ្នាក់',
      displayName: `${stuList[0].fullNameKh} (ប្រធានថ្នាក់)`,
      studentId: stuList[0].id,
      phone: stuList[0].guardianPhone,
      accessCode: classCode,
      pin: String(pinBase),
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
    {
      id: `ldr_${classId}_2`,
      classId,
      role: 'class_leader',
      leaderPosition: 'អនុប្រធានទី១',
      displayName: `${stuList[1].fullNameKh} (អនុប្រធានទី១)`,
      studentId: stuList[1].id,
      phone: stuList[1].guardianPhone,
      accessCode: classCode,
      pin: String(pinBase + 1),
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
    {
      id: `ldr_${classId}_3`,
      classId,
      role: 'class_leader',
      leaderPosition: 'អនុប្រធានទី២',
      displayName: `${stuList[2].fullNameKh} (អនុប្រធានទី២)`,
      studentId: stuList[2].id,
      phone: stuList[2].guardianPhone,
      accessCode: classCode,
      pin: String(pinBase + 2),
      active: true,
      createdAt: '2026-10-01T07:00:00Z',
    },
  ];

  const accessAccounts: ClassAccessAccount[] = [
    ...buildThreeLeaders(cls12A, 'HSSP-12A', students12A, 123451),
    ...buildThreeLeaders(cls11B, 'HSSP-11B', students11B, 223451),
    ...buildThreeLeaders(cls7A, 'HSSP-7A', students7A, 723451),
  ];

  // Seating chart for 12A (5 cols x 10 rows for 50 active students)
  const seatingMap12A: Record<string, string> = {};
  students12A
    .filter((s) => s.status === 'កំពុងសិក្សា')
    .forEach((stu, idx) => {
      seatingMap12A[`${Math.floor(idx / 5)}-${idx % 5}`] = stu.id;
    });

  const timetable12A: TimetableSlot[] = [
    { id: 'tt_1', dayOfWeek: 1, periodIndex: 1, timeLabel: '07:00 - 08:00', session: 'ព្រឹក', subjectId: 'sub_math', teacherName: 'គ្រូ ហេង វុទ្ធី' },
    { id: 'tt_2', dayOfWeek: 1, periodIndex: 2, timeLabel: '08:00 - 09:00', session: 'ព្រឹក', subjectId: 'sub_math', teacherName: 'គ្រូ ហេង វុទ្ធី' },
    { id: 'tt_3', dayOfWeek: 1, periodIndex: 3, timeLabel: '09:15 - 10:15', session: 'ព្រឹក', subjectId: 'sub_kh', teacherName: 'អ្នកគ្រូ លី ម៉ាលី' },
    { id: 'tt_4', dayOfWeek: 1, periodIndex: 4, timeLabel: '10:15 - 11:15', session: 'ព្រឹក', subjectId: 'sub_phy', teacherName: 'គ្រូ សុវណ្ណ ពិសិដ្ឋ' },
    { id: 'tt_5', dayOfWeek: 2, periodIndex: 1, timeLabel: '07:00 - 08:00', session: 'ព្រឹក', subjectId: 'sub_chem', teacherName: 'គ្រូ សុវណ្ណ ពិសិដ្ឋ' },
    { id: 'tt_6', dayOfWeek: 2, periodIndex: 2, timeLabel: '08:00 - 09:00', session: 'ព្រឹក', subjectId: 'sub_bio', teacherName: 'អ្នកគ្រូ ចាន់ សុភា' },
    { id: 'tt_7', dayOfWeek: 2, periodIndex: 3, timeLabel: '09:15 - 10:15', session: 'ព្រឹក', subjectId: 'sub_eng', teacherName: 'គ្រូ មាស សំណាង' },
  ];

  // Sample imported monthly scores for 12A (50 active students)
  // Notice: Oct & Nov include IT (50) -> មេគុណ = 13.5 (675/50); Dec omits IT -> auto មេគុណ = 12.5 (625/50)!
  const active12A = students12A.filter((s) => s.status === 'កំពុងសិក្សា');
  const buildScores12A = (shift: number, includeIT = true) => {
    const scoreObj: Record<string, Record<string, number | null>> = {};
    active12A.forEach((stu, idx) => {
      const base =
        idx < 5
          ? 0.94 - idx * 0.01
          : idx < 18
          ? 0.84 - (idx - 5) * 0.006
          : idx < 38
          ? 0.72 - (idx - 18) * 0.007
          : idx < 46
          ? 0.56 - (idx - 38) * 0.008
          : 0.43 - (idx - 46) * 0.015;
      const row: Record<string, number | null> = {};
      g12SciPreset.subjects
        .filter((sub) => sub.maxScore > 0 && (includeIT || sub.id !== 'sub_ict'))
        .forEach((sub, sIdx) => {
          const wave = (((idx * 7 + sIdx * 13) % 9) - 4) * 0.012;
          const ratio = Math.min(0.99, Math.max(0.28, base + shift + wave));
          row[sub.id] = Math.round(sub.maxScore * ratio * 2) / 2;
        });
      scoreObj[stu.id] = row;
    });
    return scoreObj;
  };

  // Sample Grade 9A scores demonstrating សរសេរតាមអាន (40) + តែងសេចក្ដី (60) = ភាសាខ្មែរ (100) + ENG - 25 (មេគុណ 8.4)
  const buildScores9A = () => {
    const scoreObj: Record<string, Record<string, number | null>> = {};
    students9A.forEach((stu, idx) => {
      const base = Math.max(0.4, 0.92 - idx * 0.011);
      const row: Record<string, number | null> = {};
      g9Preset.subjects
        .filter((sub) => sub.maxScore > 0)
        .forEach((sub, sIdx) => {
          const wave = (((idx * 5 + sIdx * 7) % 7) - 3) * 0.012;
          const ratio = Math.min(0.98, Math.max(0.3, base + wave));
          row[sub.id] = Math.round(sub.maxScore * ratio * 2) / 2;
        });
      // Ensure ភាសាខ្មែរ = សរសេរតាមអាន + តែងសេចក្ដី cleanly
      row['sub_kh'] = (row['sub_dictation'] || 0) + (row['sub_essay'] || 0);
      scoreObj[stu.id] = row;
    });
    return scoreObj;
  };

  const examMeta12A: Record<string, { seatNumber: string; examRoom: string }> = {};
  active12A.forEach((stu, idx) => {
    examMeta12A[stu.id] = {
      seatNumber: String(idx + 1).padStart(2, '0'),
      examRoom: idx < 25 ? 'បន្ទប់ ២០១' : 'បន្ទប់ ២០២',
    };
  });

  // Sample prior transcripts (Grade 10 & 11) for top 5 students of 12A -> សៀវភៅសិក្ខាគារិក
  const priorTranscripts: PriorYearTranscript[] = active12A.slice(0, 5).flatMap((stu, idx) => [
    {
      id: `pt_${stu.id}_g10`,
      studentId: stu.id,
      academicYear: '២០២៤-២០២៥',
      gradeLevel: 'ថ្នាក់ទី ១០',
      schoolName: 'វិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      trackLabel: 'ថ្នាក់ទី ១០ ទូទៅ',
      sem1Average: Number((44.5 - idx * 1.1).toFixed(2)),
      sem2Average: Number((45.2 - idx * 1.0).toFixed(2)),
      annualAverage: Number((44.85 - idx * 1.05).toFixed(2)),
      rank: idx + 1,
      gradeLetter: idx < 2 ? 'A' : 'B',
      absentPermission: idx % 2,
      absentUnexcused: 0,
      conduct: 'ល្អប្រសើរ',
      outcome: 'ឡើងថ្នាក់',
      teacherNote: 'សិស្សឧស្សាហ៍ព្យាយាម និងគោរពវិន័យល្អ',
    },
    {
      id: `pt_${stu.id}_g11`,
      studentId: stu.id,
      academicYear: '២០២៥-២០២៦',
      gradeLevel: 'ថ្នាក់ទី ១១',
      schoolName: 'វិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      trackLabel: 'ថ្នាក់វិទ្យាសាស្ត្រ',
      sem1Average: Number((45.6 - idx * 1.1).toFixed(2)),
      sem2Average: Number((46.1 - idx * 1.0).toFixed(2)),
      annualAverage: Number((45.85 - idx * 1.05).toFixed(2)),
      rank: idx + 1,
      gradeLetter: idx < 3 ? 'A' : 'B',
      absentPermission: 1,
      absentUnexcused: 0,
      conduct: 'ល្អប្រសើរ',
      outcome: 'ឡើងថ្នាក់',
      teacherNote: 'លទ្ធផលល្អប្រសើរលើមុខវិជ្ជាវិទ្យាសាស្ត្រ',
    },
  ]);

  return {
    settings: {
      schoolName: 'វិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      departmentName: 'មន្ទីរអប់រំ យុវជន និងកីឡា ខេត្តកណ្ដាល',
      teacherName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      teacherPhone: '012 889 456',
      principalName: 'លោកនាយកវិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      academicYear: '២០២៦-២០២៧',
      provinceOrCity: 'ក្រុងសំពៅពូន ខេត្តកណ្ដាល',
    },
    activeClassId: cls12A,
    teachers,
    classes: [
      {
        id: cls12A,
        name: 'ថ្នាក់ទី ១២A',
        gradeLevel: 'ថ្នាក់ទី ១២',
        track: 'science',
        englishDeduction: 25,
        classCode: 'HSSP-12A',
        academicYear: '២០២៦-២០២៧',
        roomNumber: 'អគារ A • បន្ទប់ ២០១',
        homeroomTeacher: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
        homeroomTeacherId: 'tch_12a',
        gradingScale: 'scale_50',
        attendanceMode: 'both',
        subjects: g12SciPreset.subjects.map((s) => ({ ...s })),
        lockedPeriodIds: [],
        timetable: timetable12A,
        seatingCols: 5,
        seatingRows: 10,
        seatingMap: seatingMap12A,
        scheduleSummary: 'ចន្ទ - សៅរ៍ (វេនព្រឹក)',
        notes: 'ថ្នាក់វិទ្យាសាស្ត្រ (៥០ នាក់)',
      },
      {
        id: cls11B,
        name: 'ថ្នាក់ទី ១១B',
        gradeLevel: 'ថ្នាក់ទី ១១',
        track: 'social',
        englishDeduction: 0,
        classCode: 'HSSP-11B',
        academicYear: '២០២៦-២០២៧',
        roomNumber: 'អគារ A • បន្ទប់ ១០៥',
        homeroomTeacher: 'អ្នកគ្រូ លី ម៉ាលី',
        homeroomTeacherId: 'tch_11b',
        gradingScale: 'scale_50',
        attendanceMode: 'both',
        subjects: g11SocPreset.subjects.map((s) => ({ ...s })),
        lockedPeriodIds: [],
        timetable: [],
        seatingCols: 5,
        seatingRows: 10,
        seatingMap: {},
        scheduleSummary: 'ចន្ទ - សៅរ៍ (វេនរសៀល)',
      },
      {
        id: cls10A,
        name: 'ថ្នាក់ទី ១០A',
        gradeLevel: 'ថ្នាក់ទី ១០',
        track: 'general_10',
        englishDeduction: 0,
        classCode: 'HSSP-10A',
        academicYear: '២០២៦-២០២៧',
        roomNumber: 'អគារ B • បន្ទប់ ១០១',
        homeroomTeacher: 'លោកគ្រូ ហេង វុទ្ធី',
        homeroomTeacherId: 'tch_10a',
        gradingScale: 'scale_50',
        attendanceMode: 'both',
        subjects: g10Preset.subjects.map((s) => ({ ...s })),
        lockedPeriodIds: [],
        timetable: [],
        seatingCols: 5,
        seatingRows: 10,
        seatingMap: {},
        scheduleSummary: 'ចន្ទ - សៅរ៍ (វេនព្រឹក)',
      },
      {
        id: cls9A,
        name: 'ថ្នាក់ទី ៩A',
        gradeLevel: 'ថ្នាក់ទី ៩',
        track: 'lower_sec',
        englishDeduction: 25,
        classCode: 'HSSP-9A',
        academicYear: '២០២៦-២០២៧',
        roomNumber: 'អគារ C • បន្ទប់ ១០៣',
        homeroomTeacher: 'អ្នកគ្រូ ចាន់ សុភា',
        homeroomTeacherId: 'tch_9a',
        gradingScale: 'scale_50',
        attendanceMode: 'both',
        subjects: g9Preset.subjects.map((s) => ({ ...s })),
        lockedPeriodIds: [],
        timetable: [],
        seatingCols: 5,
        seatingRows: 10,
        seatingMap: {},
        scheduleSummary: 'ចន្ទ - សៅរ៍ (វេនព្រឹក)',
      },
      {
        id: cls8A,
        name: 'ថ្នាក់ទី ៨A',
        gradeLevel: 'ថ្នាក់ទី ៨',
        track: 'lower_sec',
        englishDeduction: 0,
        classCode: 'HSSP-8A',
        academicYear: '២០២៦-២០២៧',
        roomNumber: 'អគារ C • បន្ទប់ ១០២',
        homeroomTeacher: 'លោកគ្រូ មាស សំណាង',
        homeroomTeacherId: 'tch_8a',
        gradingScale: 'scale_50',
        attendanceMode: 'both',
        subjects: g8Preset.subjects.map((s) => ({ ...s })),
        lockedPeriodIds: [],
        timetable: [],
        seatingCols: 5,
        seatingRows: 10,
        seatingMap: {},
        scheduleSummary: 'ចន្ទ - សៅរ៍ (វេនរសៀល)',
      },
      {
        id: cls7A,
        name: 'ថ្នាក់ទី ៧A',
        gradeLevel: 'ថ្នាក់ទី ៧',
        track: 'lower_sec',
        englishDeduction: 0,
        classCode: 'HSSP-7A',
        academicYear: '២០២៦-២០២៧',
        roomNumber: 'អគារ C • បន្ទប់ ១០១',
        homeroomTeacher: 'អ្នកគ្រូ កែវ ស្រីមុំ',
        homeroomTeacherId: 'tch_7a',
        gradingScale: 'scale_50',
        attendanceMode: 'both',
        subjects: g7Preset.subjects.map((s) => ({ ...s })),
        lockedPeriodIds: [],
        timetable: [],
        seatingCols: 5,
        seatingRows: 10,
        seatingMap: {},
        scheduleSummary: 'ចន្ទ - សៅរ៍ (វេនព្រឹក)',
      },
    ],
    students: allStudents,
    teachingLogs: [
      {
        id: 'log_12a_1',
        classId: cls12A,
        subjectId: 'sub_math',
        date: '2026-12-11',
        timeSlot: '07:00 - 09:00',
        chapter: 'ជំពូកទី ៣៖ អាំងតេក្រាល',
        lessonTitle: 'អាំងតេក្រាលមិនកំណត់នៃអនុគមន៍ត្រីកោណមាត្រ',
        activities: 'លោកគ្រូពន្យល់រូបមន្ត និងហៅសិស្សឡើងធ្វើលំហាត់លើក្ដារខៀន',
        homeworkGiven: 'លំហាត់ទំព័រ ៩៤ លេខ ១ ដល់ ៥ (ប្រគល់ថ្ងៃពុធ)',
        nextLessonPlan: 'អាំងតេក្រាលកំណត់',
        issuesNotes: 'សិស្សមករៀនស្ទើរគ្រប់គ្នា យកចិត្តទុកដាក់ល្អ',
        progressPct: 68,
        teacherName: 'គ្រូ ហេង វុទ្ធី',
        recordedByRole: 'class_leader',
        recordedByName: `${students12A[0].fullNameKh} (ប្រធានថ្នាក់)`,
      },
      {
        id: 'log_12a_2',
        classId: cls12A,
        subjectId: 'sub_kh',
        date: '2026-12-11',
        timeSlot: '09:15 - 10:15',
        chapter: 'មេរៀនទី ៤៖ អក្សរសិល្ប៍ទំនើប',
        lessonTitle: 'ការវិភាគតួអង្គក្នុងរឿងផ្កាស្រពោន',
        activities: 'ពិភាក្សាក្រុម និងសង្ខេបគំនិតសំខាន់ៗនៃរឿង',
        homeworkGiven: 'សរសេរតែងសេចក្ដីអត្ថាធិប្បាយប្រៀបធៀប',
        nextLessonPlan: 'កំណែតែងសេចក្ដី',
        issuesNotes: '',
        progressPct: 64,
        teacherName: 'អ្នកគ្រូ លី ម៉ាលី',
        recordedByRole: 'class_leader',
        recordedByName: `${students12A[1].fullNameKh} (អនុប្រធានទី១)`,
      },
    ],
    attendanceRecords: [
      {
        id: 'att_12a_2026-12-11_m1',
        classId: cls12A,
        date: '2026-12-11',
        session: 'ព្រឹក',
        periodSlot: 'ម៉ោងទី ១',
        subjectId: 'sub_math',
        recordedByRole: 'class_leader',
        recordedByName: `${students12A[0].fullNameKh} (ប្រធានថ្នាក់)`,
        recordedAt: '2026-12-11T07:12:00Z',
        approvalStatus: 'submitted',
        classNote: 'ក្រុមវេនទី ១ បោសសម្អាតថ្នាក់ស្អាតរួចរាល់មុនម៉ោងគោរពទង់ជាតិ។',
        entries: {
          [students12A[9].id]: { status: 'absent', note: 'អត់ច្បាប់ (លើកទី ៣)' },
          [students12A[14].id]: { status: 'permission', note: 'អាណាព្យាបាលសុំច្បាប់ឈឺ' },
          [students12A[22].id]: { status: 'late', note: 'មកយឺត ១០ នាទី' },
        },
      },
      {
        id: 'att_12a_2026-12-10_session',
        classId: cls12A,
        date: '2026-12-10',
        session: 'ព្រឹក',
        periodSlot: 'session',
        recordedByRole: 'class_leader',
        recordedByName: `${students12A[1].fullNameKh} (អនុប្រធានទី១)`,
        recordedAt: '2026-12-10T07:15:00Z',
        approvalStatus: 'approved',
        approvedBy: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
        approvedAt: '2026-12-10T07:30:00Z',
        entries: {
          [students12A[9].id]: { status: 'absent', note: 'អត់ច្បាប់' },
          [students12A[31].id]: { status: 'permission', note: 'ជាប់ធុរៈគ្រួសារ' },
        },
      },
      {
        id: 'att_12a_2026-12-08_session',
        classId: cls12A,
        date: '2026-12-08',
        session: 'ព្រឹក',
        periodSlot: 'session',
        recordedByRole: 'class_leader',
        recordedByName: `${students12A[2].fullNameKh} (អនុប្រធានទី២)`,
        recordedAt: '2026-12-08T07:10:00Z',
        approvalStatus: 'approved',
        approvedBy: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
        approvedAt: '2026-12-08T08:00:00Z',
        entries: {
          [students12A[9].id]: { status: 'absent', note: 'អត់ច្បាប់' },
        },
      },
    ],
    assignments: [],
    submissions: [],
    scoreSheets: [
      {
        id: `${cls12A}_m_oct`,
        classId: cls12A,
        periodId: 'm_oct',
        scores: buildScores12A(-0.015, true),
        comments: {},
        examMeta: examMeta12A,
        importedFileName: 'ពិន្ទុ_១២A_ខែតុលា_(មានIT).xlsx',
        importedAt: '2026-10-30T09:00:00Z',
        importedByName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      },
      {
        id: `${cls12A}_m_nov`,
        classId: cls12A,
        periodId: 'm_nov',
        scores: buildScores12A(0.0, true),
        comments: {},
        examMeta: examMeta12A,
        importedFileName: 'ពិន្ទុ_១២A_ខែវិច្ឆិកា_(មានIT).xlsx',
        importedAt: '2026-11-29T15:00:00Z',
        importedByName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      },
      {
        id: `${cls12A}_m_dec`,
        classId: cls12A,
        periodId: 'm_dec',
        scores: buildScores12A(0.005, false), // Demonstrates IT absent in Dec -> auto មេគុណ drops 13.5 -> 12.5!
        comments: {},
        examMeta: examMeta12A,
        importedFileName: 'ពិន្ទុ_១២A_ខែធ្នូ_(អត់IT).xlsx',
        importedAt: '2026-12-28T15:00:00Z',
        importedByName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      },
      {
        id: `${cls12A}_sem1_exam`,
        classId: cls12A,
        periodId: 'sem1_exam',
        scores: buildScores12A(0.01, true),
        comments: {},
        examMeta: examMeta12A,
        importedFileName: 'ពិន្ទុប្រឡងឆមាសទី១_១២A.xlsx',
        importedAt: '2026-02-20T10:00:00Z',
        importedByName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      },
      {
        id: `${cls12A}_m_mar`,
        classId: cls12A,
        periodId: 'm_mar',
        scores: buildScores12A(0.015, true),
        comments: {},
        examMeta: examMeta12A,
        importedFileName: 'ពិន្ទុ_១២A_ខែមីនា.xlsx',
        importedAt: '2026-03-30T10:00:00Z',
        importedByName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      },
      {
        id: `${cls12A}_sem2_exam`,
        classId: cls12A,
        periodId: 'sem2_exam',
        scores: buildScores12A(0.02, true),
        comments: {},
        examMeta: examMeta12A,
        importedFileName: 'ពិន្ទុប្រឡងឆមាសទី២_១២A.xlsx',
        importedAt: '2026-07-25T10:00:00Z',
        importedByName: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      },
      {
        id: `${cls9A}_m_nov`,
        classId: cls9A,
        periodId: 'm_nov',
        scores: buildScores9A(),
        comments: {},
        importedFileName: 'ពិន្ទុ_៩A_ខែវិច្ឆិកា.xlsx',
        importedAt: '2026-11-29T10:00:00Z',
        importedByName: 'អ្នកគ្រូ ចាន់ សុភា',
      },
    ],
    accessAccounts,
    behaviorLogs: [
      {
        id: 'beh_1',
        classId: cls12A,
        studentId: students12A[0].id,
        date: '2026-11-22',
        type: 'praise',
        title: 'ប្រធានថ្នាក់សកម្មគំរូប្រចាំខែ',
        description: 'ស្រង់វត្តមាន និងកត់ត្រាមេរៀនប្រចាំថ្ងៃទៀងទាត់។',
        recordedBy: 'លោកគ្រូ សុវណ្ណ ពិសិដ្ឋ',
      },
    ],
    classDailyLogs: [
      {
        id: 'cdl_1',
        classId: cls12A,
        date: '2026-12-11',
        session: 'ព្រឹក',
        cleanliness: 'ល្អ',
        dutyGroup: 'ក្រុមទី ១',
        teacherPresenceNote: 'គ្រូមកបង្រៀនគ្រប់ម៉ោងទាំង ៤',
        disciplineNote: 'សិស្ស ៥០ នាក់រក្សាវិន័យបានល្អ',
        recordedByRole: 'class_leader',
        recordedByName: `${students12A[0].fullNameKh} (ប្រធានថ្នាក់)`,
        createdAt: '2026-12-11T11:15:00Z',
      },
    ],
    priorTranscripts,
    homeroomReports: [
      {
        id: `hr_${cls12A}_annual`,
        classId: cls12A,
        periodLabel: 'ដំណាច់ឆ្នាំសិក្សា ២០២៦-២០២៧',
        generalSituation:
          'ថ្នាក់ទី ១២A វិទ្យាល័យហ៊ុនសែនសំពៅពូន មានសិស្សសរុប ៥០ នាក់កំពុងសិក្សា។ សិស្សានុសិស្សខិតខំប្រឹងប្រែងត្រៀមប្រឡងបាក់ឌុបបានយ៉ាងសកម្ម។',
        disciplineSummary:
          'គណៈកម្មការថ្នាក់ (ប្រធាន និងអនុប្រធានទាំង ៣ រូប) សហការស្រង់វត្តមាន និងកត់ត្រាមេរៀនប្រចាំថ្ងៃបានល្អ។',
        parentMeetingsCount: 3,
        parentMeetingsNote:
          'បានរៀបចំប្រជុំអាណាព្យាបាលដើមឆ្នាំ ឆមាសទី១ និងផ្ញើសៀវភៅតាមដានតាម Telegram ជារៀងរាល់ខែ។',
        supportForWeakStudents:
          'បានរៀបចំក្រុមសិក្សាមិត្តជួយមិត្តជារៀងរាល់ថ្ងៃសៅរ៍សម្រាប់សិស្សខ្សោយគណិតវិទ្យា និងរូបវិទ្យា។',
        challenges:
          'សិស្សក្នុងថ្នាក់មានចំនួនច្រើន (៥០ នាក់) និងសិស្សខ្លះមានជីវភាពគ្រួសារខ្វះខាត។',
        recommendations:
          'ស្នើសុំគណៈគ្រប់គ្រងសាលា និងអាណាព្យាបាលបន្តសហការជំរុញការសិក្សារបស់សិស្ស។',
        updatedAt: '2026-12-11T10:00:00Z',
      },
    ],
  };
}
