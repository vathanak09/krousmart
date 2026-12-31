export type GradingScaleType = 'scale_50' | 'scale_10' | 'scale_100';

/**
 * 5 User Types for Krou.Smart:
 * - admin: Full school-wide access + 1-tap "Act as Teacher" without needing login
 * - teacher: Homeroom Teacher manages their own class(es), appoints up to 3 class leaders, generates student login cards, imports monthly Excel scores, generates reports
 * - class_leader: Appointed Class President / Vice President 1 / Vice President 2 (max 3 per class) — takes attendance & records lesson logs
 * - student: Logs in with class + student code/name + card PIN — edits own profile, views own scores & class timetable
 * - guest: Selects a class with no PIN — read-only class overview, timetable, and basic student name list
 */
export type UserRole = 'admin' | 'teacher' | 'class_leader' | 'student' | 'guest';

export type LeaderPosition = 'ប្រធានថ្នាក់' | 'អនុប្រធានទី១' | 'អនុប្រធានទី២';

export type HighSchoolTrack = 'lower_sec' | 'general_10' | 'science' | 'social' | 'custom';

export type AttendanceMode = 'session' | 'hourly' | 'both';

export type FontTargetRole = 'h1' | 'h2' | 'normal';

export interface FontRoleStyle {
  fontFamily: string;
  fontSizePx: number;
}

export interface DeviceTypographyConfig {
  h1: FontRoleStyle;
  h2: FontRoleStyle;
  normal: FontRoleStyle;
}

export interface AppTypographySettings {
  pc: DeviceTypographyConfig;
  mobile: DeviceTypographyConfig;
}

export interface NavMenuConfig {
  /** Global ordered list of ActiveTab IDs managed by Admin. */
  order: ActiveTab[];
  /** ActiveTab IDs hidden from primary nav bars (Admin can still reach/unhide them in the App Grid). */
  hidden: ActiveTab[];
}

export interface EditLocksConfig {
  /** Admin lock preventing all teachers from editing data (and toggling leader locks). */
  teachersLocked: boolean;
  /** Admin global lock preventing all students from editing their own profiles. */
  studentsLocked: boolean;
  /** Per-class lock preventing class leaders/vice-leaders from editing (managed by Admin or Homeroom Teacher). */
  classLeadersLockedByClass: Record<string, boolean>;
  /** Admin-only toggle: when false (default), attendance is recorded as Full Day (១ ថ្ងៃ) only. */
  hourlyAttendanceEnabled?: boolean;
  /** Admin-only setting: JS weekday numbers (0=Sun..6=Sat) that study 2 sessions (morning & afternoon). Defaults to [2, 5] (Tue & Fri). */
  doubleSessionWeekdays?: number[];
}

export interface SchoolSettings {
  schoolName: string;
  departmentName: string;
  departmentLine2?: string;
  teacherName: string;
  teacherPhone: string;
  principalName: string;
  academicYear: string;
  provinceOrCity: string;
  typography?: AppTypographySettings;
  navMenu?: NavMenuConfig;
  editLocks?: EditLocksConfig;
}

export interface SubjectConfig {
  id: string;
  name: string;
  shortName: string;
  maxScore: number;
  teacherName?: string;
  /** Marks Khmer sub-components (សរសេរតាមអាន / តែងសេចក្ដី) so they don't double-count in total */
  isSubComponentOf?: string;
  /** Marks Foreign Language subject for ENG-25 bonus rule on Grade 9 & 12 */
  isForeignLanguage?: boolean;
  /** Optional monthly subject like IT/កីឡា/គេហ */
  isOptional?: boolean;
  /** True for non-exam activities (កីឡា, បណ្ណាល័យ...) used only in Timetable */
  isScheduleOnly?: boolean;
}

export interface TimetableSlot {
  id: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6; // 1=ចន្ទ ... 6=សៅរ៍
  periodIndex: number; // 1..8 (1-4: 7h-11h Morning, 5-8: 1h-5h Afternoon)
  timeLabel: string; // '7h-8h' | '8h-9h' | '9h-10h' | '10h-11h' | '1h-2h' | '2h-3h' | '3h-4h' | '4h-5h'
  session: 'ព្រឹក' | 'រសៀល';
  subjectId: string;
  teacherId?: string;
  teacherName: string;
}

export interface TeacherYearAssignment {
  homeroomClassId?: string;
  teachingClassIds?: string[];
  assignedClassIds: string[];
}

export interface AcademicYearPack {
  id: string; // Canonical ASCII key e.g. '2026-2027'
  label: string; // Display label e.g. '២០២៦-២០២៧' or '2026-2027'
  locked: boolean; // Read-Only archive flag
  activeClassId?: string;
  createdAt: string;
}

export interface TeacherAccount {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  /** Profile photo URL (uploaded to storage or compressed data URL) */
  photoUrl?: string;
  /** True if teacher can log into the app with Access Code & PIN; false for school directory info only */
  hasAppAccount?: boolean;
  accessCode: string; // e.g. TCH-12A (optional when hasAppAccount is false)
  pin: string; // 6-digit PIN for mobile login (optional when hasAppAccount is false)
  /** 1 designated Homeroom Class (ថ្នាក់ទទួលបន្ទុក) — primary focus for administrative documents */
  homeroomClassId?: string;
  /** Additional classes taught by this teacher (e.g. 3–4 teaching classes with full operational features) */
  teachingClassIds?: string[];
  /** Specialty subjects taught (e.g. គណិតវិទ្យា, រូបវិទ្យា) */
  teachingSubjects?: string;
  /** Short schedule header code (e.g. E10ABCD) */
  scheduleCode?: string;
  /** Extra / overtime teaching hours per week (e.g. ម៉ោងថែម 3) */
  extraHours?: number;
  /** Union of homeroomClassId + teachingClassIds for access checks */
  assignedClassIds: string[];
  /** Per-Academic-Year preserved class assignments keyed by AcademicYearPack.id */
  yearClassAssignments?: Record<string, TeacherYearAssignment>;
  active: boolean;
  createdAt: string;
}

export interface Classroom {
  id: string;
  name: string;
  gradeLevel: string; // ថ្នាក់ទី ៧ .. ថ្នាក់ទី ១២
  track: HighSchoolTrack;
  /** 25 for Grade 9 & Grade 12 (ENG > 25 adds ENG-25 as bonus, excluded from divisor); 0 for Grade 7, 8, 10, 11 */
  englishDeduction: number;
  classCode: string; // e.g. 'HSSP-12A'
  academicYear: string;
  roomNumber: string;
  homeroomTeacher: string;
  homeroomTeacherId?: string;
  createdByTeacherId?: string;
  gradingScale: GradingScaleType;
  attendanceMode: AttendanceMode;
  subjects: SubjectConfig[];
  lockedPeriodIds: string[];
  timetable: TimetableSlot[];
  seatingCols: number;
  seatingRows: number;
  seatingMap: Record<string, string>; // "row-col" -> studentId
  scheduleSummary?: string;
  notes?: string;
}

/**
 * Class Leader Accounts (max 3 per class: ប្រធានថ្នាក់, អនុប្រធានទី១, អនុប្រធានទី២)
 */
export interface ClassAccessAccount {
  id: string;
  classId: string;
  role: 'class_leader';
  leaderPosition: LeaderPosition;
  displayName: string;
  phone?: string;
  studentId?: string;
  accessCode: string; // Class code e.g. HSSP-12A
  pin: string; // 6-digit PIN
  active: boolean;
  createdAt: string;
}

export interface ImpersonationOrigin {
  role: UserRole;
  accountId: string;
  displayName: string;
  assignedClassIds: string[];
  activeClassId?: string;
}

export interface ActiveSession {
  role: UserRole;
  accountId: string; // 'school_admin' | TeacherAccount.id | ClassAccessAccount.id
  displayName: string;
  leaderPosition?: LeaderPosition;
  assignedClassIds: string[]; // empty = all classes (admin)
  /** When Admin or Teacher clicks "Act as Teacher / Class Leader", remembers origin so they can return in 1 tap */
  impersonatingFromAdmin?: boolean;
  impersonatedBy?: ImpersonationOrigin;
}

export type StudentGender = 'ប្រុស' | 'ស្រី';

export type StudentRole =
  | 'សិស្សធម្មតា'
  | 'ប្រធានថ្នាក់'
  | 'អនុប្រធានទី១'
  | 'អនុប្រធានទី២'
  | 'ប្រធានក្រុម'
  | 'ហិរញ្ញិកថ្នាក់';

export type StudentStatus = 'កំពុងសិក្សា' | 'ផ្ទេរចេញ' | 'ឈប់រៀន';

export type StudentSocialStatus =
  | 'ធម្មតា'
  | 'ប័ណ្ណក្រីក្រ'
  | 'អាហារូបករណ៍'
  | 'កំព្រា'
  | 'ពិការភាព'
  | 'ជនជាតិដើមភាគតិច';

export type StudentEnrollmentType = 'ឡើងថ្នាក់' | 'ត្រួតថ្នាក់' | 'ផ្ទេរចូល';

export type ConductGrade = 'ល្អប្រសើរ' | 'ល្អណាស់' | 'ល្អ' | 'មធ្យម' | 'ខ្សោយ';

export interface Student {
  id: string;
  classId: string;
  studentCode: string;
  bemisCode?: string;
  fullNameKh: string;
  fullNameEn: string;
  gender: StudentGender;
  dob: string; // Canonical YYYY-MM-DD (also accepts dd/mm/yyyy via dual input)
  pob: string;
  pobProvince?: string;
  pobDistrict?: string;
  pobCommune?: string;
  pobVillage?: string;
  address: string;
  addrProvince?: string;
  addrDistrict?: string;
  addrCommune?: string;
  addrVillage?: string;
  studentPhone?: string;
  nationality?: string;
  ethnicity?: string;
  photoUrl: string;
  role: StudentRole;
  fatherName: string;
  fatherJob: string;
  fatherPhone?: string;
  motherName: string;
  motherJob: string;
  motherPhone?: string;
  hasGuardian?: boolean;
  guardianName?: string;
  guardianGender?: StudentGender;
  guardianJob?: string;
  guardianPhone: string;
  telegram: string;
  socialStatus?: StudentSocialStatus;
  enrollmentType?: StudentEnrollmentType; // មកពី (ឡើងថ្នាក់ / ត្រួតថ្នាក់ / ផ្ទេរចូល)
  previousGrade?: string; // មកពីថ្នាក់ទី
  previousSchool?: string; // មកពីសាលា
  otherNotes?: string; // ផ្សេងៗ
  statusDate?: string;
  statusReason?: string;
  conductGrade?: ConductGrade;
  healthNotes: string;
  behaviorNotes: string;
  status: StudentStatus;
  /** Printable login card PIN/code for Student self-service portal */
  loginPin?: string;
}

export interface StudentPortalResult {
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

export interface BehaviorLog {
  id: string;
  classId: string;
  studentId: string;
  date: string;
  type: 'praise' | 'warning' | 'parent_meeting' | 'counseling';
  title: string;
  description: string;
  recordedBy: string;
}

export interface ClassDailyLog {
  id: string;
  classId: string;
  date: string;
  session: 'ព្រឹក' | 'រសៀល';
  cleanliness: 'ល្អ' | 'មធ្យម' | 'ត្រូវកែលម្អ';
  dutyGroup: string;
  teacherPresenceNote: string;
  disciplineNote: string;
  recordedByRole: UserRole;
  recordedByName: string;
  createdAt: string;
}

export interface PriorYearTranscript {
  id: string;
  studentId: string;
  academicYear: string;
  gradeLevel: string;
  schoolName: string;
  trackLabel: string;
  sem1Average: number | null;
  sem2Average: number | null;
  annualAverage: number | null;
  rank: number | null;
  gradeLetter: string;
  absentPermission: number;
  absentUnexcused: number;
  conduct: ConductGrade;
  outcome: 'ឡើងថ្នាក់' | 'ត្រួតថ្នាក់' | 'បញ្ចប់វិទ្យាល័យ';
  teacherNote: string;
}

export interface HomeroomNarrativeReport {
  id: string;
  classId: string;
  periodLabel: string;
  generalSituation: string;
  disciplineSummary: string;
  parentMeetingsCount: number;
  parentMeetingsNote: string;
  supportForWeakStudents: string;
  challenges: string;
  recommendations: string;
  updatedAt: string;
}

export interface TeachingLog {
  id: string;
  classId: string;
  subjectId: string;
  date: string;
  timeSlot: string;
  chapter: string;
  lessonTitle: string;
  activities: string;
  homeworkGiven: string;
  nextLessonPlan: string;
  issuesNotes: string;
  progressPct?: number;
  teacherName?: string;
  recordedByRole?: UserRole;
  recordedByName?: string;
}

export type AttendanceStatus = 'present' | 'permission' | 'absent' | 'late';

export type AttendanceApprovalStatus = 'draft' | 'submitted' | 'approved';

export interface AttendanceEntry {
  status: AttendanceStatus;
  note?: string;
}

export interface AttendanceRecord {
  id: string;
  classId: string;
  date: string;
  session: 'ព្រឹក' | 'រសៀល' | 'ពេញមួយថ្ងៃ';
  periodSlot?: string;
  subjectId?: string;
  teacherName?: string;
  entries: Record<string, AttendanceEntry>;
  recordedByRole?: UserRole;
  recordedByName?: string;
  recordedAt?: string;
  approvalStatus?: AttendanceApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  classNote?: string;
}

export type AssignmentCategory = 'homework' | 'classwork' | 'quiz' | 'project';

export interface Assignment {
  id: string;
  classId: string;
  subjectId: string;
  periodId: string;
  title: string;
  category: AssignmentCategory;
  description: string;
  maxScore: number;
  assignedDate: string;
  dueDate: string;
  attachmentUrl?: string;
  attachmentName?: string;
  createdByName?: string;
}

export type SubmissionStatus = 'submitted' | 'late' | 'missing' | 'excused';

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  studentId: string;
  status: SubmissionStatus;
  score: number | null;
  feedback: string;
  updatedAt: string;
}

export interface ScorePeriodDef {
  id: string;
  label: string;
  shortLabel: string;
  semester: 1 | 2 | 'annual';
  kind: 'month' | 'semester_exam' | 'special';
  monthNumber?: number;
}

export interface SubjectScoreMeta {
  updatedByName: string;
  updatedByRole: UserRole;
  updatedAt: string;
}

export interface PeriodGradingConfig {
  /** 'auto' = dynamically include only subjects that actually have imported scores in this month (e.g. IT auto adjusts divisor); 'manual' = use teacher's checked includedSubjectIds */
  mode: 'auto' | 'manual';
  englishDeduction: number; // 25 for Grade 9 & 12, 0 for others
  includedSubjectIds: string[];
  subjectMaxOverrides: Record<string, number>;
}

export interface StudentExamMeta {
  seatNumber?: string; // លេខតុ
  examRoom?: string; // លេខបន្ទប់
}

export interface ClassScoreSheet {
  id: string; // `${classId}_${periodId}`
  classId: string;
  periodId: string;
  scores: Record<string, Record<string, number | null>>;
  comments: Record<string, string>;
  examMeta?: Record<string, StudentExamMeta>; // studentId -> លេខតុ / លេខបន្ទប់
  periodConfig?: PeriodGradingConfig;
  subjectMeta?: Record<string, SubjectScoreMeta>;
  importedFileName?: string;
  importedAt?: string;
  importedByName?: string;
}

export interface AppDatabase {
  activeAcademicYearId: string;
  academicYears: AcademicYearPack[];
  settings: SchoolSettings;
  activeClassId: string;
  teachers: TeacherAccount[];
  classes: Classroom[];
  students: Student[];
  teachingLogs: TeachingLog[];
  attendanceRecords: AttendanceRecord[];
  assignments: Assignment[];
  submissions: AssignmentSubmission[];
  scoreSheets: ClassScoreSheet[];
  accessAccounts: ClassAccessAccount[];
  behaviorLogs: BehaviorLog[];
  classDailyLogs: ClassDailyLog[];
  priorTranscripts: PriorYearTranscript[];
  homeroomReports: HomeroomNarrativeReport[];
  /** Runtime-only server-computed results for the logged-in Student (never synced back to Supabase) */
  studentResults?: StudentPortalResult[];
}

export type ActiveTab =
  | 'dashboard'
  | 'attendance'
  | 'students'
  | 'seating'
  | 'picker'
  | 'teaching'
  | 'gradebook'
  | 'reports'
  | 'settings';

export type StudentNoteTagKey =
  | 'no_idea'
  | 'basic'
  | 'average'
  | 'good'
  | 'excellent'
  | 'other';

export type StudentNoteSource =
  | 'students'
  | 'seating'
  | 'picker'
  | 'attendance';

export interface StudentNote {
  id: string;
  classId: string;
  studentId: string;
  academicYearId: string;
  tagKey: StudentNoteTagKey;
  customTag: string;
  subjectId: string;
  content: string;
  source: StudentNoteSource;
  authorRole: 'admin' | 'teacher';
  authorAccountId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}
