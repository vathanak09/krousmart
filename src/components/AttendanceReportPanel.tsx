import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Grid,
  List,
  Printer,
  SlidersHorizontal,
} from 'lucide-react';
import { AppDatabase, AttendanceRecord, Classroom } from '../types';
import {
  getAttendanceDayOffInfo,
  getCambodiaTodayIso,
  getHolidaysInMonth,
  getLunarMissingNotice,
  hasOfficialLunarHolidaysForYear,
  isSundayIsoDate,
  parseLocalIsoDate,
} from '../utils/cambodiaHolidays';
import {
  isDoubleSessionIsoDate,
  normalizeDoubleSessionWeekdays,
} from '../utils/editLocks';
import { AppDatePicker } from './ui/SystemControls';
import { OfficialSchoolHeader, OfficialSignatureFooter } from './OfficialSchoolHeader';
import {
  OfficialPrintFooter,
  OfficialPrintHeader,
  resolveTeacherContact,
} from './OfficialPrintFrame';
import { GlobalPrintModal } from './GlobalPrintModal';
import { matchScorePeriodIdForYearMonth, PrintLiveDataField } from '../utils/printConfig';
import { AttendanceSeatingGrid } from './AttendanceSeatingGrid';

type ReportMode = 'daily' | 'weekly' | 'monthly';

interface AttendanceReportPanelProps {
  db: AppDatabase;
  activeClass: Classroom;
  records?: AttendanceRecord[];
  isReadOnlyViewer?: boolean;
  selectedMonth?: string;
  onChangeMonth?: (month: string) => void;
  onOpenSeatingChart?: () => void;
  canEdit?: boolean;
  directOpen?: boolean;
  onBackToHub?: () => void;
}

function parseIsoDate(iso: string): Date {
  return parseLocalIsoDate(iso) || parseLocalIsoDate(getCambodiaTodayIso()) || new Date(2026, 0, 1);
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekDaysMonToSat(anchorIso: string): Array<{ iso: string; label: string; dayNum: number }> {
  const dt = parseIsoDate(anchorIso);
  const dow = dt.getDay(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMon);
  const khDays = ['ចន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហ', 'សុក្រ', 'សៅរ៍'];
  return khDays.map((label, idx) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + idx);
    return {
      iso: toIsoDate(cur),
      label,
      dayNum: cur.getDate(),
    };
  });
}

function shiftIsoDays(iso: string, delta: number): string {
  const dt = parseIsoDate(iso);
  dt.setDate(dt.getDate() + delta);
  return toIsoDate(dt);
}

/**
 * Resolves a student's effective status for a given date across all records on that day.
 * Legacy 'late' is normalized to 'present'. Priority if multiple hourly records exist:
 * absent > permission > present.
 */
function resolveDayStatusForStudent(
  dayRecords: AttendanceRecord[],
  studentId: string
): 'none' | 'present' | 'permission' | 'absent' {
  if (dayRecords.length === 0) return 'none';
  let hasPermission = false;
  for (const rec of dayRecords) {
    const raw = rec.entries?.[studentId]?.status || 'present';
    if (raw === 'absent') return 'absent';
    if (raw === 'permission') hasPermission = true;
  }
  return hasPermission ? 'permission' : 'present';
}

export const AttendanceReportPanel: React.FC<AttendanceReportPanelProps> = ({
  db,
  activeClass,
  records,
  selectedMonth: controlledMonth,
  onChangeMonth,
  onOpenSeatingChart,
  canEdit = true,
  directOpen = false,
  onBackToHub,
}) => {
  const todayIso = getCambodiaTodayIso();
  const [mode, setMode] = useState<ReportMode>('daily');
  const [dailyLayout, setDailyLayout] = useState<'list' | 'seating'>('list');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [localMonth, setLocalMonth] = useState<string>(todayIso.slice(0, 7));
  const [printModalOpen, setPrintModalOpen] = useState(directOpen);
  React.useEffect(() => {
    if (directOpen) setPrintModalOpen(true);
  }, [directOpen]);
  const selectedMonth = controlledMonth || localMonth;
  const setSelectedMonth = (month: string) => {
    setLocalMonth(month);
    onChangeMonth?.(month);
  };
  const doubleSessionWeekdays = useMemo(
    () => normalizeDoubleSessionWeekdays(db.settings.editLocks?.doubleSessionWeekdays),
    [db.settings.editLocks?.doubleSessionWeekdays]
  );
  const selectedDayOffInfo = useMemo(
    () => getAttendanceDayOffInfo(selectedDate),
    [selectedDate]
  );
  const isSelectedDateDouble = isDoubleSessionIsoDate(selectedDate, doubleSessionWeekdays);
  const monthHolidays = useMemo(
    () => getHolidaysInMonth(selectedMonth),
    [selectedMonth]
  );
  const monthHolidayMap = useMemo(
    () => new Map(monthHolidays.map((h) => [h.iso, h])),
    [monthHolidays]
  );
  const selectedMonthYear = Number(selectedMonth.slice(0, 4)) || Number(todayIso.slice(0, 4));
  const selectedMonthHasLunar = hasOfficialLunarHolidaysForYear(selectedMonthYear);

  const classStudents = useMemo(
    () =>
      db.students
        .filter((s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា'),
    [db.students, activeClass.id]
  );

  const classRecords = useMemo(() => {
    const base = records || db.attendanceRecords;
    return base.filter((r) => r.classId === activeClass.id);
  }, [records, db.attendanceRecords, activeClass.id]);

  const recordsByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    classRecords.forEach((r) => {
      const arr = map.get(r.date) || [];
      arr.push(r);
      map.set(r.date, arr);
    });
    return map;
  }, [classRecords]);

  // DAILY calculations
  const dailyData = useMemo(() => {
    const dayRecs = recordsByDate.get(selectedDate) || [];
    const absentList: Array<{ stu: (typeof classStudents)[number]; note: string; slotInfo: string }> = [];
    const permList: Array<{ stu: (typeof classStudents)[number]; note: string; slotInfo: string }> = [];
    let presentCount = 0;

    if (dayRecs.length > 0) {
      classStudents.forEach((stu) => {
        const eff = resolveDayStatusForStudent(dayRecs, stu.id);
        if (eff === 'absent' || eff === 'permission') {
          const hitRecs = dayRecs.filter((r) => r.entries?.[stu.id]?.status === eff);
          const note = hitRecs
            .map((r) => r.entries?.[stu.id]?.note?.trim())
            .filter(Boolean)
            .join('; ');
          const slotInfo = hitRecs
            .map((r) => (r.periodSlot && r.periodSlot !== 'session' ? r.periodSlot : r.session))
            .join(', ');
          if (eff === 'absent') {
            absentList.push({ stu, note, slotInfo });
          } else {
            permList.push({ stu, note, slotInfo });
          }
        } else {
          presentCount += 1;
        }
      });
    }

    return {
      hasRecord: dayRecs.length > 0,
      recordCount: dayRecs.length,
      presentCount,
      absentList,
      permList,
    };
  }, [recordsByDate, selectedDate, classStudents]);

  // WEEKLY calculations (Mon–Sat)
  const weekDays = useMemo(() => getWeekDaysMonToSat(selectedDate), [selectedDate]);
  const weekDayOffs = useMemo(
    () => weekDays.map((d) => getAttendanceDayOffInfo(d.iso)),
    [weekDays]
  );
  const weekHolidays = useMemo(
    () => weekDayOffs.filter((info) => info.isPublicHoliday),
    [weekDayOffs]
  );
  const weeklyData = useMemo(() => {
    const rows = classStudents.map((stu) => {
      let present = 0;
      let permission = 0;
      let absent = 0;
      const cells = weekDays.map((day) => {
        const st = resolveDayStatusForStudent(recordsByDate.get(day.iso) || [], stu.id);
        if (st === 'present') present += 1;
        else if (st === 'permission') permission += 1;
        else if (st === 'absent') absent += 1;
        return st;
      });
      const total = present + permission + absent;
      const rate = total > 0 ? Math.round((present / total) * 1000) / 10 : 100;
      return { stu, cells, present, permission, absent, total, rate };
    });
    const recordedDays = weekDays.filter((d) => (recordsByDate.get(d.iso) || []).length > 0).length;
    return { rows, recordedDays };
  }, [classStudents, weekDays, recordsByDate]);

  // MONTHLY calculations (1..lastDay)
  const monthlyData = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const year = y || new Date().getFullYear();
    const month = m || new Date().getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();
    const days = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      return { dayNum, iso };
    });

    let totalPresentAll = 0;
    let totalSlotsAll = 0;
    const rows = classStudents.map((stu) => {
      let present = 0;
      let permission = 0;
      let absent = 0;
      const cells = days.map((d) => {
        const st = resolveDayStatusForStudent(recordsByDate.get(d.iso) || [], stu.id);
        if (st === 'present') present += 1;
        else if (st === 'permission') permission += 1;
        else if (st === 'absent') absent += 1;
        return st;
      });
      const total = present + permission + absent;
      totalPresentAll += present;
      totalSlotsAll += total;
      const rate = total > 0 ? Math.round((present / total) * 1000) / 10 : 100;
      return { stu, cells, present, permission, absent, total, rate };
    });

    const recordedDays = days.filter((d) => (recordsByDate.get(d.iso) || []).length > 0).length;
    const overallRate =
      totalSlotsAll > 0 ? Math.round((totalPresentAll / totalSlotsAll) * 1000) / 10 : 100;

    return { days, rows, recordedDays, overallRate };
  }, [selectedMonth, classStudents, recordsByDate]);

  const { teacherName: resolvedTeacherName, teacherPhone: resolvedTeacherPhone } = useMemo(
    () => resolveTeacherContact(db, activeClass),
    [db, activeClass]
  );

  const modeTitle =
    mode === 'daily'
      ? `របាយការណ៍វត្តមានប្រចាំថ្ងៃ (${selectedDate})`
      : mode === 'weekly'
      ? `របាយការណ៍វត្តមានប្រចាំសប្តាហ៍ (${weekDays[0]?.iso} → ${weekDays[5]?.iso})`
      : `របាយការណ៍វត្តមានប្រចាំខែ (${selectedMonth})`;

  const reportSubtitle = `ថ្នាក់ ${activeClass.name} • សិស្សសរុប ${classStudents.length} នាក់`;

  const renderReportBody = (isPrintPreview: boolean) => (
    <>
      {/* DAILY VIEW */}
      {mode === 'daily' && (
        <div className="space-y-4">
          {selectedDayOffInfo.isDayOff && dailyData.hasRecord && (
            <div
              className={`flex flex-wrap items-start gap-2 rounded-xl border px-3 py-2.5 text-xs min-w-0 ${
                selectedDayOffInfo.isPublicHoliday
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-rose-200 bg-rose-50/80 text-rose-950'
              }`}
            >
              <CalendarOff className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      selectedDayOffInfo.isPublicHoliday
                        ? 'bg-amber-200 text-amber-900'
                        : 'bg-rose-200 text-rose-900'
                    }`}
                  >
                    {selectedDayOffInfo.badgeLabel}
                  </span>
                  <span className="font-extrabold break-words">
                    {selectedDayOffInfo.primaryLabel}
                  </span>
                </div>
                <p className="text-[11px] opacity-85 mt-0.5 break-words">
                  មានកំណត់ត្រាវត្តមានចាស់ ({dailyData.recordCount} កំណត់ត្រា) លើថ្ងៃឈប់សម្រាកនេះ — រក្សាទុកបង្ហាញតាមធម្មតា។
                </p>
              </div>
            </div>
          )}

          {isSelectedDateDouble && !selectedDayOffInfo.isDayOff && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] font-bold text-sky-900">
              <span>ថ្ងៃរៀន ២ ពេល (ព្រឹក & រសៀល)</span>
              <span className="text-sky-700">
                បានស្រង់ {(recordsByDate.get(selectedDate) || []).length} កំណត់ត្រា
                {(recordsByDate.get(selectedDate) || []).length > 0
                  ? ` (${Array.from(
                      new Set((recordsByDate.get(selectedDate) || []).map((r) => r.session))
                    ).join(', ')})`
                  : ''}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
              <p className="text-[11px] font-semibold text-slate-500">សិស្សសរុប</p>
              <p className="text-lg font-extrabold text-slate-900">{classStudents.length}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
              <p className="text-[11px] font-semibold text-emerald-700">វត្តមាន (✓)</p>
              <p className="text-lg font-extrabold text-emerald-700">
                {dailyData.hasRecord ? dailyData.presentCount : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
              <p className="text-[11px] font-semibold text-amber-700">ច្បាប់ (P)</p>
              <p className="text-lg font-extrabold text-amber-700">
                {dailyData.hasRecord ? dailyData.permList.length : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-center">
              <p className="text-[11px] font-semibold text-rose-700">អត់ច្បាប់ (A)</p>
              <p className="text-lg font-extrabold text-rose-700">
                {dailyData.hasRecord ? dailyData.absentList.length : '—'}
              </p>
            </div>
          </div>

          {!dailyData.hasRecord ? (
            selectedDayOffInfo.isDayOff ? (
              <div
                className={`rounded-2xl border p-6 text-center space-y-1.5 min-w-0 ${
                  selectedDayOffInfo.isPublicHoliday
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-rose-200 bg-rose-50/70 text-rose-950'
                }`}
              >
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-white/80 shadow-2xs">
                  <CalendarOff
                    className={`h-5 w-5 ${
                      selectedDayOffInfo.isPublicHoliday ? 'text-amber-700' : 'text-rose-600'
                    }`}
                  />
                </div>
                <p className="text-sm font-extrabold break-words">
                  {selectedDayOffInfo.primaryLabel}
                </p>
                <p className="text-xs font-semibold opacity-85 break-words">
                  ថ្ងៃទី <strong>{selectedDate}</strong> ជាថ្ងៃឈប់សម្រាក — មិនចាំបាច់ចុះវត្តមានទេ។
                </p>
                {!selectedDayOffInfo.hasOfficialLunarTable && (
                  <p className="text-[11px] opacity-75 break-words">
                    {getLunarMissingNotice(Number(selectedDate.slice(0, 4)))}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center text-xs text-slate-500">
                មិនទាន់មានការស្រង់វត្តមានសម្រាប់ថ្ងៃ <strong>{selectedDate}</strong> ទេ។
              </div>
            )
          ) : (
            <div className="space-y-3">
              {!isPrintPreview && (
                <div className="flex items-center justify-between gap-2 print:hidden">
                  <span className="text-[11px] font-bold text-slate-500">
                    ទម្រង់បង្ហាញវត្តមានថ្ងៃ {selectedDate}
                  </span>
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDailyLayout('list')}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap transition ${
                        dailyLayout === 'list'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" /> បញ្ជី
                    </button>
                    <button
                      type="button"
                      onClick={() => setDailyLayout('seating')}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap transition ${
                        dailyLayout === 'seating'
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Grid className="h-3.5 w-3.5" /> ប្លង់តុ
                    </button>
                  </div>
                </div>
              )}

              {dailyLayout === 'seating' && !isPrintPreview ? (
                <AttendanceSeatingGrid
                  activeClass={activeClass}
                  classStudents={classStudents}
                  readOnly
                  contextLabel={selectedDate}
                  getEntry={(stuId) => {
                    const dayRecs = recordsByDate.get(selectedDate) || [];
                    const status = resolveDayStatusForStudent(dayRecs, stuId);
                    const note = dayRecs
                      .filter((r) => (r.entries?.[stuId]?.status || 'present') === status)
                      .map((r) => r.entries?.[stuId]?.note?.trim())
                      .filter(Boolean)
                      .join('; ');
                    return { status, note };
                  }}
                  onOpenSeatingChart={onOpenSeatingChart}
                  onSwitchToList={() => setDailyLayout('list')}
                />
              ) : dailyData.absentList.length === 0 && dailyData.permList.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center text-sm font-bold text-emerald-800">
                  សិស្សទាំង {classStudents.length} នាក់បានមករៀនគ្រប់គ្នា! ✓
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/30 p-3.5 space-y-2">
                    <h4 className="text-xs font-extrabold text-rose-800">
                      សិស្សអត់ច្បាប់ / អវត្តមាន (A) — {dailyData.absentList.length} នាក់
                    </h4>
                    {dailyData.absentList.length === 0 ? (
                      <p className="text-xs text-slate-500">មិនមានទេ</p>
                    ) : (
                      <div className="space-y-1.5">
                        {dailyData.absentList.map(({ stu, note, slotInfo }, idx) => (
                          <div
                            key={stu.id}
                            className="flex items-start justify-between gap-2 rounded-xl bg-white border border-rose-100 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">
                                {idx + 1}. {stu.fullNameKh}{' '}
                                <span className="text-slate-400 font-normal">({stu.gender})</span>
                              </p>
                              {note && <p className="text-[11px] text-rose-700 mt-0.5">{note}</p>}
                            </div>
                            {slotInfo && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 shrink-0">
                                {slotInfo}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-amber-200 bg-amber-50/30 p-3.5 space-y-2">
                    <h4 className="text-xs font-extrabold text-amber-800">
                      សិស្សសុំច្បាប់ (P) — {dailyData.permList.length} នាក់
                    </h4>
                    {dailyData.permList.length === 0 ? (
                      <p className="text-xs text-slate-500">មិនមានទេ</p>
                    ) : (
                      <div className="space-y-1.5">
                        {dailyData.permList.map(({ stu, note, slotInfo }, idx) => (
                          <div
                            key={stu.id}
                            className="flex items-start justify-between gap-2 rounded-xl bg-white border border-amber-100 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">
                                {idx + 1}. {stu.fullNameKh}{' '}
                                <span className="text-slate-400 font-normal">({stu.gender})</span>
                              </p>
                              {note && <p className="text-[11px] text-amber-700 mt-0.5">{note}</p>}
                            </div>
                            {slotInfo && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                                {slotInfo}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* WEEKLY VIEW */}
      {mode === 'weekly' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
            <span>
              ថ្ងៃបានស្រង់ក្នុងសប្តាហ៍៖{' '}
              <strong className="text-slate-900">{weeklyData.recordedDays} / 6 ថ្ងៃ</strong>
            </span>
            <span>•</span>
            <span className="text-emerald-700 font-bold">✓ = មក</span>
            <span>•</span>
            <span className="text-amber-700 font-bold">P = ច្បាប់</span>
            <span>•</span>
            <span className="text-rose-700 font-bold">A = អត់ច្បាប់</span>
            <span>•</span>
            <span className="text-rose-600 font-semibold">ថ្ងៃអាទិត្យជាថ្ងៃឈប់សម្រាកប្រចាំសប្តាហ៍</span>
          </div>
          <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="p-2 border border-slate-200 text-center w-10">ល.រ</th>
                  <th
                    className={`p-2 border border-slate-200 text-left min-w-[130px] bg-slate-100 ${
                      isPrintPreview ? '' : 'sticky left-0 z-10'
                    }`}
                  >
                    គោត្តនាម និងនាម
                  </th>
                  <th className="p-2 border border-slate-200 text-center w-12">ភេទ</th>
                  {weekDays.map((d, dIdx) => {
                    const isDouble = isDoubleSessionIsoDate(d.iso, doubleSessionWeekdays);
                    const wDayOff = weekDayOffs[dIdx];
                    const isHoliday = Boolean(wDayOff?.isPublicHoliday);
                    return (
                      <th
                        key={d.iso}
                        title={isHoliday ? wDayOff.primaryLabel : undefined}
                        className={`p-1.5 border border-slate-200 text-center min-w-[44px] ${
                          isHoliday ? 'bg-amber-50/80 text-amber-900' : ''
                        }`}
                      >
                        <div className="flex items-center justify-center gap-0.5">
                          <span>{d.label}</span>
                          {isHoliday ? (
                            <span className="rounded bg-amber-200/80 px-1 text-[8px] font-extrabold text-amber-900">
                              បុណ្យ
                            </span>
                          ) : (
                            isDouble && (
                              <span
                                title="ថ្ងៃរៀន ២ ពេល (ព្រឹក/រសៀល)"
                                className="rounded bg-sky-100 px-1 text-[8.5px] font-extrabold text-sky-700"
                              >
                                2×
                              </span>
                            )
                          )}
                        </div>
                        <div className={`text-[9.5px] font-normal ${isHoliday ? 'text-amber-800' : 'text-slate-500'}`}>
                          {d.dayNum}
                        </div>
                      </th>
                    );
                  })}
                  <th className="p-1.5 border border-slate-200 text-center bg-emerald-50 text-emerald-800 w-10">
                    ✓
                  </th>
                  <th className="p-1.5 border border-slate-200 text-center bg-amber-50 text-amber-800 w-10">
                    P
                  </th>
                  <th className="p-1.5 border border-slate-200 text-center bg-rose-50 text-rose-800 w-10">
                    A
                  </th>
                  <th className="p-1.5 border border-slate-200 text-center w-14">អត្រា</th>
                </tr>
              </thead>
              <tbody>
                {weeklyData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="p-6 text-center text-xs text-slate-500">
                      មិនទាន់មានសិស្សនៅក្នុង {activeClass.name} ទេ។
                    </td>
                  </tr>
                ) : (
                  weeklyData.rows.map((r, idx) => (
                    <tr key={r.stu.id} className="hover:bg-slate-50/70">
                      <td className="p-1.5 border border-slate-200 text-center text-slate-500">
                        {idx + 1}
                      </td>
                      <td
                        className={`p-1.5 border border-slate-200 font-bold text-slate-900 bg-white whitespace-nowrap ${
                          isPrintPreview ? '' : 'sticky left-0'
                        }`}
                      >
                        {r.stu.fullNameKh}
                      </td>
                      <td className="p-1.5 border border-slate-200 text-center">{r.stu.gender}</td>
                      {r.cells.map((st, ci) => {
                        const isHolidayCol = Boolean(weekDayOffs[ci]?.isPublicHoliday);
                        return (
                          <td
                            key={ci}
                            className={`p-1.5 border border-slate-200 text-center font-extrabold ${
                              isHolidayCol ? 'bg-amber-50/60' : ''
                            }`}
                          >
                            {st === 'present' ? (
                              <span className="text-emerald-600">✓</span>
                            ) : st === 'permission' ? (
                              <span className="inline-block rounded bg-amber-100 px-1.5 text-amber-800">
                                P
                              </span>
                            ) : st === 'absent' ? (
                              <span className="inline-block rounded bg-rose-100 px-1.5 text-rose-800">
                                A
                              </span>
                            ) : isHolidayCol ? (
                              <span className="text-amber-500 font-bold">—</span>
                            ) : (
                              <span className="text-slate-300">·</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="p-1.5 border border-slate-200 text-center font-bold text-emerald-700 bg-emerald-50/30">
                        {r.present}
                      </td>
                      <td className="p-1.5 border border-slate-200 text-center font-bold text-amber-700 bg-amber-50/30">
                        {r.permission}
                      </td>
                      <td className="p-1.5 border border-slate-200 text-center font-bold text-rose-700 bg-rose-50/30">
                        {r.absent}
                      </td>
                      <td className="p-1.5 border border-slate-200 text-center font-extrabold">
                        {r.total > 0 ? `${r.rate}%` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {weekHolidays.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px] text-amber-950 space-y-0.5 min-w-0">
              <p className="font-extrabold">ថ្ងៃបុណ្យជាតិក្នុងសប្តាហ៍នេះ៖</p>
              {weekHolidays.map((h) => (
                <p key={h.iso} className="break-words">
                  • <strong>{h.iso}</strong>៖ {h.primaryLabel}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MONTHLY VIEW */}
      {mode === 'monthly' && (
        <div className="space-y-2.5">
          <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="p-1 border border-slate-200 text-center w-8">ល.រ</th>
                  <th
                    className={`p-1.5 border border-slate-200 text-left min-w-[120px] bg-slate-100 ${
                      isPrintPreview ? '' : 'sticky left-0 z-10'
                    }`}
                  >
                    គោត្តនាម និងនាម
                  </th>
                  {monthlyData.days.map((d) => {
                    const isDouble = isDoubleSessionIsoDate(d.iso, doubleSessionWeekdays);
                    const holidayEntry = monthHolidayMap.get(d.iso);
                    const isSun = isSundayIsoDate(d.iso);
                    const isHol = Boolean(holidayEntry);
                    const headerClass = isHol
                      ? 'bg-amber-50/80 text-amber-900'
                      : isSun
                      ? 'bg-rose-50/70 text-rose-700'
                      : isDouble
                      ? 'bg-sky-50 text-sky-800'
                      : '';
                    const headerTitle = isHol
                      ? `${isSun ? 'ថ្ងៃអាទិត្យ • ' : ''}${holidayEntry!.label}`
                      : isSun
                      ? 'ថ្ងៃអាទិត្យ (សម្រាកប្រចាំសប្តាហ៍)'
                      : isDouble
                      ? 'ថ្ងៃរៀន ២ ពេល (ព្រឹក/រសៀល)'
                      : undefined;
                    return (
                      <th
                        key={d.iso}
                        title={headerTitle}
                        className={`p-0.5 border border-slate-200 text-center min-w-[18px] text-[10px] ${headerClass}`}
                      >
                        <div>{d.dayNum}</div>
                        {isHol ? (
                          <div className="text-[7px] leading-none font-extrabold text-amber-700">
                            {isSun ? 'អា+' : 'ប'}
                          </div>
                        ) : isSun ? (
                          <div className="text-[7px] leading-none font-extrabold text-rose-500">
                            អា
                          </div>
                        ) : (
                          isDouble && (
                            <div className="text-[7px] leading-none font-extrabold text-sky-600">
                              2×
                            </div>
                          )
                        )}
                      </th>
                    );
                  })}
                  <th className="p-1 border border-slate-200 text-center bg-emerald-50 text-emerald-800">
                    ✓
                  </th>
                  <th className="p-1 border border-slate-200 text-center bg-amber-50 text-amber-800">
                    P
                  </th>
                  <th className="p-1 border border-slate-200 text-center bg-rose-50 text-rose-800">
                    A
                  </th>
                  <th className="p-1 border border-slate-200 text-center">%</th>
                </tr>
              </thead>
              <tbody>
                {monthlyData.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={monthlyData.days.length + 6}
                      className="p-6 text-center text-xs text-slate-500"
                    >
                      មិនទាន់មានសិស្សនៅក្នុង {activeClass.name} ទេ។
                    </td>
                  </tr>
                ) : (
                  monthlyData.rows.map((r, idx) => (
                    <tr key={r.stu.id} className="hover:bg-slate-50/70">
                      <td className="p-1 border border-slate-200 text-center text-slate-500">
                        {idx + 1}
                      </td>
                      <td
                        className={`p-1 border border-slate-200 font-bold text-slate-900 bg-white whitespace-nowrap ${
                          isPrintPreview ? '' : 'sticky left-0'
                        }`}
                      >
                        {r.stu.fullNameKh}
                      </td>
                      {r.cells.map((st, ci) => {
                        const dIso = monthlyData.days[ci]?.iso || '';
                        const isHol = monthHolidayMap.has(dIso);
                        const isSun = isSundayIsoDate(dIso);
                        const cellBgClass =
                          st === 'absent'
                            ? 'bg-rose-100 text-rose-800'
                            : st === 'permission'
                            ? 'bg-amber-100 text-amber-800'
                            : st === 'present'
                            ? isHol
                              ? 'bg-amber-50/50 text-emerald-700'
                              : isSun
                              ? 'bg-rose-50/40 text-emerald-700'
                              : 'text-emerald-600'
                            : isHol
                            ? 'bg-amber-50/80 text-amber-500'
                            : isSun
                            ? 'bg-rose-50/70 text-rose-400'
                            : 'text-slate-200';
                        return (
                          <td
                            key={ci}
                            className={`p-0.5 border border-slate-200 text-center font-bold text-[10px] ${cellBgClass}`}
                          >
                            {st === 'absent'
                              ? 'A'
                              : st === 'permission'
                              ? 'P'
                              : st === 'present'
                              ? '✓'
                              : isHol || isSun
                              ? '—'
                              : '·'}
                          </td>
                        );
                      })}
                      <td className="p-1 border border-slate-200 text-center font-bold text-emerald-700 bg-emerald-50/30">
                        {r.present}
                      </td>
                      <td className="p-1 border border-slate-200 text-center font-bold text-amber-700 bg-amber-50/30">
                        {r.permission}
                      </td>
                      <td className="p-1 border border-slate-200 text-center font-bold text-rose-700 bg-rose-50/30">
                        {r.absent}
                      </td>
                      <td className="p-1 border border-slate-200 text-center font-extrabold">
                        {r.total > 0 ? `${r.rate}%` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-700 min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-xs border border-rose-200 bg-rose-50" />
                <span><strong>អា</strong> = ថ្ងៃអាទិត្យ (សម្រាកប្រចាំសប្តាហ៍)</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-xs border border-amber-300 bg-amber-50" />
                <span><strong>ប</strong> = ថ្ងៃបុណ្យជាតិ</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-xs border border-sky-200 bg-sky-50" />
                <span><strong>2×</strong> = ថ្ងៃរៀន ២ ពេល</span>
              </span>
            </div>

            {monthHolidays.length > 0 ? (
              <div className="pt-1 border-t border-slate-200/80 space-y-0.5">
                <p className="font-extrabold text-amber-900">
                  ថ្ងៃបុណ្យជាតិក្នុងខែ {selectedMonth} ({monthHolidays.length} ថ្ងៃ)៖
                </p>
                {monthHolidays.map((h) => (
                  <p key={h.iso} className="text-slate-700 break-words">
                    • <strong className="font-mono">{h.iso}</strong>៖ {h.label}
                    {h.isSunday ? ' (ជាន់ថ្ងៃអាទិត្យ)' : ''}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-slate-500">គ្មានថ្ងៃបុណ្យជាតិក្នុងខែ {selectedMonth} ទេ។</p>
            )}

            {!selectedMonthHasLunar && (
              <p className="text-[10.5px] font-semibold text-amber-800 break-words">
                {getLunarMissingNotice(selectedMonthYear)}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );

  const attendanceLiveData: PrintLiveDataField[] = useMemo(() => {
    const base: PrintLiveDataField[] = [
      { key: 'class_name', label: 'ឈ្មោះថ្នាក់', group: 'សាលា & ថ្នាក់', value: activeClass.name },
      { key: 'grade_level', label: 'កម្រិតថ្នាក់', group: 'សាលា & ថ្នាក់', value: activeClass.gradeLevel },
      { key: 'total_students', label: 'សិស្សសរុប', group: 'ស្ថិតិ & លទ្ធផល', value: String(classStudents.length) },
      { key: 'female_students', label: 'សិស្សស្រី', group: 'ស្ថិតិ & លទ្ធផល', value: String(classStudents.filter((s) => s.gender === 'ស្រី').length) },
    ];
    if (mode === 'daily') {
      base.push(
        { key: 'period_label', label: 'កាលបរិច្ឆេទ', group: 'របាយការណ៍ & ថ្ងៃខែ', value: selectedDate },
        { key: 'present_count', label: 'វត្តមាន (✓)', group: 'ស្ថិតិ & លទ្ធផល', value: dailyData.hasRecord ? String(dailyData.presentCount) : '—' },
        { key: 'permission_count', label: 'ច្បាប់ (P)', group: 'ស្ថិតិ & លទ្ធផល', value: dailyData.hasRecord ? String(dailyData.permList.length) : '—' },
        { key: 'absent_count', label: 'អត់ច្បាប់ (A)', group: 'ស្ថិតិ & លទ្ធផល', value: dailyData.hasRecord ? String(dailyData.absentList.length) : '—' }
      );
    } else if (mode === 'weekly') {
      base.push(
        { key: 'period_label', label: 'សប្តាហ៍', group: 'របាយការណ៍ & ថ្ងៃខែ', value: `${weekDays[0]?.iso} → ${weekDays[5]?.iso}` },
        { key: 'recorded_days', label: 'ថ្ងៃបានស្រង់', group: 'ស្ថិតិ & លទ្ធផល', value: String(weeklyData.recordedDays) }
      );
    } else {
      base.push(
        { key: 'period_label', label: 'ខែ', group: 'របាយការណ៍ & ថ្ងៃខែ', value: selectedMonth },
        { key: 'recorded_days', label: 'ថ្ងៃបានស្រង់', group: 'ស្ថិតិ & លទ្ធផល', value: String(monthlyData.recordedDays) },
        { key: 'attendance_rate', label: 'អត្រាវត្តមានរួម', group: 'ស្ថិតិ & លទ្ធផល', value: `${monthlyData.overallRate}%` }
      );
    }
    return base;
  }, [activeClass, classStudents, mode, selectedDate, dailyData, weekDays, weeklyData.recordedDays, selectedMonth, monthlyData]);

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-50 p-1">
            {(
              [
                { id: 'daily', label: 'ប្រចាំថ្ងៃ' },
                { id: 'weekly', label: 'ប្រចាំសប្តាហ៍' },
                { id: 'monthly', label: 'ប្រចាំខែ' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                  mode === opt.id ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPrintModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <Printer className="h-3.5 w-3.5" />
            <span>កំណត់ & Print A4</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'daily' && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setSelectedDate(shiftIsoDays(selectedDate, -1))}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 shrink-0"
                title="ថ្ងៃមុន"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <AppDatePicker
                value={selectedDate}
                onChange={setSelectedDate}
                highlightHolidays
                title="ជ្រើសកាលបរិច្ឆេទ"
                className="flex-1 sm:w-44 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              />
              <button
                type="button"
                onClick={() => setSelectedDate(shiftIsoDays(selectedDate, 1))}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 shrink-0"
                title="ថ្ងៃបន្ទាប់"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayIso)}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-800 whitespace-nowrap"
              >
                ថ្ងៃនេះ
              </button>
            </div>
          )}

          {mode === 'weekly' && (
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setSelectedDate(shiftIsoDays(selectedDate, -7))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> សប្តាហ៍មុន
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-950">
                <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                {weekDays[0]?.iso} → {weekDays[5]?.iso}
              </span>
              <button
                type="button"
                onClick={() => setSelectedDate(shiftIsoDays(selectedDate, 7))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                សប្តាហ៍បន្ទាប់ <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayIso)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
              >
                សប្តាហ៍នេះ
              </button>
            </div>
          )}

          {mode === 'monthly' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              />
              <span className="text-[11px] font-bold text-slate-500">
                ថ្ងៃបានស្រង់៖ <strong className="text-slate-900">{monthlyData.recordedDays} ថ្ងៃ</strong> •
                អត្រាវត្តមានរួម៖ <strong className="text-emerald-700">{monthlyData.overallRate}%</strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Printable Report Surface */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4 print-area">
        <div className="print-only hidden">
          <OfficialSchoolHeader
            settings={db.settings}
            title={modeTitle}
            subtitle={reportSubtitle}
          />
        </div>

        {renderReportBody(false)}

        <div className="print-only hidden">
          <OfficialSignatureFooter
            settings={db.settings}
            homeroomTeacher={activeClass.homeroomTeacher}
          />
        </div>
      </div>

      <GlobalPrintModal
        open={printModalOpen}
        onClose={() => {
          setPrintModalOpen(false);
          if (directOpen && onBackToHub) onBackToHub();
        }}
        settings={db.settings}
        scope={`attendance_${mode}_${activeClass.id}`}
        docType={`attendance_${mode}`}
        periodDateKey={
          mode === 'monthly'
            ? {
                academicYearId: db.activeAcademicYearId,
                periodId:
                  matchScorePeriodIdForYearMonth(selectedMonth) || `att_${selectedMonth}`,
              }
            : undefined
        }
        canEdit={canEdit}
        backLabel={directOpen ? 'កាត' : undefined}
        headerExtra={
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
            {(
              [
                { id: 'daily', label: 'ថ្ងៃ' },
                { id: 'weekly', label: 'សប្ដាហ៍' },
                { id: 'monthly', label: 'ខែ' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                  mode === m.id ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        }
        rowCount={classStudents.length}
        defaultTitle={modeTitle}
        defaultSubtitle={reportSubtitle}
        defaultOrientation={mode === 'monthly' ? 'landscape' : 'portrait'}
        defaultColumnMode="single"
        defaultVerticalHeaders={false}
        hideColumnMode
        liveData={attendanceLiveData}
        homeroomTeacher={resolvedTeacherName}
        teacherPhone={resolvedTeacherPhone}
        exportFileName={`attendance-${mode}-${activeClass.name}-${mode === 'monthly' ? selectedMonth : selectedDate}`}
        renderContent={(cfg) => (
          <div className="ks-print-body-styled">
            <OfficialPrintHeader
              cfg={cfg}
              fallbackTitle={modeTitle}
              fallbackSubtitle={reportSubtitle}
            />
            {renderReportBody(true)}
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
};
