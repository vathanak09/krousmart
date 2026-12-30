import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Copy,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  ImageDown,
  ListOrdered,
  Lock,
  Network,
  Package,
  Plus,
  Printer,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Table2,
  Trash2,
  Users,
} from 'lucide-react';
import { AppDatePicker, AppSelect } from './ui/SystemControls';
import {
  ActiveSession,
  AppDatabase,
  Classroom,
  ConductGrade,
  HomeroomNarrativeReport,
  PriorYearTranscript,
} from '../types';
import {
  composeKhmerLocation,
  CONDUCT_GRADE_OPTIONS,
  formatIsoDobToDmy,
  generateSmartTeacherComment,
  getScaleMaxNumber,
  getScorePeriodGroupLabel,
  resolveStudentAvatarUrl,
  SCORE_PERIODS,
  SOCIAL_STATUS_OPTIONS,
  TRACK_LABEL_MAP,
} from '../utils/constants';
import {
  exportAgeAndSocialStatsToExcel,
  exportAnnualSummaryToExcel,
  exportEnrollmentAndAttendanceToExcel,
} from '../utils/excelHelper';
import {
  calculateAgeDistribution,
  calculateAnnualSummary,
  calculateAttendanceSummaries,
  calculateEnrollmentStats,
  calculatePeriodResults,
  calculateSemesterSummary,
  calculateStudentSubjectAnnualBreakdown,
  calculateSubjectPassAnalysis,
} from '../utils/grading';
import {
  OfficialSchoolHeader,
  OfficialSignatureFooter,
} from './OfficialSchoolHeader';
import {
  OfficialPrintFooter,
  OfficialPrintHeader,
  resolveTeacherContact,
} from './OfficialPrintFrame';
import { GlobalPrintModal } from './GlobalPrintModal';
import {
  clearPeriodReportDate,
  createDefaultPrintConfig,
  DEFAULT_HONOR_ROLL_CONFIG,
  getPeriodReportDate,
  HonorRollConfig,
  normalizeHonorRollConfig,
  PrintLiveDataField,
  savePeriodReportDate,
} from '../utils/printConfig';
import { HonorRollControls } from './HonorRollControls';
import { HonorRollSheet } from './HonorRollSheet';
import {
  buildResultLiveDataFields,
  computeDetailedResultStats,
  PrintLiveChartDataset,
} from '../utils/printResultData';
import {
  estimateKhmerLunarDate,
  formatKhmerSolarDate,
  getLocalTodayIso,
} from '../utils/khmerDate';
import { AttendanceReportPanel } from './AttendanceReportPanel';
import {
  HomeroomDocKey,
  HomeroomDocsView,
  isInternalHomeroomDocRecord,
} from './HomeroomDocsView';
import { ScoreReportSheetMode, ScoreReportSheets } from './ScoreReportSheets';

export type ReportSectionKey =
  | 'student_list'
  | 'cleaning_roster'
  | 'class_structure'
  | 'inventory'
  | 'ssc_committee'
  | 'teacher_plan'
  | 'monthly_result'
  | 'monthly_breakdown'
  | 'attendance_report'
  | 'tracking_book'
  | 'semester_exam'
  | 'semester_breakdown'
  | 'semester_summary'
  | 'honor_roll_sem'
  | 'sikkha_karik'
  | 'enrollment'
  | 'year_end'
  | 'homeroom_narrative'
  | 'honor_roll'
  | 'age_social';

interface ReportsHubViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session?: ActiveSession;
  initialReport?: ReportSectionKey;
  initialView?: 'hub' | 'report';
  selectedPeriodId?: string;
  onChangePeriodId?: (periodId: string) => void;
  honorSource?: string;
  onChangeHonorSource?: (source: string) => void;
  attendanceReportMonth?: string;
  onChangeAttendanceReportMonth?: (month: string) => void;
  onSelectClass?: (classId: string) => void;
  onOpenSettings?: () => void;
  onSavePriorTranscript: (transcript: PriorYearTranscript) => void;
  onDeletePriorTranscript: (id: string) => void;
  onSaveHomeroomReport: (report: HomeroomNarrativeReport) => void;
}

export const ReportsHubView: React.FC<ReportsHubViewProps> = ({
  db,
  activeClass,
  session,
  initialReport = 'tracking_book',
  initialView = 'hub',
  selectedPeriodId: controlledPeriodId,
  onChangePeriodId,
  honorSource: controlledHonorSource,
  onChangeHonorSource,
  attendanceReportMonth,
  onChangeAttendanceReportMonth,
  onSelectClass,
  onOpenSettings,
  onSavePriorTranscript,
  onDeletePriorTranscript,
  onSaveHomeroomReport,
}) => {
  const [activeReport, setActiveReport] = useState<ReportSectionKey>(initialReport);
  const [viewMode, setViewMode] = useState<'hub' | 'report'>(initialView);
  const [localPeriodId, setLocalPeriodId] = useState<string>('m_oct');
  const selectedPeriodId = controlledPeriodId || localPeriodId;
  const setSelectedPeriodId = (id: string) => {
    setLocalPeriodId(id);
    onChangePeriodId?.(id);
  };
  const [selectedStudentId, setSelectedStudentId] = useState<string>('first');
  const [localHonorSource, setLocalHonorSource] = useState<string>('m_oct');
  const honorSource = controlledHonorSource || localHonorSource;
  const setHonorSource = (src: string) => {
    setLocalHonorSource(src);
    onChangeHonorSource?.(src);
  };
  const [honorMode, setHonorMode] = useState<'poster' | 'certificate'>('poster');
  const [honorConfig, setHonorConfig] = useState<HonorRollConfig>(DEFAULT_HONOR_ROLL_CONFIG);
  const honorLimit = honorConfig.rankLimit;
  const patchHonorConfig = (patch: Partial<HonorRollConfig>) => {
    setHonorConfig((prev) => normalizeHonorRollConfig({ ...prev, ...patch }));
  };
  const [certStudentId, setCertStudentId] = useState<string>('');
  const [monthFilter, setMonthFilter] = useState<string>('');
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState('');
  const [printModalTarget, setPrintModalTarget] = useState<
    null | 'enrollment' | 'year_end' | 'homeroom_narrative' | 'age_social' | 'honor_roll' | 'honor_roll_sem'
  >(null);

  // Per-month saved report issue date state (synced with localStorage & Print Studio)
  const [monthlyDateVersion, setMonthlyDateVersion] = useState(0);
  const [monthlyDateSavedToast, setMonthlyDateSavedToast] = useState('');
  const savedPeriodDate = useMemo(
    () => getPeriodReportDate(db.activeAcademicYearId, selectedPeriodId),
    [db.activeAcademicYearId, selectedPeriodId, monthlyDateVersion]
  );
  const [draftDateIso, setDraftDateIso] = useState<string>(
    () => getPeriodReportDate(db.activeAcademicYearId, selectedPeriodId)?.dateIso || getLocalTodayIso()
  );
  const [draftPlaceName, setDraftPlaceName] = useState<string>(
    () =>
      getPeriodReportDate(db.activeAcademicYearId, selectedPeriodId)?.placeName ||
      db.settings.provinceOrCity ||
      ''
  );

  useEffect(() => {
    const saved = getPeriodReportDate(db.activeAcademicYearId, selectedPeriodId);
    setDraftDateIso(saved?.dateIso || getLocalTodayIso());
    setDraftPlaceName(saved?.placeName ?? (db.settings.provinceOrCity || ''));
  }, [db.activeAcademicYearId, selectedPeriodId, db.settings.provinceOrCity, monthlyDateVersion]);

  const handleSaveMonthlyDate = (nextIso: string, nextPlace: string) => {
    savePeriodReportDate(db.activeAcademicYearId, selectedPeriodId, {
      dateIso: nextIso,
      placeName: nextPlace,
    });
    setMonthlyDateVersion((v) => v + 1);
    const pName = SCORE_PERIODS.find((p) => p.id === selectedPeriodId)?.label || selectedPeriodId;
    setMonthlyDateSavedToast(`បានរក្សាទុកថ្ងៃចេញ ${pName}`);
    window.setTimeout(() => setMonthlyDateSavedToast(''), 2200);
  };

  const handleSelectMonthlyPeriod = (nextPeriodId: string) => {
    setSelectedPeriodId(nextPeriodId);
    const def = SCORE_PERIODS.find((p) => p.id === nextPeriodId);
    if (def?.kind === 'month') {
      setHonorSource(nextPeriodId);
      if (def.monthNumber && onChangeAttendanceReportMonth) {
        const yearMatch = /^(\d{4})-(\d{4})$/.exec(db.activeAcademicYearId || '');
        const startYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
        const endYear = yearMatch ? Number(yearMatch[2]) : startYear + 1;
        const calYear = def.monthNumber >= 10 ? startYear : endYear;
        onChangeAttendanceReportMonth(
          `${calYear}-${String(def.monthNumber).padStart(2, '0')}`
        );
      }
    }
  };

  const { teacherName: resolvedTeacherName, teacherPhone: resolvedTeacherPhone } = useMemo(
    () => resolveTeacherContact(db, activeClass),
    [db, activeClass]
  );

  // Prior Transcript quick-add form for សៀវភៅសិក្ខាគារិក
  const [addingPrior, setAddingPrior] = useState(false);
  const [priorForm, setPriorForm] = useState({
    academicYear: '',
    gradeLevel: '',
    schoolName: db.settings.schoolName,
    trackLabel: TRACK_LABEL_MAP[activeClass.track],
    sem1Average: 0,
    sem2Average: 0,
    rank: 1,
    gradeLetter: 'A',
    absentPermission: 0,
    absentUnexcused: 0,
    conduct: 'ល្អណាស់' as ConductGrade,
    outcome: 'ឡើងថ្នាក់' as PriorYearTranscript['outcome'],
    teacherNote: '',
  });

  const exportCardRef = useRef<HTMLDivElement>(null);

  const allClassStudents = useMemo(
    () => db.students.filter((s) => s.classId === activeClass.id),
    [db.students, activeClass.id]
  );

  const activeStudents = useMemo(
    () => allClassStudents.filter((s) => s.status === 'កំពុងសិក្សា'),
    [allClassStudents]
  );

  const resolvedSingleStudent = useMemo(() => {
    if (selectedStudentId === 'all') return null;
    if (selectedStudentId === 'first') return activeStudents[0] || null;
    return activeStudents.find((s) => s.id === selectedStudentId) || activeStudents[0] || null;
  }, [selectedStudentId, activeStudents]);

  const classAttendance = useMemo(
    () => db.attendanceRecords.filter((r) => r.classId === activeClass.id),
    [db.attendanceRecords, activeClass.id]
  );

  const attSummary = useMemo(
    () => calculateAttendanceSummaries(allClassStudents, classAttendance, monthFilter),
    [allClassStudents, classAttendance, monthFilter]
  );

  const attByStudent = useMemo(
    () => new Map(attSummary.rows.map((r) => [r.student.id, r])),
    [attSummary.rows]
  );

  const currentSheet = useMemo(
    () => db.scoreSheets.find((s) => s.classId === activeClass.id && s.periodId === selectedPeriodId),
    [db.scoreSheets, activeClass.id, selectedPeriodId]
  );

  const periodCalc = useMemo(
    () => calculatePeriodResults(activeClass, activeStudents, currentSheet),
    [activeClass, activeStudents, currentSheet]
  );

  const sem1Calc = useMemo(
    () => calculateSemesterSummary(activeClass, activeStudents, db.scoreSheets, 1),
    [activeClass, activeStudents, db.scoreSheets]
  );

  const sem2Calc = useMemo(
    () => calculateSemesterSummary(activeClass, activeStudents, db.scoreSheets, 2),
    [activeClass, activeStudents, db.scoreSheets]
  );

  const annualCalc = useMemo(
    () => calculateAnnualSummary(activeClass, activeStudents, db.scoreSheets),
    [activeClass, activeStudents, db.scoreSheets]
  );

  const subjectAnalysis = useMemo(
    () => calculateSubjectPassAnalysis(activeClass, activeStudents, db.scoreSheets, 'annual'),
    [activeClass, activeStudents, db.scoreSheets]
  );

  const annualDetailedStats = useMemo(
    () =>
      computeDetailedResultStats(
        annualCalc.rows.map((r) => ({
          gender: r.student.gender,
          hasData: r.hasData,
          average: r.annualAverage ?? 0,
          gradeLetter: r.grade.letter,
          passed: r.grade.passed,
        })),
        {
          scaleMax: annualCalc.stats.scaleMax,
          totalCoefficient: annualCalc.stats.totalCoefficient,
          totalSubjects: subjectAnalysis.length,
        }
      ),
    [annualCalc.rows, annualCalc.stats.scaleMax, annualCalc.stats.totalCoefficient, subjectAnalysis.length]
  );

  const annualChartData: PrintLiveChartDataset = useMemo(
    () => ({
      stats: annualDetailedStats,
      subjects: subjectAnalysis,
      periodLabel: `ប្រចាំឆ្នាំ ${activeClass.academicYear}`,
      className: activeClass.name,
    }),
    [annualDetailedStats, subjectAnalysis, activeClass.academicYear, activeClass.name]
  );

  const enrollmentStats = useMemo(
    () => calculateEnrollmentStats(allClassStudents),
    [allClassStudents]
  );

  const ageDistribution = useMemo(
    () => calculateAgeDistribution(allClassStudents),
    [allClassStudents]
  );

  // Homeroom Narrative Report editable state (exclude internal __doc_ templates)
  const existingNarrative = useMemo(
    () =>
      db.homeroomReports.find(
        (r) => r.classId === activeClass.id && !isInternalHomeroomDocRecord(r)
      ),
    [db.homeroomReports, activeClass.id]
  );

  const [narrativeForm, setNarrativeForm] = useState<HomeroomNarrativeReport>(() => {
    if (existingNarrative) return existingNarrative;
    return {
      id: `hr_${activeClass.id}_annual`,
      classId: activeClass.id,
      periodLabel: `ដំណាច់ឆ្នាំសិក្សា ${activeClass.academicYear}`,
      generalSituation: '',
      disciplineSummary: '',
      parentMeetingsCount: 0,
      parentMeetingsNote: '',
      supportForWeakStudents: '',
      challenges: '',
      recommendations: '',
      updatedAt: new Date().toISOString(),
    };
  });

  useEffect(() => {
    if (existingNarrative) {
      setNarrativeForm(existingNarrative);
    } else {
      setNarrativeForm({
        id: `hr_${activeClass.id}_annual`,
        classId: activeClass.id,
        periodLabel: `ដំណាច់ឆ្នាំសិក្សា ${activeClass.academicYear}`,
        generalSituation: '',
        disciplineSummary: '',
        parentMeetingsCount: 0,
        parentMeetingsNote: '',
        supportForWeakStudents: '',
        challenges: '',
        recommendations: '',
        updatedAt: new Date().toISOString(),
      });
    }
  }, [existingNarrative, activeClass.id, activeClass.academicYear]);

  // Honor Roll list (default: all passing students sorted by rank ascending)
  const honorRollData = useMemo(() => {
    const scaleMax = getScaleMaxNumber(activeClass.gradingScale);
    const buildHonorItems = (
      raw: Array<{
        student: (typeof sem1Calc.rows)[number]['student'];
        rank: number | null;
        average: number;
        totalScore?: number;
        grade: (typeof sem1Calc.rows)[number]['grade'];
      }>
    ) => {
      const sorted = raw
        .filter((item) => item.rank !== null && item.grade.passed)
        .sort((a, b) => (a.rank ?? 99999) - (b.rank ?? 99999) || b.average - a.average)
        .map((item) => ({
          student: item.student,
          rank: item.rank!,
          average: item.average,
          totalScore: item.totalScore,
          grade: item.grade,
        }));
      return typeof honorLimit === 'number' ? sorted.slice(0, honorLimit) : sorted;
    };

    if (honorSource === 'sem1' || honorSource === 'sem2') {
      const targetCalc = honorSource === 'sem1' ? sem1Calc : sem2Calc;
      const items = buildHonorItems(
        targetCalc.rows
          .filter((r) => r.hasData)
          .map((r) => ({
            student: r.student,
            rank: r.rank,
            average: r.semesterAverage || 0,
            grade: r.grade,
          }))
      );
      return {
        title: honorSource === 'sem1' ? 'ប្រចាំឆមាសទី ១' : 'ប្រចាំឆមាសទី ២',
        items,
        scaleMax,
      };
    }
    if (honorSource === 'annual') {
      const items = buildHonorItems(
        annualCalc.rows
          .filter((r) => r.hasData)
          .map((r) => ({
            student: r.student,
            rank: r.rank,
            average: r.annualAverage || 0,
            grade: r.grade,
          }))
      );
      return { title: 'ប្រចាំឆ្នាំសិក្សា', items, scaleMax };
    }
    const sh = db.scoreSheets.find((s) => s.classId === activeClass.id && s.periodId === honorSource);
    const calc = calculatePeriodResults(activeClass, activeStudents, sh);
    const pLabel = SCORE_PERIODS.find((p) => p.id === honorSource)?.label || honorSource;
    const items = buildHonorItems(
      calc.results
        .filter((r) => r.hasAnyScore)
        .map((r) => ({
          student: r.student,
          rank: r.rank,
          average: r.average,
          totalScore: r.totalScore,
          grade: r.grade,
        }))
    );
    return {
      title: pLabel.startsWith('ប្រឡង') ? pLabel : `ប្រចាំ${pLabel}`,
      items,
      scaleMax,
    };
  }, [honorSource, honorLimit, activeClass, activeStudents, db.scoreSheets, sem1Calc, sem2Calc, annualCalc]);

  const handleDownloadPng = async (filename: string) => {
    if (!exportCardRef.current) return;
    setDownloadingPng(true);
    try {
      const dataUrl = await toPng(exportCardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${filename}.png`;
      a.click();
    } catch {
      alert('មិនអាចទាញយករូបភាព PNG បានទេ សូមប្រើប៊ូតុង Print / Save as PDF ជំនួស។');
    } finally {
      setDownloadingPng(false);
    }
  };

  const copyTrackingSummaryForTelegram = (res: ReturnType<typeof calculatePeriodResults>['results'][number]) => {
    const pLabel = SCORE_PERIODS.find((p) => p.id === selectedPeriodId)?.label || '';
    const att = attByStudent.get(res.student.id);
    const comment = res.comment || generateSmartTeacherComment(res.grade.letter, att?.absent || 0);
    const text = `📘 សៀវភៅតាមដានការសិក្សា — Krou.Smart\nសាលា៖ ${db.settings.schoolName}\nថ្នាក់៖ ${activeClass.name} | វគ្គ៖ ${pLabel}\nសិស្ស៖ ${res.student.fullNameKh} (${res.student.studentCode})\n📊 ពិន្ទុសរុប៖ ${res.totalScore} | មធ្យមភាគ៖ ${res.average.toFixed(2)}\n🏆 ចំណាត់ថ្នាក់៖ លេខ ${res.rank ?? '—'} | និទ្ទេស៖ ${res.grade.letter} (${res.grade.khmerLabel})\n📅 វត្តមាន៖ ច្បាប់ ${att?.permission || 0} • អត់ច្បាប់ ${att?.absent || 0} • យឺត ${att?.late || 0}\n💬 មតិគ្រូបន្ទុកថ្នាក់៖ ${comment}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsg(`បានចម្លងលទ្ធផល ${res.student.fullNameKh} សម្រាប់ផ្ញើ Telegram!`);
    setTimeout(() => setCopiedMsg(''), 2500);
  };

  const handleAddPriorTranscript = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedSingleStudent) return;
    const annual = Number(((priorForm.sem1Average + priorForm.sem2Average) / 2).toFixed(2));
    onSavePriorTranscript({
      id: `pt_${Date.now()}`,
      studentId: resolvedSingleStudent.id,
      academicYear: priorForm.academicYear,
      gradeLevel: priorForm.gradeLevel,
      schoolName: priorForm.schoolName,
      trackLabel: priorForm.trackLabel,
      sem1Average: priorForm.sem1Average,
      sem2Average: priorForm.sem2Average,
      annualAverage: annual,
      rank: priorForm.rank,
      gradeLetter: priorForm.gradeLetter,
      absentPermission: priorForm.absentPermission,
      absentUnexcused: priorForm.absentUnexcused,
      conduct: priorForm.conduct,
      outcome: priorForm.outcome,
      teacherNote: priorForm.teacherNote,
    });
    setAddingPrior(false);
  };

  const reportItems: Array<{ key: ReportSectionKey; label: string; icon: React.ReactNode }> = [
    { key: 'student_list', label: 'បញ្ជីរាយនាមសិស្ស', icon: <ListOrdered className="h-4 w-4" /> },
    { key: 'cleaning_roster', label: 'វេនសម្អាត', icon: <Sparkles className="h-4 w-4" /> },
    { key: 'class_structure', label: 'រចនាសម្ព័ន្ធ', icon: <Network className="h-4 w-4" /> },
    { key: 'inventory', label: 'បញ្ជីសារពើភ័ណ្ឌ', icon: <Package className="h-4 w-4" /> },
    { key: 'ssc_committee', label: 'គគស', icon: <Users className="h-4 w-4" /> },
    { key: 'teacher_plan', label: 'ផែនការគ្រូ', icon: <ClipboardList className="h-4 w-4" /> },
    { key: 'monthly_result', label: 'លទ្ធផល', icon: <BarChart3 className="h-4 w-4" /> },
    { key: 'monthly_breakdown', label: 'លទ្ធផលរាយពិន្ទុ', icon: <Table2 className="h-4 w-4" /> },
    { key: 'honor_roll', label: 'តារាងកិត្តិយស', icon: <Crown className="h-4 w-4" /> },
    { key: 'tracking_book', label: 'សៀវភៅតាមដាន', icon: <BookOpen className="h-4 w-4" /> },
    { key: 'attendance_report', label: 'បញ្ជីស្រង់វត្តមាន', icon: <CalendarCheck className="h-4 w-4" /> },
    { key: 'semester_exam', label: 'ប្រឡងឆមាស', icon: <Award className="h-4 w-4" /> },
    { key: 'semester_breakdown', label: 'លទ្ធផលរាយពិន្ទុ', icon: <Table2 className="h-4 w-4" /> },
    { key: 'semester_summary', label: 'ប្រចាំឆមាស', icon: <BarChart3 className="h-4 w-4" /> },
    { key: 'honor_roll_sem', label: 'តារាងកិត្តិយស ប្រឡង និងប្រចាំ', icon: <Crown className="h-4 w-4" /> },
    { key: 'year_end', label: 'លទ្ធផលប្រចាំឆ្នាំ', icon: <BarChart3 className="h-4 w-4" /> },
    { key: 'sikkha_karik', label: 'សៀវភៅសិក្ខាគារិក', icon: <GraduationCap className="h-4 w-4" /> },
    { key: 'enrollment', label: 'ស្ថានភាពចូលរៀន', icon: <CalendarCheck className="h-4 w-4" /> },
    { key: 'age_social', label: 'ស្ថិតិអាយុ & សង្គម', icon: <Users className="h-4 w-4" /> },
    { key: 'homeroom_narrative', label: 'របាយការណ៍បន្ទុកថ្នាក់', icon: <FileText className="h-4 w-4" /> },
  ];

  const periodLabel = SCORE_PERIODS.find((p) => p.id === selectedPeriodId)?.label || '';
  const classScoreSheetCount = useMemo(
    () => db.scoreSheets.filter((s) => s.classId === activeClass.id).length,
    [db.scoreSheets, activeClass.id]
  );
  const priorTranscriptCount = useMemo(
    () => db.priorTranscripts.filter((p) => allClassStudents.some((s) => s.id === p.studentId)).length,
    [db.priorTranscripts, allClassStudents]
  );
  const homeroomReportCount = useMemo(
    () =>
      db.homeroomReports.filter(
        (r) => r.classId === activeClass.id && !isInternalHomeroomDocRecord(r)
      ).length,
    [db.homeroomReports, activeClass.id]
  );

  type ReportGroupId = 'monthly' | 'start_of_year' | 'semester_annual';
  const reportGroups: Array<{
    id: ReportGroupId;
    num: string;
    title: string;
    subtitle: string;
    badgeCls: string;
    headerBg: string;
    borderCls: string;
    activePillCls: string;
    iconBoxCls: string;
    items: Array<{
      key: ReportSectionKey;
      label: string;
      desc: string;
      stat: string;
      icon: React.ReactNode;
    }>;
  }> = [
    {
      id: 'monthly',
      num: '១',
      title: 'លទ្ធផលប្រចាំខែ',
      subtitle: 'លទ្ធផលសិក្សា ពិន្ទុ តារាងកិត្តិយស សៀវភៅតាមដាន និងវត្តមាន',
      badgeCls: 'bg-emerald-600 text-white',
      headerBg: 'bg-emerald-50/70 border-emerald-200/80',
      borderCls: 'border-emerald-200/80 hover:border-emerald-400 hover:bg-emerald-50/30',
      activePillCls: 'bg-emerald-600 text-white shadow-xs',
      iconBoxCls: 'bg-emerald-100 text-emerald-700',
      items: [
        {
          key: 'monthly_result',
          label: 'លទ្ធផល',
          desc: 'តារាងលទ្ធផល និងចំណាត់ថ្នាក់ប្រចាំខែ (ជាប់ / ធ្លាក់)',
          stat: periodLabel || 'តាមខែ',
          icon: <BarChart3 className="h-5 w-5" />,
        },
        {
          key: 'monthly_breakdown',
          label: 'លទ្ធផលរាយពិន្ទុ',
          desc: 'តារាងពិន្ទុលម្អិតគ្រប់មុខវិជ្ជាប្រចាំខែ',
          stat: periodLabel || 'តាមខែ',
          icon: <Table2 className="h-5 w-5" />,
        },
        {
          key: 'honor_roll',
          label: 'តារាងកិត្តិយស',
          desc: 'តារាងកិត្តិយស និងប័ណ្ណសរសើរ (ទាញជារូបភាព ឬ Print)',
          stat: 'Poster & ប័ណ្ណ',
          icon: <Crown className="h-5 w-5" />,
        },
        {
          key: 'tracking_book',
          label: 'សៀវភៅតាមដាន',
          desc: 'លទ្ធផលពិន្ទុប្រចាំខែ ចំណាត់ថ្នាក់ និងមតិយោបល់តាមសិស្ស',
          stat: periodLabel || 'តាមខែ',
          icon: <BookOpen className="h-5 w-5" />,
        },
        {
          key: 'attendance_report',
          label: 'បញ្ជីស្រង់វត្តមាន',
          desc: 'ស្រង់វត្តមានប្រចាំថ្ងៃ សប្ដាហ៍ និងខែ ទាំងបញ្ជី និងប្លង់តុ',
          stat: `វត្តមាន ${attSummary.overallAttendanceRate}%`,
          icon: <CalendarCheck className="h-5 w-5" />,
        },
      ],
    },
    {
      id: 'start_of_year',
      num: '២',
      title: 'ដើមឆ្នាំ',
      subtitle: 'ឯកសាររៀបចំថ្នាក់ និងស្ថិតិសិស្សដើមឆ្នាំសិក្សា',
      badgeCls: 'bg-indigo-600 text-white',
      headerBg: 'bg-indigo-50/70 border-indigo-200/80',
      borderCls: 'border-indigo-200/80 hover:border-indigo-400 hover:bg-indigo-50/30',
      activePillCls: 'bg-indigo-600 text-white shadow-xs',
      iconBoxCls: 'bg-indigo-100 text-indigo-700',
      items: [
        {
          key: 'student_list',
          label: 'បញ្ជីរាយនាមសិស្ស',
          desc: 'បញ្ជីឈ្មោះសិស្សពេញលេញ (អត្តលេខ ភេទ ថ្ងៃកំណើត ទូរស័ព្ទ)',
          stat: `សិស្ស ${activeStudents.length} នាក់`,
          icon: <ListOrdered className="h-5 w-5" />,
        },
        {
          key: 'cleaning_roster',
          label: 'វេនសម្អាត',
          desc: 'តារាងវេនសម្អាត ចន្ទ–សៅរ៍ (អាចចែកវេនស្វ័យប្រវត្តិ)',
          stat: 'ចន្ទ – សៅរ៍',
          icon: <Sparkles className="h-5 w-5" />,
        },
        {
          key: 'class_structure',
          label: 'រចនាសម្ព័ន្ធ',
          desc: 'តារាងរចនាសម្ព័ន្ធគ្រប់គ្រងថ្នាក់ (គ្រូ ប្រធាន អនុ ក្រុម)',
          stat: 'អាចបោះពុម្ព A4',
          icon: <Network className="h-5 w-5" />,
        },
        {
          key: 'inventory',
          label: 'បញ្ជីសារពើភ័ណ្ឌ',
          desc: 'តុ កៅអី ក្ដារខៀន កង្ហារ និងសម្ភារៈក្នុងថ្នាក់ (ល្អ / ខូច)',
          stat: 'រក្សាទុក Cloud',
          icon: <Package className="h-5 w-5" />,
        },
        {
          key: 'ssc_committee',
          label: 'គគស',
          desc: 'បញ្ជីសមាជិកគណៈកម្មការគ្រប់គ្រងសាលារៀន / គាំទ្រថ្នាក់',
          stat: 'រក្សាទុក Cloud',
          icon: <Users className="h-5 w-5" />,
        },
        {
          key: 'teacher_plan',
          label: 'ផែនការគ្រូ',
          desc: 'ផែនការការងារគ្រូបន្ទុកថ្នាក់ប្រចាំខែ / ប្រចាំឆ្នាំ',
          stat: 'រក្សាទុក Cloud',
          icon: <ClipboardList className="h-5 w-5" />,
        },
        {
          key: 'enrollment',
          label: 'ស្ថានភាពចូលរៀន',
          desc: 'ចំនួនសិស្សចូលរៀន បោះបង់ ផ្ទេរចេញ-ចូល',
          stat: `${allClassStudents.length} នាក់សរុប`,
          icon: <CalendarCheck className="h-5 w-5" />,
        },
        {
          key: 'age_social',
          label: 'ស្ថិតិអាយុ & សង្គម',
          desc: 'បែងចែកសិស្សតាមក្រុមអាយុ ភេទ និងស្ថានភាពសង្គម',
          stat: `${activeStudents.length} នាក់`,
          icon: <Users className="h-5 w-5" />,
        },
      ],
    },
    {
      id: 'semester_annual',
      num: '៣',
      title: 'ឆមាស និងប្រចាំឆ្នាំ',
      subtitle: 'ប្រឡងឆមាស ប្រចាំឆមាស តារាងកិត្តិយស ដំណាច់ឆ្នាំ និងសិក្ខាគារិក',
      badgeCls: 'bg-amber-600 text-white',
      headerBg: 'bg-amber-50/70 border-amber-200/80',
      borderCls: 'border-amber-200/80 hover:border-amber-400 hover:bg-amber-50/30',
      activePillCls: 'bg-amber-600 text-white shadow-xs',
      iconBoxCls: 'bg-amber-100 text-amber-700',
      items: [
        {
          key: 'semester_exam',
          label: 'ប្រឡងឆមាស',
          desc: 'លទ្ធផលប្រឡងឆមាសទី ១ និងឆមាសទី ២ (ចំណាត់ថ្នាក់)',
          stat: 'ឆមាស ១ & ២',
          icon: <Award className="h-5 w-5" />,
        },
        {
          key: 'semester_breakdown',
          label: 'លទ្ធផលរាយពិន្ទុ',
          desc: 'តារាងពិន្ទុលម្អិតគ្រប់មុខវិជ្ជាប្រឡងឆមាស',
          stat: 'ឆមាស ១ & ២',
          icon: <Table2 className="h-5 w-5" />,
        },
        {
          key: 'semester_summary',
          label: 'ប្រចាំឆមាស',
          desc: 'សរុបមធ្យមខែ + ប្រឡងឆមាស = លទ្ធផលប្រចាំឆមាស',
          stat: 'ឆមាស ១ & ២',
          icon: <BarChart3 className="h-5 w-5" />,
        },
        {
          key: 'honor_roll_sem',
          label: 'តារាងកិត្តិយស ប្រឡង និងប្រចាំ',
          desc: 'បើកទំព័រតារាងកិត្តិយស & ប័ណ្ណសរសើរ សម្រាប់ឆមាស/ប្រចាំឆ្នាំ',
          stat: 'ទំព័ររួមជាមួយខែ',
          icon: <Crown className="h-5 w-5" />,
        },
        {
          key: 'year_end',
          label: 'លទ្ធផលប្រចាំឆ្នាំ',
          desc: 'សរុបលទ្ធផលឆមាសទី១, ទី២ និងប្រចាំឆ្នាំ ព្រមទាំង Export Excel',
          stat: `${classScoreSheetCount} តារាងពិន្ទុ`,
          icon: <BarChart3 className="h-5 w-5" />,
        },
        {
          key: 'sikkha_karik',
          label: 'សៀវភៅសិក្ខាគារិក',
          desc: 'ប្រវត្តិសិក្សា និងលទ្ធផលឆ្នាំសិក្សាកន្លងមករបស់សិស្ស',
          stat: `ប្រវត្តិ ${priorTranscriptCount} កំណត់ត្រា`,
          icon: <GraduationCap className="h-5 w-5" />,
        },
        {
          key: 'homeroom_narrative',
          label: 'របាយការណ៍បន្ទុកថ្នាក់',
          desc: 'របាយការណ៍សង្ខេបការងារគ្រូបន្ទុកថ្នាក់ប្រចាំឆមាស/ឆ្នាំ',
          stat: `${homeroomReportCount} របាយការណ៍`,
          icon: <FileText className="h-5 w-5" />,
        },
      ],
    },
  ];

  const activeGroup =
    reportGroups.find((g) => g.items.some((i) => i.key === activeReport)) || reportGroups[0];
  const activeReportMeta = reportItems.find((i) => i.key === activeReport);

  const openReportCard = (key: ReportSectionKey) => {
    if (key === 'honor_roll_sem') {
      if (
        honorSource !== 'sem1' &&
        honorSource !== 'sem2' &&
        honorSource !== 'sem1_exam' &&
        honorSource !== 'sem2_exam' &&
        honorSource !== 'annual'
      ) {
        setHonorSource('sem1');
      }
      setActiveReport('honor_roll_sem');
      setViewMode('report');
      return;
    }
    if (key === 'honor_roll') {
      if (
        honorSource === 'sem1' ||
        honorSource === 'sem2' ||
        honorSource === 'sem1_exam' ||
        honorSource === 'sem2_exam' ||
        honorSource === 'annual'
      ) {
        setHonorSource(selectedPeriodId);
      }
    }
    setActiveReport(key);
    setViewMode('report');
  };

  const isGuest = session?.role === 'guest';
  const isReadOnlyViewer =
    session?.role === 'class_leader' || session?.role === 'student' || isGuest;

  const currentTeacher =
    session?.role === 'teacher' ? db.teachers.find((t) => t.id === session.accountId) : undefined;
  const homeroomClass = currentTeacher?.homeroomClassId
    ? db.classes.find((c) => c.id === currentTeacher.homeroomClassId)
    : undefined;

  const isHomeroomLockedOut =
    session?.role === 'teacher' && (!homeroomClass || activeClass.id !== homeroomClass.id);

  if (isHomeroomLockedOut) {
    return (
      <div className="rounded-3xl border border-amber-200 bg-white p-5 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 shrink-0">
            <Star className="h-6 w-6 fill-amber-400 text-amber-600" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <span className="inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-900">
              📘 បច្ចុប្បន្នកំពុងមើលថ្នាក់បង្រៀន៖ {activeClass.name}
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              លិខិតរដ្ឋបាល និងឯកសារផ្លូវការ ផ្ដោតលើថ្នាក់ទទួលបន្ទុកប៉ុណ្ណោះ
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              សម្រាប់ថ្នាក់បង្រៀនបន្ថែម ({activeClass.name}) អ្នកអាចប្រើប្រាស់មុខងារ{' '}
              <strong>វត្តមាន, បញ្ជីសិស្ស, កំណត់ត្រាមេរៀន និងពិន្ទុប្រចាំខែ</strong> ដូចគ្នាទាំងអស់។
              ដោយឡែក ការចេញលិខិតរដ្ឋបាល និងឯកសារផ្លូវការ (សៀវភៅតាមដាន, សិក្ខាគារិក, ស្ថានភាពចូលរៀន,
              ដំណាច់ឆ្នាំ, របាយការណ៍បន្ទុកថ្នាក់, ប័ណ្ណសរសើរ) ត្រូវបានកំណត់ផ្ដោតលើ{' '}
              <strong>ថ្នាក់ទទួលបន្ទុក{homeroomClass ? ` (${homeroomClass.name})` : ''}</strong> ប៉ុណ្ណោះ។
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {homeroomClass && onSelectClass && (
            <button
              type="button"
              onClick={() => onSelectClass(homeroomClass.id)}
              className="inline-flex items-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-amber-600 active:scale-[0.98] transition"
            >
              <Star className="h-4 w-4 fill-white" />
              ប្ដូរទៅថ្នាក់ទទួលបន្ទុក ({homeroomClass.name}) ដើម្បីចេញលិខិត →
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Settings className="h-4 w-4 text-indigo-600" />
              កំណត់ថ្នាក់ទទួលបន្ទុកក្នុង Setting
            </button>
          )}
        </div>
      </div>
    );
  }

  const enrollmentPrintTitle = 'របាយការណ៍ស្ថានភាពចូលរៀន និងវត្តមានសិស្ស';
  const enrollmentPrintSubtitle = `${activeClass.name} (${TRACK_LABEL_MAP[activeClass.track]}) • ${
    monthFilter ? `ខែ ${monthFilter}` : `ឆ្នាំសិក្សា ${activeClass.academicYear}`
  }`;
  const yearEndPrintTitle = `របាយការណ៍លទ្ធផលសិក្សាដំណាច់ឆ្នាំ ${activeClass.academicYear}`;
  const yearEndPrintSubtitle = `${activeClass.name} (${TRACK_LABEL_MAP[activeClass.track]})`;
  const narrativePrintTitle = `របាយការណ៍ការងារគ្រូទទួលបន្ទុកថ្នាក់ — ${narrativeForm.periodLabel}`;
  const narrativePrintSubtitle = `${activeClass.name} (${TRACK_LABEL_MAP[activeClass.track]}) • គ្រូទទួលបន្ទុក៖ ${activeClass.homeroomTeacher}`;
  const ageSocialPrintTitle = 'តារាងស្ថិតិសិស្សតាមកម្រិតអាយុ និងស្ថានភាពសង្គម';
  const ageSocialPrintSubtitle = `${activeClass.name} (${TRACK_LABEL_MAP[activeClass.track]})`;

  const renderEnrollmentBody = (isPrintPreview: boolean) => (
    <div className="space-y-5">
      {/* Enrollment Movement Table */}
      <div>
        <h3 className="font-moul text-xs text-indigo-950 mb-2">
          ១. ស្ថិតិចលនា និងស្ថានភាពសិស្ស
        </h3>
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100 text-slate-700">
              <th className="p-2 border border-slate-300 text-left">បរិយាយស្ថានភាពសិស្ស</th>
              <th className="p-2 border border-slate-300 text-center w-20">សរុប</th>
              <th className="p-2 border border-slate-300 text-center w-20">ប្រុស</th>
              <th className="p-2 border border-slate-300 text-center w-20">ស្រី</th>
            </tr>
          </thead>
          <tbody>
            {[
              { label: 'សិស្សដើមឆ្នាំ (សរុបក្នុងបញ្ជី)', t: enrollmentStats.initialTotal, f: enrollmentStats.initialFemale, bold: true },
              { label: '— សិស្សឡើងថ្នាក់', t: enrollmentStats.promotedInTotal, f: enrollmentStats.promotedInFemale },
              { label: '— សិស្សត្រួតថ្នាក់', t: enrollmentStats.repeatersTotal, f: enrollmentStats.repeatersFemale },
              { label: '— សិស្សផ្ទេរចូល', t: enrollmentStats.transferInTotal, f: enrollmentStats.transferInFemale },
              { label: 'សិស្សផ្ទេរចេញ', t: enrollmentStats.transferOutTotal, f: enrollmentStats.transferOutFemale },
              { label: 'សិស្សបោះបង់ការសិក្សា (ឈប់រៀន)', t: enrollmentStats.dropoutTotal, f: enrollmentStats.dropoutFemale, warn: true },
              { label: 'សិស្សកំពុងសិក្សាបច្ចុប្បន្ន (នៅសល់)', t: enrollmentStats.currentTotal, f: enrollmentStats.currentFemale, highlight: true },
            ].map((row) => (
              <tr
                key={row.label}
                className={
                  row.highlight
                    ? 'bg-emerald-50 font-extrabold'
                    : row.warn
                    ? 'bg-rose-50/60 text-rose-800'
                    : row.bold
                    ? 'font-bold bg-slate-50'
                    : ''
                }
              >
                <td className="p-2 border border-slate-200">{row.label}</td>
                <td className="p-2 border border-slate-200 text-center">{row.t}</td>
                <td className="p-2 border border-slate-200 text-center">{row.t - row.f}</td>
                <td className="p-2 border border-slate-200 text-center">{row.f}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-600">
          អត្រាគង់វង្ស៖ <strong className="text-emerald-700">{enrollmentStats.retentionRate}%</strong> •
          អត្រាបោះបង់ការសិក្សា៖ <strong className="text-rose-700">{enrollmentStats.dropoutRate}%</strong> •
          អត្រាវត្តមានរួម៖ <strong className="text-indigo-800">{attSummary.overallAttendanceRate}%</strong>
        </p>
      </div>

      {/* Transferred / Dropout Students Details */}
      {allClassStudents.some((s) => s.status !== 'កំពុងសិក្សា') && (
        <div>
          <h3 className="font-moul text-xs text-rose-900 mb-2">
            ២. បញ្ជីឈ្មោះសិស្សផ្ទេរចេញ និងបោះបង់ការសិក្សា
          </h3>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-rose-50 text-rose-900">
                <th className="p-2 border border-slate-300">គោត្តនាម-នាម</th>
                <th className="p-2 border border-slate-300">ភេទ</th>
                <th className="p-2 border border-slate-300">ស្ថានភាព</th>
                <th className="p-2 border border-slate-300">កាលបរិច្ឆេទ</th>
                <th className="p-2 border border-slate-300 text-left">មូលហេតុ</th>
              </tr>
            </thead>
            <tbody>
              {allClassStudents
                .filter((s) => s.status !== 'កំពុងសិក្សា')
                .map((s) => (
                  <tr key={s.id}>
                    <td className="p-2 border border-slate-200 font-bold">{s.fullNameKh}</td>
                    <td className="p-2 border border-slate-200 text-center">{s.gender}</td>
                    <td className="p-2 border border-slate-200 text-center font-bold text-rose-700">
                      {s.status}
                    </td>
                    <td className="p-2 border border-slate-200 text-center">{s.statusDate || '—'}</td>
                    <td className="p-2 border border-slate-200">{s.statusReason || '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Attendance Summary Register */}
      <div>
        <h3 className="font-moul text-xs text-indigo-950 mb-2">
          ៣. តារាងសង្ខេបវត្តមានសិស្ស ({attSummary.totalRecords} ដងស្រង់)
        </h3>
        <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className="p-1.5 border border-slate-300">ល.រ</th>
                <th className="p-1.5 border border-slate-300 text-left">គោត្តនាម-នាម</th>
                <th className="p-1.5 border border-slate-300">ភេទ</th>
                <th className="p-1.5 border border-slate-300">មករៀន</th>
                <th className="p-1.5 border border-slate-300">ច្បាប់ (P)</th>
                <th className="p-1.5 border border-slate-300">អត់ច្បាប់ (A)</th>
                <th className="p-1.5 border border-slate-300">អត្រា (%)</th>
              </tr>
            </thead>
            <tbody>
              {attSummary.rows.map((r, i) => (
                <tr key={r.student.id}>
                  <td className="p-1.5 border border-slate-200 text-center">{i + 1}</td>
                  <td className="p-1.5 border border-slate-200 font-semibold">{r.student.fullNameKh}</td>
                  <td className="p-1.5 border border-slate-200 text-center">{r.student.gender}</td>
                  <td className="p-1.5 border border-slate-200 text-center">{r.present}</td>
                  <td className="p-1.5 border border-slate-200 text-center">{r.permission}</td>
                  <td className="p-1.5 border border-slate-200 text-center font-bold text-rose-700">
                    {r.absent}
                  </td>
                  <td className="p-1.5 border border-slate-200 text-center font-bold">
                    {r.attendanceRate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderYearEndBody = (isPrintPreview: boolean) => (
    <div className="space-y-5">
      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-slate-500">សិស្សប្រឡង/វាយតម្លៃ</p>
          <p className="text-lg font-extrabold text-slate-900">
            {annualCalc.stats.gradedStudents} (ស្រី {annualCalc.stats.femaleStudents})
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-emerald-700">ឡើងថ្នាក់ (ជាប់)</p>
          <p className="text-lg font-extrabold text-emerald-800">
            {annualCalc.stats.passedTotal} ({annualCalc.stats.passRate}%)
          </p>
          <p className="text-[10px] text-emerald-700">ស្រី {annualCalc.stats.passedFemale} នាក់</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
          <p className="text-rose-700">ត្រួតថ្នាក់ (ធ្លាក់)</p>
          <p className="text-lg font-extrabold text-rose-800">
            {annualCalc.stats.failedTotal} នាក់
          </p>
          <p className="text-[10px] text-rose-700">ស្រី {annualCalc.stats.failedFemale} នាក់</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
          <p className="text-indigo-700">មធ្យមភាគប្រចាំឆ្នាំ</p>
          <p className="text-lg font-extrabold text-indigo-900">
            {annualCalc.stats.classAverage.toFixed(2)} / {annualCalc.stats.scaleMax}
          </p>
        </div>
      </div>

      {/* Grade A-F Distribution Table */}
      <div>
        <h3 className="font-moul text-xs text-indigo-950 mb-2">
          ១. ស្ថិតិចំណាត់ថ្នាក់និទ្ទេស (A – F) បំបែកតាមភេទ
        </h3>
        <table className="w-full text-xs border-collapse text-center">
          <thead>
            <tr className="bg-slate-100">
              <th className="p-2 border border-slate-300">និទ្ទេស</th>
              {(['A', 'B', 'C', 'D', 'E', 'F'] as const).map((g) => (
                <th key={g} className="p-2 border border-slate-300 font-extrabold">
                  {g}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-2 border border-slate-200 font-bold text-left">សរុប (នាក់)</td>
              {(['A', 'B', 'C', 'D', 'E', 'F'] as const).map((g) => (
                <td key={g} className="p-2 border border-slate-200 font-bold">
                  {annualCalc.stats.gradeCounts[g]}
                </td>
              ))}
            </tr>
            <tr>
              <td className="p-2 border border-slate-200 text-left">ស្រី (នាក់)</td>
              {(['A', 'B', 'C', 'D', 'E', 'F'] as const).map((g) => (
                <td key={g} className="p-2 border border-slate-200">
                  {annualCalc.stats.gradeCountsFemale[g]}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Subject-by-Subject Pass Rate Analysis */}
      <div>
        <h3 className="font-moul text-xs text-indigo-950 mb-2">
          ២. វិភាគលទ្ធផលជាប់-ធ្លាក់តាមមុខវិជ្ជានីមួយៗ
        </h3>
        <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className="p-2 border border-slate-300 text-left">មុខវិជ្ជា</th>
                <th className="p-2 border border-slate-300">ពេញ</th>
                <th className="p-2 border border-slate-300">ជាប់ (សរុប/ស្រី)</th>
                <th className="p-2 border border-slate-300">ធ្លាក់ (សរុប/ស្រី)</th>
                <th className="p-2 border border-slate-300">អត្រាជាប់</th>
                <th className="p-2 border border-slate-300">ពិន្ទុមធ្យម</th>
              </tr>
            </thead>
            <tbody>
              {subjectAnalysis.map((s) => (
                <tr key={s.subjectId}>
                  <td className="p-1.5 border border-slate-200 font-semibold">{s.subjectName}</td>
                  <td className="p-1.5 border border-slate-200 text-center">{s.maxScore}</td>
                  <td className="p-1.5 border border-slate-200 text-center text-emerald-700 font-bold">
                    {s.passedTotal} / {s.passedFemale}
                  </td>
                  <td className="p-1.5 border border-slate-200 text-center text-rose-700 font-bold">
                    {s.failedTotal} / {s.failedFemale}
                  </td>
                  <td className="p-1.5 border border-slate-200 text-center font-extrabold">
                    {s.passRate}%
                  </td>
                  <td className="p-1.5 border border-slate-200 text-center">{s.avgScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Promotion / Retention Official List */}
      <div>
        <h3 className="font-moul text-xs text-indigo-950 mb-2">
          ៣. បញ្ជីឈ្មោះសិស្សឡើងថ្នាក់ និងត្រួតថ្នាក់ប្រចាំឆ្នាំ
        </h3>
        <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className="p-1.5 border border-slate-300">ល.រ</th>
                <th className="p-1.5 border border-slate-300 text-left">គោត្តនាម-នាម</th>
                <th className="p-1.5 border border-slate-300">ភេទ</th>
                <th className="p-1.5 border border-slate-300">ឆមាស ១</th>
                <th className="p-1.5 border border-slate-300">ឆមាស ២</th>
                <th className="p-1.5 border border-slate-300">ប្រចាំឆ្នាំ</th>
                <th className="p-1.5 border border-slate-300">លេខ</th>
                <th className="p-1.5 border border-slate-300">និទ្ទេស</th>
                <th className="p-1.5 border border-slate-300">សេចក្ដីសម្រេច</th>
              </tr>
            </thead>
            <tbody>
              {annualCalc.rows.map((r, i) => (
                <tr key={r.student.id}>
                  <td className="p-1.5 border border-slate-200 text-center">{i + 1}</td>
                  <td className="p-1.5 border border-slate-200 font-bold">{r.student.fullNameKh}</td>
                  <td className="p-1.5 border border-slate-200 text-center">{r.student.gender}</td>
                  <td className="p-1.5 border border-slate-200 text-center">{r.sem1Average?.toFixed(2) ?? '—'}</td>
                  <td className="p-1.5 border border-slate-200 text-center">{r.sem2Average?.toFixed(2) ?? '—'}</td>
                  <td className="p-1.5 border border-slate-200 text-center font-extrabold text-indigo-900">
                    {r.annualAverage?.toFixed(2) ?? '—'}
                  </td>
                  <td className="p-1.5 border border-slate-200 text-center font-bold">{r.rank ?? '—'}</td>
                  <td className="p-1.5 border border-slate-200 text-center font-bold">
                    {r.hasData ? r.grade.letter : '—'}
                  </td>
                  <td
                    className={`p-1.5 border border-slate-200 text-center font-extrabold ${
                      r.outcome === 'ឡើងថ្នាក់' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {r.outcome}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderNarrativeBody = () => (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2">
        <p>សិស្សដើមឆ្នាំ៖ <strong>{enrollmentStats.initialTotal} (ស្រី {enrollmentStats.initialFemale})</strong></p>
        <p>កំពុងសិក្សា៖ <strong>{enrollmentStats.currentTotal} (ស្រី {enrollmentStats.currentFemale})</strong></p>
        <p>អត្រាវត្តមាន៖ <strong>{attSummary.overallAttendanceRate}%</strong></p>
        <p>អត្រាជាប់៖ <strong>{annualCalc.stats.passRate}%</strong></p>
      </div>

      <div className="space-y-3 text-xs sm:text-sm leading-relaxed">
        <div>
          <h4 className="font-moul text-xs text-indigo-950">១. សភាពការណ៍រួមរបស់ថ្នាក់</h4>
          <p className="mt-1 text-slate-800 whitespace-pre-line">{narrativeForm.generalSituation}</p>
        </div>
        <div>
          <h4 className="font-moul text-xs text-indigo-950">២. ការគ្រប់គ្រងវិន័យ និងអាកប្បកិរិយា</h4>
          <p className="mt-1 text-slate-800 whitespace-pre-line">{narrativeForm.disciplineSummary}</p>
        </div>
        <div>
          <h4 className="font-moul text-xs text-indigo-950">
            ៣. ទំនាក់ទំនងអាណាព្យាបាល ({narrativeForm.parentMeetingsCount} ដង)
          </h4>
          <p className="mt-1 text-slate-800 whitespace-pre-line">{narrativeForm.parentMeetingsNote}</p>
        </div>
        <div>
          <h4 className="font-moul text-xs text-indigo-950">៤. ការជួយបំប៉នសិស្សរៀនខ្សោយ</h4>
          <p className="mt-1 text-slate-800 whitespace-pre-line">{narrativeForm.supportForWeakStudents}</p>
        </div>
        <div>
          <h4 className="font-moul text-xs text-indigo-950">៥. បញ្ហាប្រឈម</h4>
          <p className="mt-1 text-slate-800 whitespace-pre-line">{narrativeForm.challenges}</p>
        </div>
        <div>
          <h4 className="font-moul text-xs text-indigo-950">៦. សំណូមពរ និងទិសដៅបន្ត</h4>
          <p className="mt-1 text-slate-800 whitespace-pre-line">{narrativeForm.recommendations}</p>
        </div>
      </div>
    </div>
  );

  const renderAgeSocialBody = () => (
    <div className="space-y-5">
      <div>
        <h3 className="font-moul text-xs text-indigo-950 mb-2">១. ស្ថិតិសិស្សកំពុងសិក្សាតាមអាយុ</h3>
        <table className="w-full text-xs border-collapse text-center">
          <thead>
            <tr className="bg-slate-100">
              <th className="p-2 border border-slate-300 text-left">កម្រិតអាយុ</th>
              <th className="p-2 border border-slate-300">សរុប</th>
              <th className="p-2 border border-slate-300">ប្រុស</th>
              <th className="p-2 border border-slate-300">ស្រី</th>
            </tr>
          </thead>
          <tbody>
            {ageDistribution.map((row) => (
              <tr key={row.ageLabel}>
                <td className="p-2 border border-slate-200 text-left font-semibold">{row.ageLabel}</td>
                <td className="p-2 border border-slate-200 font-bold">{row.total}</td>
                <td className="p-2 border border-slate-200">{row.male}</td>
                <td className="p-2 border border-slate-200">{row.female}</td>
              </tr>
            ))}
            <tr className="bg-indigo-50 font-extrabold">
              <td className="p-2 border border-slate-300 text-left">សរុបរួម</td>
              <td className="p-2 border border-slate-300">{activeStudents.length}</td>
              <td className="p-2 border border-slate-300">
                {activeStudents.filter((s) => s.gender === 'ប្រុស').length}
              </td>
              <td className="p-2 border border-slate-300">
                {activeStudents.filter((s) => s.gender === 'ស្រី').length}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div>
        <h3 className="font-moul text-xs text-indigo-950 mb-2">
          ២. ស្ថិតិសិស្សតាមស្ថានភាពសង្គម (ក្រីក្រ / អាហារូបករណ៍ / កំព្រា / ពិការភាព)
        </h3>
        <table className="w-full text-xs border-collapse text-center">
          <thead>
            <tr className="bg-slate-100">
              <th className="p-2 border border-slate-300 text-left">ប្រភេទស្ថានភាពសង្គម</th>
              <th className="p-2 border border-slate-300">សរុប</th>
              <th className="p-2 border border-slate-300">ស្រី</th>
            </tr>
          </thead>
          <tbody>
            {SOCIAL_STATUS_OPTIONS.map((st) => {
              const matched = activeStudents.filter((s) => (s.socialStatus || 'ធម្មតា') === st);
              return (
                <tr key={st}>
                  <td className="p-2 border border-slate-200 text-left font-semibold">{st}</td>
                  <td className="p-2 border border-slate-200 font-bold">{matched.length}</td>
                  <td className="p-2 border border-slate-200">
                    {matched.filter((s) => s.gender === 'ស្រី').length}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {isReadOnlyViewer && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-xs text-sky-950 no-print">
          <span className="font-extrabold flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-sky-600 shrink-0" />
            {isGuest
              ? `ភ្ញៀវ • មើល និង Print របាយការណ៍ថ្នាក់ ${activeClass.name} (Read-Only)`
              : `មើលរួម • របាយការណ៍ថ្នាក់ ${activeClass.name} (Read-Only)`}
          </span>
          <span className="text-[11px] font-bold text-sky-800">
            សិស្ស {activeStudents.length} នាក់ • អត្រាវត្តមាន {attSummary.overallAttendanceRate}%
          </span>
        </div>
      )}
      {session?.role === 'teacher' && homeroomClass && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950 no-print">
          <span className="font-extrabold flex items-center gap-1.5">
            <Star className="h-4 w-4 fill-amber-400 text-amber-600 shrink-0" />
            កំពុងចេញលិខិតរដ្ឋបាល & ឯកសារផ្លូវការសម្រាប់ថ្នាក់ទទួលបន្ទុក៖ {homeroomClass.name}
          </span>
        </div>
      )}
      {copiedMsg && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl no-print">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span className="min-w-0 leading-snug">{copiedMsg}</span>
        </div>
      )}

      {/* ==================== 3-GROUP CARD HUB OR ACTIVE REPORT HEADER ==================== */}
      {viewMode === 'hub' ? (
        <div className="space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                មជ្ឈមណ្ឌលរបាយការណ៍ — {activeClass.name}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                ជ្រើសរើសប្រភេទឯកសារ ឬរបាយការណ៍តាមក្រុមទាំង ៣ ខាងក្រោម
              </p>
            </div>
            <span className="rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-extrabold text-indigo-800 shrink-0">
              {db.settings.academicYear} • សិស្ស {activeStudents.length} នាក់
            </span>
          </div>

          {reportGroups.map((group) => (
            <section
              key={group.id}
              className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-xs"
            >
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 ${group.headerBg}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-xl text-xs font-extrabold shrink-0 ${group.badgeCls}`}
                  >
                    {group.num}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 truncate">
                      {group.title}
                    </h3>
                    <p className="text-[11px] text-slate-600 truncate">
                      {group.subtitle}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-white/90 border border-slate-200/80 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-700 shrink-0">
                  {group.items.length} របាយការណ៍
                </span>
              </div>

              {/* Monthly Report Settings Bar (Select Period + Save Per-Month Issue Date) */}
              {group.id === 'monthly' && (
                <div className="border-b border-emerald-200/70 bg-emerald-50/35 px-3.5 sm:px-4 py-3 space-y-2">
                  <div className="flex flex-col lg:flex-row lg:items-end gap-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1 min-w-0">
                      <label className="space-y-1 min-w-0">
                        <span className="text-[10.5px] font-extrabold text-emerald-900">
                          ខែ / វគ្គចេញរបាយការណ៍
                        </span>
                        <AppSelect
                          value={selectedPeriodId}
                          onChange={handleSelectMonthlyPeriod}
                          title="ជ្រើសខែចេញរបាយការណ៍"
                          options={SCORE_PERIODS.map((p) => ({
                            value: p.id,
                            label: p.label,
                            group: getScorePeriodGroupLabel(p),
                          }))}
                          className="w-full max-w-full rounded-xl border border-emerald-300 bg-white px-2.5 py-2 text-xs font-extrabold text-emerald-950"
                        />
                      </label>

                      <label className="space-y-1 min-w-0">
                        <span className="text-[10.5px] font-extrabold text-emerald-900">
                          កាលបរិច្ឆេទចេញរបាយការណ៍ ({periodLabel})
                        </span>
                        <AppDatePicker
                          value={draftDateIso}
                          onChange={(iso) => {
                            setDraftDateIso(iso);
                            handleSaveMonthlyDate(iso, draftPlaceName);
                          }}
                          className="w-full rounded-xl border border-emerald-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
                        />
                      </label>

                      <label className="space-y-1 min-w-0">
                        <span className="text-[10.5px] font-extrabold text-emerald-900">
                          ទីកន្លែង
                        </span>
                        <input
                          type="text"
                          value={draftPlaceName}
                          onChange={(e) => setDraftPlaceName(e.target.value)}
                          placeholder="ឧ. ក្រុងសំពៅពូន ខេត្តកណ្ដាល"
                          className="w-full rounded-xl border border-emerald-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                        />
                      </label>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSaveMonthlyDate(draftDateIso, draftPlaceName)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 active:scale-[0.98] transition"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>រក្សាទុកថ្ងៃខែ</span>
                      </button>
                      {savedPeriodDate && (
                        <button
                          type="button"
                          onClick={() => {
                            clearPeriodReportDate(db.activeAcademicYearId, selectedPeriodId);
                            setMonthlyDateVersion((v) => v + 1);
                          }}
                          title="សម្អាតកាលបរិច្ឆេទដែលបានរក្សាទុក"
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
                        >
                          ↺
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <div className="text-slate-600 min-w-0 truncate">
                      <span className="font-bold text-emerald-900">ថ្ងៃខ្មែរ៖ </span>
                      <span>{estimateKhmerLunarDate(draftDateIso)}</span>
                      <span className="mx-1.5 text-slate-300">|</span>
                      <span>{formatKhmerSolarDate(draftDateIso, draftPlaceName)}</span>
                    </div>
                    {monthlyDateSavedToast ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-extrabold text-emerald-800 shrink-0">
                        <CheckCircle2 className="h-3 w-3" />
                        {monthlyDateSavedToast}
                      </span>
                    ) : savedPeriodDate ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-2 py-0.5 font-bold text-emerald-700 shrink-0">
                        ✓ បានរក្សាទុកសម្រាប់ {periodLabel}
                      </span>
                    ) : (
                      <span className="text-slate-400 shrink-0">មិនទាន់កំណត់ថ្ងៃផ្ទាល់ខ្លួន</span>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 sm:p-4">
                {group.items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => openReportCard(item.key)}
                    className={`group flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 text-left transition active:scale-[0.99] min-w-0 ${group.borderCls}`}
                  >
                    <div className="flex items-start justify-between gap-2.5 min-w-0">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-2xl shrink-0 ${group.iconBoxCls}`}
                      >
                        {item.icon}
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-600 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <h4 className="text-sm font-extrabold text-slate-900 leading-snug">
                        {item.label}
                      </h4>
                      <p className="text-[11.5px] text-slate-500 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-700 truncate">
                        {item.stat}
                      </span>
                      <span className="text-[11px] font-extrabold text-indigo-600 group-hover:text-indigo-800 shrink-0">
                        បើកមើល →
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <>
          {/* Compact Active Report Bar: Back to 3-Group Hub + Quick Group Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 sm:px-3.5 sm:py-2.5 shadow-xs no-print">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setViewMode('hub')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-100 active:scale-[0.98] transition shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>កាតរបាយការណ៍</span>
              </button>
              <span
                className={`hidden sm:inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-extrabold shrink-0 ${activeGroup.badgeCls}`}
              >
                {activeGroup.num}. {activeGroup.title}
              </span>
              <span className="text-xs font-extrabold text-slate-900 truncate min-w-0 sm:hidden">
                {activeReportMeta?.label}
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
              {activeGroup.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => openReportCard(item.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                    activeReport === item.key
                      ? activeGroup.activePillCls
                      : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="[&>svg]:h-3.5 [&>svg]:w-3.5 shrink-0">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ==================== START-OF-YEAR HOMEROOM DOCS ==================== */}
      {viewMode === 'report' &&
        (activeReport === 'student_list' ||
          activeReport === 'cleaning_roster' ||
          activeReport === 'class_structure' ||
          activeReport === 'inventory' ||
          activeReport === 'ssc_committee' ||
          activeReport === 'teacher_plan') && (
          <HomeroomDocsView
            docKey={activeReport as HomeroomDocKey}
            db={db}
            activeClass={activeClass}
            activeStudents={activeStudents}
            isReadOnlyViewer={isReadOnlyViewer}
            canEdit={session?.role === 'admin' || session?.role === 'teacher'}
            directOpen
            onBackToHub={() => setViewMode('hub')}
            onSaveHomeroomReport={onSaveHomeroomReport}
            onNotify={(msg) => {
              setCopiedMsg(msg);
              setTimeout(() => setCopiedMsg(''), 2500);
            }}
          />
        )}

      {/* ==================== MONTHLY & SEMESTER SCORE REPORT SHEETS ==================== */}
      {viewMode === 'report' &&
        (activeReport === 'monthly_result' ||
          activeReport === 'monthly_breakdown' ||
          activeReport === 'semester_exam' ||
          activeReport === 'semester_breakdown' ||
          activeReport === 'semester_summary') && (
          <ScoreReportSheets
            mode={activeReport as ScoreReportSheetMode}
            db={db}
            activeClass={activeClass}
            activeStudents={activeStudents}
            selectedPeriodId={selectedPeriodId}
            onChangePeriodId={setSelectedPeriodId}
            canEdit={session?.role === 'admin' || session?.role === 'teacher'}
            directOpen
            onBackToHub={() => setViewMode('hub')}
          />
        )}

      {/* ==================== 0. របាយការណ៍វត្តមាន (DAILY / WEEKLY / MONTHLY) ==================== */}
      {viewMode === 'report' && activeReport === 'attendance_report' && (
        <AttendanceReportPanel
          db={db}
          activeClass={activeClass}
          records={classAttendance}
          isReadOnlyViewer={isReadOnlyViewer}
          selectedMonth={attendanceReportMonth}
          onChangeMonth={onChangeAttendanceReportMonth}
          canEdit={session?.role === 'admin' || session?.role === 'teacher'}
          directOpen
          onBackToHub={() => setViewMode('hub')}
        />
      )}

      {/* ==================== 1. សៀវភៅតាមដានការសិក្សា (STUDENT TRACKING BOOK) ==================== */}
      {viewMode === 'report' && activeReport === 'tracking_book' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs no-print">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
              <AppSelect
                value={selectedPeriodId}
                onChange={setSelectedPeriodId}
                title="ជ្រើសរើសខែ / ឆមាស"
                options={SCORE_PERIODS.map((p) => ({
                  value: p.id,
                  label: p.label,
                  group: getScorePeriodGroupLabel(p),
                }))}
                className="w-full sm:w-auto max-w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-950"
              />

              <AppSelect
                value={selectedStudentId}
                onChange={setSelectedStudentId}
                title="ជ្រើសសិស្សសម្រាប់បោះពុម្ព"
                searchable
                options={[
                  {
                    value: 'first',
                    label: `ជ្រើសសិស្សម្នាក់ (${activeStudents[0]?.fullNameKh || ''})`,
                    group: 'ជម្រើសរហ័ស',
                  },
                  {
                    value: 'all',
                    label: `បោះពុម្ពទាំងអស់ក្នុងថ្នាក់ (${activeStudents.length} នាក់)`,
                    group: 'ជម្រើសរហ័ស',
                  },
                  ...activeStudents.map((s) => ({
                    value: s.id,
                    label: `${s.studentCode} • ${s.fullNameKh}`,
                    group: 'បញ្ជីសិស្ស',
                  })),
                ]}
                className="w-full sm:w-auto max-w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {selectedStudentId !== 'all' && resolvedSingleStudent && (
                <>
                  <button
                    onClick={() => {
                      const res = periodCalc.results.find((r) => r.student.id === resolvedSingleStudent.id);
                      if (res) copyTrackingSummaryForTelegram(res);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs font-bold text-sky-800"
                  >
                    <Copy className="h-3.5 w-3.5" /> ផ្ញើ Telegram
                  </button>
                  <button
                    disabled={downloadingPng}
                    onClick={() =>
                      handleDownloadPng(
                        `សៀវភៅតាមដាន_${resolvedSingleStudent.fullNameKh}_${periodLabel}`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white"
                  >
                    <ImageDown className="h-3.5 w-3.5" /> PNG
                  </button>
                </>
              )}
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print A4
              </button>
            </div>
          </div>

          <div className="space-y-6">
            {activeStudents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                មិនទាន់មានសិស្សនៅក្នុង {activeClass.name} ទេ។ សូមបញ្ចូលបញ្ជីសិស្សជាមុនសិន។
              </div>
            ) : (
            (selectedStudentId === 'all'
              ? periodCalc.results
              : periodCalc.results.filter((r) => r.student.id === resolvedSingleStudent?.id)
            ).map((res, idx, arr) => {
              const att = attByStudent.get(res.student.id);
              const comment =
                res.comment || generateSmartTeacherComment(res.grade.letter, att?.absent || 0);
              return (
                <div
                  key={res.student.id}
                  ref={idx === 0 ? exportCardRef : undefined}
                  className={`rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs print-area ${
                    idx < arr.length - 1 ? 'page-break' : ''
                  }`}
                >
                  <OfficialSchoolHeader
                    settings={db.settings}
                    title={`សៀវភៅតាមដានការសិក្សា — ${periodLabel}`}
                    subtitle={`${activeClass.name} (${TRACK_LABEL_MAP[activeClass.track]}) • បន្ទប់ ${activeClass.roomNumber}`}
                  />

                  {/* Student Info Strip */}
                  <div className="flex items-center gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5 mb-4">
                    <img
                      src={resolveStudentAvatarUrl(res.student.photoUrl, res.student.fullNameKh, res.student.gender, res.rank)}
                      alt={res.student.fullNameKh}
                      className="h-16 w-16 rounded-xl object-cover border-2 border-white shadow-xs shrink-0"
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-xs flex-1">
                      <p>
                        គោត្តនាម-នាម៖ <strong className="text-indigo-950">{res.student.fullNameKh}</strong>
                      </p>
                      <p>
                        អត្តលេខ៖ <strong>{res.student.studentCode}</strong>
                      </p>
                      <p>
                        ភេទ៖ <strong>{res.student.gender}</strong>
                      </p>
                      <p>
                        ថ្ងៃកំណើត៖ <strong>{formatIsoDobToDmy(res.student.dob) || '—'}</strong>
                      </p>
                      <p>
                        អាកប្បកិរិយា៖ <strong>{res.student.conductGrade || 'ល្អណាស់'}</strong>
                      </p>
                      <p>
                        អវត្តមាន៖{' '}
                        <strong className="text-rose-700">
                          ច្បាប់ {att?.permission || 0} • អត់ {att?.absent || 0} • យឺត {att?.late || 0}
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* Subject Scores Table */}
                  <table className="w-full text-xs border-collapse mb-4">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700">
                        <th className="p-2 border border-slate-300 text-center w-10">ល.រ</th>
                        <th className="p-2 border border-slate-300 text-left">មុខវិជ្ជា</th>
                        <th className="p-2 border border-slate-300 text-center">ពិន្ទុអតិបរមា</th>
                        <th className="p-2 border border-slate-300 text-center">ពិន្ទុទទួលបាន</th>
                        <th className="p-2 border border-slate-300 text-center">វាយតម្លៃ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeClass.subjects
                        .filter(
                          (sub) =>
                            !sub.isScheduleOnly &&
                            sub.maxScore > 0 &&
                            !sub.isSubComponentOf &&
                            (periodCalc.stats.activeSubjectIds.includes(sub.id) ||
                              (res.scoresBySubject[sub.id] !== null &&
                                res.scoresBySubject[sub.id] !== undefined))
                        )
                        .map((sub, sIdx) => {
                        const sc = res.scoresBySubject[sub.id];
                        const effMax = sub.maxScore > 0 ? sub.maxScore : 50;
                        const passed = sc !== null && sc >= effMax / 2;
                        return (
                          <tr key={sub.id}>
                            <td className="p-1.5 border border-slate-200 text-center">{sIdx + 1}</td>
                            <td className="p-1.5 border border-slate-200 font-semibold">{sub.name}</td>
                            <td className="p-1.5 border border-slate-200 text-center">{effMax}</td>
                            <td className="p-1.5 border border-slate-200 text-center font-extrabold text-indigo-950">
                              {sc !== null && sc !== undefined ? sc : '—'}
                            </td>
                            <td className="p-1.5 border border-slate-200 text-center">
                              {sc !== null && sc !== undefined ? (
                                <span
                                  className={`font-bold ${
                                    passed ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  {passed ? 'ជាប់' : 'ខ្សោយ'}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Summary Result Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4 text-center">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                      <p className="text-[10px] text-slate-500">ពិន្ទុសរុប</p>
                      <p className="text-base font-extrabold text-slate-900">
                        {res.totalScore} / {res.maxPossibleScore}
                      </p>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-2.5">
                      <p className="text-[10px] text-indigo-600">មធ្យមភាគ</p>
                      <p className="text-base font-extrabold text-indigo-900">
                        {res.average.toFixed(2)} / {periodCalc.stats.scaleMax}
                      </p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                      <p className="text-[10px] text-amber-700">ចំណាត់ថ្នាក់</p>
                      <p className="text-base font-extrabold text-amber-900">
                        លេខ {res.rank ?? '—'} / {periodCalc.stats.gradedStudents}
                      </p>
                    </div>
                    <div className={`rounded-xl border p-2.5 ${res.grade.badgeClass}`}>
                      <p className="text-[10px] opacity-80">និទ្ទេស</p>
                      <p className="text-base font-extrabold">
                        {res.grade.letter} ({res.grade.khmerLabel})
                      </p>
                    </div>
                  </div>

                  {/* Teacher & Parent Remarks */}
                  <div className="rounded-xl border border-slate-200 p-3 text-xs space-y-2 mb-5">
                    <p>
                      <strong>មតិយោបល់គ្រូទទួលបន្ទុកថ្នាក់៖</strong> {comment}
                    </p>
                    <p className="text-slate-500 border-t border-dashed border-slate-200 pt-2">
                      <strong>មតិ និងហត្ថលេខាអាណាព្យាបាលសិស្ស៖</strong>{' '}
                      ....................................................................................................................
                    </p>
                  </div>

                  <OfficialSignatureFooter
                    settings={db.settings}
                    homeroomTeacher={activeClass.homeroomTeacher}
                  />
                </div>
              );
            })
            )}
          </div>
        </div>
      )}

      {/* ==================== 2. សៀវភៅសិក្ខាគារិក (CUMULATIVE ACADEMIC RECORD) ==================== */}
      {viewMode === 'report' && activeReport === 'sikkha_karik' && !resolvedSingleStudent && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
          មិនទាន់មានសិស្សនៅក្នុង {activeClass.name} សម្រាប់បង្ហាញសៀវភៅសិក្ខាគារិកទេ។
        </div>
      )}
      {viewMode === 'report' && activeReport === 'sikkha_karik' && resolvedSingleStudent && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs no-print">
            <AppSelect
              value={resolvedSingleStudent.id}
              onChange={setSelectedStudentId}
              title="ជ្រើសសិស្ស (សិក្ខាគារិក)"
              searchable
              options={activeStudents.map((s) => ({
                value: s.id,
                label: `${s.studentCode} • ${s.fullNameKh}`,
              }))}
              className="w-full sm:w-auto max-w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-950"
            />

            <div className="flex items-center gap-2">
              {!isReadOnlyViewer && (
                <button
                  onClick={() => setAddingPrior((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-800"
                >
                  <Plus className="h-3.5 w-3.5" /> បន្ថែមប្រវត្តិឆ្នាំមុន
                </button>
              )}
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print A4 សិក្ខាគារិក
              </button>
            </div>
          </div>

          {addingPrior && !isReadOnlyViewer && (
            <form
              onSubmit={handleAddPriorTranscript}
              className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 no-print"
            >
              <h4 className="text-xs font-extrabold text-indigo-950">
                បន្ថែមប្រវត្តិសិក្សាឆ្នាំមុនសម្រាប់ {resolvedSingleStudent.fullNameKh}
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={priorForm.academicYear}
                  onChange={(e) => setPriorForm({ ...priorForm, academicYear: e.target.value })}
                  placeholder="ឆ្នាំសិក្សា (ឧ. ២០២៥-២០២៦)"
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={priorForm.gradeLevel}
                  onChange={(e) => setPriorForm({ ...priorForm, gradeLevel: e.target.value })}
                  placeholder="កម្រិតថ្នាក់ (ឧ. ថ្នាក់ទី ១១)"
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  value={priorForm.sem1Average}
                  onChange={(e) => setPriorForm({ ...priorForm, sem1Average: Number(e.target.value) })}
                  placeholder="ម.ឆមាស១"
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  value={priorForm.sem2Average}
                  onChange={(e) => setPriorForm({ ...priorForm, sem2Average: Number(e.target.value) })}
                  placeholder="ម.ឆមាស២"
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  value={priorForm.rank}
                  onChange={(e) => setPriorForm({ ...priorForm, rank: Number(e.target.value) })}
                  placeholder="ចំណាត់ថ្នាក់"
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <AppSelect
                  value={priorForm.conduct}
                  onChange={(v) =>
                    setPriorForm({ ...priorForm, conduct: v as ConductGrade })
                  }
                  title="អាកប្បកិរិយា"
                  options={CONDUCT_GRADE_OPTIONS.map((c) => ({
                    value: c,
                    label: `អាកប្បកិរិយា៖ ${c}`,
                  }))}
                  className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <AppSelect
                  value={priorForm.outcome}
                  onChange={(v) =>
                    setPriorForm({
                      ...priorForm,
                      outcome: v as PriorYearTranscript['outcome'],
                    })
                  }
                  title="លទ្ធផលឆ្នាំសិក្សា"
                  options={[
                    { value: 'ឡើងថ្នាក់', label: 'ឡើងថ្នាក់' },
                    { value: 'ត្រួតថ្នាក់', label: 'ត្រួតថ្នាក់' },
                    { value: 'បញ្ចប់វិទ្យាល័យ', label: 'បញ្ចប់វិទ្យាល័យ' },
                  ]}
                  className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  រក្សាទុកឆ្នាំមុន
                </button>
              </div>
            </form>
          )}

          {(() => {
            const stu = resolvedSingleStudent;
            const currentAnnualRow = annualCalc.rows.find((r) => r.student.id === stu.id);
            const currentSubjectBreakdown = calculateStudentSubjectAnnualBreakdown(
              activeClass,
              stu.id,
              db.scoreSheets
            );
            const priorRows = db.priorTranscripts
              .filter((p) => p.studentId === stu.id)
              .sort((a, b) => a.academicYear.localeCompare(b.academicYear));
            const stuAtt = attByStudent.get(stu.id);

            return (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs print-area space-y-5">
                <OfficialSchoolHeader
                  settings={db.settings}
                  title="សៀវភៅសិក្ខាគារិកកម្រិតមធ្យមសិក្សាទុតិយភូមិ"
                  subtitle={`អត្តលេខសិស្ស៖ ${stu.studentCode} ${stu.bemisCode ? `• BEMIS: ${stu.bemisCode}` : ''}`}
                />

                {/* Section 1: Biographical Info */}
                <div className="border border-slate-300 rounded-xl p-4">
                  <h3 className="font-moul text-xs text-indigo-950 mb-3">
                    ១. ប្រវត្តិរូបសង្ខេបរបស់សិស្ស
                  </h3>
                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    <img
                      src={resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender)}
                      alt={stu.fullNameKh}
                      className="h-28 w-24 rounded-xl object-cover border-2 border-slate-200 shrink-0"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs flex-1">
                      <p>គោត្តនាម-នាម៖ <strong>{stu.fullNameKh}</strong></p>
                      <p>អក្សរឡាតាំង៖ <strong>{stu.fullNameEn || '—'}</strong></p>
                      <p>ភេទ៖ <strong>{stu.gender}</strong> • សញ្ជាតិ៖ <strong>{stu.nationality || 'ខ្មែរ'}</strong></p>
                      <p>ថ្ងៃខែឆ្នាំកំណើត៖ <strong>{formatIsoDobToDmy(stu.dob) || '—'}</strong></p>
                      <p>
                        ទីកន្លែងកំណើត៖{' '}
                        <strong>
                          {composeKhmerLocation(
                            stu.pobVillage,
                            stu.pobCommune,
                            stu.pobDistrict,
                            stu.pob
                          ) || '—'}
                        </strong>
                      </p>
                      <p>សាលាដើម៖ <strong>{stu.previousSchool || db.settings.schoolName}</strong></p>
                      <p>ឪពុក៖ <strong>{stu.fatherName || '—'}</strong> ({stu.fatherJob || '—'})</p>
                      <p>ម្ដាយ៖ <strong>{stu.motherName || '—'}</strong> ({stu.motherJob || '—'})</p>
                      <p className="sm:col-span-2">
                        អាសយដ្ឋានបច្ចុប្បន្ន៖{' '}
                        <strong>
                          {composeKhmerLocation(
                            stu.addrVillage,
                            stu.addrCommune,
                            stu.addrDistrict,
                            stu.address
                          ) || '—'}
                        </strong>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Section 2: Multi-Year High School Record (Grade 10 -> 11 -> 12) */}
                <div>
                  <h3 className="font-moul text-xs text-indigo-950 mb-2">
                    ២. ប្រវត្តិលទ្ធផលសិក្សាប្រចាំឆ្នាំតាមកម្រិតថ្នាក់ (ថ្នាក់ទី ១០ – ១២)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="p-2 border border-slate-300">ឆ្នាំសិក្សា</th>
                          <th className="p-2 border border-slate-300">កម្រិតថ្នាក់</th>
                          <th className="p-2 border border-slate-300">ផ្នែក</th>
                          <th className="p-2 border border-slate-300">ម.ឆមាស ១</th>
                          <th className="p-2 border border-slate-300">ម.ឆមាស ២</th>
                          <th className="p-2 border border-slate-300 bg-indigo-50">ប្រចាំឆ្នាំ</th>
                          <th className="p-2 border border-slate-300">លេខ/និទ្ទេស</th>
                          <th className="p-2 border border-slate-300">អវត្តមាន</th>
                          <th className="p-2 border border-slate-300">អាកប្បកិរិយា</th>
                          <th className="p-2 border border-slate-300">សេចក្ដីសម្រេច</th>
                          {!isReadOnlyViewer && (
                            <th className="p-2 border border-slate-300 no-print">លុប</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {priorRows.map((p) => (
                          <tr key={p.id}>
                            <td className="p-2 border border-slate-200 text-center">{p.academicYear}</td>
                            <td className="p-2 border border-slate-200 text-center font-bold">{p.gradeLevel}</td>
                            <td className="p-2 border border-slate-200 text-center">{p.trackLabel}</td>
                            <td className="p-2 border border-slate-200 text-center">{p.sem1Average?.toFixed(2) ?? '—'}</td>
                            <td className="p-2 border border-slate-200 text-center">{p.sem2Average?.toFixed(2) ?? '—'}</td>
                            <td className="p-2 border border-slate-200 text-center font-extrabold text-indigo-900 bg-indigo-50/40">
                              {p.annualAverage?.toFixed(2) ?? '—'}
                            </td>
                            <td className="p-2 border border-slate-200 text-center">
                              លេខ {p.rank ?? '—'} ({p.gradeLetter})
                            </td>
                            <td className="p-2 border border-slate-200 text-center">
                              P:{p.absentPermission} / A:{p.absentUnexcused}
                            </td>
                            <td className="p-2 border border-slate-200 text-center">{p.conduct}</td>
                            <td className="p-2 border border-slate-200 text-center font-bold text-emerald-700">
                              {p.outcome}
                            </td>
                            {!isReadOnlyViewer && (
                              <td className="p-2 border border-slate-200 text-center no-print">
                                <button
                                  onClick={() => onDeletePriorTranscript(p.id)}
                                  className="text-rose-500 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5 mx-auto" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}

                        {/* Live Current Year Row */}
                        <tr className="bg-amber-50/40">
                          <td className="p-2 border border-slate-200 text-center font-bold">
                            {activeClass.academicYear}
                          </td>
                          <td className="p-2 border border-slate-200 text-center font-extrabold">
                            {activeClass.name}
                          </td>
                          <td className="p-2 border border-slate-200 text-center">
                            {TRACK_LABEL_MAP[activeClass.track]}
                          </td>
                          <td className="p-2 border border-slate-200 text-center">
                            {currentAnnualRow?.sem1Average?.toFixed(2) ?? '—'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center">
                            {currentAnnualRow?.sem2Average?.toFixed(2) ?? '—'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center font-extrabold text-indigo-900 bg-indigo-50/60">
                            {currentAnnualRow?.annualAverage?.toFixed(2) ?? '—'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center font-bold">
                            {currentAnnualRow?.hasData
                              ? `លេខ ${currentAnnualRow.rank ?? '—'} (${currentAnnualRow.grade.letter})`
                              : '—'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center">
                            P:{stuAtt?.permission || 0} / A:{stuAtt?.absent || 0}
                          </td>
                          <td className="p-2 border border-slate-200 text-center">
                            {stu.conductGrade || 'ល្អណាស់'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center font-extrabold text-emerald-700">
                            {currentAnnualRow?.outcome || '—'}
                          </td>
                          {!isReadOnlyViewer && (
                            <td className="p-2 border border-slate-200 text-center text-[10px] text-slate-400 no-print">
                              ឆ្នាំនេះ
                            </td>
                          )}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Section 3: Subject-by-Subject Transcript for Current Year */}
                <div>
                  <h3 className="font-moul text-xs text-indigo-950 mb-2">
                    ៣. តារាងពិន្ទុលម្អិតតាមមុខវិជ្ជា — {activeClass.name} ({activeClass.academicYear})
                  </h3>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700">
                        <th className="p-2 border border-slate-300 w-10">ល.រ</th>
                        <th className="p-2 border border-slate-300 text-left">មុខវិជ្ជា</th>
                        <th className="p-2 border border-slate-300">ពិន្ទុពេញ</th>
                        <th className="p-2 border border-slate-300">ឆមាសទី ១</th>
                        <th className="p-2 border border-slate-300">ឆមាសទី ២</th>
                        <th className="p-2 border border-slate-300 bg-indigo-50">មធ្យមភាគប្រចាំឆ្នាំ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentSubjectBreakdown.map((sub, idx) => (
                        <tr key={sub.subjectId}>
                          <td className="p-1.5 border border-slate-200 text-center">{idx + 1}</td>
                          <td className="p-1.5 border border-slate-200 font-semibold">{sub.subjectName}</td>
                          <td className="p-1.5 border border-slate-200 text-center">{sub.maxScore}</td>
                          <td className="p-1.5 border border-slate-200 text-center">
                            {sub.sem1Score !== null ? sub.sem1Score.toFixed(2) : '—'}
                          </td>
                          <td className="p-1.5 border border-slate-200 text-center">
                            {sub.sem2Score !== null ? sub.sem2Score.toFixed(2) : '—'}
                          </td>
                          <td className="p-1.5 border border-slate-200 text-center font-extrabold text-indigo-950 bg-indigo-50/40">
                            {sub.annualScore !== null ? sub.annualScore.toFixed(2) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <OfficialSignatureFooter
                  settings={db.settings}
                  homeroomTeacher={activeClass.homeroomTeacher}
                />
              </div>
            );
          })()}
        </div>
      )}

      {/* ==================== 3. ស្ថានភាពចូលរៀន និងវត្តមានប្រចាំខែ ==================== */}
      {viewMode === 'report' && activeReport === 'enrollment' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs no-print">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">ចម្រោះខែវត្តមាន៖</span>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  exportEnrollmentAndAttendanceToExcel(
                    activeClass,
                    enrollmentStats,
                    attSummary.rows,
                    monthFilter || 'ទាំងអស់'
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
              </button>
              <button
                type="button"
                onClick={() => setPrintModalTarget('enrollment')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <Printer className="h-3.5 w-3.5" />
                <span>កំណត់ & Print A4</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs print-area space-y-5">
            <OfficialSchoolHeader
              settings={db.settings}
              title={enrollmentPrintTitle}
              subtitle={enrollmentPrintSubtitle}
            />
            {renderEnrollmentBody(false)}
            <OfficialSignatureFooter
              settings={db.settings}
              homeroomTeacher={activeClass.homeroomTeacher}
            />
          </div>
        </div>
      )}

      {/* ==================== 4. របាយការណ៍ដំណាច់ឆ្នាំសិក្សា ==================== */}
      {viewMode === 'report' && activeReport === 'year_end' && (
        <div className="space-y-3">
          <div className="flex justify-end gap-2 no-print">
            <button
              onClick={() => exportAnnualSummaryToExcel(activeClass, annualCalc.rows, subjectAnalysis)}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" /> Excel ដំណាច់ឆ្នាំ
            </button>
            <button
              type="button"
              onClick={() => setPrintModalTarget('year_end')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <Printer className="h-3.5 w-3.5" />
              <span>កំណត់ & Print A4</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs print-area space-y-5">
            <OfficialSchoolHeader
              settings={db.settings}
              title={yearEndPrintTitle}
              subtitle={yearEndPrintSubtitle}
            />
            {renderYearEndBody(false)}
            <OfficialSignatureFooter
              settings={db.settings}
              homeroomTeacher={activeClass.homeroomTeacher}
            />
          </div>
        </div>
      )}

      {/* ==================== 5. របាយការណ៍ការងារគ្រូទទួលបន្ទុកថ្នាក់ ==================== */}
      {viewMode === 'report' && activeReport === 'homeroom_narrative' && (
        <div className="space-y-4">
          {isReadOnlyViewer ? (
            <div className="flex justify-end no-print">
              <button
                type="button"
                onClick={() => setPrintModalTarget('homeroom_narrative')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <Printer className="h-3.5 w-3.5" />
                <span>កំណត់ & Print A4</span>
              </button>
            </div>
          ) : (
            /* Mobile Editable Form */
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                កែសម្រួលខ្លឹមសាររបាយការណ៍ការងារគ្រូបន្ទុកថ្នាក់
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    onSaveHomeroomReport({ ...narrativeForm, updatedAt: new Date().toISOString() });
                    setCopiedMsg('បានរក្សាទុករបាយការណ៍គ្រូបន្ទុកថ្នាក់រួចរាល់!');
                    setTimeout(() => setCopiedMsg(''), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                >
                  <Save className="h-3.5 w-3.5" /> រក្សាទុក
                </button>
                <button
                  type="button"
                  onClick={() => setPrintModalTarget('homeroom_narrative')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <Printer className="h-3.5 w-3.5" />
                  <span>កំណត់ & Print A4</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">ឈ្មោះវគ្គរបាយការណ៍</label>
                <input
                  type="text"
                  value={narrativeForm.periodLabel}
                  onChange={(e) => setNarrativeForm({ ...narrativeForm, periodLabel: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">ចំនួនដងប្រជុំអាណាព្យាបាល</label>
                <input
                  type="number"
                  min={0}
                  value={narrativeForm.parentMeetingsCount}
                  onChange={(e) =>
                    setNarrativeForm({ ...narrativeForm, parentMeetingsCount: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">១. សភាពការណ៍រួមរបស់ថ្នាក់</label>
                <textarea
                  rows={2}
                  value={narrativeForm.generalSituation}
                  onChange={(e) => setNarrativeForm({ ...narrativeForm, generalSituation: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">២. ការគ្រប់គ្រងវិន័យ និងអាកប្បកិរិយាសិស្ស</label>
                <textarea
                  rows={2}
                  value={narrativeForm.disciplineSummary}
                  onChange={(e) => setNarrativeForm({ ...narrativeForm, disciplineSummary: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">៣. កិច្ចសហការជាមួយអាណាព្យាបាល</label>
                <textarea
                  rows={2}
                  value={narrativeForm.parentMeetingsNote}
                  onChange={(e) =>
                    setNarrativeForm({ ...narrativeForm, parentMeetingsNote: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">៤. វិធានការជួយបំប៉នសិស្សរៀនខ្សោយ</label>
                <textarea
                  rows={2}
                  value={narrativeForm.supportForWeakStudents}
                  onChange={(e) =>
                    setNarrativeForm({ ...narrativeForm, supportForWeakStudents: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">៥. បញ្ហាប្រឈម</label>
                <textarea
                  rows={2}
                  value={narrativeForm.challenges}
                  onChange={(e) => setNarrativeForm({ ...narrativeForm, challenges: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">៦. សំណូមពរ និងទិសដៅបន្ត</label>
                <textarea
                  rows={2}
                  value={narrativeForm.recommendations}
                  onChange={(e) =>
                    setNarrativeForm({ ...narrativeForm, recommendations: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>
          </div>
          )}

          {/* Official Printable A4 Document */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs print-area space-y-4 text-sm leading-relaxed">
            <OfficialSchoolHeader
              settings={db.settings}
              title={narrativePrintTitle}
              subtitle={narrativePrintSubtitle}
            />
            {renderNarrativeBody()}
            <OfficialSignatureFooter
              settings={db.settings}
              homeroomTeacher={activeClass.homeroomTeacher}
            />
          </div>
        </div>
      )}

      {/* ==================== 6. តារាងកិត្តិយស & ប័ណ្ណសរសើរសិស្សពូកែ ==================== */}
      {viewMode === 'report' &&
        (activeReport === 'honor_roll' || activeReport === 'honor_roll_sem') && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs no-print">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                <button
                  onClick={() => setHonorMode('poster')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    honorMode === 'poster' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                  }`}
                >
                  តារាងកិត្តិយស
                </button>
                <button
                  onClick={() => setHonorMode('certificate')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    honorMode === 'certificate' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                  }`}
                >
                  ប័ណ្ណសរសើរ
                </button>
              </div>

              <AppSelect
                value={honorSource}
                onChange={setHonorSource}
                title="ជ្រើសរើសប្រភពតារាងកិត្តិយស"
                options={[
                  ...SCORE_PERIODS.map((p) => ({
                    value: p.id,
                    label: p.label,
                    group: getScorePeriodGroupLabel(p),
                  })),
                  { value: 'sem1', label: 'សរុបឆមាសទី ១', group: 'សរុបឆមាស & ប្រចាំឆ្នាំ' },
                  { value: 'sem2', label: 'សរុបឆមាសទី ២', group: 'សរុបឆមាស & ប្រចាំឆ្នាំ' },
                  { value: 'annual', label: 'សរុបប្រចាំឆ្នាំ', group: 'សរុបឆមាស & ប្រចាំឆ្នាំ' },
                ]}
                className="w-full sm:w-auto max-w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-950"
              />

              {honorMode === 'certificate' && (
                <AppSelect
                  value={certStudentId || honorRollData.items[0]?.student.id || ''}
                  onChange={setCertStudentId}
                  title="ជ្រើសសិស្សសម្រាប់ប័ណ្ណសរសើរ"
                  searchable
                  options={honorRollData.items.map((item) => ({
                    value: item.student.id,
                    label: `លេខ ${item.rank} • ${item.student.fullNameKh}`,
                  }))}
                  className="w-full sm:w-auto max-w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold"
                />
              )}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              {honorMode === 'poster' && (
                <button
                  type="button"
                  onClick={() =>
                    setPrintModalTarget(
                      activeReport === 'honor_roll_sem' ? 'honor_roll_sem' : 'honor_roll'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <Printer className="h-3.5 w-3.5" />
                  <span>កំណត់ &amp; Print A4</span>
                </button>
              )}
              <button
                disabled={downloadingPng}
                onClick={() =>
                  handleDownloadPng(
                    honorMode === 'poster'
                      ? `តារាងកិត្តិយស_${activeClass.name}_${honorRollData.title}`
                      : `ប័ណ្ណសរសើរ_${activeClass.name}`
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-indigo-950"
              >
                <ImageDown className="h-3.5 w-3.5" /> ទាញយក PNG
              </button>
              {honorMode === 'certificate' && (
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
              )}
            </div>
          </div>

          {honorMode === 'poster' && (
            <HonorRollControls config={honorConfig} onChange={patchHonorConfig} />
          )}

          {honorMode === 'poster' ? (
            <div className="overflow-x-auto pb-2">
              <div
                ref={exportCardRef}
                className="mx-auto w-full max-w-[794px] rounded-lg border border-slate-200 bg-white shadow-lg print-area overflow-hidden"
              >
                <HonorRollSheet
                  items={honorRollData.items}
                  title={honorRollData.title}
                  classNameLabel={activeClass.name}
                  academicYearLabel={activeClass.academicYear}
                  scaleMax={honorRollData.scaleMax}
                  cfg={createDefaultPrintConfig(db.settings, {
                    customTitle: honorRollData.title,
                    homeroomTeacher: resolvedTeacherName,
                    teacherPhone: resolvedTeacherPhone,
                  })}
                  honorConfig={honorConfig}
                  homeroomTeacher={resolvedTeacherName}
                  teacherPhone={resolvedTeacherPhone}
                />
              </div>
            </div>
          ) : (
            (() => {
              const target =
                honorRollData.items.find((i) => i.student.id === certStudentId) ||
                honorRollData.items[0];
              if (!target) {
                return (
                  <p className="text-center text-xs text-slate-500 py-8">
                    មិនទាន់មានទិន្នន័យពិន្ទុសម្រាប់ចេញប័ណ្ណសរសើរទេ។
                  </p>
                );
              }
              return (
                <div
                  ref={exportCardRef}
                  className="mx-auto max-w-3xl rounded-2xl border-[6px] border-double border-amber-500 bg-gradient-to-br from-amber-50/60 via-white to-indigo-50/40 p-7 sm:p-10 text-center shadow-xl print-area space-y-4"
                >
                  <p className="font-moul text-sm text-indigo-950">ព្រះរាជាណាចក្រកម្ពុជា</p>
                  <p className="font-moul text-xs text-indigo-900">ជាតិ សាសនា ព្រះមហាក្សត្រ</p>
                  <p className="text-xs font-bold text-slate-600">{db.settings.schoolName}</p>

                  <div className="py-2">
                    <Award className="h-12 w-12 mx-auto text-amber-500 mb-1" />
                    <h2 className="font-moul text-2xl sm:text-3xl text-amber-700">ប័ណ្ណសរសើរ</h2>
                    <p className="text-xs font-bold text-slate-500 mt-1">
                      សូមផ្ដល់ជូនសិស្សពូកែឆ្នើម {honorRollData.title}
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={resolveStudentAvatarUrl(target.student.photoUrl, target.student.fullNameKh, target.student.gender, target.rank)}
                      alt={target.student.fullNameKh}
                      className="h-20 w-20 rounded-2xl object-cover border-4 border-amber-400 shadow-md"
                    />
                    <h3 className="font-moul text-xl sm:text-2xl text-indigo-950">
                      {target.student.fullNameKh}
                    </h3>
                    <p className="text-sm text-slate-700 max-w-lg leading-relaxed">
                      ជាសិស្ស <strong>{activeClass.name}</strong> ({TRACK_LABEL_MAP[activeClass.track]}) ឆ្នាំសិក្សា{' '}
                      <strong>{activeClass.academicYear}</strong> ដែលបានខិតខំប្រឹងប្រែងរៀនសូត្រទទួលបាន{' '}
                      <strong className="text-indigo-900">ចំណាត់ថ្នាក់លេខ {target.rank}</strong> មធ្យមភាគ{' '}
                      <strong className="text-emerald-700">{target.average.toFixed(2)}</strong> និទ្ទេស{' '}
                      <strong className="text-amber-700">
                        {target.grade.letter} ({target.grade.khmerLabel})
                      </strong>
                      ។
                    </p>
                  </div>

                  <OfficialSignatureFooter
                    settings={db.settings}
                    homeroomTeacher={activeClass.homeroomTeacher}
                  />
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* ==================== 7. ស្ថិតិសិស្សតាមអាយុ និងស្ថានភាពសង្គម ==================== */}
      {viewMode === 'report' && activeReport === 'age_social' && (
        <div className="space-y-3">
          {isGuest && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-[11px] font-semibold text-amber-900 no-print">
              កំណត់ចំណាំ៖ ទិន្នន័យថ្ងៃខែឆ្នាំកំណើត និងស្ថានភាពសង្គមសិស្សត្រូវបានលាក់ជាសម្ងាត់សម្រាប់គណនីភ្ញៀវ។
            </div>
          )}
          <div className="flex justify-end gap-2 no-print">
            <button
              onClick={() => exportAgeAndSocialStatsToExcel(activeClass, ageDistribution, allClassStudents)}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={() => setPrintModalTarget('age_social')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <Printer className="h-3.5 w-3.5" />
              <span>កំណត់ & Print A4</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xs print-area space-y-5">
            <OfficialSchoolHeader
              settings={db.settings}
              title={ageSocialPrintTitle}
              subtitle={ageSocialPrintSubtitle}
            />
            {renderAgeSocialBody()}
            <OfficialSignatureFooter
              settings={db.settings}
              homeroomTeacher={activeClass.homeroomTeacher}
            />
          </div>
        </div>
      )}

      {printModalTarget && (() => {
        if (printModalTarget === 'honor_roll' || printModalTarget === 'honor_roll_sem') {
          const isMonthlyHonor = printModalTarget === 'honor_roll';
          return (
            <GlobalPrintModal
              open
              onClose={() => setPrintModalTarget(null)}
              settings={db.settings}
              scope={`${printModalTarget}_${activeClass.id}_${honorSource}`}
              docType={printModalTarget}
              periodDateKey={
                isMonthlyHonor && honorSource !== 'sem1' && honorSource !== 'sem2' && honorSource !== 'annual'
                  ? { academicYearId: db.activeAcademicYearId, periodId: honorSource }
                  : undefined
              }
              canEdit={session?.role === 'admin' || session?.role === 'teacher'}
              backLabel="កាត"
              rowCount={honorRollData.items.length || 5}
              defaultTitle={honorRollData.title}
              defaultSubtitle={`${activeClass.name} • ឆ្នាំសិក្សា ${activeClass.academicYear}`}
              defaultPaperSize="A4"
              defaultOrientation="portrait"
              defaultColumnMode="single"
              defaultVerticalHeaders={false}
              hideColumnMode
              liveData={[
                { key: 'class_name', label: 'ថ្នាក់', group: 'សាលា & ថ្នាក់', value: activeClass.name },
                { key: 'period_label', label: 'កាលបរិច្ឆេទ/ខែ', group: 'របាយការណ៍ & ថ្ងៃខែ', value: honorRollData.title },
                { key: 'academic_year', label: 'ឆ្នាំសិក្សា', group: 'សាលា & ថ្នាក់', value: activeClass.academicYear },
                { key: 'passed_count', label: 'សិស្សកិត្តិយស', group: 'សិស្ស & ភេទ', value: String(honorRollData.items.length) },
              ]}
              homeroomTeacher={resolvedTeacherName}
              teacherPhone={resolvedTeacherPhone}
              exportFileName={`honor-roll-${activeClass.name}-${honorSource}`}
              extraPanelSection={({ cfg, patchCfg, applyFullFrame }) => {
                const studioHonorCfg = normalizeHonorRollConfig(cfg.honorRollConfig || honorConfig);
                return (
                  <HonorRollControls
                    compact
                    config={studioHonorCfg}
                    onChange={(patch) => {
                      const next = normalizeHonorRollConfig({ ...studioHonorCfg, ...patch });
                      patchHonorConfig(patch);
                      patchCfg({ honorRollConfig: next });
                    }}
                    onSelectR2Frame={(asset) => {
                      const next = normalizeHonorRollConfig({ ...studioHonorCfg, frameMode: 'r2_only' });
                      patchHonorConfig({ frameMode: 'r2_only' });
                      patchCfg({ honorRollConfig: next });
                      applyFullFrame(asset);
                    }}
                  />
                );
              }}
              renderContent={(cfg) => (
                <HonorRollSheet
                  items={honorRollData.items}
                  title={honorRollData.title}
                  classNameLabel={activeClass.name}
                  academicYearLabel={activeClass.academicYear}
                  scaleMax={honorRollData.scaleMax}
                  cfg={cfg}
                  honorConfig={cfg.honorRollConfig || honorConfig}
                  homeroomTeacher={resolvedTeacherName}
                  teacherPhone={resolvedTeacherPhone}
                />
              )}
            />
          );
        }

        const meta =
          printModalTarget === 'enrollment'
            ? {
                title: enrollmentPrintTitle,
                subtitle: enrollmentPrintSubtitle,
                rowCount: attSummary.rows.length + 10,
                exportFileName: `${activeClass.name}-enrollment`,
                body: () => renderEnrollmentBody(true),
              }
            : printModalTarget === 'year_end'
            ? {
                title: yearEndPrintTitle,
                subtitle: yearEndPrintSubtitle,
                rowCount: annualCalc.rows.length + 12,
                exportFileName: `${activeClass.name}-year-end`,
                body: () => renderYearEndBody(true),
              }
            : printModalTarget === 'homeroom_narrative'
            ? {
                title: narrativePrintTitle,
                subtitle: narrativePrintSubtitle,
                rowCount: 16,
                exportFileName: `${activeClass.name}-homeroom-narrative`,
                body: () => renderNarrativeBody(),
              }
            : {
                title: ageSocialPrintTitle,
                subtitle: ageSocialPrintSubtitle,
                rowCount: ageDistribution.length + SOCIAL_STATUS_OPTIONS.length + 4,
                exportFileName: `${activeClass.name}-age-social`,
                body: () => renderAgeSocialBody(),
              };

        return (
          <GlobalPrintModal
            open
            onClose={() => setPrintModalTarget(null)}
            settings={db.settings}
            scope={`report_${printModalTarget}_${activeClass.id}`}
            docType={`report_${printModalTarget}`}
            canEdit={session?.role === 'admin' || session?.role === 'teacher'}
            backLabel="កាត"
            rowCount={meta.rowCount}
            defaultTitle={meta.title}
            defaultSubtitle={meta.subtitle}
            defaultOrientation="portrait"
            defaultColumnMode="single"
            defaultVerticalHeaders={false}
            hideColumnMode
            liveData={([
              ...buildResultLiveDataFields(
                {
                  className: activeClass.name,
                  gradeLevel: activeClass.gradeLevel,
                  trackLabel: TRACK_LABEL_MAP[activeClass.track],
                  periodLabel: `ប្រចាំឆ្នាំ ${activeClass.academicYear}`,
                  totalStudentsLabel: 'សិស្សកំពុងសិក្សា',
                  averageLabel: 'មធ្យមប្រចាំឆ្នាំ',
                  passedLabel: 'សិស្សឡើងថ្នាក់',
                  passRateLabel: 'អត្រាជាប់ប្រចាំឆ្នាំ',
                  failedLabel: 'សិស្សត្រួតថ្នាក់',
                  totalCoefficient: annualCalc.stats.totalCoefficient,
                  totalSubjects: subjectAnalysis.length,
                },
                annualDetailedStats,
                subjectAnalysis
              ),
              { key: 'initial_total', label: 'សិស្សដើមឆ្នាំ', group: 'សិស្ស & ភេទ', value: String(enrollmentStats.initialTotal) },
              { key: 'retention_rate', label: 'អត្រាគង់វង្ស', group: 'សិស្ស & ភេទ', value: `${enrollmentStats.retentionRate.toFixed(2)}%` },
              { key: 'dropout_rate', label: 'អត្រាបោះបង់', group: 'សិស្ស & ភេទ', value: `${enrollmentStats.dropoutRate.toFixed(2)}%` },
              { key: 'attendance_rate', label: 'អត្រាវត្តមានរួម', group: 'សិស្ស & ភេទ', value: `${attSummary.overallAttendanceRate.toFixed(2)}%` },
              { key: 'parent_meetings', label: 'ប្រជុំអាណាព្យាបាល', group: 'របាយការណ៍ & ថ្ងៃខែ', value: String(narrativeForm.parentMeetingsCount) },
            ] as PrintLiveDataField[])}
            liveChartData={annualChartData}
            homeroomTeacher={resolvedTeacherName}
            teacherPhone={resolvedTeacherPhone}
            exportFileName={meta.exportFileName}
            renderContent={(cfg) => (
              <div className="ks-print-body-styled">
                <OfficialPrintHeader
                  cfg={cfg}
                  fallbackTitle={meta.title}
                  fallbackSubtitle={meta.subtitle}
                />
                {meta.body()}
                <OfficialPrintFooter
                  cfg={cfg}
                  fallbackTeacherName={resolvedTeacherName}
                  fallbackTeacherPhone={resolvedTeacherPhone}
                />
              </div>
            )}
          />
        );
      })()}
    </div>
  );
};
