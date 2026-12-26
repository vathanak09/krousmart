import React, { useMemo } from 'react';
import { AppDatabase, Classroom } from '../types';
import { ClassStatistics, calculatePeriodResults, StudentPeriodResult } from '../utils/grading';
import { GlobalPrintConfig } from '../utils/printConfig';
import { resolveTeacherContact } from './OfficialPrintFrame';

interface OfficialBreakdownSheetProps {
  db: AppDatabase;
  activeClass: Classroom;
  periodId: string;
  rankedRows: StudentPeriodResult[];
  stats: ClassStatistics;
  visibleSubjects: Classroom['subjects'];
  periodLabel: string;
  cfg: GlobalPrintConfig;
  /** When true, displays mobile-friendly stacked cards on < 640px screens */
  responsiveScreen?: boolean;
}

const GRADE_LETTERS: Array<'A' | 'B' | 'C' | 'D' | 'E' | 'F'> = ['A', 'B', 'C', 'D', 'E', 'F'];

function getBreakdownGradeColor(letter: string, bw: boolean): string {
  if (bw) return '#000000';
  switch (letter) {
    case 'A':
      return '#b91c1c';
    case 'B':
      return '#7f1d1d';
    case 'C':
      return '#a21caf';
    case 'D':
      return '#15803d';
    case 'E':
      return '#1d4ed8';
    default:
      return '#dc2626';
  }
}

export const OfficialBreakdownSheet: React.FC<OfficialBreakdownSheetProps> = ({
  db,
  activeClass,
  periodId,
  rankedRows,
  stats,
  visibleSubjects,
  periodLabel,
  cfg,
  responsiveScreen = false,
}) => {
  const bw = cfg.colorMode === 'bw';
  const showSchoolRank = cfg.showSchoolRank !== false;
  const totalStudents = rankedRows.length;
  const femaleTotal = rankedRows.filter((r) => r.student.gender === 'ស្រី').length;
  const passPct =
    stats.gradedStudents > 0 ? ((stats.passedTotal / stats.gradedStudents) * 100).toFixed(2) : '0.00';
  const failPct =
    stats.gradedStudents > 0 ? ((stats.failedTotal / stats.gradedStudents) * 100).toFixed(2) : '0.00';

  const { teacherName: fallbackTeacherName, teacherPhone: fallbackTeacherPhone } = useMemo(
    () => resolveTeacherContact(db, activeClass),
    [db, activeClass]
  );

  // Cross-class grade-level school rank (ចំ.ក្នុងសាលា)
  const schoolRankMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!showSchoolRank) return map;

    const peerClasses = db.classes.filter(
      (c) => c.gradeLevel === activeClass.gradeLevel
    );
    const entries: Array<{ studentId: string; avg: number }> = [];

    for (const cls of peerClasses) {
      const clsStudents = db.students.filter(
        (s) => s.classId === cls.id && s.status === 'កំពុងសិក្សា'
      );
      const clsSheet = db.scoreSheets.find(
        (sh) => sh.classId === cls.id && sh.periodId === periodId
      );
      const calc = calculatePeriodResults(cls, clsStudents, clsSheet);
      for (const r of calc.results) {
        if (r.hasAnyScore) {
          entries.push({ studentId: r.student.id, avg: r.average });
        }
      }
    }

    entries.sort((a, b) => b.avg - a.avg);
    let lastRank = 0;
    let lastAvg: number | null = null;
    entries.forEach((entry, idx) => {
      const rounded = Number(entry.avg.toFixed(4));
      if (lastAvg === null || Math.abs(rounded - lastAvg) > 0.0001) {
        lastRank = idx + 1;
        lastAvg = rounded;
      }
      map.set(entry.studentId, lastRank);
    });
    return map;
  }, [showSchoolRank, db.classes, db.students, db.scoreSheets, activeClass.gradeLevel, periodId]);

  const resolvedTitle = cfg.customTitle || `លទ្ធផលរាយពិន្ទុ ${periodLabel}`;
  const resolvedSubtitle =
    cfg.customSubtitle || `ថ្នាក់ទី ៖ ${activeClass.name}   ឆ្នាំសិក្សា ${db.settings.academicYear}`;
  const resolvedTeacherName = cfg.teacherNameOverride || fallbackTeacherName;
  const resolvedTeacherPhone = cfg.teacherPhoneOverride || fallbackTeacherPhone;

  const rankColor = bw ? '#000000' : '#dc2626';
  const passFailColor = bw ? '#000000' : '#1d4ed8';
  const teacherRoleColor = bw ? '#000000' : '#b91c1c';
  const teacherNameColor = bw ? '#000000' : '#1d4ed8';
  const phoneColor = bw ? '#000000' : '#d97706';

  const vClass = cfg.verticalHeaders ? 'ks-official-vhead' : 'whitespace-nowrap';
  const vHeadCellClass = cfg.verticalHeaders ? 'h-[72px] px-[2px]' : 'whitespace-nowrap px-1';

  return (
    <div className="ks-official-sheet space-y-2.5 bg-white">
      {/* ==================== OFFICIAL HEADER ==================== */}
      <div className="space-y-1">
        <div
          className={
            responsiveScreen
              ? 'flex flex-col-reverse sm:flex-row sm:items-start sm:justify-between gap-2'
              : 'flex flex-row items-start justify-between gap-2'
          }
        >
          <div
            data-ks-region="dept"
            data-ks-region-label="ក្បាលស្ថាប័ន (ឆ្វេង)"
            className="text-left leading-relaxed"
            style={{
              fontFamily: `"Moul", "Battambang", serif`,
              fontSize: `max(7.5pt, calc(var(--kp-body-size, 8.5pt) * 0.92))`,
              color: '#000000',
            }}
          >
            {cfg.deptLine1 && <p>{cfg.deptLine1}</p>}
            {cfg.deptLine2 && <p>{cfg.deptLine2}</p>}
            {cfg.schoolLine3 && <p>{cfg.schoolLine3}</p>}
          </div>

          <div
            data-ks-region="motto"
            data-ks-region-label="បាវចនាជាតិ (ស្ដាំ)"
            className={
              responsiveScreen
                ? 'text-center sm:min-w-[200px] leading-relaxed'
                : 'text-center min-w-[200px] leading-relaxed'
            }
            style={{
              fontFamily: `"Moul", serif`,
              fontSize: `max(8pt, calc(var(--kp-body-size, 8.5pt) * 1.05))`,
              color: '#000000',
            }}
          >
            <p>{cfg.mottoLine1}</p>
            <p>{cfg.mottoLine2}</p>
          </div>
        </div>

        <div className="text-center pt-0.5">
          <p
            data-ks-region="title"
            data-ks-region-label="ចំណងជើង"
            className="ks-official-title"
          >
            {resolvedTitle}
          </p>
          <p
            data-ks-region="subtitle"
            data-ks-region-label="ចំណងជើងរង (ថ្នាក់/ឆ្នាំ)"
            className="font-bold mt-0.5"
            style={{
              fontFamily: `"Moul", "Kantumruy Pro", serif`,
              fontSize: `max(8.5pt, calc(var(--kp-body-size, 8.5pt) * 1.05))`,
              color: '#000000',
            }}
          >
            {resolvedSubtitle}
          </p>
        </div>
      </div>

      {/* ==================== MOBILE RESPONSIVE CARDS (< 640px on screen only) ==================== */}
      {responsiveScreen && (
        <div className="sm:hidden space-y-2 no-print">
          {rankedRows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-400">
              មិនទាន់មានទិន្នន័យសិស្សទេ។
            </div>
          ) : (
            rankedRows.map((row, idx) => (
              <div
                key={row.student.id}
                className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold shrink-0"
                      style={{ backgroundColor: '#fef2f2', color: rankColor }}
                    >
                      {row.rank ?? idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {row.student.fullNameKh}
                      </p>
                      <p className="text-[10.5px] text-slate-500">
                        {row.student.gender}
                        {cfg.showCodeCol && row.student.studentCode ? ` • ${row.student.studentCode}` : ''}
                        {showSchoolRank && schoolRankMap.has(row.student.id)
                          ? ` • សាលា #${schoolRankMap.get(row.student.id)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-right">
                    <div>
                      <p className="text-[10px] text-slate-500 font-bold tabular-nums">
                        {row.hasAnyScore ? Number(row.totalScore.toFixed(0)) : '—'}
                      </p>
                      <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                        {row.hasAnyScore ? row.average.toFixed(2) : '—'}
                      </p>
                    </div>
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-xs font-extrabold"
                      style={{
                        color: row.hasAnyScore ? getBreakdownGradeColor(row.grade.letter, bw) : '#94a3b8',
                      }}
                    >
                      {row.hasAnyScore ? row.grade.letter : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-100">
                  {visibleSubjects.map((sub) => {
                    const val = row.scoresBySubject[sub.id];
                    return (
                      <span
                        key={sub.id}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-50 border border-slate-200/80 px-1.5 py-0.5 text-[10px]"
                      >
                        <span className="text-slate-500 font-semibold">{sub.shortName || sub.name}</span>
                        <span className="font-extrabold text-slate-900 tabular-nums">
                          {typeof val === 'number' && !Number.isNaN(val) ? val : '—'}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== OFFICIAL BREAKDOWN TABLE ==================== */}
      <div className={responsiveScreen ? 'hidden sm:block overflow-x-auto' : 'overflow-x-auto'}>
        <table className="ks-official-table" data-ks-table="breakdown">
          <thead>
            <tr data-ks-row-id="header" data-ks-row-label="ជួរក្បាលតារាង">
              <th data-ks-col-id="no" data-ks-col-label="ល.រ" className="whitespace-nowrap w-[26px]">
                ល.រ
              </th>
              {cfg.showCodeCol && (
                <th
                  data-ks-col-id="code"
                  data-ks-col-label={cfg.codeColLabel || 'លេខកូដតេស្ត'}
                  className="leading-tight px-1 whitespace-normal min-w-[44px]"
                >
                  {cfg.codeColLabel || 'លេខកូដតេស្ត'}
                </th>
              )}
              <th
                data-ks-col-id="name"
                data-ks-col-label="គោត្តនាម និងនាម"
                className="ks-official-name !text-center"
              >
                គោត្តនាម និងនាម
              </th>
              <th data-ks-col-id="gender" data-ks-col-label="ភេទ" className="whitespace-nowrap w-[30px]">
                ភេទ
              </th>
              {visibleSubjects.map((sub) => (
                <th
                  key={sub.id}
                  data-ks-col-id={`sub_${sub.id}`}
                  data-ks-col-label={sub.name}
                  className={vHeadCellClass}
                >
                  <span className={vClass}>{sub.name}</span>
                </th>
              ))}
              {stats.englishDeductionUsed > 0 && (
                <th
                  data-ks-col-id="eng_bonus"
                  data-ks-col-label={`ENG+${stats.englishDeductionUsed}`}
                  className={vHeadCellClass}
                >
                  <span className={vClass}>ENG+{stats.englishDeductionUsed}</span>
                </th>
              )}
              <th data-ks-col-id="total" data-ks-col-label="ពិន្ទុសរុប" className={vHeadCellClass}>
                <span className={vClass}>ពិន្ទុសរុប</span>
              </th>
              <th data-ks-col-id="avg" data-ks-col-label="មធ្យមភាគ" className={vHeadCellClass}>
                <span className={vClass}>មធ្យមភាគ</span>
              </th>
              <th data-ks-col-id="grade" data-ks-col-label="និទ្ទេស" className={vHeadCellClass}>
                <span className={vClass}>និទ្ទេស</span>
              </th>
              {showSchoolRank && (
                <th
                  data-ks-col-id="school_rank"
                  data-ks-col-label="ចំ.ក្នុងសាលា"
                  className={vHeadCellClass}
                >
                  <span className={vClass}>ចំ.ក្នុងសាលា</span>
                </th>
              )}
              <th
                data-ks-col-id="class_rank"
                data-ks-col-label="ចំ.ក្នុងថ្នាក់"
                className={vHeadCellClass}
              >
                <span className={vClass}>ចំ.ក្នុងថ្នាក់</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {totalStudents === 0 ? (
              <tr>
                <td
                  colSpan={
                    visibleSubjects.length +
                    7 +
                    (cfg.showCodeCol ? 1 : 0) +
                    (stats.englishDeductionUsed > 0 ? 1 : 0) +
                    (showSchoolRank ? 1 : 0)
                  }
                  className="py-6 text-center text-slate-400"
                >
                  មិនទាន់មានទិន្នន័យសិស្សទេ។
                </td>
              </tr>
            ) : (
              rankedRows.map((row, idx) => {
                const schoolRank = schoolRankMap.get(row.student.id);
                return (
                  <tr
                    key={row.student.id}
                    data-ks-row-id={`stu_${row.student.id}`}
                    data-ks-row-label={`#${idx + 1} ${row.student.fullNameKh}`}
                  >
                    <td
                      data-ks-col-id="no"
                      data-ks-col-label="ល.រ"
                      data-ks-row-select="1"
                      className="text-center tabular-nums"
                    >
                      {idx + 1}
                    </td>
                    {cfg.showCodeCol && (
                      <td
                        data-ks-col-id="code"
                        data-ks-col-label={cfg.codeColLabel || 'លេខកូដតេស្ត'}
                        className="text-center tabular-nums whitespace-nowrap"
                      >
                        {row.student.studentCode || '—'}
                      </td>
                    )}
                    <td
                      data-ks-col-id="name"
                      data-ks-col-label="គោត្តនាម និងនាម"
                      className="ks-official-name font-medium"
                    >
                      {row.student.fullNameKh}
                    </td>
                    <td
                      data-ks-col-id="gender"
                      data-ks-col-label="ភេទ"
                      className="text-center whitespace-nowrap"
                    >
                      {row.student.gender}
                    </td>
                    {visibleSubjects.map((sub) => {
                      const val = row.scoresBySubject[sub.id];
                      return (
                        <td
                          key={sub.id}
                          data-ks-col-id={`sub_${sub.id}`}
                          data-ks-col-label={sub.name}
                          className="text-center tabular-nums whitespace-nowrap"
                        >
                          {typeof val === 'number' && !Number.isNaN(val) ? val : '—'}
                        </td>
                      );
                    })}
                    {stats.englishDeductionUsed > 0 && (
                      <td
                        data-ks-col-id="eng_bonus"
                        data-ks-col-label={`ENG+${stats.englishDeductionUsed}`}
                        className="text-center tabular-nums font-semibold"
                        style={{ color: bw ? '#000000' : '#0369a1' }}
                      >
                        {row.hasAnyScore ? row.englishBonus : '—'}
                      </td>
                    )}
                    <td
                      data-ks-col-id="total"
                      data-ks-col-label="ពិន្ទុសរុប"
                      className="text-center font-extrabold tabular-nums whitespace-nowrap"
                    >
                      {row.hasAnyScore ? Number(row.totalScore.toFixed(0)) : '—'}
                    </td>
                    <td
                      data-ks-col-id="avg"
                      data-ks-col-label="មធ្យមភាគ"
                      className="text-center font-extrabold tabular-nums whitespace-nowrap"
                    >
                      {row.hasAnyScore ? row.average.toFixed(2) : '—'}
                    </td>
                    <td
                      data-ks-col-id="grade"
                      data-ks-col-label="និទ្ទេស"
                      className="text-center font-extrabold whitespace-nowrap"
                      style={{
                        color: row.hasAnyScore ? getBreakdownGradeColor(row.grade.letter, bw) : '#94a3b8',
                      }}
                    >
                      {row.hasAnyScore ? row.grade.letter : '—'}
                    </td>
                    {showSchoolRank && (
                      <td
                        data-ks-col-id="school_rank"
                        data-ks-col-label="ចំ.ក្នុងសាលា"
                        className="text-center font-extrabold tabular-nums whitespace-nowrap"
                        style={{ color: schoolRank ? rankColor : '#94a3b8' }}
                      >
                        {schoolRank ?? '—'}
                      </td>
                    )}
                    <td
                      data-ks-col-id="class_rank"
                      data-ks-col-label="ចំ.ក្នុងថ្នាក់"
                      className="text-center font-extrabold tabular-nums whitespace-nowrap"
                      style={{ color: row.rank !== null ? rankColor : '#94a3b8' }}
                    >
                      {row.rank ?? '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ==================== OFFICIAL 3-COLUMN SUMMARY & SIGNATURES FOOTER ==================== */}
      <div className="pt-2 break-inside-avoid">
        <div
          className={`grid gap-3 items-start ${
            cfg.showSummaryFooter
              ? responsiveScreen
                ? 'grid-cols-1 sm:grid-cols-[1.25fr_0.95fr_1fr]'
                : 'grid-cols-[1.25fr_0.95fr_1fr]'
              : responsiveScreen
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-2'
          }`}
        >
          {/* Left: Summary A-F & Pass/Fail % */}
          {cfg.showSummaryFooter && (
            <div
              data-ks-region="footer_summary"
              data-ks-region-label="សង្ខេបនិទ្ទេស & ជាប់/ធ្លាក់"
              className="space-y-0.5 text-left leading-snug"
            >
              <p className="font-bold text-slate-900">
                ~ បញ្ចប់បញ្ជីត្រឹមចំនួន {totalStudents}នាក់ ក្នុងនោះ ស្រីចំនួន {femaleTotal}នាក់ ។
              </p>
              {GRADE_LETTERS.map((letter) => (
                <p key={letter} className="text-slate-900 pl-1">
                  ~ និទ្ទេស{letter} ៖ {stats.gradeCounts[letter] || 0} នាក់ ក្នុងនោះ ស្រីចំនួន{' '}
                  {stats.gradeCountsFemale[letter] || 0} នាក់ ។
                </p>
              ))}
              <p className="font-extrabold pt-0.5 pl-1 tabular-nums" style={{ color: passFailColor }}>
                ~ ជាប់ ៖ {stats.passedTotal}នាក់ ស្រីចំនួន {stats.passedFemale} នាក់
                <span className="inline-block ml-4">{passPct}%</span>
              </p>
              <p className="font-extrabold pl-1 tabular-nums" style={{ color: passFailColor }}>
                ~ ធ្លាក់ ៖ {stats.failedTotal}នាក់ ស្រីចំនួន {stats.failedFemale} នាក់
                <span className="inline-block ml-4">{failPct}%</span>
              </p>
            </div>
          )}

          {/* Center: Principal Approval */}
          <div
            data-ks-region="footer_principal"
            data-ks-region-label="ហត្ថលេខានាយក"
            className={responsiveScreen ? 'text-center space-y-0.5 sm:pt-7' : 'text-center space-y-0.5 pt-7'}
          >
            {cfg.showPrincipalDate && cfg.principalLunarDate && (
              <p className="text-slate-900 leading-snug">{cfg.principalLunarDate}</p>
            )}
            {cfg.showPrincipalDate && cfg.principalSolarDate && (
              <p className="text-slate-900 leading-snug">{cfg.principalSolarDate}</p>
            )}
            <p className="font-extrabold text-slate-900 pt-0.5" style={{ fontFamily: `"Moul", serif` }}>
              {cfg.principalApprovalLine || 'បានឃើញ និងឯកភាព'}
            </p>
            <p className="font-extrabold text-slate-900" style={{ fontFamily: `"Moul", serif` }}>
              {cfg.principalRoleLabel || 'នាយក'}
            </p>
            {cfg.principalNameOverride ? (
              <>
                <div className="h-8" />
                <p className="font-bold text-slate-900">{cfg.principalNameOverride}</p>
              </>
            ) : (
              <div className="h-2" />
            )}
          </div>

          {/* Right: Teacher Signature & Dynamic Contact */}
          <div
            data-ks-region="footer_teacher"
            data-ks-region-label="ហត្ថលេខាគ្រូបន្ទុក"
            className="text-center space-y-0.5"
          >
            {cfg.teacherLunarDate && (
              <p className="text-slate-900 leading-snug">{cfg.teacherLunarDate}</p>
            )}
            {cfg.teacherSolarDate && (
              <p className="text-slate-900 leading-snug">{cfg.teacherSolarDate}</p>
            )}
            <p
              className="font-bold pt-0.5"
              style={{ fontFamily: `"Moul", serif`, color: teacherRoleColor }}
            >
              {cfg.teacherRoleLabel || 'គ្រូទទួលបន្ទុកថ្នាក់'}
            </p>
            <div className="h-10" />
            <p className="font-extrabold" style={{ color: teacherNameColor }}>
              {resolvedTeacherName || '........................'}
            </p>
            {cfg.showTeacherPhone && resolvedTeacherPhone && (
              <p className="font-extrabold" style={{ color: phoneColor }}>
                លេខទូរស័ព្ទ ៖ {resolvedTeacherPhone}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
