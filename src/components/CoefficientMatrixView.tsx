import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Database,
  SlidersHorizontal,
  Table2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { AppDatabase, Classroom, ClassScoreSheet, PeriodGradingConfig } from '../types';
import {
  getScaleMaxNumber,
  getScorePeriodGroupLabel,
  SCHOOL_CANONICAL_SUBJECTS,
  SCORE_PERIODS,
  SUBJECT_PRESETS,
} from '../utils/constants';
import {
  calculatePeriodResults,
  getEffectiveSubjectMax,
  resolveEnglishDeduction,
  round2,
} from '../utils/grading';
import { AppSelect } from './ui/SystemControls';

interface CoefficientMatrixModalProps {
  open: boolean;
  onClose: () => void;
  db: AppDatabase;
  selectedPeriodId: string;
  onChangePeriodId: (periodId: string) => void;
  activeClass: Classroom;
  /** Pure Admin sees & configures ALL Grades 7-12; Teachers see & configure ONLY their own assigned class(es) */
  isPureAdmin: boolean;
  assignedClassIds: string[];
  onSavePeriodConfig: (
    periodId: string,
    config: PeriodGradingConfig,
    targetClassId: string
  ) => void;
  onDeleteScoreSheets?: (
    target: { classId?: string; periodId?: string },
    summaryLabel: string
  ) => void;
  /** Optional initial class to jump straight into editing (still inside the same modal) */
  initialEditClass?: Classroom | null;
}

interface DeleteScoreTarget {
  kind: 'cell' | 'period' | 'class';
  classId?: string;
  periodId?: string;
  title: string;
  summaryLabel: string;
  affectedSheets: Array<{
    sheetId: string;
    className: string;
    periodLabel: string;
    gradedCount: number;
  }>;
  totalGradedEntries: number;
}

function countGradedStudentsInSheet(sheet?: ClassScoreSheet): number {
  if (!sheet?.scores) return 0;
  let count = 0;
  for (const stuScores of Object.values(sheet.scores)) {
    if (!stuScores) continue;
    if (Object.values(stuScores).some((v) => typeof v === 'number' && !Number.isNaN(v))) {
      count += 1;
    }
  }
  return count;
}

const COMPACT_COL_HEADER: Record<string, string> = {
  sub_dictation: 'សរសេរតាមអាន',
  sub_essay: 'តែងសេចក្ដី',
  sub_reading_speed: 'ល្បឿនអំណាន',
  sub_kh: 'ភាសាខ្មែរ',
  sub_math: 'គណិតវិទ្យា',
  sub_phy: 'រូបវិទ្យា',
  sub_chem: 'គីមីវិទ្យា',
  sub_bio: 'ជីវវិទ្យា',
  sub_hist: 'ប្រវត្តិវិទ្យា',
  sub_ict: 'ព័ត៌មានវិទ្យា',
  sub_moral: 'សីល-ពលរដ្ឋ',
  sub_earth: 'ផែនដីវិទ្យា',
  sub_geo: 'ភូមិវិទ្យា',
  sub_home_econ: 'គេហវិទ្យា',
  sub_sport: 'អប់រំកាយ',
  sub_life_skills: 'បំណិន',
  sub_econ: 'សេដ្ឋកិច្ច',
  sub_art: 'សិល្បៈ',
  sub_agri: 'កសិកម្ម',
  sub_eng: 'ភាសាបរទេស',
};

/**
 * Popup Modal displaying the school Coefficient Matrix Table (matching the official
 * orange-header spreadsheet) + inline per-month setting editor.
 * - Pure Admin: inspects & configures ALL grade levels / classes (7–12).
 * - Homeroom Teacher: strictly scoped to ONLY their own assigned class(es).
 */
export const CoefficientMatrixModal: React.FC<CoefficientMatrixModalProps> = ({
  open,
  onClose,
  db,
  selectedPeriodId,
  onChangePeriodId,
  activeClass,
  isPureAdmin,
  assignedClassIds,
  onSavePeriodConfig,
  onDeleteScoreSheets,
  initialEditClass = null,
}) => {
  const [matrixMode, setMatrixMode] = useState<'live_month' | 'baseline' | 'score_status'>('live_month');
  const [editingClass, setEditingClass] = useState<Classroom | null>(initialEditClass);
  const [draftConfig, setDraftConfig] = useState<PeriodGradingConfig | null>(() => null);
  const [savedNotice, setSavedNotice] = useState('');
  const [pendingDelete, setPendingDelete] = useState<DeleteScoreTarget | null>(null);
  const [bulkDeleteConfirmed, setBulkDeleteConfirmed] = useState(false);

  // Synchronize initialEditClass if opened directly in edit mode
  const [lastOpenKey, setLastOpenKey] = useState('');
  const openKey = open ? `${initialEditClass?.id || 'table'}_${selectedPeriodId}` : '';
  if (open && openKey !== lastOpenKey) {
    setLastOpenKey(openKey);
    if (initialEditClass) {
      openEditorForClass(initialEditClass);
    } else {
      setEditingClass(null);
      setDraftConfig(null);
    }
  } else if (!open && lastOpenKey !== '') {
    setLastOpenKey('');
  }

  function openEditorForClass(cls: Classroom) {
    const sheet = db.scoreSheets.find(
      (sh) => sh.classId === cls.id && sh.periodId === selectedPeriodId
    );
    const clsStudents = db.students.filter(
      (s) => s.classId === cls.id && s.status === 'កំពុងសិក្សា'
    );
    const clsActiveIds = calculatePeriodResults(cls, clsStudents, sheet).stats.activeSubjectIds;
    const existing = sheet?.periodConfig;
    const defaultMaxOverrides: Record<string, number> = {};
    cls.subjects.forEach((sub) => {
      const canonical = SCHOOL_CANONICAL_SUBJECTS.find((c) => c.id === sub.id);
      defaultMaxOverrides[sub.id] =
        existing?.subjectMaxOverrides?.[sub.id] ??
        (sub.maxScore > 0 ? sub.maxScore : canonical?.defaultMax || 50);
    });

    setEditingClass(cls);
    setDraftConfig({
      mode: existing?.mode || 'auto',
      englishDeduction: resolveEnglishDeduction(cls, sheet),
      includedSubjectIds:
        existing?.includedSubjectIds && existing.includedSubjectIds.length > 0
          ? [...existing.includedSubjectIds]
          : [...clsActiveIds],
      subjectMaxOverrides: defaultMaxOverrides,
    });
  }

  // Strictly scope classes: Admin sees ALL 7–12; Teacher sees ONLY own assigned class(es)
  const scopedClasses = useMemo(() => {
    if (isPureAdmin) return db.classes;
    const ownSet = new Set(assignedClassIds.length > 0 ? assignedClassIds : [activeClass.id]);
    const filtered = db.classes.filter((c) => ownSet.has(c.id));
    return filtered.length > 0 ? filtered : [activeClass];
  }, [isPureAdmin, db.classes, assignedClassIds, activeClass]);

  const periodDef =
    SCORE_PERIODS.find((p) => p.id === selectedPeriodId) ||
    SCORE_PERIODS.find((p) => p.id === 'm_oct') ||
    SCORE_PERIODS[0];

  const liveRows = useMemo(() => {
    return scopedClasses.map((cls) => {
      const clsStudents = db.students.filter(
        (s) => s.classId === cls.id && s.status === 'កំពុងសិក្សា'
      );
      const sheet = db.scoreSheets.find(
        (sh) => sh.classId === cls.id && sh.periodId === selectedPeriodId
      );
      const calc = calculatePeriodResults(cls, clsStudents, sheet);

      const scoredSubSet = new Set<string>();
      calc.results.forEach((r) => {
        Object.entries(r.scoresBySubject).forEach(([subId, val]) => {
          if (typeof val === 'number' && !Number.isNaN(val)) scoredSubSet.add(subId);
        });
      });

      const gradedCount = calc.results.filter((r) => r.hasAnyScore).length;
      const activeSet = new Set(calc.stats.activeSubjectIds);
      const subById = new Map(cls.subjects.map((s) => [s.id, s]));
      const engDed = resolveEnglishDeduction(cls, sheet);

      return {
        cls,
        sheet,
        calc,
        scoredSubSet,
        activeSet,
        subById,
        engDed,
        gradedCount,
        totalStudents: clsStudents.length,
        mode: sheet?.periodConfig?.mode || 'auto',
      };
    });
  }, [scopedClasses, db.students, db.scoreSheets, selectedPeriodId]);

  const editingRow = useMemo(
    () => (editingClass ? liveRows.find((r) => r.cls.id === editingClass.id) : undefined),
    [editingClass, liveRows]
  );

  const previewDraftDivisor = useMemo(() => {
    if (!draftConfig || !editingClass) return { totalMax: 0, divisor: 0 };
    const scale = getScaleMaxNumber(editingClass.gradingScale);
    const chosenIds =
      draftConfig.mode === 'manual'
        ? draftConfig.includedSubjectIds
        : editingRow?.calc.stats.activeSubjectIds || [];
    const totalMax = editingClass.subjects
      .filter(
        (sub) =>
          chosenIds.includes(sub.id) &&
          !sub.isSubComponentOf &&
          !(draftConfig.englishDeduction > 0 && (sub.isForeignLanguage || sub.id === 'sub_eng'))
      )
      .reduce((sum, sub) => sum + (draftConfig.subjectMaxOverrides[sub.id] || sub.maxScore || 50), 0);
    return { totalMax, divisor: totalMax > 0 ? round2(totalMax / scale) : 0 };
  }, [draftConfig, editingClass, editingRow]);

  const sheetLookup = useMemo(() => {
    const map = new Map<string, { sheet: ClassScoreSheet; gradedCount: number }>();
    for (const sh of db.scoreSheets) {
      map.set(`${sh.classId}::${sh.periodId}`, {
        sheet: sh,
        gradedCount: countGradedStudentsInSheet(sh),
      });
    }
    return map;
  }, [db.scoreSheets]);

  const classById = useMemo(() => new Map(db.classes.map((c) => [c.id, c])), [db.classes]);
  const periodById = useMemo(() => new Map(SCORE_PERIODS.map((p) => [p.id, p])), []);

  const scoreStatusStats = useMemo(() => {
    const perPeriod = new Map<string, { classesWithScores: number; totalSheets: number }>();
    for (const p of SCORE_PERIODS) {
      let classesWithScores = 0;
      let totalSheets = 0;
      for (const cls of scopedClasses) {
        const entry = sheetLookup.get(`${cls.id}::${p.id}`);
        if (entry) {
          totalSheets += 1;
          if (entry.gradedCount > 0) classesWithScores += 1;
        }
      }
      perPeriod.set(p.id, { classesWithScores, totalSheets });
    }
    let totalScoredCells = 0;
    for (const cls of scopedClasses) {
      for (const p of SCORE_PERIODS) {
        const entry = sheetLookup.get(`${cls.id}::${p.id}`);
        if (entry && entry.gradedCount > 0) totalScoredCells += 1;
      }
    }
    return { perPeriod, totalScoredCells };
  }, [scopedClasses, sheetLookup]);

  const openDeleteConfirm = (kind: 'cell' | 'period' | 'class', classId?: string, periodId?: string) => {
    if (!isPureAdmin || !onDeleteScoreSheets) return;
    const affectedSheets = db.scoreSheets
      .filter((sh) => {
        if (classId && sh.classId !== classId) return false;
        if (periodId && sh.periodId !== periodId) return false;
        return true;
      })
      .map((sh) => ({
        sheetId: sh.id,
        className: classById.get(sh.classId)?.name || sh.classId,
        periodLabel: periodById.get(sh.periodId)?.label || sh.periodId,
        gradedCount: countGradedStudentsInSheet(sh),
      }))
      .sort((a, b) => a.className.localeCompare(b.className) || a.periodLabel.localeCompare(b.periodLabel));

    if (affectedSheets.length === 0) return;

    const totalGradedEntries = affectedSheets.reduce((sum, s) => sum + s.gradedCount, 0);
    const clsName = classId ? classById.get(classId)?.name || classId : '';
    const pLabel = periodId ? periodById.get(periodId)?.label || periodId : '';
    const pShort = periodId ? periodById.get(periodId)?.shortLabel || periodId : '';

    const title =
      kind === 'cell'
        ? `លុបពិន្ទុថ្នាក់ ${clsName} — ${pLabel}`
        : kind === 'period'
        ? `លុបពិន្ទុគ្រប់ថ្នាក់ — ${pLabel}`
        : `លុបពិន្ទុគ្រប់ខែ — ថ្នាក់ ${clsName}`;
    const summaryLabel =
      kind === 'cell'
        ? `ពិន្ទុថ្នាក់ ${clsName} (${pShort})`
        : kind === 'period'
        ? `ពិន្ទុគ្រប់ថ្នាក់ (${pShort})`
        : `ពិន្ទុគ្រប់ខែរបស់ថ្នាក់ ${clsName}`;

    setBulkDeleteConfirmed(false);
    setPendingDelete({
      kind,
      classId,
      periodId,
      title,
      summaryLabel,
      affectedSheets,
      totalGradedEntries,
    });
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete || !onDeleteScoreSheets) return;
    if (pendingDelete.affectedSheets.length > 1 && !bulkDeleteConfirmed) return;
    onDeleteScoreSheets(
      { classId: pendingDelete.classId, periodId: pendingDelete.periodId },
      pendingDelete.summaryLabel
    );
    setSavedNotice(`បានលុប${pendingDelete.summaryLabel}រួចរាល់!`);
    setTimeout(() => setSavedNotice(''), 3000);
    setPendingDelete(null);
    setBulkDeleteConfirmed(false);
  };

  if (!open) return null;

  const importedClassCount = liveRows.filter((r) => r.gradedCount > 0).length;

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !draftConfig) return;
    onSavePeriodConfig(selectedPeriodId, draftConfig, editingClass.id);
    setSavedNotice(`បានរក្សាទុកមេគុណ ${editingClass.name} (${periodDef.shortLabel})!`);
    setTimeout(() => setSavedNotice(''), 2500);
    setEditingClass(null);
    setDraftConfig(null);
  };

  return (
    <div
      className="ks-modal-backdrop no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ks-modal-card max-w-6xl rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl flex flex-col">
        {/* Pinned Header */}
        <div className="shrink-0 border-b border-orange-200 bg-gradient-to-r from-orange-50 via-amber-50/70 to-white px-4 py-3 sm:px-5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2 truncate">
                <Table2 className="h-4 w-4 text-orange-600 shrink-0" />
                <span className="truncate">
                  {editingClass
                    ? `កែ Setting មេគុណ — ${editingClass.name} (${periodDef.label})`
                    : isPureAdmin
                    ? 'តារាង Setting មេគុណប្រចាំខែ (គ្រប់កម្រិតថ្នាក់ ៧–១២)'
                    : `តារាងមេគុណប្រចាំខែ — ${activeClass.name}`}
                </span>
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                {isPureAdmin
                  ? 'Admin កំណត់ និងផ្ទៀងផ្ទាត់មុខវិជ្ជាមាន/អត់គ្រប់កម្រិតថ្នាក់តាមខែ'
                  : 'មើល និងកែសម្រួលមេគុណសម្រាប់តែថ្នាក់ខ្លួនឯងប៉ុណ្ណោះ (ពិន្ទុសិស្សយកតាម Admin Import)'}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 shrink-0"
              aria-label="បិទ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Controls row (Month + View toggle / Back button) */}
          {!editingClass ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <AppSelect
                  value={selectedPeriodId}
                  onChange={onChangePeriodId}
                  title="ជ្រើសរើសខែ / ឆមាស"
                  options={SCORE_PERIODS.map((p) => ({
                    value: p.id,
                    label: p.label,
                    group: getScorePeriodGroupLabel(p),
                  }))}
                  className="w-full sm:w-auto max-w-full rounded-xl border border-orange-300 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-900"
                />

                {isPureAdmin && (
                  <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setMatrixMode('live_month')}
                      className={`rounded-lg px-2.5 py-1 transition ${
                        matrixMode === 'live_month'
                          ? 'bg-orange-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ជាក់ស្ដែង ({periodDef.shortLabel})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatrixMode('score_status')}
                      className={`rounded-lg px-2.5 py-1 transition inline-flex items-center gap-1 ${
                        matrixMode === 'score_status'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Database className="h-3 w-3" />
                      ស្ថានភាពពិន្ទុ ({scoreStatusStats.totalScoredCells})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatrixMode('baseline')}
                      className={`rounded-lg px-2.5 py-1 transition ${
                        matrixMode === 'baseline'
                          ? 'bg-orange-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ស្តង់ដារ ៨ កម្រិត
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-emerald-200 px-2 py-1 font-bold text-emerald-800">
                  <Database className="h-3 w-3 text-emerald-600" />
                  DB ({periodDef.shortLabel})៖ {importedClassCount}/{liveRows.length} ថ្នាក់
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-semibold text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> មានពិន្ទុ
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 border border-rose-200 px-2 py-0.5 font-semibold text-rose-700">
                  <XCircle className="h-3 w-3 text-rose-500" /> អត់មានខែនេះ
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingClass(null);
                  setDraftConfig(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                ត្រឡប់ទៅតារាងមេគុណ
              </button>
              <span className="rounded-lg bg-indigo-100 px-2.5 py-1 text-[11px] font-extrabold text-indigo-900">
                {editingClass.name} • {periodDef.shortLabel}
              </span>
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-4 space-y-3">
          {!editingClass ? (
            matrixMode === 'score_status' && isPureAdmin ? (
              <>
                <div className="rounded-2xl border border-emerald-200 bg-white overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-emerald-700 text-white">
                          <th className="sticky left-0 z-20 bg-emerald-700 border border-emerald-600/70 px-2.5 py-2 text-left font-extrabold whitespace-nowrap min-w-[116px]">
                            ថ្នាក់ / ខែ
                          </th>
                          {SCORE_PERIODS.map((p) => {
                            const stat = scoreStatusStats.perPeriod.get(p.id);
                            const count = stat?.classesWithScores || 0;
                            const totalSheets = stat?.totalSheets || 0;
                            return (
                              <th
                                key={p.id}
                                className={`border border-emerald-600/70 px-1.5 py-2 text-center font-bold whitespace-nowrap min-w-[68px] ${
                                  p.id === selectedPeriodId ? 'bg-emerald-900' : ''
                                }`}
                              >
                                <div className="flex flex-col items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onChangePeriodId(p.id)}
                                    className="text-[10.5px] font-extrabold hover:underline"
                                    title={`ប្ដូរទៅ ${p.label}`}
                                  >
                                    {p.shortLabel}
                                  </button>
                                  <span
                                    className={`rounded px-1 text-[9px] font-bold ${
                                      count > 0
                                        ? 'bg-emerald-100 text-emerald-900'
                                        : 'bg-emerald-800/70 text-emerald-200'
                                    }`}
                                  >
                                    {count}/{scopedClasses.length}
                                  </span>
                                  {onDeleteScoreSheets && totalSheets > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => openDeleteConfirm('period', undefined, p.id)}
                                      className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white hover:bg-rose-700"
                                      title={`លុបពិន្ទុគ្រប់ថ្នាក់សម្រាប់ ${p.label}`}
                                    >
                                      <Trash2 className="h-2.5 w-2.5" />
                                      លុបខែ
                                    </button>
                                  )}
                                </div>
                              </th>
                            );
                          })}
                          <th className="border border-emerald-600/70 bg-emerald-800 px-2 py-2 text-center font-extrabold whitespace-nowrap min-w-[82px]">
                            លុបថ្នាក់
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {scopedClasses.map((cls, idx) => {
                          const rowBg =
                            cls.id === activeClass.id
                              ? 'bg-amber-50/90'
                              : idx % 2 === 1
                              ? 'bg-emerald-50/30'
                              : 'bg-white';
                          const classSheetsCount = SCORE_PERIODS.filter((p) =>
                            sheetLookup.has(`${cls.id}::${p.id}`)
                          ).length;
                          const classScoredMonths = SCORE_PERIODS.filter((p) => {
                            const entry = sheetLookup.get(`${cls.id}::${p.id}`);
                            return entry && entry.gradedCount > 0;
                          }).length;
                          return (
                            <tr key={cls.id} className={`${rowBg} hover:bg-emerald-50/70 transition`}>
                              <td
                                className={`sticky left-0 z-10 border border-slate-200 px-2.5 py-2 font-extrabold whitespace-nowrap ${rowBg}`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-slate-900">{cls.name}</span>
                                  <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-600">
                                    {classScoredMonths}/{SCORE_PERIODS.length}
                                  </span>
                                </div>
                              </td>
                              {SCORE_PERIODS.map((p) => {
                                const entry = sheetLookup.get(`${cls.id}::${p.id}`);
                                if (!entry) {
                                  return (
                                    <td
                                      key={p.id}
                                      className="border border-slate-200 px-1 py-1.5 text-center text-slate-300"
                                    >
                                      —
                                    </td>
                                  );
                                }
                                const hasScores = entry.gradedCount > 0;
                                return (
                                  <td
                                    key={p.id}
                                    className={`border border-slate-200 px-1 py-1.5 text-center ${
                                      p.id === selectedPeriodId ? 'bg-amber-50/60' : ''
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      disabled={!onDeleteScoreSheets}
                                      onClick={() => openDeleteConfirm('cell', cls.id, p.id)}
                                      className={`inline-flex items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 text-[9.5px] font-extrabold transition ${
                                        hasScores
                                          ? 'bg-emerald-100 text-emerald-900 hover:bg-rose-100 hover:text-rose-800 border border-emerald-200'
                                          : 'bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-700 border border-slate-200'
                                      }`}
                                      title={
                                        hasScores
                                          ? `${cls.name} • ${p.label} (${entry.gradedCount} នាក់) — ចុចដើម្បីលុប`
                                          : `${cls.name} • ${p.label} (មានតែការកំណត់) — ចុចដើម្បីលុប`
                                      }
                                    >
                                      <span>{hasScores ? `${entry.gradedCount}នាក់` : 'កំណត់'}</span>
                                      {onDeleteScoreSheets && <Trash2 className="h-2.5 w-2.5 opacity-60 shrink-0" />}
                                    </button>
                                  </td>
                                );
                              })}
                              <td className="border border-slate-200 px-2 py-1.5 text-center whitespace-nowrap">
                                {onDeleteScoreSheets && classSheetsCount > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => openDeleteConfirm('class', cls.id, undefined)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-extrabold text-rose-700 hover:bg-rose-600 hover:text-white transition"
                                    title={`លុបពិន្ទុគ្រប់ខែរបស់ថ្នាក់ ${cls.name}`}
                                  >
                                    <Trash2 className="h-3 w-3 shrink-0" />
                                    លុប ({classSheetsCount})
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-300">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    ចុចលើប្រអប់ពណ៌បៃតងដើម្បីលុបពិន្ទុ <strong>១ ថ្នាក់ × ១ ខែ</strong>, ចុច{' '}
                    <strong>«លុបខែ»</strong> លើក្បាលតារាងដើម្បីលុបខែនោះគ្រប់ថ្នាក់ ឬចុច{' '}
                    <strong>«លុប (X)»</strong> ចុងជួរដើម្បីលុបគ្រប់ខែរបស់ថ្នាក់នោះ។ ប្រព័ន្ធនឹងសួរបញ្ជាក់ជានិច្ចមុនលុប។
                  </p>
                </div>
              </>
            ) : (
            <>
              <div className="rounded-2xl border border-orange-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#ef5d1a] text-white">
                        <th className="sticky left-0 z-20 bg-[#ef5d1a] border border-orange-300/60 px-2.5 py-2 text-left font-extrabold whitespace-nowrap min-w-[128px]">
                          កម្រិតថ្នាក់
                        </th>
                        {SCHOOL_CANONICAL_SUBJECTS.map((canon) => (
                          <th
                            key={canon.id}
                            className="border border-orange-300/60 px-1.5 py-2 text-center font-bold align-bottom min-w-[40px]"
                            title={canon.name}
                          >
                            <span className="inline-block [writing-mode:vertical-rl] rotate-180 leading-tight max-h-24 text-[10px] font-extrabold tracking-tight">
                              {COMPACT_COL_HEADER[canon.id] || canon.name}
                            </span>
                          </th>
                        ))}
                        <th className="border border-orange-300/60 px-1.5 py-2 text-center font-bold align-bottom min-w-[40px] bg-[#d94d0e]">
                          <span className="inline-block [writing-mode:vertical-rl] rotate-180 leading-tight max-h-24 text-[10px] font-extrabold">
                            ដកអង់គ្លេស25
                          </span>
                        </th>
                        <th className="border border-orange-300/60 px-2 py-2 text-center font-extrabold bg-[#d94d0e] min-w-[50px]">
                          សរុប
                        </th>
                        <th className="border border-orange-300/60 px-2 py-2 text-center font-extrabold bg-[#c84308] min-w-[50px]">
                          មេគុណ
                        </th>
                        {matrixMode === 'live_month' && (
                          <th className="border border-orange-300/60 px-2 py-2 text-center font-extrabold bg-[#b73905] whitespace-nowrap">
                            កំណត់
                          </th>
                        )}
                      </tr>
                    </thead>

                    <tbody>
                      {matrixMode === 'live_month' || !isPureAdmin
                        ? liveRows.map((row, idx) => {
                            const isActive = row.cls.id === activeClass.id;
                            const rowBg = isActive
                              ? 'bg-amber-50/90'
                              : idx % 2 === 1
                              ? 'bg-orange-50/45'
                              : 'bg-white';
                            return (
                              <tr key={row.cls.id} className={`${rowBg} hover:bg-orange-100/40 transition`}>
                                <td
                                  className={`sticky left-0 z-10 border border-orange-200/80 px-2.5 py-2 font-extrabold whitespace-nowrap ${rowBg}`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className={isActive ? 'text-indigo-800' : 'text-slate-900'}>
                                      {row.cls.name}
                                    </span>
                                    {row.gradedCount > 0 ? (
                                      <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-extrabold text-emerald-800">
                                        {row.gradedCount}នាក់
                                      </span>
                                    ) : (
                                      <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-400">
                                        ទទេ
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {SCHOOL_CANONICAL_SUBJECTS.map((canon) => {
                                  const sub = row.subById.get(canon.id);
                                  const effMax = sub ? getEffectiveSubjectMax(sub, row.sheet) : 0;
                                  const isSubComp = Boolean(canon.isSubComponentOf);
                                  const isEngBonus = row.engDed > 0 && Boolean(canon.isForeignLanguage);
                                  const hasScoresThisMonth = row.scoredSubSet.has(canon.id);
                                  const includedInDivisor = row.activeSet.has(canon.id);
                                  const expectedInBaseline = (sub?.maxScore || 0) > 0;

                                  if (isSubComp) {
                                    const val = sub?.maxScore || 0;
                                    if (!val && !hasScoresThisMonth) {
                                      return (
                                        <td
                                          key={canon.id}
                                          className="border border-orange-200/60 px-1 py-2 text-center text-slate-300"
                                        />
                                      );
                                    }
                                    return (
                                      <td
                                        key={canon.id}
                                        className="border border-orange-200/60 px-1 py-2 text-center font-semibold text-slate-600 bg-slate-50/70"
                                        title="បូកចូលក្នុង ភាសាខ្មែរ (មិនរាប់ត្រួត)"
                                      >
                                        <span className="text-[10px]">({val || canon.defaultMax})</span>
                                      </td>
                                    );
                                  }

                                  if (isEngBonus) {
                                    const val = effMax || sub?.maxScore || 50;
                                    return (
                                      <td
                                        key={canon.id}
                                        className={`border border-orange-200/60 px-1 py-2 text-center font-bold ${
                                          hasScoresThisMonth
                                            ? 'bg-sky-50/80 text-sky-900'
                                            : 'bg-white text-slate-500'
                                        }`}
                                      >
                                        <span>{val}</span>
                                        {hasScoresThisMonth && (
                                          <span className="block text-[8px] font-extrabold text-sky-600">+25</span>
                                        )}
                                      </td>
                                    );
                                  }

                                  if (includedInDivisor) {
                                    const displayMax = effMax > 0 ? effMax : canon.defaultMax;
                                    return (
                                      <td
                                        key={canon.id}
                                        className={`border border-orange-200/60 px-1 py-2 text-center font-extrabold ${
                                          hasScoresThisMonth
                                            ? 'bg-emerald-50/80 text-emerald-950'
                                            : 'text-slate-800'
                                        }`}
                                      >
                                        <div className="inline-flex flex-col items-center leading-none">
                                          <span>{displayMax}</span>
                                          {hasScoresThisMonth && (
                                            <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                          )}
                                        </div>
                                      </td>
                                    );
                                  }

                                  if (expectedInBaseline && row.gradedCount > 0) {
                                    return (
                                      <td
                                        key={canon.id}
                                        className="border border-orange-200/60 px-1 py-2 text-center bg-rose-50/90 text-rose-600 font-bold"
                                        title={`${canon.name}: អត់មានពិន្ទុក្នុងខែនេះ`}
                                      >
                                        <span className="line-through text-[10px]">{sub?.maxScore}</span>
                                        <span className="block text-[8px] font-extrabold text-rose-600">អត់</span>
                                      </td>
                                    );
                                  }

                                  return (
                                    <td
                                      key={canon.id}
                                      className="border border-orange-200/60 px-1 py-2 text-center text-slate-300"
                                    />
                                  );
                                })}

                                <td className="border border-orange-200/80 px-1.5 py-2 text-center font-bold text-slate-800 bg-amber-50/40">
                                  {row.engDed}
                                </td>
                                <td className="border border-orange-200/80 px-2 py-2 text-center font-extrabold text-slate-950 bg-orange-100/50">
                                  {row.calc.stats.totalMaxForDivisor}
                                </td>
                                <td className="border border-orange-200/80 px-2 py-2 text-center font-extrabold text-indigo-950 bg-amber-100/70">
                                  {row.calc.stats.totalCoefficient}
                                </td>
                                <td className="border border-orange-200/80 px-2 py-2 text-center whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1">
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                                        row.mode === 'manual'
                                          ? 'bg-indigo-100 text-indigo-800'
                                          : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {row.mode === 'manual' ? 'ដៃ' : 'Auto'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openEditorForClass(row.cls)}
                                      className="inline-flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                                    >
                                      <SlidersHorizontal className="h-3 w-3 text-indigo-600" />
                                      កែ
                                    </button>
                                    {isPureAdmin && onDeleteScoreSheets && row.sheet && (
                                      <button
                                        type="button"
                                        onClick={() => openDeleteConfirm('cell', row.cls.id, selectedPeriodId)}
                                        className="inline-flex items-center gap-0.5 rounded-lg border border-rose-200 bg-rose-50 px-1.5 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white transition"
                                        title={`លុបពិន្ទុ ${row.cls.name} (${periodDef.label})`}
                                        aria-label={`លុបពិន្ទុ ${row.cls.name} (${periodDef.label})`}
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        : SUBJECT_PRESETS.map((preset, idx) => {
                            const subById = new Map(preset.subjects.map((s) => [s.id, s]));
                            const rowBg = idx % 2 === 1 ? 'bg-orange-50/55' : 'bg-white';
                            const shortLabel = preset.label.split(' (')[0].replace('ថ្នាក់ទី ', '');
                            return (
                              <tr key={preset.id} className={rowBg}>
                                <td
                                  className={`sticky left-0 z-10 border border-orange-200/80 px-2.5 py-2 font-extrabold text-slate-900 whitespace-nowrap ${rowBg}`}
                                >
                                  {shortLabel}
                                </td>
                                {SCHOOL_CANONICAL_SUBJECTS.map((canon) => {
                                  const sub = subById.get(canon.id);
                                  const val = sub?.maxScore || 0;
                                  return (
                                    <td
                                      key={canon.id}
                                      className={`border border-orange-200/60 px-1.5 py-2 text-center ${
                                        val > 0
                                          ? canon.isSubComponentOf
                                            ? 'font-semibold text-slate-600 bg-slate-50/60'
                                            : 'font-bold text-slate-900'
                                          : ''
                                      }`}
                                    >
                                      {val > 0 ? val : ''}
                                    </td>
                                  );
                                })}
                                <td className="border border-orange-200/80 px-1.5 py-2 text-center font-bold text-slate-800">
                                  {preset.englishDeduction}
                                </td>
                                <td className="border border-orange-200/80 px-2 py-2 text-center font-extrabold text-slate-950 bg-orange-100/50">
                                  {preset.defaultMaxTotal}
                                </td>
                                <td className="border border-orange-200/80 px-2 py-2 text-center font-extrabold text-indigo-950 bg-amber-100/70">
                                  {preset.defaultDivisor}
                                </td>
                              </tr>
                            );
                          })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-950">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>រូបមន្តស្វ័យប្រវត្តិ៖</strong> បើខែណាមួយអត់មានពិន្ទុមុខវិជ្ជា (ឧ. ព័ត៌មានវិទ្យា IT 50 ក្នុងខែធ្នូ) តារាងនឹងបង្ហាញ{' '}
                  <span className="font-bold text-rose-700">50 អត់</span> ហើយដកចេញពីសរុប (<strong>675 → 625</strong>) និងមេគុណ (<strong>13.5 → 12.5</strong>)។
                </p>
              </div>
            </>
            )
          ) : (
            draftConfig && (
              <form id="ks-coeff-edit-form" onSubmit={handleSaveEditor} className="space-y-3.5 max-w-2xl mx-auto">
                {/* Mode Switch: Auto vs Manual */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftConfig({ ...draftConfig, mode: 'auto' })}
                    className={`rounded-2xl border-2 p-3 text-left transition ${
                      draftConfig.mode === 'auto'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <p className="text-xs font-extrabold flex items-center gap-1">
                      {draftConfig.mode === 'auto' && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                      ស្វ័យប្រវត្តិ (Auto)
                    </p>
                    <p className="text-[10px] opacity-80 mt-0.5">
                      គណនាមេគុណតាមមុខវិជ្ជាជាក់ស្ដែងដែលមានពិន្ទុ Import ចូល
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDraftConfig({ ...draftConfig, mode: 'manual' })}
                    className={`rounded-2xl border-2 p-3 text-left transition ${
                      draftConfig.mode === 'manual'
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <p className="text-xs font-extrabold flex items-center gap-1">
                      {draftConfig.mode === 'manual' && <Check className="h-3.5 w-3.5 text-indigo-600" />}
                      កំណត់ដៃសម្រាប់ខែនេះ
                    </p>
                    <p className="text-[10px] opacity-80 mt-0.5">
                      ធីកបើក/បិទមុខវិជ្ជានីមួយៗ (IT, អប់រំកាយ...) និងកែពិន្ទុពេញ
                    </p>
                  </button>
                </div>

                {/* ENG - 25 Deduction Rule */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50/70 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-sky-950">រូបមន្តភាសាបរទេស (ENG - 25)</p>
                    <p className="text-[10px] text-sky-800 leading-relaxed">
                      ថ្នាក់ទី ៩ និង ១២៖ ពិន្ទុអង់គ្លេស &gt; 25 យកដក 25 ជាពិន្ទុបន្ថែម
                    </p>
                  </div>
                  <AppSelect
                    value={String(draftConfig.englishDeduction)}
                    onChange={(v) =>
                      setDraftConfig({ ...draftConfig, englishDeduction: Number(v) })
                    }
                    title="កំណត់ការដកពិន្ទុអង់គ្លេស (ENG - 25)"
                    options={[
                      { value: '0', label: 'មិនដក (0)' },
                      { value: '25', label: 'ដក 25 (ENG - 25)' },
                    ]}
                    className="w-full sm:w-auto shrink-0 rounded-xl border border-sky-300 bg-white px-3 py-2 text-xs font-extrabold text-sky-950"
                  />
                </div>

                {/* Live Divisor Preview */}
                <div className="rounded-2xl bg-indigo-950 px-4 py-3 text-white flex items-center justify-between">
                  <div>
                    <p className="text-[10px] text-indigo-200">សរុបពិន្ទុពេញ (សម្រាប់គណនាមេគុណ)</p>
                    <p className="text-lg font-extrabold">{previewDraftDivisor.totalMax} ពិន្ទុ</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-amber-200">មេគុណខែនេះ (សរុប ÷ 50)</p>
                    <p className="text-xl font-extrabold text-amber-300">{previewDraftDivisor.divisor}</p>
                  </div>
                </div>

                {/* Subject Checkboxes + Max Scores */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {editingClass.subjects
                    .filter((sub) => !sub.isSubComponentOf)
                    .map((sub) => {
                      const isManual = draftConfig.mode === 'manual';
                      const checked = isManual
                        ? draftConfig.includedSubjectIds.includes(sub.id)
                        : Boolean(editingRow?.activeSet.has(sub.id));
                      const maxVal = draftConfig.subjectMaxOverrides[sub.id] ?? (sub.maxScore || 50);
                      const isEngBonus =
                        draftConfig.englishDeduction > 0 && (sub.isForeignLanguage || sub.id === 'sub_eng');

                      return (
                        <div
                          key={sub.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs min-w-0 ${
                            checked ? 'border-indigo-200 bg-indigo-50/40' : 'border-slate-200 bg-slate-50/50 opacity-75'
                          }`}
                        >
                          <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              disabled={!isManual}
                              checked={checked}
                              onChange={() => {
                                const next = checked
                                  ? draftConfig.includedSubjectIds.filter((id) => id !== sub.id)
                                  : [...draftConfig.includedSubjectIds, sub.id];
                                setDraftConfig({ ...draftConfig, includedSubjectIds: next });
                              }}
                              className="accent-indigo-600 h-4 w-4 rounded shrink-0"
                            />
                            <span className="truncate">{sub.name}</span>
                            {isEngBonus && (
                              <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-800 shrink-0">
                                ENG-25
                              </span>
                            )}
                          </label>

                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="number"
                              min={1}
                              max={200}
                              value={maxVal}
                              onChange={(e) =>
                                setDraftConfig({
                                  ...draftConfig,
                                  subjectMaxOverrides: {
                                    ...draftConfig.subjectMaxOverrides,
                                    [sub.id]: Math.max(1, Number(e.target.value) || 50),
                                  },
                                })
                              }
                              className="w-14 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-center text-xs font-extrabold"
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              </form>
            )
          )}
        </div>

        {/* Pinned Footer */}
        <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-2">
          {!editingClass ? (
            <>
              <span className="text-[11px] text-slate-500 truncate min-w-0">
                {matrixMode === 'score_status'
                  ? 'ចុចលើប្រអប់ថ្នាក់/ខែ ដើម្បីលុបពិន្ទុ (មានផ្ទាំងបញ្ជាក់)'
                  : 'ចុច «កែ» លើជួរថ្នាក់ ដើម្បីកំណត់ Auto/ដៃសម្រាប់ខែនោះ'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white shrink-0"
              >
                បិទ
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingClass(null);
                  setDraftConfig(null);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                form="ks-coeff-edit-form"
                className="flex-1 sm:flex-none rounded-xl bg-indigo-600 px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
              >
                រក្សាទុកការកំណត់មេគុណ
              </button>
            </>
          )}
        </div>
      </div>

      {/* Confirmation Dialog (z-[65] stacks cleanly above primary modal per AGENTS.md) */}
      {pendingDelete && (
        <div
          className="ks-picker-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPendingDelete(null);
              setBulkDeleteConfirmed(false);
            }
          }}
        >
          <div className="ks-modal-sheet max-w-md w-full rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-extrabold text-rose-900 leading-snug">
                  បញ្ជាក់ការលុបពិន្ទុ
                </h4>
                <p className="text-xs font-bold text-slate-700 mt-0.5 break-words">
                  {pendingDelete.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingDelete(null);
                  setBulkDeleteConfirmed(false);
                }}
                aria-label="បិទ"
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-3 space-y-2 text-xs text-rose-950">
              <p className="leading-relaxed">
                តើអ្នកប្រាកដទេថាចង់លុប <strong>{pendingDelete.affectedSheets.length} តារាងពិន្ទុ</strong>{' '}
                (សិស្សមានពិន្ទុសរុប <strong>{pendingDelete.totalGradedEntries}</strong> ជួរ)? ទិន្នន័យពិន្ទុ
                និងមតិយោបល់នឹងត្រូវលុបជាអចិន្ត្រៃយ៍ចេញពី Database Supabase ហើយមិនអាចទាញមកវិញបានទេ!
              </p>
              <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto pt-0.5">
                {pendingDelete.affectedSheets.map((item) => (
                  <span
                    key={item.sheetId}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-bold text-rose-900"
                  >
                    <span className="truncate max-w-[160px]">
                      {pendingDelete.kind === 'period'
                        ? item.className
                        : pendingDelete.kind === 'class'
                        ? item.periodLabel
                        : `${item.className} • ${item.periodLabel}`}
                    </span>
                    <span className="text-rose-500">({item.gradedCount}នាក់)</span>
                  </span>
                ))}
              </div>
            </div>

            {pendingDelete.affectedSheets.length > 1 && (
              <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkDeleteConfirmed}
                  onChange={(e) => setBulkDeleteConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-rose-600 rounded shrink-0"
                />
                <span className="font-bold leading-snug">
                  ខ្ញុំយល់ព្រម និងបញ្ជាក់ការលុបពិន្ទុទាំង {pendingDelete.affectedSheets.length}{' '}
                  តារាងខាងលើជាអចិន្ត្រៃយ៍
                </span>
              </label>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPendingDelete(null);
                  setBulkDeleteConfirmed(false);
                }}
                className="w-full sm:w-auto rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                បោះបង់
              </button>
              <button
                type="button"
                disabled={pendingDelete.affectedSheets.length > 1 && !bulkDeleteConfirmed}
                onClick={handleConfirmDelete}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Trash2 className="h-3.5 w-3.5" />
                បញ្ជាក់លុបចោល
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
