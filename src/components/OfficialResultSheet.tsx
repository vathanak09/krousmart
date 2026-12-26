import React from 'react';
import { AppDatabase, Classroom } from '../types';
import { ClassStatistics, StudentPeriodResult } from '../utils/grading';
import { GlobalPrintConfig } from '../utils/printConfig';

interface OfficialResultSheetProps {
  db: AppDatabase;
  activeClass: Classroom;
  rankedRows: StudentPeriodResult[];
  stats: ClassStatistics;
  periodLabel: string;
  cfg: GlobalPrintConfig;
  /** When true, switches smoothly to mobile-friendly single-column cards on < 640px screens */
  responsiveScreen?: boolean;
}

const GRADE_LETTERS: Array<'A' | 'B' | 'C' | 'D' | 'E' | 'F'> = ['A', 'B', 'C', 'D', 'E', 'F'];

function getGradeColor(letter: string, bw: boolean): string {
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
      return '#c2410c';
    default:
      return '#dc2626';
  }
}

export const OfficialResultSheet: React.FC<OfficialResultSheetProps> = ({
  db,
  activeClass,
  rankedRows,
  stats,
  periodLabel,
  cfg,
  responsiveScreen = false,
}) => {
  const bw = cfg.colorMode === 'bw';
  const totalStudents = rankedRows.length;
  const femaleTotal = rankedRows.filter((r) => r.student.gender === 'ស្រី').length;
  const failPct =
    stats.gradedStudents > 0 ? ((stats.failedTotal / stats.gradedStudents) * 100).toFixed(2) : '0.00';
  const passPct =
    stats.gradedStudents > 0 ? ((stats.passedTotal / stats.gradedStudents) * 100).toFixed(2) : '0.00';

  const isDouble = cfg.columnMode === 'double' && totalStudents > 0;
  const splitIndex = isDouble
    ? cfg.splitAt > 0
      ? Math.max(1, Math.min(totalStudents, cfg.splitAt))
      : Math.ceil(totalStudents / 2)
    : totalStudents;

  const leftRows = rankedRows.slice(0, splitIndex);
  const rightRows = isDouble ? rankedRows.slice(splitIndex) : [];
  const rowCountMax = isDouble ? Math.max(leftRows.length, rightRows.length) : leftRows.length;

  const resolvedTeacherName =
    cfg.teacherNameOverride || activeClass.homeroomTeacher || db.settings.teacherName || '';
  const resolvedTeacherPhone = cfg.teacherPhoneOverride || db.settings.teacherPhone || '';
  const resolvedTitle = cfg.customTitle || `លទ្ធផលសិក្សា ${periodLabel}`;
  const resolvedSubtitle =
    cfg.customSubtitle || `ថ្នាក់ទី ៖ ${activeClass.name}   ឆ្នាំសិក្សា ${db.settings.academicYear}`;

  const totalColor = bw ? '#000000' : '#15803d';
  const avgColor = bw ? '#000000' : '#1d4ed8';
  const rankColor = bw ? '#000000' : '#dc2626';
  const passFailColor = bw ? '#000000' : '#1d4ed8';
  const teacherRoleColor = bw ? '#000000' : '#b91c1c';
  const teacherNameColor = bw ? '#000000' : '#1d4ed8';
  const phoneColor = bw ? '#000000' : '#d97706';

  const renderHalfHeaders = (keyPrefix: string) => {
    const vClass = cfg.verticalHeaders ? 'ks-official-vhead' : 'whitespace-nowrap';
    return (
      <>
        <th key={`${keyPrefix}_no`} className="whitespace-nowrap w-[28px]">
          ល.រ
        </th>
        {cfg.showCodeCol && (
          <th key={`${keyPrefix}_code`} className="leading-tight whitespace-nowrap px-1">
            {cfg.codeColLabel || 'លេខកូដ'}
          </th>
        )}
        <th key={`${keyPrefix}_name`} className="ks-official-name !text-center">
          គោត្តនាម និងនាម
        </th>
        <th key={`${keyPrefix}_gender`} className="whitespace-nowrap w-[34px]">
          ភេទ
        </th>
        <th key={`${keyPrefix}_total`} className={cfg.verticalHeaders ? 'h-14 w-[36px]' : 'whitespace-nowrap'}>
          <span className={vClass}>ពិន្ទុសរុប</span>
        </th>
        <th key={`${keyPrefix}_avg`} className={cfg.verticalHeaders ? 'h-14 w-[40px]' : 'whitespace-nowrap'}>
          <span className={vClass}>មធ្យមភាគ</span>
        </th>
        <th key={`${keyPrefix}_grade`} className={cfg.verticalHeaders ? 'h-14 w-[30px]' : 'whitespace-nowrap'}>
          <span className={vClass}>និទ្ទេស</span>
        </th>
        <th key={`${keyPrefix}_rank`} className={cfg.verticalHeaders ? 'h-14 w-[34px]' : 'whitespace-nowrap'}>
          <span className={vClass}>ចំណាត់ថ្នាក់</span>
        </th>
      </>
    );
  };

  const renderHalfCells = (row: StudentPeriodResult | undefined, rowNumber: number, keyPrefix: string) => {
    if (!row) {
      return (
        <>
          <td key={`${keyPrefix}_e_no`} className="text-center text-transparent">.</td>
          {cfg.showCodeCol && <td key={`${keyPrefix}_e_code`} />}
          <td key={`${keyPrefix}_e_name`} />
          <td key={`${keyPrefix}_e_gender`} />
          <td key={`${keyPrefix}_e_total`} />
          <td key={`${keyPrefix}_e_avg`} />
          <td key={`${keyPrefix}_e_grade`} />
          <td key={`${keyPrefix}_e_rank`} />
        </>
      );
    }
    const gradeColor = getGradeColor(row.grade.letter, bw);
    return (
      <>
        <td key={`${keyPrefix}_no`} className="text-center tabular-nums">
          {rowNumber}
        </td>
        {cfg.showCodeCol && (
          <td key={`${keyPrefix}_code`} className="text-center tabular-nums whitespace-nowrap">
            {row.student.studentCode || '—'}
          </td>
        )}
        <td key={`${keyPrefix}_name`} className="ks-official-name font-medium">
          {row.student.fullNameKh}
        </td>
        <td key={`${keyPrefix}_gender`} className="text-center whitespace-nowrap">
          {row.student.gender}
        </td>
        <td
          key={`${keyPrefix}_total`}
          className="text-center font-semibold tabular-nums whitespace-nowrap"
          style={{ color: row.hasAnyScore ? totalColor : '#94a3b8' }}
        >
          {row.hasAnyScore ? Number(row.totalScore.toFixed(0)) : '—'}
        </td>
        <td
          key={`${keyPrefix}_avg`}
          className="text-center font-bold tabular-nums whitespace-nowrap"
          style={{ color: row.hasAnyScore ? avgColor : '#94a3b8' }}
        >
          {row.hasAnyScore ? row.average.toFixed(2) : '—'}
        </td>
        <td
          key={`${keyPrefix}_grade`}
          className="text-center font-extrabold whitespace-nowrap"
          style={{ color: row.hasAnyScore ? gradeColor : '#94a3b8' }}
        >
          {row.hasAnyScore ? row.grade.letter : '—'}
        </td>
        <td
          key={`${keyPrefix}_rank`}
          className="text-center font-extrabold tabular-nums whitespace-nowrap"
          style={{ color: row.rank !== null ? rankColor : '#94a3b8' }}
        >
          {row.rank ?? '—'}
        </td>
      </>
    );
  };

  return (
    <div className="ks-official-sheet space-y-2.5 bg-white">
      {/* ==================== OFFICIAL HEADER ==================== */}
      <div className="space-y-1.5">
        <div
          className={
            responsiveScreen
              ? 'flex flex-col-reverse sm:flex-row sm:items-start sm:justify-between gap-2'
              : 'flex flex-row items-start justify-between gap-2'
          }
        >
          {/* Left 3-line education office hierarchy */}
          <div
            data-ks-region="dept"
            data-ks-region-label="ក្បាលស្ថាប័ន (ឆ្វេង)"
            className="text-left leading-relaxed"
            style={{
              fontFamily: `"Moul", "Battambang", serif`,
              fontSize: `max(8pt, calc(var(--kp-body-size, 8.5pt) * 0.95))`,
              color: '#000000',
            }}
          >
            {cfg.deptLine1 && <p>{cfg.deptLine1}</p>}
            {cfg.deptLine2 && <p>{cfg.deptLine2}</p>}
            {cfg.schoolLine3 && <p>{cfg.schoolLine3}</p>}
          </div>

          {/* Right national motto */}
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
              fontSize: `max(8.5pt, calc(var(--kp-body-size, 8.5pt) * 1.08))`,
              color: '#000000',
            }}
          >
            <p>{cfg.mottoLine1}</p>
            <p>{cfg.mottoLine2}</p>
          </div>
        </div>

        {/* Centered Title & Subtitle */}
        <div className="text-center pt-1">
          <p data-ks-region="title" data-ks-region-label="ចំណងជើង" className="ks-official-title">
            {resolvedTitle}
          </p>
          <p
            data-ks-region="subtitle"
            data-ks-region-label="ចំណងជើងរង"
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
        <div className="sm:hidden space-y-1.5 no-print">
          {rankedRows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-400">
              មិនទាន់មានទិន្នន័យសិស្សទេ។
            </div>
          ) : (
            rankedRows.map((row, idx) => (
              <div
                key={row.student.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold shrink-0"
                    style={{
                      backgroundColor: '#fef2f2',
                      color: rankColor,
                    }}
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
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-right">
                  <div>
                    <p className="text-[10px] text-slate-400 font-semibold">
                      សរុប{' '}
                      <span style={{ color: totalColor }} className="font-bold">
                        {row.hasAnyScore ? Number(row.totalScore.toFixed(0)) : '—'}
                      </span>
                    </p>
                    <p className="text-xs font-extrabold" style={{ color: avgColor }}>
                      {row.hasAnyScore ? row.average.toFixed(2) : '—'}
                    </p>
                  </div>
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-extrabold"
                    style={{
                      borderColor: '#e2e8f0',
                      color: row.hasAnyScore ? getGradeColor(row.grade.letter, bw) : '#94a3b8',
                    }}
                  >
                    {row.hasAnyScore ? row.grade.letter : '—'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== OFFICIAL A4 1-COLUMN OR 2-COLUMN SPLIT TABLE ==================== */}
      <div className={responsiveScreen ? 'hidden sm:block overflow-x-auto' : 'overflow-x-auto'}>
        <table className="ks-official-table">
          <thead>
            <tr>
              {renderHalfHeaders('L')}
              {isDouble && renderHalfHeaders('R')}
            </tr>
          </thead>
          <tbody>
            {totalStudents === 0 ? (
              <tr>
                <td
                  colSpan={isDouble ? (cfg.showCodeCol ? 16 : 14) : cfg.showCodeCol ? 8 : 7}
                  className="py-6 text-center text-slate-400"
                >
                  មិនទាន់មានទិន្នន័យសិស្សទេ។
                </td>
              </tr>
            ) : (
              Array.from({ length: rowCountMax }).map((_, i) => {
                const lRow = leftRows[i];
                const rRow = isDouble ? rightRows[i] : undefined;
                if (!isDouble) {
                  return <tr key={lRow?.student.id || `L_${i}`}>{renderHalfCells(lRow, i + 1, 'L')}</tr>;
                }
                const shouldShowRightEmpty = cfg.fillBlankRows || Boolean(rRow);
                return (
                  <tr key={`pair_${i}`}>
                    {renderHalfCells(lRow, i + 1, 'L')}
                    {shouldShowRightEmpty ? (
                      renderHalfCells(rRow, splitIndex + i + 1, 'R')
                    ) : (
                      <td colSpan={cfg.showCodeCol ? 8 : 7} className="!border-0" />
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ==================== OFFICIAL 3-COLUMN COMPACT SUMMARY & SIGNATURES FOOTER ==================== */}
      <div className="pt-1.5 break-inside-avoid">
        <div
          className={`grid gap-2.5 items-start ${
            cfg.showSummaryFooter
              ? responsiveScreen
                ? 'grid-cols-1 sm:grid-cols-[1.25fr_0.95fr_1fr]'
                : 'grid-cols-[1.25fr_0.95fr_1fr]'
              : responsiveScreen
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-2'
          }`}
        >
          {/* Left: Grade A-F & Pass/Fail Summary */}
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
                  ~ និទ្ទេស {letter} ៖ {stats.gradeCounts[letter] || 0} នាក់ ក្នុងនោះ ស្រីចំនួន{' '}
                  {stats.gradeCountsFemale[letter] || 0} នាក់ ។
                </p>
              ))}
              <p className="font-extrabold pt-0.5 pl-1 tabular-nums" style={{ color: passFailColor }}>
                ~ ជាប់ ៖ {stats.passedTotal}នាក់ ស្រីចំនួន {stats.passedFemale} នាក់
                <span className="inline-block ml-3">{passPct}%</span>
              </p>
              <p className="font-extrabold pl-1 tabular-nums" style={{ color: passFailColor }}>
                ~ ធ្លាក់ ៖ {stats.failedTotal}នាក់ ស្រីចំនួន {stats.failedFemale} នាក់
                <span className="inline-block ml-3">{failPct}%</span>
              </p>
            </div>
          )}

          {/* Center: Principal Approval (aligned side-by-side so 55–60 students fit cleanly on 1 A4 page!) */}
          <div
            data-ks-region="footer_principal"
            data-ks-region-label="ហត្ថលេខានាយក"
            className={responsiveScreen ? 'text-center space-y-0.5 sm:pt-5' : 'text-center space-y-0.5 pt-5'}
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

          {/* Right: Teacher Date & Signature */}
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
              style={{
                fontFamily: `"Moul", serif`,
                color: teacherRoleColor,
              }}
            >
              {cfg.teacherRoleLabel || 'គ្រូទទួលបន្ទុកថ្នាក់'}
            </p>
            <div className="h-8" />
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
