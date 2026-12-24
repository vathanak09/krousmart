import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Columns,
  Crown,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import { AppSelect } from './ui/SystemControls';
import {
  ActiveSession,
  AppDatabase,
  Classroom,
  ClassScoreSheet,
  PeriodGradingConfig,
  StudentExamMeta,
} from '../types';
import {
  generateSmartTeacherComment,
  getScaleMaxNumber,
  getScorePeriodGroupLabel,
  SCORE_PERIODS,
  TRACK_LABEL_MAP,
} from '../utils/constants';
import {
  downloadMonthlyScoreExcelTemplate,
  downloadSchoolMasterScoreTemplate,
  exportAnnualSummaryToExcel,
  exportPeriodScoreSheetToExcel,
  exportSemesterSummaryToExcel,
  ParsedMonthlyScoreResult,
  ParsedSchoolMasterResult,
  parseMonthlyScoresFromExcel,
  parseSchoolMasterScoresFromExcel,
} from '../utils/excelHelper';
import {
  calculateAnnualSummary,
  calculateAttendanceSummaries,
  calculatePeriodResults,
  calculateSemesterSummary,
  getEffectiveSubjectMax,
  StudentPeriodResult,
} from '../utils/grading';
import {
  compareSortValues,
  getNextSortState,
  SortHeaderButton,
  SortState,
} from './ui/TableSortHeader';
import { CoefficientMatrixModal } from './CoefficientMatrixView';
import {
  OfficialSchoolHeader,
  OfficialSignatureFooter,
} from './OfficialSchoolHeader';

interface GradebookAndReportsViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  selectedPeriodId?: string;
  onChangePeriodId?: (periodId: string) => void;
  onImportPeriodScores: (
    periodId: string,
    scores: Record<string, Record<string, number | null>>,
    comments: Record<string, string>,
    examMeta: Record<string, StudentExamMeta>,
    fileName: string,
    targetClassId?: string,
    trackAlign?: { suggestedTrack: 'science' | 'social'; suggestedPresetId: string }
  ) => void;
  onImportMultiClassPeriodScores?: (
    periodId: string,
    classPayloads: Array<{
      classId: string;
      scores: Record<string, Record<string, number | null>>;
      comments: Record<string, string>;
      examMeta: Record<string, StudentExamMeta>;
      trackAlign?: { suggestedTrack: 'science' | 'social'; suggestedPresetId: string };
    }>,
    fileName: string
  ) => void;
  onPullLatestFromDatabase?: () => Promise<{ ok: boolean; sheetsCount: number; source: string }>;
  onUpdatePeriodConfig: (
    periodId: string,
    config: PeriodGradingConfig,
    targetClassId?: string
  ) => void;
  onDeleteScoreSheets?: (target: { classId?: string; periodId?: string }) => void;
  onUpdateStudentComment: (
    periodId: string,
    studentId: string,
    comment: string
  ) => void;
  onOpenReport?: (reportKey: string) => void;
}

type InfoColKey = 'grade' | 'code' | 'gender' | 'seat' | 'room';
type ResultColKey =
  | 'eng_bonus'
  | 'total_calc'
  | 'total_actual'
  | 'average'
  | 'letter'
  | 'rank'
  | 'sem_summary';

export const GradebookAndReportsView: React.FC<GradebookAndReportsViewProps> = ({
  db,
  activeClass,
  session,
  selectedPeriodId: controlledPeriodId,
  onChangePeriodId,
  onImportPeriodScores,
  onImportMultiClassPeriodScores,
  onPullLatestFromDatabase,
  onUpdatePeriodConfig,
  onDeleteScoreSheets,
  onUpdateStudentComment,
  onOpenReport,
}) => {
  const isPureAdmin = session.role === 'admin' && !session.impersonatingFromAdmin;
  const isGuest = session.role === 'guest';
  const isReadOnlyViewer =
    session.role === 'class_leader' || session.role === 'student' || isGuest;
  const [subTab, setSubTab] = useState<'monthly_results' | 'summary'>('monthly_results');
  const [localPeriodId, setLocalPeriodId] = useState<string>('m_oct');
  const selectedPeriodId = controlledPeriodId || localPeriodId;
  const setSelectedPeriodId = (id: string) => {
    setLocalPeriodId(id);
    onChangePeriodId?.(id);
  };
  const [summaryMode, setSummaryMode] = useState<'sem1' | 'sem2' | 'annual'>('sem1');
  const [searchQuery, setSearchQuery] = useState('');
  const [periodSort, setPeriodSort] = useState<SortState<string>>({ key: 'rank', dir: 'asc' });
  const [summarySort, setSummarySort] = useState<SortState<string>>({ key: 'rank', dir: 'asc' });

  // Column Multi-Checkbox Dropdown state
  const [colDropdownOpen, setColDropdownOpen] = useState(false);
  const colDropdownRef = useRef<HTMLDivElement>(null);

  const [visibleInfoCols, setVisibleInfoCols] = useState<Record<InfoColKey, boolean>>({
    grade: false,
    code: true,
    gender: true,
    seat: false,
    room: false,
  });

  const [visibleResultCols, setVisibleResultCols] = useState<Record<ResultColKey, boolean>>({
    eng_bonus: true,
    total_calc: true,
    total_actual: true,
    average: true,
    letter: true,
    rank: true,
    sem_summary: true,
  });

  // Popup Modal for Coefficient Table + Per-Month Setting
  const [coeffModalOpen, setCoeffModalOpen] = useState(false);
  const [coeffInitialEditClass, setCoeffInitialEditClass] = useState<Classroom | null>(null);

  // Excel import preview state (single class + School Master 7-12)
  const excelFileRef = useRef<HTMLInputElement>(null);
  const masterFileRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    parsed: ParsedMonthlyScoreResult;
  } | null>(null);
  const [masterImportPreview, setMasterImportPreview] = useState<{
    fileName: string;
    parsed: ParsedSchoolMasterResult;
  } | null>(null);
  const [pullingDb, setPullingDb] = useState(false);
  const [importError, setImportError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Close column dropdown when clicking outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (colDropdownRef.current && !colDropdownRef.current.contains(e.target as Node)) {
        setColDropdownOpen(false);
      }
    };
    if (colDropdownOpen) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [colDropdownOpen]);

  const classStudents = useMemo(
    () =>
      db.students.filter(
        (s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា'
      ),
    [db.students, activeClass.id]
  );

  const currentSheet: ClassScoreSheet | undefined = useMemo(
    () =>
      db.scoreSheets.find(
        (s) => s.classId === activeClass.id && s.periodId === selectedPeriodId
      ),
    [db.scoreSheets, activeClass.id, selectedPeriodId]
  );

  const currentPeriodDef = useMemo(
    () =>
      SCORE_PERIODS.find((p) => p.id === selectedPeriodId) ||
      SCORE_PERIODS.find((p) => p.id === 'm_oct') ||
      SCORE_PERIODS[0],
    [selectedPeriodId]
  );

  const isSemesterExam = currentPeriodDef.kind === 'semester_exam';

  const periodCalc = useMemo(
    () => calculatePeriodResults(activeClass, classStudents, currentSheet),
    [activeClass, classStudents, currentSheet]
  );

  const sem1Calc = useMemo(
    () => calculateSemesterSummary(activeClass, classStudents, db.scoreSheets, 1),
    [activeClass, classStudents, db.scoreSheets]
  );

  const sem2Calc = useMemo(
    () => calculateSemesterSummary(activeClass, classStudents, db.scoreSheets, 2),
    [activeClass, classStudents, db.scoreSheets]
  );

  const annualCalc = useMemo(
    () => calculateAnnualSummary(activeClass, classStudents, db.scoreSheets),
    [activeClass, classStudents, db.scoreSheets]
  );

  const currentSemesterRowsMap = useMemo(() => {
    if (!isSemesterExam) return undefined;
    const calc = currentPeriodDef.semester === 1 ? sem1Calc : sem2Calc;
    return new Map(calc.rows.map((r) => [r.student.id, r]));
  }, [isSemesterExam, currentPeriodDef.semester, sem1Calc, sem2Calc]);

  // Which subjects actually have data in THIS period?
  const subjectsWithDataSet = useMemo(() => {
    const set = new Set<string>();
    periodCalc.results.forEach((r) => {
      Object.entries(r.scoresBySubject).forEach(([subId, val]) => {
        if (typeof val === 'number' && !Number.isNaN(val)) set.add(subId);
      });
    });
    return set;
  }, [periodCalc.results]);

  const gradableSubjects = useMemo(
    () => activeClass.subjects.filter((s) => !s.isScheduleOnly),
    [activeClass.subjects]
  );

  // Multi-checkbox visible subjects state — auto-defaults to subjects with scores in this month (or maxScore > 0)
  const [visibleSubjectIds, setVisibleSubjectIds] = useState<string[]>([]);
  const [colContextKey, setColContextKey] = useState<string>('');

  const desiredContextKey = `${activeClass.id}_${selectedPeriodId}_${subjectsWithDataSet.size}`;
  if (colContextKey !== desiredContextKey) {
    setColContextKey(desiredContextKey);
    const autoList = gradableSubjects
      .filter((s) =>
        subjectsWithDataSet.size > 0
          ? subjectsWithDataSet.has(s.id)
          : s.maxScore > 0
      )
      .map((s) => s.id);
    setVisibleSubjectIds(autoList);
  }

  const toggleVisibleSubject = (subId: string) => {
    setVisibleSubjectIds((prev) =>
      prev.includes(subId) ? prev.filter((id) => id !== subId) : [...prev, subId]
    );
  };

  const applyColumnPreset = (preset: 'auto_scored' | 'all_20' | 'summary_only') => {
    if (preset === 'auto_scored') {
      setVisibleSubjectIds(
        gradableSubjects
          .filter((s) => (subjectsWithDataSet.size > 0 ? subjectsWithDataSet.has(s.id) : s.maxScore > 0))
          .map((s) => s.id)
      );
      setVisibleInfoCols({ grade: false, code: true, gender: true, seat: false, room: false });
      setVisibleResultCols({
        eng_bonus: periodCalc.stats.englishDeductionUsed > 0,
        total_calc: true,
        total_actual: true,
        average: true,
        letter: true,
        rank: true,
        sem_summary: true,
      });
    } else if (preset === 'all_20') {
      setVisibleSubjectIds(gradableSubjects.map((s) => s.id));
      setVisibleInfoCols({ grade: true, code: true, gender: true, seat: true, room: true });
      setVisibleResultCols({
        eng_bonus: true,
        total_calc: true,
        total_actual: true,
        average: true,
        letter: true,
        rank: true,
        sem_summary: true,
      });
    } else {
      setVisibleSubjectIds([]);
      setVisibleInfoCols({ grade: false, code: false, gender: true, seat: false, room: false });
      setVisibleResultCols({
        eng_bonus: false,
        total_calc: true,
        total_actual: false,
        average: true,
        letter: true,
        rank: true,
        sem_summary: true,
      });
    }
  };

  const visibleSubjects = useMemo(
    () => gradableSubjects.filter((s) => visibleSubjectIds.includes(s.id)),
    [gradableSubjects, visibleSubjectIds]
  );

  const openCoeffModal = (editClass: Classroom | null = null) => {
    setCoeffInitialEditClass(editClass);
    setCoeffModalOpen(true);
  };

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return periodCalc.results;
    return periodCalc.results.filter(
      (r) =>
        r.student.fullNameKh.toLowerCase().includes(q) ||
        r.student.studentCode.toLowerCase().includes(q) ||
        String(r.rank || '') === q
    );
  }, [periodCalc.results, searchQuery]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2600);
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    try {
      const parsed = await parseMonthlyScoresFromExcel(file, activeClass, classStudents);
      if (parsed.matchedStudentsCount === 0) {
        setImportError(
          'រកមិនឃើញទិន្នន័យសិស្ស ឬឈ្មោះមុខវិជ្ជាដែលត្រូវគ្នាក្នុងឯកសារ Excel នេះទេ។ សូមទាញយក «គំរូ Excel» ជាមុនសិន។'
        );
        setImportPreview(null);
      } else {
        setImportPreview({ fileName: file.name, parsed });
      }
    } catch {
      setImportError('មិនអាចអានឯកសារ Excel បានទេ សូមពិនិត្យទម្រង់ .xlsx ឬ .xls។');
      setImportPreview(null);
    } finally {
      e.target.value = '';
    }
  };

  const confirmApplyExcelImport = () => {
    if (!importPreview) return;
    const { parsed, fileName } = importPreview;
    onImportPeriodScores(
      selectedPeriodId,
      parsed.scores,
      parsed.comments,
      parsed.examMeta,
      fileName,
      undefined,
      parsed.suggestedTrack && parsed.suggestedPresetId
        ? {
            suggestedTrack: parsed.suggestedTrack,
            suggestedPresetId: parsed.suggestedPresetId,
          }
        : undefined
    );
    showToast(
      `បានបញ្ចូលពិន្ទុ ${parsed.matchedStudentsCount} នាក់ (${parsed.matchedSubjectNames.length} មុខវិជ្ជា) សម្រាប់${currentPeriodDef.label}!`
    );
    setImportPreview(null);
  };

  const handleMasterExcelSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    try {
      const parsed = await parseSchoolMasterScoresFromExcel(file, db.classes, db.students);
      if (parsed.totalMatchedStudents === 0 || parsed.classesMatched.length === 0) {
        setImportError(
          'រកមិនឃើញទិន្នន័យសិស្សឬកម្រិតថ្នាក់ (៧–១២) ដែលត្រូវគ្នាក្នុងឯកសារនេះទេ។ សូមពិនិត្យជួរឈរ «ថ្នាក់ទី» និង «អត្តលេខ» ឬទាញយក «គំរូ Excel រួម»។'
        );
        setMasterImportPreview(null);
      } else {
        setMasterImportPreview({ fileName: file.name, parsed });
      }
    } catch {
      setImportError('មិនអាចអានឯកសារ Excel រួមបានទេ សូមពិនិត្យទម្រង់ .xlsx ឬ .xls។');
      setMasterImportPreview(null);
    } finally {
      e.target.value = '';
    }
  };

  const confirmApplyMasterImport = () => {
    if (!masterImportPreview) return;
    const payloads = masterImportPreview.parsed.classesMatched.map((c) => ({
      classId: c.classroom.id,
      scores: c.scores,
      comments: c.comments,
      examMeta: c.examMeta,
      ...(c.suggestedTrack && c.suggestedPresetId
        ? {
            trackAlign: {
              suggestedTrack: c.suggestedTrack,
              suggestedPresetId: c.suggestedPresetId,
            },
          }
        : {}),
    }));
    if (onImportMultiClassPeriodScores) {
      onImportMultiClassPeriodScores(selectedPeriodId, payloads, masterImportPreview.fileName);
    } else {
      payloads.forEach((p) =>
        onImportPeriodScores(
          selectedPeriodId,
          p.scores,
          p.comments,
          p.examMeta,
          masterImportPreview.fileName,
          p.classId,
          p.trackAlign
        )
      );
    }
    showToast(
      `បានរក្សាទុកពិន្ទុ ${masterImportPreview.parsed.classesMatched.length} ថ្នាក់ (${masterImportPreview.parsed.totalMatchedStudents} នាក់) ចូល Database សម្រាប់${currentPeriodDef.label}!`
    );
    setMasterImportPreview(null);
  };

  const handlePullFromDatabase = async () => {
    if (!onPullLatestFromDatabase) {
      showToast(`បានផ្ទៀងផ្ទាត់ទិន្នន័យថ្នាក់ ${activeClass.name} រួចរាល់!`);
      return;
    }
    setPullingDb(true);
    const res = await onPullLatestFromDatabase();
    setPullingDb(false);
    if (res.ok) {
      showToast(
        `បានទាញទិន្នន័យថ្នាក់ ${activeClass.name} ពី ${res.source} (${res.sheetsCount} ខែ/ឆមាស) រួចរាល់!`
      );
    } else {
      showToast('កំពុងប្រើទិន្នន័យមូលដ្ឋានចុងក្រោយក្នុងឧបករណ៍!');
    }
  };

  const handleAutoFillSmartComments = () => {
    const attSummary = calculateAttendanceSummaries(
      classStudents,
      db.attendanceRecords.filter((r) => r.classId === activeClass.id)
    );
    const attMap = new Map(attSummary.rows.map((r) => [r.student.id, r]));
    periodCalc.results.forEach((r) => {
      if (r.hasAnyScore) {
        const absA = attMap.get(r.student.id)?.absent || 0;
        onUpdateStudentComment(
          selectedPeriodId,
          r.student.id,
          generateSmartTeacherComment(r.grade.letter, absA)
        );
      }
    });
    showToast('បានបង្កើតមតិយោបល់ស្វ័យប្រវត្តិសម្រាប់សិស្សទាំងអស់រួចរាល់!');
  };

  const scaleMax = getScaleMaxNumber(activeClass.gradingScale);
  const showEngBonusCol = visibleResultCols.eng_bonus && periodCalc.stats.englishDeductionUsed > 0;
  const showSemCols = isSemesterExam && visibleResultCols.sem_summary && Boolean(currentSemesterRowsMap);

  const handlePeriodSort = (key: string) => {
    const descFirst =
      key.startsWith('sub:') ||
      key === 'eng_bonus' ||
      key === 'total_calc' ||
      key === 'total_actual' ||
      key === 'average' ||
      key === 'sem_months_avg' ||
      key === 'sem_avg';
    setPeriodSort((prev) => getNextSortState(prev, key, descFirst ? 'desc' : 'asc'));
  };

  const handleSummarySort = (key: string) => {
    const descFirst =
      key.startsWith('month:') ||
      key === 'monthsAverage' ||
      key === 'examAverage' ||
      key === 'semesterAverage' ||
      key === 'sem1Average' ||
      key === 'sem2Average' ||
      key === 'annualAverage';
    setSummarySort((prev) => getNextSortState(prev, key, descFirst ? 'desc' : 'asc'));
  };

  const effectivePeriodSort = useMemo<SortState<string>>(() => {
    if (periodSort.key.startsWith('sem_') && !showSemCols) {
      return { key: 'rank', dir: 'asc' };
    }
    return periodSort;
  }, [periodSort, showSemCols]);

  const periodOrderMap = useMemo(
    () => new Map(periodCalc.results.map((r, idx) => [r.student.id, idx])),
    [periodCalc.results]
  );

  const sortedFilteredResults = useMemo(() => {
    const { key, dir } = effectivePeriodSort;
    const getVal = (r: StudentPeriodResult, sortKey: string): string | number | null => {
      if (sortKey.startsWith('sub:')) {
        const subId = sortKey.slice(4);
        const val = r.scoresBySubject[subId];
        return val !== null && val !== undefined ? val : null;
      }
      const semRow = showSemCols ? currentSemesterRowsMap?.get(r.student.id) : undefined;
      switch (sortKey) {
        case 'order':
          return periodOrderMap.get(r.student.id) ?? 0;
        case 'grade':
          return activeClass.name;
        case 'code':
          return r.student.studentCode || '';
        case 'name':
          return r.student.fullNameKh || '';
        case 'gender':
          return r.student.gender || '';
        case 'seat':
          return r.seatNumber || '';
        case 'room':
          return r.examRoom || '';
        case 'eng_bonus':
          return r.hasAnyScore ? r.englishBonus : null;
        case 'total_calc':
          return r.hasAnyScore ? r.totalScore : null;
        case 'total_actual':
          return r.hasAnyScore ? r.actualTotalScore : null;
        case 'average':
          return r.hasAnyScore ? r.average : null;
        case 'letter':
          return r.hasAnyScore ? r.grade.letter : null;
        case 'rank':
          return r.rank;
        case 'sem_months_avg':
          return semRow?.monthsAverage ?? null;
        case 'sem_avg':
          return semRow?.semesterAverage ?? null;
        case 'sem_letter':
          return semRow?.hasData ? semRow.grade.letter : null;
        case 'sem_rank':
          return semRow?.rank ?? null;
        default:
          return r.rank;
      }
    };

    const numericString = key === 'code' || key === 'seat' || key === 'room' || key === 'grade';
    return [...filteredResults].sort((a, b) =>
      compareSortValues(getVal(a, key), getVal(b, key), dir, {
        numericString,
        tieBreaker: () =>
          compareSortValues(a.rank, b.rank, 'asc', {
            tieBreaker: () =>
              compareSortValues(a.student.fullNameKh, b.student.fullNameKh, 'asc', {
                tieBreaker: () =>
                  (periodOrderMap.get(a.student.id) ?? 0) - (periodOrderMap.get(b.student.id) ?? 0),
              }),
          }),
      })
    );
  }, [filteredResults, effectivePeriodSort, showSemCols, currentSemesterRowsMap, periodOrderMap, activeClass.name]);

  const activeSummaryCalc = summaryMode === 'sem1' ? sem1Calc : sem2Calc;

  const effectiveSummarySort = useMemo<SortState<string>>(() => {
    const key = summarySort.key;
    if (summaryMode === 'annual') {
      const validAnnual = new Set([
        'order',
        'name',
        'gender',
        'sem1Average',
        'sem2Average',
        'annualAverage',
        'letter',
        'rank',
        'outcome',
      ]);
      return validAnnual.has(key) ? summarySort : { key: 'rank', dir: 'asc' };
    }
    const validSem = new Set([
      'order',
      'name',
      'gender',
      'monthsAverage',
      'examAverage',
      'semesterAverage',
      'letter',
      'rank',
    ]);
    if (key.startsWith('month:') && activeSummaryCalc.activeMonthIds.includes(key.slice(6))) {
      return summarySort;
    }
    return validSem.has(key) ? summarySort : { key: 'rank', dir: 'asc' };
  }, [summarySort, summaryMode, activeSummaryCalc.activeMonthIds]);

  const sortedSemesterRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = q
      ? activeSummaryCalc.rows.filter(
          (r) =>
            r.student.fullNameKh.toLowerCase().includes(q) ||
            r.student.studentCode.toLowerCase().includes(q) ||
            String(r.rank || '') === q
        )
      : activeSummaryCalc.rows;
    const orderMap = new Map(activeSummaryCalc.rows.map((r, i) => [r.student.id, i]));
    const { key, dir } = effectiveSummarySort;
    const getVal = (
      r: (typeof activeSummaryCalc.rows)[number],
      sortKey: string
    ): string | number | null => {
      if (sortKey.startsWith('month:')) {
        const mId = sortKey.slice(6);
        return r.monthlyAverages[mId] ?? null;
      }
      switch (sortKey) {
        case 'order':
          return orderMap.get(r.student.id) ?? 0;
        case 'name':
          return r.student.fullNameKh || '';
        case 'gender':
          return r.student.gender || '';
        case 'monthsAverage':
          return r.monthsAverage;
        case 'examAverage':
          return r.examAverage;
        case 'semesterAverage':
          return r.semesterAverage;
        case 'letter':
          return r.hasData ? r.grade.letter : null;
        case 'rank':
          return r.rank;
        default:
          return r.rank;
      }
    };
    return [...base].sort((a, b) =>
      compareSortValues(getVal(a, key), getVal(b, key), dir, {
        tieBreaker: () =>
          compareSortValues(a.rank, b.rank, 'asc', {
            tieBreaker: () =>
              compareSortValues(a.student.fullNameKh, b.student.fullNameKh, 'asc', {
                tieBreaker: () =>
                  (orderMap.get(a.student.id) ?? 0) - (orderMap.get(b.student.id) ?? 0),
              }),
          }),
      })
    );
  }, [activeSummaryCalc, searchQuery, effectiveSummarySort]);

  const sortedAnnualRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = q
      ? annualCalc.rows.filter(
          (r) =>
            r.student.fullNameKh.toLowerCase().includes(q) ||
            r.student.studentCode.toLowerCase().includes(q) ||
            String(r.rank || '') === q
        )
      : annualCalc.rows;
    const orderMap = new Map(annualCalc.rows.map((r, i) => [r.student.id, i]));
    const { key, dir } = effectiveSummarySort;
    const getVal = (
      r: (typeof annualCalc.rows)[number],
      sortKey: string
    ): string | number | null => {
      switch (sortKey) {
        case 'order':
          return orderMap.get(r.student.id) ?? 0;
        case 'name':
          return r.student.fullNameKh || '';
        case 'gender':
          return r.student.gender || '';
        case 'sem1Average':
          return r.sem1Average;
        case 'sem2Average':
          return r.sem2Average;
        case 'annualAverage':
          return r.annualAverage;
        case 'letter':
          return r.hasData ? r.grade.letter : null;
        case 'rank':
          return r.rank;
        case 'outcome':
          return r.outcome === 'ឡើងថ្នាក់' ? 1 : r.outcome === 'ត្រួតថ្នាក់' ? 2 : null;
        default:
          return r.rank;
      }
    };
    return [...base].sort((a, b) =>
      compareSortValues(getVal(a, key), getVal(b, key), dir, {
        tieBreaker: () =>
          compareSortValues(a.rank, b.rank, 'asc', {
            tieBreaker: () =>
              compareSortValues(a.student.fullNameKh, b.student.fullNameKh, 'asc', {
                tieBreaker: () =>
                  (orderMap.get(a.student.id) ?? 0) - (orderMap.get(b.student.id) ?? 0),
              }),
          }),
      })
    );
  }, [annualCalc.rows, searchQuery, effectiveSummarySort]);

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl no-print">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span className="leading-snug">{toastMsg}</span>
        </div>
      )}

      {/* Top Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 max-w-full">
          <button
            onClick={() => setSubTab('monthly_results')}
            className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition ${
              subTab === 'monthly_results'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            {isPureAdmin ? 'បញ្ចូលពិន្ទុ & លទ្ធផលខែ' : isReadOnlyViewer ? 'លទ្ធផលពិន្ទុខែ' : 'ទាញពិន្ទុ & លទ្ធផលខែ'}
          </button>

          <button
            onClick={() => setSubTab('summary')}
            className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition ${
              subTab === 'summary'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            <Calculator className="h-4 w-4 shrink-0" />
            សរុបឆមាស & ប្រចាំឆ្នាំ
          </button>
        </div>

        {!isReadOnlyViewer && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => openCoeffModal(null)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-orange-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-orange-700 transition whitespace-nowrap"
          >
            <Table2 className="h-3.5 w-3.5 shrink-0" />
            {isPureAdmin ? 'តារាង Setting មេគុណ (៧–១២)' : `តារាងមេគុណ (${activeClass.name})`}
          </button>

          {onOpenReport && (
            <button
              onClick={() => onOpenReport('tracking_book')}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-900 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" /> ចេញសៀវភៅតាមដាន →
            </button>
          )}
        </div>
        )}
      </div>

      {/* ==================== TAB 1: MONTHLY ADMIN MASTER IMPORT / TEACHER DB PULL & RESULTS ==================== */}
      {subTab === 'monthly_results' && (
        <div className="space-y-3.5">
          {isReadOnlyViewer ? (
            <div className="rounded-3xl bg-gradient-to-br from-sky-700 via-indigo-800 to-slate-900 p-4 sm:p-5 text-white shadow-lg space-y-3 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200 mb-1">
                    <Lock className="h-3 w-3" />
                    {isGuest ? 'ភ្ញៀវ • មើលពិន្ទុទូទាំងថ្នាក់ (Read-Only)' : 'មើលរួម (Read-Only)'}
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold">
                    លទ្ធផលសិក្សា {activeClass.name} — {currentPeriodDef.label}
                  </h2>
                  <p className="text-[11px] text-sky-100 mt-0.5">
                    សិស្ស {classStudents.length} នាក់ • មធ្យមថ្នាក់ {periodCalc.stats.classAverage.toFixed(2)}/{scaleMax}
                  </p>
                </div>

                <AppSelect
                  value={selectedPeriodId}
                  onChange={(v) => {
                    setSelectedPeriodId(v);
                    setImportError('');
                  }}
                  title="ជ្រើសរើសខែ / ឆមាស"
                  options={SCORE_PERIODS.map((p) => ({
                    value: p.id,
                    label: p.label,
                    group: getScorePeriodGroupLabel(p),
                  }))}
                  className="w-full sm:w-auto max-w-full rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-indigo-950 shadow-sm border border-indigo-200"
                />
              </div>
            </div>
          ) : isPureAdmin ? (
            /* ADMIN HERO: Centralized School-Wide Master Import (Grades 7-12) -> Save in Database */
            <div className="rounded-3xl bg-gradient-to-br from-purple-900 via-indigo-900 to-emerald-900 p-4 sm:p-5 text-white shadow-lg space-y-3 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-purple-400/20 border border-purple-300/30 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200 mb-1">
                    <Crown className="h-3 w-3" />
                    Admin បញ្ចូលពិន្ទុរួម (គ្រប់ថ្នាក់ ៧–១២) → Save Database
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold">
                    បញ្ចូលតារាងពិន្ទុសរុបប្រចាំខែ — {currentPeriodDef.label}
                  </h2>
                  <p className="text-[11px] text-indigo-100 mt-0.5">
                    ថ្នាក់កំពុងមើល <strong>{activeClass.name}</strong> • សរុប <strong>{periodCalc.stats.totalMaxForDivisor}</strong> •{' '}
                    មេគុណ <strong>{periodCalc.stats.totalCoefficient}</strong> •{' '}
                    {periodCalc.stats.englishDeductionUsed > 0
                      ? `ENG - ${periodCalc.stats.englishDeductionUsed}`
                      : 'អង់គ្លេសគិតពេញ'}
                  </p>
                </div>

                <AppSelect
                  value={selectedPeriodId}
                  onChange={(v) => {
                    setSelectedPeriodId(v);
                    setImportPreview(null);
                    setMasterImportPreview(null);
                    setImportError('');
                  }}
                  title="ជ្រើសរើសខែ / ឆមាស"
                  options={SCORE_PERIODS.map((p) => ({
                    value: p.id,
                    label: p.label,
                    group: getScorePeriodGroupLabel(p),
                  }))}
                  className="w-full sm:w-auto max-w-full rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-indigo-950 shadow-sm border border-indigo-200"
                />
              </div>

              <input
                ref={masterFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleMasterExcelSelected}
                className="hidden"
              />
              <input
                ref={excelFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelFileSelected}
                className="hidden"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => masterFileRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-3 py-2.5 text-xs font-extrabold text-indigo-950 shadow-md hover:bg-amber-300 transition"
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  Import ពិន្ទុរួម (៧–១២)
                </button>

                <button
                  type="button"
                  onClick={() =>
                    downloadSchoolMasterScoreTemplate(currentPeriodDef.label)
                  }
                  title="ទាញយកតែក្បាលតារាង Header ទទេ (មិនទាញយកទិន្នន័យសិស្ស/ពិន្ទុក្នុងប្រព័ន្ធទេ)"
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-white/15 border border-white/25 px-3 py-2.5 text-xs font-bold text-white hover:bg-white/25 transition"
                >
                  <Download className="h-4 w-4 text-amber-300 shrink-0" />
                  គំរូ Excel រួម (៧–១២)
                </button>

                <button
                  type="button"
                  onClick={() => excelFileRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500/25 border border-emerald-300/40 px-3 py-2.5 text-xs font-bold text-emerald-100 hover:bg-emerald-500/35 transition"
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0" />
                  Import តែ {activeClass.name}
                </button>

                <button
                  type="button"
                  onClick={() => openCoeffModal(null)}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-orange-500 px-3 py-2.5 text-xs font-extrabold text-white shadow-md hover:bg-orange-600 transition"
                >
                  <Table2 className="h-4 w-4 shrink-0" />
                  តារាងមេគុណ (៧–១២)
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                {currentSheet?.importedFileName ? (
                  <p className="text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ឯកសារក្នុង Database ({activeClass.name})៖ <strong>{currentSheet.importedFileName}</strong>
                  </p>
                ) : (
                  <p className="text-indigo-200 flex items-center gap-1.5">
                    <Database className="h-3.5 w-3.5 shrink-0" />
                    គ្រូបន្ទុកថ្នាក់ទាំងអស់នឹងទាញយកលទ្ធផលចេញពី Database ដែល Admin បានបញ្ចូល
                  </p>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadMonthlyScoreExcelTemplate(
                        activeClass,
                        currentPeriodDef.label,
                        true
                      )
                    }
                    title="ទាញយកតែក្បាលតារាង Header ទទេ (គ្មានទិន្នន័យប្រព័ន្ធ)"
                    className="underline text-amber-200 hover:text-white font-semibold"
                  >
                    ទាញគំរូតែ {activeClass.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => openCoeffModal(activeClass)}
                    className="underline text-emerald-200 hover:text-white font-semibold"
                  >
                    កែមេគុណ {activeClass.name} →
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* HOMEROOM TEACHER HERO: Pull Class Scores from School Database & Generate Student Results */
            <div className="rounded-3xl bg-gradient-to-br from-emerald-800 via-teal-800 to-indigo-900 p-4 sm:p-5 text-white shadow-lg space-y-3 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200 mb-1">
                    <Database className="h-3 w-3" />
                    ទិន្នន័យពិន្ទុថ្នាក់ពីសាលា (Admin Save in Database)
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold">
                    លទ្ធផលសិក្សា {activeClass.name} — {currentPeriodDef.label}
                  </h2>
                  <p className="text-[11px] text-teal-100 mt-0.5">
                    សរុបមេគុណ៖ <strong>{periodCalc.stats.totalMaxForDivisor}</strong> •{' '}
                    មេគុណ <strong>{periodCalc.stats.totalCoefficient}</strong> •{' '}
                    {periodCalc.stats.englishDeductionUsed > 0
                      ? `ENG - ${periodCalc.stats.englishDeductionUsed}`
                      : 'អង់គ្លេសគិតពេញ'}
                  </p>
                </div>

                <AppSelect
                  value={selectedPeriodId}
                  onChange={(v) => {
                    setSelectedPeriodId(v);
                    setImportError('');
                  }}
                  title="ជ្រើសរើសខែ / ឆមាស"
                  options={SCORE_PERIODS.map((p) => ({
                    value: p.id,
                    label: p.label,
                    group: getScorePeriodGroupLabel(p),
                  }))}
                  className="w-full sm:w-auto max-w-full rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-indigo-950 shadow-sm border border-indigo-200"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={pullingDb}
                  onClick={handlePullFromDatabase}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-3 py-2.5 text-xs font-extrabold text-indigo-950 shadow-md hover:bg-amber-300 transition disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 shrink-0 ${pullingDb ? 'animate-spin' : ''}`} />
                  {pullingDb ? 'កំពុងទាញទិន្នន័យ...' : `ទាញទិន្នន័យថ្នាក់ ${activeClass.name} ពី DB`}
                </button>

                <button
                  type="button"
                  onClick={() => openCoeffModal(null)}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-white/15 border border-white/25 px-3 py-2.5 text-xs font-bold text-white hover:bg-white/25 transition"
                >
                  <Table2 className="h-4 w-4 text-amber-300 shrink-0" />
                  តារាងមេគុណ {activeClass.name}
                </button>

                <button
                  type="button"
                  onClick={() => openCoeffModal(activeClass)}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-950/70 border border-indigo-400/40 px-3 py-2.5 text-xs font-bold text-amber-200 hover:bg-indigo-950 transition"
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" />
                  កែមេគុណ {activeClass.name} ({currentSheet?.periodConfig?.mode === 'manual' ? 'ដៃ' : 'Auto'})
                </button>
              </div>

              <p className="text-[11px] text-emerald-100 flex items-center gap-1.5">
                {periodCalc.stats.gradedStudents > 0 ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                    <span>
                      មានទិន្នន័យសិស្ស <strong>{periodCalc.stats.gradedStudents}/{classStudents.length} នាក់</strong>
                      {currentSheet?.importedByName ? ` • បញ្ចូលដោយ ${currentSheet.importedByName}` : ''}
                      {currentSheet?.importedFileName ? ` (${currentSheet.importedFileName})` : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span>
                      មិនទាន់មានពិន្ទុសម្រាប់{currentPeriodDef.label}ទេ។ សូមរង់ចាំ Admin បញ្ចូល រួចចុច «ទាញទិន្នន័យពី DB»។
                    </span>
                  </>
                )}
              </p>
            </div>
          )}

          {masterImportPreview && (
            <div className="rounded-2xl border-2 border-purple-400 bg-purple-50/80 p-4 shadow-sm space-y-3 no-print">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-purple-950">
                    ត្រៀម Save ពិន្ទុរួម (គ្រប់ថ្នាក់ ៧–១២) ចូល Database — {currentPeriodDef.label}
                  </h3>
                  <p className="text-xs text-purple-800 mt-0.5">
                    ឯកសារ៖ <strong>{masterImportPreview.fileName}</strong> • រកឃើញ{' '}
                    <strong>{masterImportPreview.parsed.classesMatched.length} ថ្នាក់</strong> ({masterImportPreview.parsed.totalMatchedStudents} នាក់)
                  </p>
                </div>
                {masterImportPreview.parsed.unmatchedRowNames.length > 0 && (
                  <span className="rounded-lg bg-amber-100 border border-amber-300 px-2 py-1 text-[10px] font-bold text-amber-900">
                    មិនត្រូវគ្នា៖ {masterImportPreview.parsed.unmatchedRowNames.length} ជួរ
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto">
                {masterImportPreview.parsed.classesMatched.map((slice) => (
                  <div
                    key={slice.classroom.id}
                    className="rounded-xl border border-purple-200 bg-white p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-extrabold text-slate-900">
                      <span>{slice.classroom.name}</span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                        {slice.matchedStudentsCount}/{slice.totalActiveStudents} នាក់
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 truncate" title={slice.matchedSubjectNames.join(', ')}>
                      {slice.matchedSubjectNames.length} មុខ៖ {slice.matchedSubjectNames.join(', ')}
                    </p>
                    {slice.trackMismatchNote && (
                      <p className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                        {slice.trackMismatchNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={confirmApplyMasterImport}
                  className="flex-1 rounded-xl bg-purple-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-purple-800"
                >
                  បញ្ជាក់ Save ពិន្ទុ ({masterImportPreview.parsed.classesMatched.length} ថ្នាក់) ចូល Database ✓
                </button>
                <button
                  type="button"
                  onClick={() => setMasterImportPreview(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"
                >
                  បោះបង់
                </button>
              </div>
            </div>
          )}

          {importError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800 flex items-start gap-2 no-print">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{importError}</span>
            </div>
          )}

          {importPreview && (
            <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/80 p-4 shadow-sm space-y-3 no-print">
              <div>
                <h3 className="text-sm font-extrabold text-emerald-950">
                  ត្រៀមបញ្ចូលពិន្ទុ៖ {importPreview.fileName}
                </h3>
                <p className="text-xs text-emerald-800 mt-0.5">
                  ផ្គូផ្គងសិស្សបាន៖ <strong>{importPreview.parsed.matchedStudentsCount} / {classStudents.length} នាក់</strong> •
                  មុខវិជ្ជាមានពិន្ទុ ({importPreview.parsed.matchedSubjectNames.length})៖{' '}
                  <strong>{importPreview.parsed.matchedSubjectNames.join(', ')}</strong>
                </p>
                <p className="text-[11px] text-emerald-700 mt-1">
                  មេគុណសម្រាប់{currentPeriodDef.label} នឹងគណនាដោយស្វ័យប្រវត្តិតាមមុខវិជ្ជាជាក់ស្ដែងដែលមានពិន្ទុក្នុងឯកសារនេះ (រួមទាំង IT មាន ឬអត់)!
                </p>
                {importPreview.parsed.trackMismatchNote && (
                  <p className="text-[11px] font-bold text-amber-900 bg-amber-100/80 border border-amber-300 rounded-xl px-3 py-1.5 mt-1.5">
                    {importPreview.parsed.trackMismatchNote}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={confirmApplyExcelImport}
                  className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm"
                >
                  បញ្ជាក់បញ្ចូលពិន្ទុ {currentPeriodDef.label} ✓
                </button>
                <button
                  onClick={() => setImportPreview(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"
                >
                  បោះបង់
                </button>
              </div>
            </div>
          )}

          {/* Toolbar: Stats + Multi-Checkbox Column Show/Hide Dropdown + Actions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-xl bg-purple-50 border border-purple-200 px-2.5 py-1 font-extrabold text-purple-900">
                  មេគុណ {periodCalc.stats.totalCoefficient} ({periodCalc.stats.totalMaxForDivisor})
                </span>
                <span className="rounded-xl bg-indigo-50 px-2.5 py-1 font-extrabold text-indigo-900">
                  មធ្យម៖ {periodCalc.stats.classAverage.toFixed(2)}/{scaleMax}
                </span>
                <span className="rounded-xl bg-emerald-50 px-2.5 py-1 font-extrabold text-emerald-800">
                  ជាប់ {periodCalc.stats.passedTotal} ({periodCalc.stats.passRate}%)
                </span>
                <span className="rounded-xl bg-rose-50 px-2.5 py-1 font-extrabold text-rose-700">
                  ធ្លាក់ {periodCalc.stats.failedTotal}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* DROPDOWN CHECKBOX MULTIPLE: SHOW / HIDE COLUMNS */}
                <div className="relative" ref={colDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setColDropdownOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-950 hover:bg-indigo-100 transition"
                  >
                    <Columns className="h-3.5 w-3.5 text-indigo-600" />
                    <span>បង្ហាញ/លាក់ Column ({visibleSubjectIds.length})</span>
                    <ChevronDown className={`h-3.5 w-3.5 transition ${colDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {colDropdownOpen && (
                    <div
                      className="ks-modal-backdrop no-print"
                      onClick={(e) => {
                        if (e.target === e.currentTarget) setColDropdownOpen(false);
                      }}
                    >
                      <div className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xl space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <span className="text-xs font-extrabold text-slate-900">
                          ជ្រើស Column បង្ហាញ / លាក់
                        </span>
                        <button
                          type="button"
                          onClick={() => setColDropdownOpen(false)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {/* Quick Presets */}
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => applyColumnPreset('auto_scored')}
                          className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                        >
                          តែមុខមានពិន្ទុ
                        </button>
                        <button
                          type="button"
                          onClick={() => applyColumnPreset('all_20')}
                          className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-bold text-indigo-800"
                        >
                          បង្ហាញទាំងអស់
                        </button>
                        <button
                          type="button"
                          onClick={() => applyColumnPreset('summary_only')}
                          className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700"
                        >
                          សង្ខេបខ្លី
                        </button>
                      </div>

                      {/* Info Columns */}
                      <div>
                        <p className="text-[10px] font-extrabold uppercase text-slate-400 mb-1.5">
                          ព័ត៌មានសិស្ស & បន្ទប់ប្រឡង
                        </p>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              ['grade', 'ថ្នាក់ទី'],
                              ['code', 'អត្តលេខ'],
                              ['gender', 'ភេទ'],
                              ['seat', 'លេខតុ'],
                              ['room', 'លេខបន្ទប់'],
                            ] as Array<[InfoColKey, string]>
                          ).map(([key, label]) => (
                            <label
                              key={key}
                              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold cursor-pointer ${
                                visibleInfoCols[key]
                                  ? 'border-indigo-300 bg-indigo-50 text-indigo-950'
                                  : 'border-slate-200 text-slate-500'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={visibleInfoCols[key]}
                                onChange={() =>
                                  setVisibleInfoCols((prev) => ({ ...prev, [key]: !prev[key] }))
                                }
                                className="accent-indigo-600 rounded"
                              />
                              <span className="truncate">{label}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* All 20 Subject Columns */}
                      <div>
                        <p className="text-[10px] font-extrabold uppercase text-slate-400 mb-1.5">
                          មុខវិជ្ជាទាំង ២០ (ចំណុចបៃតង = មានពិន្ទុខែនេះ)
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {gradableSubjects.map((sub) => {
                            const checked = visibleSubjectIds.includes(sub.id);
                            const hasData = subjectsWithDataSet.has(sub.id);
                            return (
                              <label
                                key={sub.id}
                                className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold cursor-pointer ${
                                  checked
                                    ? 'border-indigo-300 bg-indigo-50/80 text-indigo-950'
                                    : 'border-slate-200 text-slate-500'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleVisibleSubject(sub.id)}
                                    className="accent-indigo-600 rounded shrink-0"
                                  />
                                  <span className="truncate">{sub.name}</span>
                                </span>
                                {hasData && (
                                  <span
                                    className="h-2 w-2 rounded-full bg-emerald-500 shrink-0"
                                    title="មានពិន្ទុក្នុងខែនេះ"
                                  />
                                )}
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Result & Semester Columns */}
                      <div>
                        <p className="text-[10px] font-extrabold uppercase text-slate-400 mb-1.5">
                          ជួរគណនា និងលទ្ធផល
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              ['eng_bonus', 'ENG - 25 (៩ & ១២)'],
                              ['total_calc', 'ពិន្ទុសរុប(គណនា)'],
                              ['total_actual', 'ពិន្ទុសរុប(ជាក់ស្តែង)'],
                              ['average', 'មធ្យមភាគ'],
                              ['letter', 'និទ្ទេស'],
                              ['rank', 'ចំ.ថ្នាក់'],
                              ['sem_summary', 'ជួរឆមាស (៤ ជួរ)'],
                            ] as Array<[ResultColKey, string]>
                          ).map(([key, label]) => (
                            <label
                              key={key}
                              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold cursor-pointer ${
                                visibleResultCols[key]
                                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                                  : 'border-slate-200 text-slate-500'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={visibleResultCols[key]}
                                onChange={() =>
                                  setVisibleResultCols((prev) => ({ ...prev, [key]: !prev[key] }))
                                }
                                className="accent-amber-600 rounded"
                              />
                              <span className="truncate">{label}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setColDropdownOpen(false)}
                        className="w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
                      >
                        រួចរាល់ ({visibleSubjectIds.length} មុខវិជ្ជា)
                      </button>
                    </div>
                    </div>
                  )}
                </div>

                {!isReadOnlyViewer && (
                <button
                  onClick={handleAutoFillSmartComments}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2 text-[11px] font-bold text-amber-900"
                >
                  <Sparkles className="h-3.5 w-3.5" /> មតិស្វ័យប្រវត្តិ
                </button>
                )}
                <span
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-[11px] font-bold text-emerald-800"
                  title="គ្មាននរណាអាចកែពិន្ទុសិស្សដោយដៃបានទេ — យកតាមទិន្នន័យដែល Admin Import ទាំងស្រុង"
                >
                  <Lock className="h-3.5 w-3.5 text-emerald-600" />
                  ពិន្ទុតាម Admin Import
                </span>
                {!isGuest && (
                <>
                <button
                  onClick={() =>
                    exportPeriodScoreSheetToExcel(
                      activeClass,
                      currentPeriodDef.label,
                      periodCalc.results,
                      periodCalc.stats,
                      visibleSubjectIds,
                      showSemCols ? currentSemesterRowsMap : undefined
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Excel
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-[11px] font-bold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print A4
                </button>
                </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`ស្វែងរកសិស្ស (${classStudents.length} នាក់)...`}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs font-medium"
                />
              </div>
              {(effectivePeriodSort.key !== 'rank' || effectivePeriodSort.dir !== 'asc') && (
                <button
                  type="button"
                  onClick={() => setPeriodSort({ key: 'rank', dir: 'asc' })}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-bold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                >
                  <RefreshCw className="h-3 w-3" /> តម្រៀប៖ ចំណាត់ថ្នាក់ (តូច→ធំ)
                </button>
              )}
            </div>
          </div>

          {/* Official School Standard Ranked Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 shadow-xs print-area">
            <div className="print-only hidden">
              <OfficialSchoolHeader
                settings={db.settings}
                title={`តារាងលទ្ធផលសិក្សាប្រចាំ${currentPeriodDef.label}`}
                subtitle={`${activeClass.name} (${TRACK_LABEL_MAP[activeClass.track]}) • សរុប ${periodCalc.stats.totalMaxForDivisor} • មេគុណ ${periodCalc.stats.totalCoefficient}`}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[11px] sm:text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-slate-700">
                    <th className="p-1.5 border border-slate-200 text-center">
                      <SortHeaderButton
                        sortKey="order"
                        sortState={effectivePeriodSort}
                        onSort={handlePeriodSort}
                        label="ល.រ"
                      />
                    </th>
                    {visibleInfoCols.grade && (
                      <th className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="grade"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="ថ្នាក់ទី"
                        />
                      </th>
                    )}
                    {visibleInfoCols.code && (
                      <th className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="code"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="អត្តលេខ"
                        />
                      </th>
                    )}
                    <th className="p-1.5 border border-slate-200 text-left min-w-[130px] sticky left-0 bg-slate-100 z-10">
                      <SortHeaderButton
                        sortKey="name"
                        sortState={effectivePeriodSort}
                        onSort={handlePeriodSort}
                        label="នាមត្រកូល និងនាមខ្លួន"
                        align="left"
                      />
                    </th>
                    {visibleInfoCols.gender && (
                      <th className="p-1.5 border border-slate-200 text-center">
                        <SortHeaderButton
                          sortKey="gender"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="ភេទ"
                        />
                      </th>
                    )}
                    {visibleInfoCols.seat && (
                      <th className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="seat"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="លេខតុ"
                        />
                      </th>
                    )}
                    {visibleInfoCols.room && (
                      <th className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="room"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="លេខបន្ទប់"
                        />
                      </th>
                    )}

                    {visibleSubjects.map((sub) => {
                      const effMax = getEffectiveSubjectMax(sub, currentSheet);
                      return (
                        <th
                          key={sub.id}
                          className={`p-1.5 border border-slate-200 text-center min-w-[48px] ${
                            sub.isSubComponentOf ? 'bg-slate-50 text-slate-500' : ''
                          }`}
                        >
                          <SortHeaderButton
                            sortKey={`sub:${sub.id}`}
                            sortState={effectivePeriodSort}
                            onSort={handlePeriodSort}
                            label={sub.shortName}
                            subLabel={
                              effMax > 0 ? (
                                <span className="text-[9px] font-normal text-slate-400">/{effMax}</span>
                              ) : undefined
                            }
                          />
                        </th>
                      );
                    })}

                    {showEngBonusCol && (
                      <th className="p-1.5 border border-slate-200 text-center bg-sky-50 text-sky-900 whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="eng_bonus"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="ENG-25"
                        />
                      </th>
                    )}
                    {visibleResultCols.total_calc && (
                      <th className="p-1.5 border border-slate-200 text-center bg-indigo-50 whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="total_calc"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="សរុប(គណនា)"
                        />
                      </th>
                    )}
                    {visibleResultCols.total_actual && (
                      <th className="p-1.5 border border-slate-200 text-center bg-slate-50 whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="total_actual"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="សរុប(ជាក់ស្តែង)"
                        />
                      </th>
                    )}
                    {visibleResultCols.average && (
                      <th className="p-1.5 border border-slate-200 text-center bg-indigo-100/70 whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="average"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="មធ្យមភាគ"
                        />
                      </th>
                    )}
                    {visibleResultCols.letter && (
                      <th className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="letter"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="និទ្ទេស"
                        />
                      </th>
                    )}
                    {visibleResultCols.rank && (
                      <th className="p-1.5 border border-slate-200 text-center bg-amber-50 whitespace-nowrap">
                        <SortHeaderButton
                          sortKey="rank"
                          sortState={effectivePeriodSort}
                          onSort={handlePeriodSort}
                          label="ចំ.ថ្នាក់"
                        />
                      </th>
                    )}

                    {showSemCols && (
                      <>
                        <th className="p-1.5 border border-slate-200 text-center bg-purple-50 text-purple-900 whitespace-nowrap">
                          <SortHeaderButton
                            sortKey="sem_months_avg"
                            sortState={effectivePeriodSort}
                            onSort={handlePeriodSort}
                            label="មធ្យមខែឆមាស"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200 text-center bg-purple-100/80 text-purple-950 whitespace-nowrap">
                          <SortHeaderButton
                            sortKey="sem_avg"
                            sortState={effectivePeriodSort}
                            onSort={handlePeriodSort}
                            label="ម.ប្រចាំឆមាស"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200 text-center bg-purple-50 whitespace-nowrap">
                          <SortHeaderButton
                            sortKey="sem_letter"
                            sortState={effectivePeriodSort}
                            onSort={handlePeriodSort}
                            label="និទ្ទេស(ឆ)"
                          />
                        </th>
                        <th className="p-1.5 border border-slate-200 text-center bg-amber-100/70 whitespace-nowrap">
                          <SortHeaderButton
                            sortKey="sem_rank"
                            sortState={effectivePeriodSort}
                            onSort={handlePeriodSort}
                            label="ចំ.ថ្នាក់(ឆ)"
                          />
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sortedFilteredResults.length === 0 ? (
                    <tr>
                      <td colSpan={30} className="p-6 text-center text-xs text-slate-500">
                        {classStudents.length === 0
                          ? `មិនទាន់មានសិស្សនៅក្នុង ${activeClass.name} ទេ។ សូមបញ្ចូលបញ្ជីសិស្សជាមុនសិន។`
                          : 'រកមិនឃើញសិស្សដែលត្រូវនឹងការស្វែងរកទេ។'}
                      </td>
                    </tr>
                  ) : (
                    sortedFilteredResults.map((r, idx) => {
                    const semRow = showSemCols ? currentSemesterRowsMap?.get(r.student.id) : undefined;
                    return (
                      <tr key={r.student.id} className="hover:bg-slate-50/80">
                        <td className="p-1.5 border border-slate-200 text-center text-slate-500">
                          {idx + 1}
                        </td>
                        {visibleInfoCols.grade && (
                          <td className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                            {activeClass.name}
                          </td>
                        )}
                        {visibleInfoCols.code && (
                          <td className="p-1.5 border border-slate-200 text-center font-mono text-[10px]">
                            {r.student.studentCode}
                          </td>
                        )}
                        <td className="p-1.5 border border-slate-200 font-bold text-slate-900 sticky left-0 bg-white whitespace-nowrap">
                          {r.student.fullNameKh}
                        </td>
                        {visibleInfoCols.gender && (
                          <td className="p-1.5 border border-slate-200 text-center">{r.student.gender}</td>
                        )}
                        {visibleInfoCols.seat && (
                          <td className="p-1.5 border border-slate-200 text-center">{r.seatNumber || '—'}</td>
                        )}
                        {visibleInfoCols.room && (
                          <td className="p-1.5 border border-slate-200 text-center whitespace-nowrap">
                            {r.examRoom || '—'}
                          </td>
                        )}

                        {visibleSubjects.map((sub) => {
                          const val = r.scoresBySubject[sub.id];
                          return (
                            <td key={sub.id} className="p-1 border border-slate-200 text-center">
                              <span className="font-medium text-slate-700">
                                {val !== null && val !== undefined ? val : '—'}
                              </span>
                            </td>
                          );
                        })}

                        {showEngBonusCol && (
                          <td className="p-1.5 border border-slate-200 text-center font-bold text-sky-800 bg-sky-50/40">
                            {r.hasAnyScore ? r.englishBonus : '—'}
                          </td>
                        )}
                        {visibleResultCols.total_calc && (
                          <td className="p-1.5 border border-slate-200 text-center font-bold bg-indigo-50/40">
                            {r.hasAnyScore ? r.totalScore : '—'}
                          </td>
                        )}
                        {visibleResultCols.total_actual && (
                          <td className="p-1.5 border border-slate-200 text-center text-slate-600 bg-slate-50/40">
                            {r.hasAnyScore ? r.actualTotalScore : '—'}
                          </td>
                        )}
                        {visibleResultCols.average && (
                          <td className="p-1.5 border border-slate-200 text-center font-extrabold text-indigo-900 bg-indigo-50/70">
                            {r.hasAnyScore ? r.average.toFixed(2) : '—'}
                          </td>
                        )}
                        {visibleResultCols.letter && (
                          <td className="p-1.5 border border-slate-200 text-center">
                            {r.hasAnyScore ? (
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${r.grade.badgeClass}`}
                              >
                                {r.grade.letter}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        )}
                        {visibleResultCols.rank && (
                          <td className="p-1.5 border border-slate-200 text-center font-extrabold text-amber-800 bg-amber-50/50">
                            {r.rank ?? '—'}
                          </td>
                        )}

                        {showSemCols && (
                          <>
                            <td className="p-1.5 border border-slate-200 text-center bg-purple-50/40">
                              {semRow?.monthsAverage !== null && semRow?.monthsAverage !== undefined
                                ? semRow.monthsAverage.toFixed(2)
                                : '—'}
                            </td>
                            <td className="p-1.5 border border-slate-200 text-center font-extrabold text-purple-950 bg-purple-100/50">
                              {semRow?.semesterAverage !== null && semRow?.semesterAverage !== undefined
                                ? semRow.semesterAverage.toFixed(2)
                                : '—'}
                            </td>
                            <td className="p-1.5 border border-slate-200 text-center bg-purple-50/40 font-bold">
                              {semRow?.hasData ? semRow.grade.letter : '—'}
                            </td>
                            <td className="p-1.5 border border-slate-200 text-center font-extrabold text-amber-900 bg-amber-100/50">
                              {semRow?.rank ?? '—'}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })
                  )}
                </tbody>
              </table>
            </div>

            <div className="print-only hidden">
              <OfficialSignatureFooter
                settings={db.settings}
                homeroomTeacher={activeClass.homeroomTeacher}
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: SEMESTER & ANNUAL SUMMARY ==================== */}
      {subTab === 'summary' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1">
              {(
                [
                  { id: 'sem1', label: 'ឆមាសទី ១' },
                  { id: 'sem2', label: 'ឆមាសទី ២' },
                  { id: 'annual', label: 'ប្រចាំឆ្នាំ' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSummaryMode(m.id)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    summaryMode === m.id ? 'bg-indigo-600 text-white' : 'text-slate-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(effectiveSummarySort.key !== 'rank' || effectiveSummarySort.dir !== 'asc') && (
                <button
                  type="button"
                  onClick={() => setSummarySort({ key: 'rank', dir: 'asc' })}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-bold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                >
                  <RefreshCw className="h-3 w-3" /> ចំណាត់ថ្នាក់ (តូច→ធំ)
                </button>
              )}
              {!isGuest && (
                <>
                  <button
                    onClick={() => {
                      if (summaryMode === 'sem1') {
                        exportSemesterSummaryToExcel(activeClass, 1, sem1Calc.activeMonthIds, sem1Calc.rows);
                      } else if (summaryMode === 'sem2') {
                        exportSemesterSummaryToExcel(activeClass, 2, sem2Calc.activeMonthIds, sem2Calc.rows);
                      } else {
                        exportAnnualSummaryToExcel(activeClass, annualCalc.rows);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                  >
                    <Download className="h-3.5 w-3.5" /> Excel
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print A4
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs no-print">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`ស្វែងរកសិស្ស (${classStudents.length} នាក់)...`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs font-medium"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs print-area">
            <div className="print-only hidden">
              <OfficialSchoolHeader
                settings={db.settings}
                title={
                  summaryMode === 'sem1'
                    ? 'តារាងលទ្ធផលសិក្សាប្រចាំឆមាសទី ១'
                    : summaryMode === 'sem2'
                    ? 'តារាងលទ្ធផលសិក្សាប្រចាំឆមាសទី ២'
                    : 'តារាងលទ្ធផលសិក្សាប្រចាំឆ្នាំ'
                }
                subtitle={`${activeClass.name} (${TRACK_LABEL_MAP[activeClass.track]})`}
              />
            </div>

            {summaryMode !== 'annual' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="order"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ល.រ"
                        />
                      </th>
                      <th className="p-2 border border-slate-200 text-left">
                        <SortHeaderButton
                          sortKey="name"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="នាមត្រកូល និងនាមខ្លួន"
                          align="left"
                        />
                      </th>
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="gender"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ភេទ"
                        />
                      </th>
                      {activeSummaryCalc.activeMonthIds.map((mId) => (
                        <th key={mId} className="p-2 border border-slate-200">
                          <SortHeaderButton
                            sortKey={`month:${mId}`}
                            sortState={effectiveSummarySort}
                            onSort={handleSummarySort}
                            label={SCORE_PERIODS.find((p) => p.id === mId)?.shortLabel}
                          />
                        </th>
                      ))}
                      <th className="p-2 border border-slate-200 bg-blue-50">
                        <SortHeaderButton
                          sortKey="monthsAverage"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="មធ្យមខែឆមាស"
                        />
                      </th>
                      <th className="p-2 border border-slate-200 bg-blue-50">
                        <SortHeaderButton
                          sortKey="examAverage"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ប្រឡងឆមាស"
                        />
                      </th>
                      <th className="p-2 border border-slate-200 bg-indigo-50">
                        <SortHeaderButton
                          sortKey="semesterAverage"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ម.ប្រចាំឆមាស"
                        />
                      </th>
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="letter"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="និទ្ទេស"
                        />
                      </th>
                      <th className="p-2 border border-slate-200 bg-amber-50">
                        <SortHeaderButton
                          sortKey="rank"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ចំណាត់ថ្នាក់"
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedSemesterRows.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="p-6 text-center text-xs text-slate-500">
                          {activeSummaryCalc.rows.length === 0
                            ? `មិនទាន់មានសិស្សនៅក្នុង ${activeClass.name} ទេ។`
                            : 'រកមិនឃើញសិស្សដែលត្រូវនឹងការស្វែងរកទេ។'}
                        </td>
                      </tr>
                    ) : (
                      sortedSemesterRows.map((r, idx) => (
                        <tr key={r.student.id}>
                          <td className="p-2 border border-slate-200 text-center">{idx + 1}</td>
                          <td className="p-2 border border-slate-200 font-bold">{r.student.fullNameKh}</td>
                          <td className="p-2 border border-slate-200 text-center">{r.student.gender}</td>
                          {activeSummaryCalc.activeMonthIds.map((mId) => (
                            <td key={mId} className="p-2 border border-slate-200 text-center">
                              {r.monthlyAverages[mId] !== null ? r.monthlyAverages[mId]!.toFixed(2) : '—'}
                            </td>
                          ))}
                          <td className="p-2 border border-slate-200 text-center font-semibold bg-blue-50/40">
                            {r.monthsAverage !== null ? r.monthsAverage.toFixed(2) : '—'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center font-semibold bg-blue-50/40">
                            {r.examAverage !== null ? r.examAverage.toFixed(2) : '—'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center font-extrabold text-indigo-900 bg-indigo-50/40">
                            {r.semesterAverage !== null ? r.semesterAverage.toFixed(2) : '—'}
                          </td>
                          <td className="p-2 border border-slate-200 text-center">
                            {r.hasData ? (
                              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${r.grade.badgeClass}`}>
                                {r.grade.letter}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="p-2 border border-slate-200 text-center font-extrabold text-amber-800 bg-amber-50/40">
                            {r.rank ?? '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="order"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ល.រ"
                        />
                      </th>
                      <th className="p-2 border border-slate-200 text-left">
                        <SortHeaderButton
                          sortKey="name"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="នាមត្រកូល និងនាមខ្លួន"
                          align="left"
                        />
                      </th>
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="gender"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ភេទ"
                        />
                      </th>
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="sem1Average"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ម.ឆមាស ១"
                        />
                      </th>
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="sem2Average"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ម.ឆមាស ២"
                        />
                      </th>
                      <th className="p-2 border border-slate-200 bg-indigo-50">
                        <SortHeaderButton
                          sortKey="annualAverage"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ប្រចាំឆ្នាំ"
                        />
                      </th>
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="letter"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="និទ្ទេស"
                        />
                      </th>
                      <th className="p-2 border border-slate-200 bg-amber-50">
                        <SortHeaderButton
                          sortKey="rank"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="ចំណាត់ថ្នាក់"
                        />
                      </th>
                      <th className="p-2 border border-slate-200">
                        <SortHeaderButton
                          sortKey="outcome"
                          sortState={effectiveSummarySort}
                          onSort={handleSummarySort}
                          label="សេចក្ដីសម្រេច"
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedAnnualRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-6 text-center text-xs text-slate-500">
                          {annualCalc.rows.length === 0
                            ? `មិនទាន់មានសិស្សនៅក្នុង ${activeClass.name} ទេ។`
                            : 'រកមិនឃើញសិស្សដែលត្រូវនឹងការស្វែងរកទេ។'}
                        </td>
                      </tr>
                    ) : (
                      sortedAnnualRows.map((r, idx) => (
                      <tr key={r.student.id}>
                        <td className="p-2 border border-slate-200 text-center">{idx + 1}</td>
                        <td className="p-2 border border-slate-200 font-bold">{r.student.fullNameKh}</td>
                        <td className="p-2 border border-slate-200 text-center">{r.student.gender}</td>
                        <td className="p-2 border border-slate-200 text-center">
                          {r.sem1Average !== null ? r.sem1Average.toFixed(2) : '—'}
                        </td>
                        <td className="p-2 border border-slate-200 text-center">
                          {r.sem2Average !== null ? r.sem2Average.toFixed(2) : '—'}
                        </td>
                        <td className="p-2 border border-slate-200 text-center font-extrabold text-indigo-900 bg-indigo-50/40">
                          {r.annualAverage !== null ? r.annualAverage.toFixed(2) : '—'}
                        </td>
                        <td className="p-2 border border-slate-200 text-center">
                          {r.hasData ? (
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${r.grade.badgeClass}`}>
                              {r.grade.letter}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-2 border border-slate-200 text-center font-extrabold text-amber-800 bg-amber-50/40">
                          {r.rank ?? '—'}
                        </td>
                        <td className="p-2 border border-slate-200 text-center font-bold">
                          <span
                            className={
                              r.outcome === 'ឡើងថ្នាក់'
                                ? 'text-emerald-700'
                                : r.outcome === 'ត្រួតថ្នាក់'
                                ? 'text-rose-700'
                                : 'text-slate-400'
                            }
                          >
                            {r.outcome}
                          </span>
                        </td>
                      </tr>
                    ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div className="print-only hidden">
              <OfficialSignatureFooter
                settings={db.settings}
                homeroomTeacher={activeClass.homeroomTeacher}
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== POPUP MODAL: COEFFICIENT MATRIX TABLE & PER-MONTH SETTING ==================== */}
      <CoefficientMatrixModal
        open={coeffModalOpen}
        onClose={() => setCoeffModalOpen(false)}
        db={db}
        selectedPeriodId={selectedPeriodId}
        onChangePeriodId={setSelectedPeriodId}
        activeClass={activeClass}
        isPureAdmin={isPureAdmin}
        assignedClassIds={session.assignedClassIds}
        initialEditClass={coeffInitialEditClass}
        onSavePeriodConfig={(periodId, config, targetClassId) => {
          onUpdatePeriodConfig(periodId, config, targetClassId);
          showToast(`បានរក្សាទុកការកំណត់មេគុណសម្រាប់${currentPeriodDef.label}!`);
        }}
        onDeleteScoreSheets={
          isPureAdmin && onDeleteScoreSheets
            ? (target, summaryLabel) => {
                onDeleteScoreSheets(target);
                showToast(`បានលុប${summaryLabel}រួចរាល់!`);
              }
            : undefined
        }
      />
    </div>
  );
};
