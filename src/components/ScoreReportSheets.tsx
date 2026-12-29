import React, { useEffect, useMemo, useState } from 'react';
import { Printer, SlidersHorizontal } from 'lucide-react';
import { AppDatabase, Classroom, Student } from '../types';
import {
  getScorePeriodGroupLabel,
  SCORE_PERIODS,
} from '../utils/constants';
import {
  calculatePeriodResults,
  calculateSemesterSummary,
  calculateSubjectPassAnalysis,
} from '../utils/grading';
import { ensureKhmerFontsLoaded } from '../utils/khmerFonts';
import { buildPrintCssVars, loadSavedPrintConfig, PrintLiveDataField } from '../utils/printConfig';
import {
  buildResultLiveDataFields,
  computeDetailedResultStats,
  PrintLiveChartDataset,
} from '../utils/printResultData';
import { AppSelect } from './ui/SystemControls';
import { OfficialSchoolHeader, OfficialSignatureFooter } from './OfficialSchoolHeader';
import { OfficialResultSheet } from './OfficialResultSheet';
import { OfficialBreakdownSheet } from './OfficialBreakdownSheet';
import {
  OfficialPrintFooter,
  OfficialPrintHeader,
  resolveTeacherContact,
} from './OfficialPrintFrame';
import { GlobalPrintModal } from './GlobalPrintModal';

export type ScoreReportSheetMode =
  | 'monthly_result'
  | 'monthly_breakdown'
  | 'semester_exam'
  | 'semester_breakdown'
  | 'semester_summary';

interface ScoreReportSheetsProps {
  mode: ScoreReportSheetMode;
  db: AppDatabase;
  activeClass: Classroom;
  activeStudents: Student[];
  selectedPeriodId: string;
  onChangePeriodId: (periodId: string) => void;
  /** Admin & teacher can edit; students/class leaders/guests are read-only Print/PNG viewers. */
  canEdit?: boolean;
  /** Open directly into fullscreen Print Studio when clicking a report card (skip review screen). */
  directOpen?: boolean;
  onBackToHub?: () => void;
}

export const ScoreReportSheets: React.FC<ScoreReportSheetsProps> = ({
  mode,
  db,
  activeClass,
  activeStudents,
  selectedPeriodId,
  onChangePeriodId,
  canEdit = true,
  directOpen = false,
  onBackToHub,
}) => {
  const [semester, setSemester] = useState<1 | 2>(1);
  const [printModalOpen, setPrintModalOpen] = useState(directOpen);
  const [configVersion, setConfigVersion] = useState(0);

  useEffect(() => {
    if (directOpen) setPrintModalOpen(true);
  }, [directOpen, mode]);

  const handleCloseStudio = () => {
    setPrintModalOpen(false);
    setConfigVersion((v) => v + 1);
    if (directOpen && onBackToHub) onBackToHub();
  };

  const isSemesterMode =
    mode === 'semester_exam' || mode === 'semester_breakdown' || mode === 'semester_summary';

  const resolvedPeriodId = isSemesterMode
    ? semester === 1
      ? 'sem1_exam'
      : 'sem2_exam'
    : selectedPeriodId;

  const periodDef =
    SCORE_PERIODS.find((p) => p.id === resolvedPeriodId) ||
    SCORE_PERIODS.find((p) => p.id === 'm_oct') ||
    SCORE_PERIODS[0];

  const sheet = useMemo(
    () =>
      db.scoreSheets.find(
        (s) => s.classId === activeClass.id && s.periodId === periodDef.id
      ),
    [db.scoreSheets, activeClass.id, periodDef.id]
  );

  const periodCalc = useMemo(
    () => calculatePeriodResults(activeClass, activeStudents, sheet),
    [activeClass, activeStudents, sheet]
  );

  const rankedRows = useMemo(
    () =>
      [...periodCalc.results].sort((a, b) => {
        if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
        if (a.rank !== null) return -1;
        if (b.rank !== null) return 1;
        return a.student.fullNameKh.localeCompare(b.student.fullNameKh, 'km');
      }),
    [periodCalc.results]
  );

  const visibleSubjects = useMemo(() => {
    const activeSet = new Set(periodCalc.stats.activeSubjectIds);
    return activeClass.subjects.filter(
      (sub) =>
        !sub.isSubComponentOf &&
        (activeSet.has(sub.id) ||
          periodCalc.results.some((r) => typeof r.scoresBySubject[sub.id] === 'number'))
    );
  }, [activeClass.subjects, periodCalc]);

  const semCalc = useMemo(
    () => calculateSemesterSummary(activeClass, activeStudents, db.scoreSheets, semester),
    [activeClass, activeStudents, db.scoreSheets, semester]
  );

  const semRankedRows = useMemo(
    () =>
      [...semCalc.rows].sort((a, b) => {
        if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
        if (a.rank !== null) return -1;
        if (b.rank !== null) return 1;
        return a.student.fullNameKh.localeCompare(b.student.fullNameKh, 'km');
      }),
    [semCalc.rows]
  );

  const { teacherName: resolvedTeacherName, teacherPhone: resolvedTeacherPhone } = useMemo(
    () => resolveTeacherContact(db, activeClass),
    [db, activeClass]
  );

  const isOfficialResultMode = mode === 'monthly_result' || mode === 'semester_exam';
  const isBreakdownMode = mode === 'monthly_breakdown' || mode === 'semester_breakdown';

  const periodSubjectAnalysis = useMemo(
    () => calculateSubjectPassAnalysis(activeClass, activeStudents, db.scoreSheets, periodDef.id),
    [activeClass, activeStudents, db.scoreSheets, periodDef.id]
  );

  const periodDetailedStats = useMemo(
    () =>
      computeDetailedResultStats(
        rankedRows.map((r) => ({
          gender: r.student.gender,
          hasData: r.hasAnyScore,
          average: r.average,
          gradeLetter: r.grade.letter,
          passed: r.grade.passed,
        })),
        {
          scaleMax: periodCalc.stats.scaleMax,
          totalCoefficient: periodCalc.stats.totalCoefficient,
          totalSubjects: visibleSubjects.length,
        }
      ),
    [rankedRows, periodCalc.stats.scaleMax, periodCalc.stats.totalCoefficient, visibleSubjects.length]
  );

  const periodLiveData: PrintLiveDataField[] = useMemo(
    () =>
      buildResultLiveDataFields(
        {
          className: activeClass.name,
          gradeLevel: activeClass.gradeLevel,
          roomNumber: activeClass.roomNumber || '—',
          periodLabel: periodDef.label,
          totalCoefficient: periodCalc.stats.totalCoefficient,
          totalSubjects: visibleSubjects.length,
        },
        periodDetailedStats,
        periodSubjectAnalysis
      ),
    [
      activeClass.name,
      activeClass.gradeLevel,
      activeClass.roomNumber,
      periodDef.label,
      periodCalc.stats.totalCoefficient,
      visibleSubjects.length,
      periodDetailedStats,
      periodSubjectAnalysis,
    ]
  );

  const periodChartData: PrintLiveChartDataset = useMemo(
    () => ({
      stats: periodDetailedStats,
      subjects: periodSubjectAnalysis,
      periodLabel: periodDef.label,
      className: activeClass.name,
    }),
    [periodDetailedStats, periodSubjectAnalysis, periodDef.label, activeClass.name]
  );

  const semSubjectAnalysis = useMemo(
    () =>
      calculateSubjectPassAnalysis(
        activeClass,
        activeStudents,
        db.scoreSheets,
        semester === 1 ? 'sem1' : 'sem2'
      ),
    [activeClass, activeStudents, db.scoreSheets, semester]
  );

  const semDetailedStats = useMemo(
    () =>
      computeDetailedResultStats(
        semRankedRows.map((r) => ({
          gender: r.student.gender,
          hasData: r.hasData,
          average: r.semesterAverage ?? 0,
          gradeLetter: r.grade.letter,
          passed: r.grade.passed,
        })),
        {
          scaleMax: semCalc.stats.scaleMax,
          totalCoefficient: semCalc.stats.totalCoefficient,
          totalSubjects: semSubjectAnalysis.length,
        }
      ),
    [semRankedRows, semCalc.stats.scaleMax, semCalc.stats.totalCoefficient, semSubjectAnalysis.length]
  );

  const semLiveData: PrintLiveDataField[] = useMemo(
    () =>
      buildResultLiveDataFields(
        {
          className: activeClass.name,
          gradeLevel: activeClass.gradeLevel,
          roomNumber: activeClass.roomNumber || '—',
          periodLabel: `ឆមាសទី ${semester}`,
          averageLabel: 'មធ្យមភាគឆមាស',
          totalCoefficient: semCalc.stats.totalCoefficient,
          totalSubjects: semSubjectAnalysis.length,
        },
        semDetailedStats,
        semSubjectAnalysis
      ),
    [
      activeClass.name,
      activeClass.gradeLevel,
      activeClass.roomNumber,
      semester,
      semCalc.stats.totalCoefficient,
      semSubjectAnalysis,
      semDetailedStats,
    ]
  );

  const semChartData: PrintLiveChartDataset = useMemo(
    () => ({
      stats: semDetailedStats,
      subjects: semSubjectAnalysis,
      periodLabel: `ឆមាសទី ${semester}`,
      className: activeClass.name,
    }),
    [semDetailedStats, semSubjectAnalysis, semester, activeClass.name]
  );

  const resultTitlePrefix =
    mode === 'semester_exam'
      ? `លទ្ធផលប្រឡងឆមាសទី ${semester}`
      : `លទ្ធផល${periodDef.id === 'start_year' ? 'ប្រឡងតេស្តដើមឆ្នាំ' : periodDef.label}`;
  const breakdownTitlePrefix =
    mode === 'semester_breakdown'
      ? `លទ្ធផលរាយពិន្ទុប្រឡងឆមាសទី ${semester}`
      : `លទ្ធផល${periodDef.id === 'start_year' ? 'ប្រឡងតេស្តដើមឆ្នាំ' : periodDef.label}`;
  const defaultResultSubtitle = `ថ្នាក់ទី ៖ ${activeClass.name}   ឆ្នាំសិក្សា ${db.settings.academicYear}`;
  const printScope = `${mode}_${activeClass.id}_${isSemesterMode ? `sem${semester}` : periodDef.id}`;
  const periodDateKey = !isSemesterMode
    ? { academicYearId: db.activeAcademicYearId, periodId: periodDef.id }
    : undefined;

  const screenCfg = useMemo(
    () =>
      loadSavedPrintConfig(db.settings, printScope, {
        docType: mode,
        periodDateKey,
        customTitle: isBreakdownMode ? breakdownTitlePrefix : resultTitlePrefix,
        customSubtitle: defaultResultSubtitle,
        defaultOrientation: isBreakdownMode ? 'portrait' : 'portrait',
        defaultColumnMode: isBreakdownMode ? 'single' : 'double',
        defaultVerticalHeaders: true,
        homeroomTeacher: resolvedTeacherName,
        teacherPhone: resolvedTeacherPhone,
      }),
    [
      db.settings,
      db.activeAcademicYearId,
      mode,
      periodDef.id,
      isSemesterMode,
      printScope,
      isBreakdownMode,
      breakdownTitlePrefix,
      resultTitlePrefix,
      defaultResultSubtitle,
      resolvedTeacherName,
      resolvedTeacherPhone,
      configVersion,
    ]
  );

  useEffect(() => {
    if (isOfficialResultMode || isBreakdownMode) {
      ensureKhmerFontsLoaded([screenCfg.titleFont, screenCfg.headerFont, screenCfg.bodyFont]);
    }
  }, [isOfficialResultMode, isBreakdownMode, screenCfg.titleFont, screenCfg.headerFont, screenCfg.bodyFont]);

  const renderControls = () => (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs no-print">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {isSemesterMode ? (
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setSemester(1)}
              className={`rounded-lg px-3 py-1.5 transition ${
                semester === 1 ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              ឆមាសទី ១
            </button>
            <button
              type="button"
              onClick={() => setSemester(2)}
              className={`rounded-lg px-3 py-1.5 transition ${
                semester === 2 ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              ឆមាសទី ២
            </button>
          </div>
        ) : (
          <AppSelect
            value={selectedPeriodId}
            onChange={onChangePeriodId}
            title="ជ្រើសរើសខែ / ឆមាស"
            options={SCORE_PERIODS.map((p) => ({
              value: p.id,
              label: p.label,
              group: getScorePeriodGroupLabel(p),
            }))}
            className="w-full sm:w-auto max-w-full rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950"
          />
        )}
      </div>

      <button
        type="button"
        onClick={() => setPrintModalOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700 shrink-0"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        <Printer className="h-3.5 w-3.5" />
        <span>កំណត់ & Print A4</span>
      </button>
    </div>
  );

  // Semester Summary (ប្រចាំឆមាស)
  if (mode === 'semester_summary') {
    const semSummaryTitle = `លទ្ធផលប្រចាំឆមាសទី ${semester} — ថ្នាក់ ${activeClass.name}`;
    const semSummarySubtitle = `សិស្សសរុប ${semCalc.stats.totalStudents} នាក់ • មានពិន្ទុ ${semCalc.stats.gradedStudents} នាក់ • ជាប់ ${semCalc.stats.passedTotal} នាក់ (${semCalc.stats.passRate}%)`;

    const renderSemesterSummaryBody = () => (
      <>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs mb-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[10px] text-slate-500 font-bold">មធ្យមភាគថ្នាក់</p>
            <p className="text-base font-extrabold text-indigo-900">
              {semCalc.stats.classAverage.toFixed(2)}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
            <p className="text-[10px] text-emerald-700 font-bold">ជាប់ (ស្រី)</p>
            <p className="text-base font-extrabold text-emerald-800">
              {semCalc.stats.passedTotal} ({semCalc.stats.passedFemale})
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5">
            <p className="text-[10px] text-rose-700 font-bold">ធ្លាក់ (ស្រី)</p>
            <p className="text-base font-extrabold text-rose-800">
              {semCalc.stats.failedTotal} ({semCalc.stats.failedFemale})
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
            <p className="text-[10px] text-amber-800 font-bold">អត្រាជាប់</p>
            <p className="text-base font-extrabold text-amber-900">{semCalc.stats.passRate}%</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-amber-50 text-amber-950">
                <th className="border border-slate-300 px-2 py-2 text-center w-10">ល.រ</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left whitespace-nowrap">
                  គោត្តនាម និងនាម
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center">ភេទ</th>
                {semCalc.activeMonthIds.map((pid) => {
                  const p = SCORE_PERIODS.find((x) => x.id === pid);
                  return (
                    <th
                      key={pid}
                      className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap"
                    >
                      {p?.shortLabel || pid}
                    </th>
                  );
                })}
                <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">
                  មធ្យមខែ
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">
                  ប្រឡងឆមាស
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap bg-amber-100">
                  ប្រចាំឆមាស
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center">ចំណាត់ថ្នាក់</th>
                <th className="border border-slate-300 px-2 py-2 text-center">និទ្ទេស</th>
              </tr>
            </thead>
            <tbody>
              {semRankedRows.map((row, idx) => (
                <tr key={row.student.id} className={idx % 2 === 1 ? 'bg-slate-50/60' : ''}>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-slate-200 px-2.5 py-1.5 font-bold whitespace-nowrap">
                    {row.student.fullNameKh}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">
                    {row.student.gender}
                  </td>
                  {semCalc.activeMonthIds.map((pid) => (
                    <td key={pid} className="border border-slate-200 px-2 py-1.5 text-center">
                      {row.monthlyAverages[pid] !== null && row.monthlyAverages[pid] !== undefined
                        ? row.monthlyAverages[pid]!.toFixed(2)
                        : '—'}
                    </td>
                  ))}
                  <td className="border border-slate-200 px-2 py-1.5 text-center font-semibold">
                    {row.monthsAverage !== null ? row.monthsAverage.toFixed(2) : '—'}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center font-semibold">
                    {row.examAverage !== null ? row.examAverage.toFixed(2) : '—'}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center font-extrabold text-indigo-950 bg-amber-50/70">
                    {row.semesterAverage !== null ? row.semesterAverage.toFixed(2) : '—'}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center font-extrabold">
                    {row.rank ?? '—'}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center font-bold">
                    {row.hasData ? row.grade.letter : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );

    return (
      <div className="space-y-3">
        {renderControls()}

        <div className="print-sheet rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <OfficialSchoolHeader
            settings={db.settings}
            title={semSummaryTitle}
            subtitle={semSummarySubtitle}
          />
          {renderSemesterSummaryBody()}
          <OfficialSignatureFooter
            settings={db.settings}
            homeroomTeacher={activeClass.homeroomTeacher}
          />
        </div>

        <GlobalPrintModal
          open={printModalOpen}
          onClose={handleCloseStudio}
          settings={db.settings}
          scope={printScope}
          docType={mode}
          periodDateKey={periodDateKey}
          canEdit={canEdit}
          backLabel={directOpen ? 'កាត' : undefined}
          headerExtra={
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              {([1, 2] as const).map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => setSemester(sem)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                    semester === sem ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  ឆមាស {sem}
                </button>
              ))}
            </div>
          }
          rowCount={semRankedRows.length}
          defaultTitle={semSummaryTitle}
          defaultSubtitle={semSummarySubtitle}
          defaultOrientation="portrait"
          defaultColumnMode="single"
          defaultVerticalHeaders={false}
          hideColumnMode
          liveData={semLiveData}
          liveChartData={semChartData}
          homeroomTeacher={resolvedTeacherName}
          teacherPhone={resolvedTeacherPhone}
          exportFileName={`${activeClass.name}-semester${semester}-summary`}
          renderContent={(cfg) => (
            <div className="ks-print-body-styled">
              <OfficialPrintHeader
                cfg={cfg}
                fallbackTitle={semSummaryTitle}
                fallbackSubtitle={semSummarySubtitle}
              />
              {renderSemesterSummaryBody()}
              <OfficialPrintFooter
                cfg={cfg}
                fallbackTeacherName={resolvedTeacherName}
                fallbackTeacherPhone={resolvedTeacherPhone}
              />
            </div>
          )}
        />
      </div>
    );
  }

  // Breakdown matrix (លទ្ធផលរាយពិន្ទុ — Official MoEYS sheet with vertical headers, school rank, & Word/Canva editor)
  if (mode === 'monthly_breakdown' || mode === 'semester_breakdown') {
    return (
      <div className="space-y-3">
        {renderControls()}

        {/* Live responsive screen preview (cards on mobile, official vertical-header sheet on tablet/PC) */}
        <div
          className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 shadow-xs overflow-hidden"
          style={buildPrintCssVars(screenCfg)}
        >
          <OfficialBreakdownSheet
            db={db}
            activeClass={activeClass}
            periodId={periodDef.id}
            rankedRows={rankedRows}
            stats={periodCalc.stats}
            visibleSubjects={visibleSubjects}
            periodLabel={periodDef.label}
            cfg={screenCfg}
            responsiveScreen
          />
        </div>

        <GlobalPrintModal
          open={printModalOpen}
          onClose={handleCloseStudio}
          settings={db.settings}
          scope={printScope}
          docType={mode}
          periodDateKey={periodDateKey}
          canEdit={canEdit}
          backLabel={directOpen ? 'កាត' : undefined}
          headerExtra={
            isSemesterMode ? (
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
                {([1, 2] as const).map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => setSemester(sem)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                      semester === sem ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    ឆមាស {sem}
                  </button>
                ))}
              </div>
            ) : (
              <div className="min-w-[125px] max-w-[175px]">
                <AppSelect
                  value={selectedPeriodId}
                  onChange={onChangePeriodId}
                  title="ជ្រើសរើសខែ"
                  options={SCORE_PERIODS.map((p) => ({
                    value: p.id,
                    label: p.label,
                    group: getScorePeriodGroupLabel(p),
                  }))}
                  className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-950"
                />
              </div>
            )
          }
          rowCount={rankedRows.length}
          defaultTitle={breakdownTitlePrefix}
          defaultSubtitle={defaultResultSubtitle}
          defaultOrientation="portrait"
          defaultColumnMode="single"
          defaultVerticalHeaders
          hideColumnMode
          showSchoolRankToggle
          liveData={periodLiveData}
          liveChartData={periodChartData}
          homeroomTeacher={resolvedTeacherName}
          teacherPhone={resolvedTeacherPhone}
          exportFileName={`${activeClass.name}-${isSemesterMode ? `sem${semester}` : periodDef.id}-breakdown`}
          renderContent={(cfg) => (
            <OfficialBreakdownSheet
              db={db}
              activeClass={activeClass}
              periodId={periodDef.id}
              rankedRows={rankedRows}
              stats={periodCalc.stats}
              visibleSubjects={visibleSubjects}
              periodLabel={periodDef.label}
              cfg={cfg}
            />
          )}
        />
      </div>
    );
  }

  // Ranking summary table (លទ្ធផលប្រចាំខែ / ប្រឡងឆមាស) — official 2-column A4 template + GlobalPrintModal
  return (
    <div className="space-y-3">
      {renderControls()}

      {/* Live responsive screen preview (1-col cards on mobile, 2-col official A4 sheet on desktop/tablet) */}
      <div
        className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-6 shadow-xs overflow-hidden"
        style={buildPrintCssVars(screenCfg)}
      >
        <OfficialResultSheet
          db={db}
          activeClass={activeClass}
          rankedRows={rankedRows}
          stats={periodCalc.stats}
          periodLabel={periodDef.label}
          cfg={screenCfg}
          responsiveScreen
        />
      </div>

      <GlobalPrintModal
        open={printModalOpen}
        onClose={handleCloseStudio}
        settings={db.settings}
        scope={printScope}
        docType={mode}
        periodDateKey={periodDateKey}
        canEdit={canEdit}
        backLabel={directOpen ? 'កាត' : undefined}
        headerExtra={
          isSemesterMode ? (
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              {([1, 2] as const).map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => setSemester(sem)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                    semester === sem ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  ឆមាស {sem}
                </button>
              ))}
            </div>
          ) : (
            <div className="min-w-[125px] max-w-[175px]">
              <AppSelect
                value={selectedPeriodId}
                onChange={onChangePeriodId}
                title="ជ្រើសរើសខែ"
                options={SCORE_PERIODS.map((p) => ({
                  value: p.id,
                  label: p.label,
                  group: getScorePeriodGroupLabel(p),
                }))}
                className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-950"
              />
            </div>
          )
        }
        rowCount={rankedRows.length}
        defaultTitle={resultTitlePrefix}
        defaultSubtitle={defaultResultSubtitle}
        liveData={periodLiveData}
        liveChartData={periodChartData}
        homeroomTeacher={resolvedTeacherName}
        teacherPhone={resolvedTeacherPhone}
        exportFileName={`${activeClass.name}-${periodDef.id}`}
        renderContent={(cfg) => (
          <OfficialResultSheet
            db={db}
            activeClass={activeClass}
            rankedRows={rankedRows}
            stats={periodCalc.stats}
            periodLabel={periodDef.label}
            cfg={cfg}
          />
        )}
      />
    </div>
  );
};
