import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarCheck,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  FileBarChart2,
  Grid,
  List,
  Lock,
  MessageSquare,
  Phone,
  Plus,
  Save,
  Search,
  Sun,
  Sunset,
  Trash2,
} from 'lucide-react';
import { AppDatePicker, AppSelect } from './ui/SystemControls';
import {
  ActiveSession,
  AppDatabase,
  AttendanceEntry,
  AttendanceRecord,
  AttendanceStatus,
  ClassDailyLog,
  Classroom,
} from '../types';
import {
  ATTENDANCE_STATUS_MAP,
  DAYS_OF_WEEK_KH,
  getKhmerDayFromIsoDate,
  getStudentPrimaryContactPhone,
  PERIOD_SLOTS,
  resolveTimetableRowForSlot,
} from '../utils/constants';
import {
  isDoubleSessionIsoDate,
  normalizeDoubleSessionWeekdays,
} from '../utils/editLocks';
import { calculateAttendanceSummaries } from '../utils/grading';
import { AttendanceReportPanel } from './AttendanceReportPanel';
import { AttendanceSeatingGrid } from './AttendanceSeatingGrid';

export interface AttendanceSlotTarget {
  classId?: string;
  date: string;
  session: 'ព្រឹក' | 'រសៀល' | 'ពេញមួយថ្ងៃ';
  periodSlot: string;
  subjectId?: string;
  key: number;
}

interface AttendanceViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  editLocked?: boolean;
  initialTarget?: AttendanceSlotTarget | null;
  reportMonth?: string;
  onChangeReportMonth?: (month: string) => void;
  onOpenTimetable?: () => void;
  onOpenSeatingChart?: () => void;
  onSaveAttendanceRecord: (record: AttendanceRecord) => void;
  onDeleteAttendanceRecord: (recordId: string) => void;
  onSaveClassDailyLog: (log: ClassDailyLog) => void;
  onDeleteClassDailyLog: (logId: string) => void;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortTime(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

function getRecorderRoleLabel(role?: AttendanceRecord['recordedByRole']): string {
  if (role === 'admin') return 'Admin';
  if (role === 'class_leader') return 'ប្រធានថ្នាក់';
  return 'គ្រូ';
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  db,
  activeClass,
  session,
  editLocked = false,
  initialTarget,
  reportMonth,
  onChangeReportMonth,
  onOpenTimetable,
  onOpenSeatingChart,
  onSaveAttendanceRecord,
  onDeleteAttendanceRecord,
  onSaveClassDailyLog,
  onDeleteClassDailyLog,
}) => {
  const isManager = session.role === 'admin' || session.role === 'teacher';
  const canRecord = isManager || session.role === 'class_leader';
  const hourlyEnabled = Boolean(db.settings.editLocks?.hourlyAttendanceEnabled);
  const doubleSessionWeekdays = useMemo(
    () => normalizeDoubleSessionWeekdays(db.settings.editLocks?.doubleSessionWeekdays),
    [db.settings.editLocks?.doubleSessionWeekdays]
  );

  const [subTab, setSubTab] = useState<'take' | 'report' | 'history' | 'journal'>(
    canRecord ? 'take' : 'report'
  );
  const todayIso = getLocalTodayIso();
  const [attDate, setAttDate] = useState<string>(initialTarget?.date || todayIso);
  const isDoubleSessionDay = useMemo(
    () => isDoubleSessionIsoDate(attDate, doubleSessionWeekdays),
    [attDate, doubleSessionWeekdays]
  );
  const isLeaderDateLocked = session.role === 'class_leader' && attDate !== todayIso;
  const isTakeReadOnly = !canRecord || editLocked || isLeaderDateLocked;

  const [attSession, setAttSession] = useState<'ព្រឹក' | 'រសៀល' | 'ពេញមួយថ្ងៃ'>(() => {
    if (hourlyEnabled && initialTarget?.session) return initialTarget.session;
    const initDate = initialTarget?.date || todayIso;
    return isDoubleSessionIsoDate(initDate, doubleSessionWeekdays) ? 'ព្រឹក' : 'ពេញមួយថ្ងៃ';
  });
  const [periodSlot, setPeriodSlot] = useState<string>(
    hourlyEnabled && initialTarget?.periodSlot ? initialTarget.periodSlot : 'session'
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    initialTarget?.subjectId || activeClass.subjects[0]?.id || ''
  );

  useEffect(() => {
    if (!hourlyEnabled) {
      setPeriodSlot('session');
      setAttSession((prev) => {
        if (isDoubleSessionDay) {
          return prev === 'រសៀល' ? 'រសៀល' : 'ព្រឹក';
        }
        return 'ពេញមួយថ្ងៃ';
      });
    }
  }, [hourlyEnabled, isDoubleSessionDay]);

  useEffect(() => {
    if (!initialTarget) return;
    setSubTab('take');
    setAttDate(initialTarget.date);
    if (hourlyEnabled) {
      setAttSession(initialTarget.session);
      setPeriodSlot(initialTarget.periodSlot);
    } else {
      setPeriodSlot('session');
      setAttSession(
        isDoubleSessionIsoDate(initialTarget.date, doubleSessionWeekdays)
          ? initialTarget.session === 'រសៀល'
            ? 'រសៀល'
            : 'ព្រឹក'
          : 'ពេញមួយថ្ងៃ'
      );
    }
    if (initialTarget.subjectId) {
      setSelectedSubjectId(initialTarget.subjectId);
    }
  }, [
    initialTarget?.key,
    initialTarget?.date,
    initialTarget?.session,
    initialTarget?.periodSlot,
    initialTarget?.subjectId,
    hourlyEnabled,
    doubleSessionWeekdays,
  ]);
  const [classNote, setClassNote] = useState<string>('');
  const [expandedNoteStudentId, setExpandedNoteStudentId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [monthFilter, setMonthFilter] = useState<string>('');

  // Fast 45-60 student filters + List / Seating Chart view toggle
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [statusViewFilter, setStatusViewFilter] = useState<'all' | 'marked' | 'present'>('all');
  const [takeViewMode, setTakeViewMode] = useState<'list' | 'seating'>('list');

  // Daily journal form
  const [journalForm, setJournalForm] = useState<{
    date: string;
    session: 'ព្រឹក' | 'រសៀល';
    cleanliness: ClassDailyLog['cleanliness'];
    dutyGroup: string;
    teacherPresenceNote: string;
    disciplineNote: string;
  }>({
    date: todayIso,
    session: 'ព្រឹក',
    cleanliness: 'ល្អ',
    dutyGroup: '',
    teacherPresenceNote: '',
    disciplineNote: '',
  });

  const classStudents = useMemo(
    () =>
      db.students.filter(
        (s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា'
      ),
    [db.students, activeClass.id]
  );

  const classRecords = useMemo(
    () =>
      db.attendanceRecords
        .filter((r) => r.classId === activeClass.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [db.attendanceRecords, activeClass.id]
  );

  const morningSavedForDate = useMemo(
    () =>
      db.attendanceRecords.some(
        (r) =>
          r.classId === activeClass.id &&
          r.date === attDate &&
          r.session === 'ព្រឹក' &&
          (r.periodSlot || 'session') === 'session'
      ),
    [db.attendanceRecords, activeClass.id, attDate]
  );
  const afternoonSavedForDate = useMemo(
    () =>
      db.attendanceRecords.some(
        (r) =>
          r.classId === activeClass.id &&
          r.date === attDate &&
          r.session === 'រសៀល' &&
          (r.periodSlot || 'session') === 'session'
      ),
    [db.attendanceRecords, activeClass.id, attDate]
  );

  const recordId = `${activeClass.id}_${attDate}_${attSession}_${periodSlot}`;
  const existingRecord = useMemo(
    () =>
      db.attendanceRecords.find(
        (r) =>
          r.classId === activeClass.id &&
          r.date === attDate &&
          r.session === attSession &&
          (r.periodSlot || 'session') === periodSlot
      ),
    [db.attendanceRecords, activeClass.id, attDate, attSession, periodSlot]
  );

  const [draftEntries, setDraftEntries] = useState<Record<string, AttendanceEntry>>({});
  const [draftContextKey, setDraftContextKey] = useState<string>(recordId);

  if (draftContextKey !== recordId) {
    setDraftContextKey(recordId);
    setDraftEntries(existingRecord?.entries ? { ...existingRecord.entries } : {});
    setClassNote(existingRecord?.classNote || '');
  }

  const resolvedEntries = useMemo(() => {
    const map: Record<string, AttendanceEntry> = {};
    classStudents.forEach((stu) => {
      const raw =
        draftEntries[stu.id] ||
        existingRecord?.entries?.[stu.id] || { status: 'present', note: '' };
      map[stu.id] =
        raw.status === 'late' ? { ...raw, status: 'present' } : raw;
    });
    return map;
  }, [classStudents, draftEntries, existingRecord]);

  const liveCounts = useMemo(() => {
    const c = { present: 0, permission: 0, absent: 0 };
    classStudents.forEach((s) => {
      const st = resolvedEntries[s.id]?.status || 'present';
      if (st === 'permission') c.permission += 1;
      else if (st === 'absent') c.absent += 1;
      else c.present += 1;
    });
    return c;
  }, [classStudents, resolvedEntries]);

  // Indexed & filtered student list for ultra-fast scanning across 45-60 students
  const visibleStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return classStudents
      .map((stu, idx) => ({ stu, rollNo: idx + 1 }))
      .filter(({ stu, rollNo }) => {
        const st = resolvedEntries[stu.id]?.status || 'present';
        if (statusViewFilter === 'marked' && st === 'present') return false;
        if (statusViewFilter === 'present' && st !== 'present') return false;
        if (!q) return true;
        return (
          String(rollNo) === q ||
          stu.fullNameKh.toLowerCase().includes(q) ||
          stu.studentCode.toLowerCase().includes(q)
        );
      });
  }, [classStudents, resolvedEntries, studentSearch, statusViewFilter]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2400);
  };

  const setStudentStatus = (studentId: string, status: AttendanceStatus) => {
    setDraftEntries((prev) => ({
      ...prev,
      [studentId]: {
        status,
        note: prev[studentId]?.note ?? existingRecord?.entries?.[studentId]?.note ?? '',
      },
    }));
    if (status !== 'present') {
      setExpandedNoteStudentId(studentId);
    }
  };

  const setStudentNote = (studentId: string, note: string) => {
    setDraftEntries((prev) => ({
      ...prev,
      [studentId]: {
        status: prev[studentId]?.status || existingRecord?.entries?.[studentId]?.status || 'present',
        note,
      },
    }));
  };

  const markAllPresent = () => {
    const next: Record<string, AttendanceEntry> = {};
    classStudents.forEach((s) => {
      next[s.id] = { status: 'present', note: '' };
    });
    setDraftEntries(next);
    showToast(`បានកំណត់ «មករៀនទាំងអស់» (${classStudents.length} នាក់)`);
  };

  const attDayOfWeek = useMemo(() => getKhmerDayFromIsoDate(attDate), [attDate]);

  const scheduledSlotsForDate = useMemo(() => {
    if (!attDayOfWeek) return [];
    return (activeClass.timetable || [])
      .filter((slot) => slot.dayOfWeek === attDayOfWeek)
      .map((slot) => ({
        slot,
        row: resolveTimetableRowForSlot(slot),
      }))
      .sort((a, b) => a.row.periodIndex - b.row.periodIndex);
  }, [activeClass.timetable, attDayOfWeek]);

  const activeScheduledSlot = useMemo(
    () =>
      scheduledSlotsForDate.find(
        ({ row }) => row.slotId === periodSlot && row.session === attSession
      )?.slot,
    [scheduledSlotsForDate, periodSlot, attSession]
  );

  const handleSaveAttendance = () => {
    if (isTakeReadOnly) {
      if (isLeaderDateLocked) {
        showToast('ប្រធានថ្នាក់អាចកែវត្តមានបានតែថ្ងៃនេះប៉ុណ្ណោះ។');
      }
      return;
    }
    const nowIso = new Date().toISOString();
    const record: AttendanceRecord = {
      id: existingRecord?.id || recordId,
      classId: activeClass.id,
      date: attDate,
      session: attSession,
      periodSlot,
      subjectId: periodSlot !== 'session' ? selectedSubjectId : undefined,
      teacherName:
        periodSlot !== 'session'
          ? activeScheduledSlot?.teacherName || existingRecord?.teacherName || undefined
          : undefined,
      entries: resolvedEntries,
      recordedByRole: session.role,
      recordedByName: session.displayName,
      recordedAt: nowIso,
      approvalStatus: 'approved',
      approvedBy: session.displayName,
      approvedAt: nowIso,
      classNote: classNote.trim(),
    };
    onSaveAttendanceRecord(record);
    showToast('បានរក្សាទុកវត្តមានរួចរាល់!');
  };

  const loadRecordIntoEditor = (rec: AttendanceRecord) => {
    setAttDate(rec.date);
    setAttSession(rec.session);
    setPeriodSlot(rec.periodSlot || 'session');
    if (rec.subjectId) setSelectedSubjectId(rec.subjectId);
    setDraftContextKey(`${rec.classId}_${rec.date}_${rec.session}_${rec.periodSlot || 'session'}`);
    setDraftEntries({ ...rec.entries });
    setClassNote(rec.classNote || '');
    setSubTab('take');
  };

  const copyGuardianAlert = (studentName: string, status: AttendanceStatus) => {
    const label = ATTENDANCE_STATUS_MAP[status].label;
    const msg = `ជម្រាបសួរអាណាព្យាបាល! សូមជម្រាបជូនថា សិស្សឈ្មោះ ${studentName} (${activeClass.name} • ${db.settings.schoolName}) ថ្ងៃទី ${attDate} ពេល${attSession}${
      periodSlot !== 'session' ? ` (${periodSlot})` : ''
    } មានស្ថានភាព៖ ${label}។ សូមអរគុណ! — ${activeClass.homeroomTeacher}`;
    navigator.clipboard?.writeText(msg).catch(() => {});
    showToast(`បានចម្លងសារផ្ញើអាណាព្យាបាលរបស់ ${studentName}`);
  };

  const attSummaries = useMemo(
    () => calculateAttendanceSummaries(classStudents, classRecords, monthFilter),
    [classStudents, classRecords, monthFilter]
  );

  const dailyLogs = useMemo(
    () =>
      db.classDailyLogs
        .filter((l) => l.classId === activeClass.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [db.classDailyLogs, activeClass.id]
  );

  const handleAddDailyLog = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveClassDailyLog({
      id: `cdl_${Date.now()}`,
      classId: activeClass.id,
      date: journalForm.date,
      session: journalForm.session,
      cleanliness: journalForm.cleanliness,
      dutyGroup: journalForm.dutyGroup.trim() || 'ក្រុមវេន',
      teacherPresenceNote: journalForm.teacherPresenceNote.trim(),
      disciplineNote: journalForm.disciplineNote.trim(),
      recordedByRole: session.role,
      recordedByName: session.displayName,
      createdAt: new Date().toISOString(),
    });
    setJournalForm((prev) => ({ ...prev, disciplineNote: '' }));
    showToast('បានរក្សាទុកកំណត់ហេតុថ្នាក់រួចរាល់!');
  };

  const subjectMap = useMemo(
    () => new Map(activeClass.subjects.map((s) => [s.id, s.shortName])),
    [activeClass.subjects]
  );

  const markedCount = liveCounts.permission + liveCounts.absent;

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span className="min-w-0 leading-snug">{toastMsg}</span>
        </div>
      )}

      {/* Sub-navigation Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {canRecord && (
        <button
          onClick={() => setSubTab('take')}
          className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition ${
            subTab === 'take'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          <CalendarCheck className="h-4 w-4" />
          ចុះវត្តមាន ({classStudents.length})
        </button>
        )}

        <button
          onClick={() => setSubTab('report')}
          className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition ${
            subTab === 'report'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          <FileBarChart2 className="h-4 w-4" />
          របាយការណ៍ (ថ្ងៃ/សប្តាហ៍/ខែ)
        </button>

        <button
          onClick={() => setSubTab('history')}
          className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition ${
            subTab === 'history'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          <Clock className="h-4 w-4" />
          ប្រវត្តិវត្តមាន
        </button>

        <button
          onClick={() => setSubTab('journal')}
          className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition ${
            subTab === 'journal'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          កំណត់ហេតុថ្នាក់
        </button>
      </div>

      {/* ==================== TAB 1: FAST 45-60 STUDENT ONE-TAP ATTENDANCE ==================== */}
      {subTab === 'take' && canRecord && (
        <div className="space-y-3 pb-36 lg:pb-24">
          {/* Date / Session / Hourly Controls */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
            <div className={`grid gap-2 ${hourlyEnabled ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1 sm:grid-cols-2'}`}>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">កាលបរិច្ឆេទ</label>
                <AppDatePicker
                  value={attDate}
                  onChange={setAttDate}
                  title="កាលបរិច្ឆេទស្រង់វត្តមាន"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800"
                />
              </div>

              {!hourlyEnabled ? (
                isDoubleSessionDay ? (
                  <div className="flex flex-col justify-end gap-1">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-sky-700">
                      <span>វេនសិក្សា (ថ្ងៃរៀន ២ ពេល)</span>
                      <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[9.5px] font-extrabold text-sky-800">
                        ព្រឹក & រសៀល
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAttSession('ព្រឹក')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-extrabold transition ${
                          attSession === 'ព្រឹក'
                            ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-sky-50'
                        }`}
                      >
                        <Sun className="h-3.5 w-3.5 shrink-0" />
                        <span>ពេលព្រឹក</span>
                        {morningSavedForDate && (
                          <span
                            className={`rounded px-1 text-[9px] font-extrabold ${
                              attSession === 'ព្រឹក'
                                ? 'bg-white/25 text-white'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            ✓
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAttSession('រសៀល')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-extrabold transition ${
                          attSession === 'រសៀល'
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50'
                        }`}
                      >
                        <Sunset className="h-3.5 w-3.5 shrink-0" />
                        <span>ពេលរសៀល</span>
                        {afternoonSavedForDate && (
                          <span
                            className={`rounded px-1 text-[9px] font-extrabold ${
                              attSession === 'រសៀល'
                                ? 'bg-white/25 text-white'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            ✓
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col justify-end">
                    <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-800">
                      <CalendarCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>ស្រង់វត្តមានគិត ១ ថ្ងៃ (ពេញមួយថ្ងៃ)</span>
                    </div>
                  </div>
                )
              ) : (
                <>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">វេនសិក្សា</label>
                    <AppSelect
                      value={attSession}
                      onChange={(v) => setAttSession(v as 'ព្រឹក' | 'រសៀល' | 'ពេញមួយថ្ងៃ')}
                      title="វេនសិក្សា"
                      options={[
                        { value: 'ពេញមួយថ្ងៃ', label: 'ពេញមួយថ្ងៃ (១ ថ្ងៃ)' },
                        { value: 'ព្រឹក', label: 'ព្រឹក' },
                        { value: 'រសៀល', label: 'រសៀល' },
                      ]}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">ពេល / ម៉ោងទី</label>
                    <AppSelect
                      value={periodSlot}
                      onChange={(val) => {
                        setPeriodSlot(val);
                        const matched = scheduledSlotsForDate.find((item) => item.row.slotId === val);
                        if (matched) {
                          setAttSession(matched.row.session);
                          setSelectedSubjectId(matched.slot.subjectId);
                        }
                      }}
                      title="ពេល / ម៉ោងទី"
                      options={PERIOD_SLOTS.map((p) => ({
                        value: p.id,
                        label: p.short,
                      }))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>

                  {periodSlot !== 'session' && (
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">មុខវិជ្ជា</label>
                      <AppSelect
                        value={selectedSubjectId}
                        onChange={setSelectedSubjectId}
                        title="មុខវិជ្ជា"
                        searchable={activeClass.subjects.length > 6}
                        options={activeClass.subjects.map((sub) => ({
                          value: sub.id,
                          label: sub.name,
                        }))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Scheduled Timetable Quick-Pick Strip (only when Admin enables hourly attendance) */}
            {hourlyEnabled && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-950">
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  ម៉ោងតាមកាលវិភាគ (
                  {attDayOfWeek
                    ? DAYS_OF_WEEK_KH.find((d) => d.id === attDayOfWeek)?.label
                    : 'ថ្ងៃអាទិត្យ'}
                  )
                </span>
                {onOpenTimetable && (
                  <button
                    type="button"
                    onClick={onOpenTimetable}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    បើកតារាងកាលវិភាគ →
                  </button>
                )}
              </div>

              {!attDayOfWeek ? (
                <p className="text-[11px] text-slate-500">
                  ថ្ងៃអាទិត្យ (មិនមានម៉ោងសិក្សាក្នុងកាលវិភាគ ចន្ទ–សៅរ៍)
                </p>
              ) : scheduledSlotsForDate.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                  <span>មិនទាន់មានម៉ោងក្នុងកាលវិភាគសម្រាប់ថ្ងៃនេះទេ។</span>
                  {onOpenTimetable && (
                    <button
                      type="button"
                      onClick={onOpenTimetable}
                      className="font-extrabold text-indigo-600 hover:underline"
                    >
                      + កំណត់កាលវិភាគ
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {scheduledSlotsForDate.map(({ slot, row }) => {
                    const isSelected = periodSlot === row.slotId && attSession === row.session;
                    const existingForSlot = db.attendanceRecords.find(
                      (r) =>
                        r.classId === activeClass.id &&
                        r.date === attDate &&
                        r.session === row.session &&
                        (r.periodSlot || 'session') === row.slotId
                    );
                    const subName =
                      subjectMap.get(slot.subjectId) ||
                      activeClass.subjects.find((s) => s.id === slot.subjectId)?.name ||
                      slot.subjectId;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => {
                          setAttSession(row.session);
                          setPeriodSlot(row.slotId);
                          setSelectedSubjectId(slot.subjectId);
                        }}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition max-w-full ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
                        }`}
                      >
                        <span className="font-mono font-extrabold shrink-0">{row.timeLabel}</span>
                        <span className="truncate max-w-[110px]">{subName}</span>
                        {slot.teacherName && (
                          <span
                            className={`hidden sm:inline truncate max-w-[85px] text-[10px] ${
                              isSelected ? 'text-indigo-100' : 'text-slate-500'
                            }`}
                          >
                            ({slot.teacherName})
                          </span>
                        )}
                        {existingForSlot && (
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold shrink-0 ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {activeScheduledSlot && activeScheduledSlot.teacherName && (
                <p className="text-[11px] text-indigo-700 font-semibold">
                  👨‍🏫 គ្រូបង្រៀនតាមកាលវិភាគ៖ <strong>{activeScheduledSlot.teacherName}</strong>
                </p>
              )}
            </div>
            )}

            {/* Fast Search + Quick Filter Chips + List/Seating Switch */}
            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
              {takeViewMode === 'list' && (
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="ស្វែងរកលេខរៀង (ឧ. 25) ឬឈ្មោះសិស្ស..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs font-semibold focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar sm:ml-auto">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setTakeViewMode('list')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap transition ${
                      takeViewMode === 'list'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" /> បញ្ជី
                  </button>
                  <button
                    type="button"
                    onClick={() => setTakeViewMode('seating')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap transition ${
                      takeViewMode === 'seating'
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Grid className="h-3.5 w-3.5" /> ប្លង់តុ
                  </button>
                </div>

                {takeViewMode === 'list' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setStatusViewFilter('all')}
                      className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap ${
                        statusViewFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      ទាំងអស់ ({classStudents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusViewFilter('marked')}
                      className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap ${
                        statusViewFilter === 'marked' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      អវត្តមាន ({markedCount})
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={isTakeReadOnly}
                  onClick={markAllPresent}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> មកទាំងអស់
                </button>
              </div>
            </div>

            {isLeaderDateLocked && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Lock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>
                    ប្រធានថ្នាក់អាចបញ្ចូល/កែវត្តមានបានតែថ្ងៃនេះ (<strong>{todayIso}</strong>) ប៉ុណ្ណោះ។ ថ្ងៃផ្សេងត្រូវកែដោយគ្រូ ឬ Admin។
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAttDate(todayIso)}
                  className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-extrabold text-white shrink-0"
                >
                  ត្រឡប់ទៅថ្ងៃនេះ
                </button>
              </div>
            )}
          </div>

          {/* Seating Chart Mode OR Compact High-Density One-Tap List Rows */}
          {classStudents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              មិនទាន់មានសិស្សនៅក្នុង {activeClass.name} ទេ។ សូមបញ្ចូលបញ្ជីសិស្សក្នុង «សិស្ស» ជាមុនសិន។
            </div>
          ) : takeViewMode === 'seating' ? (
            <AttendanceSeatingGrid
              activeClass={activeClass}
              classStudents={classStudents}
              getEntry={(stuId) => {
                const raw = resolvedEntries[stuId] || { status: 'present', note: '' };
                return {
                  status: raw.status === 'late' ? 'present' : raw.status,
                  note: raw.note,
                };
              }}
              disabled={isTakeReadOnly}
              showContactActions={isManager}
              contextLabel={`${attDate} • ${attSession}`}
              onSetStudentStatus={setStudentStatus}
              onSetStudentNote={setStudentNote}
              onCopyGuardianAlert={copyGuardianAlert}
              onOpenSeatingChart={onOpenSeatingChart}
              onSwitchToList={() => setTakeViewMode('list')}
            />
          ) : (
          <div className="space-y-1.5">
            {visibleStudents.map(({ stu, rollNo }) => {
              const entry = resolvedEntries[stu.id] || { status: 'present', note: '' };
              const showNoteBox = expandedNoteStudentId === stu.id || Boolean(entry.note);
              return (
                <div
                  key={stu.id}
                  className={`rounded-2xl border bg-white px-3 py-2 shadow-2xs transition ${
                    entry.status === 'absent'
                      ? 'border-rose-300 bg-rose-50/40'
                      : entry.status === 'permission'
                      ? 'border-amber-300 bg-amber-50/40'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-extrabold text-slate-600 shrink-0">
                        {rollNo}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {stu.fullNameKh}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {stu.gender} • {stu.studentCode}
                        </p>
                      </div>
                    </div>

                    {/* 3 Large Thumb Toggle Buttons (Present / Permission / Absent) */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(['present', 'permission', 'absent'] as AttendanceStatus[]).map(
                        (st) => {
                          const active = entry.status === st;
                          const cfg = ATTENDANCE_STATUS_MAP[st];
                          return (
                            <button
                              key={st}
                              type="button"
                              disabled={isTakeReadOnly}
                              onClick={() => setStudentStatus(stu.id, st)}
                              title={cfg.label}
                              className={`flex h-9 w-10 items-center justify-center rounded-xl text-xs font-extrabold transition active:scale-90 disabled:opacity-60 disabled:cursor-not-allowed ${
                                active
                                  ? `${cfg.color} shadow-sm`
                                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              {cfg.code}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  {showNoteBox && entry.status !== 'present' && (
                    <div className="mt-2 flex items-center gap-1.5 pl-8">
                      <input
                        type="text"
                        disabled={isTakeReadOnly}
                        value={entry.note || ''}
                        onChange={(e) => setStudentNote(stu.id, e.target.value)}
                        placeholder="មូលហេតុសុំច្បាប់ ឬសម្គាល់..."
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                      />
                      {isManager && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyGuardianAlert(stu.fullNameKh, entry.status)}
                            className="rounded-xl bg-sky-50 border border-sky-200 p-1.5 text-sky-700"
                            title="ចម្លងសារ Telegram"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          {getStudentPrimaryContactPhone(stu) && (
                            <a
                              href={`tel:${getStudentPrimaryContactPhone(stu).replace(/\s+/g, '')}`}
                              className="rounded-xl bg-emerald-50 border border-emerald-200 p-1.5 text-emerald-700"
                              title={getStudentPrimaryContactPhone(stu)}
                            >
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          )}

          {/* Optional Note Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1">
              <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
              កំណត់សម្គាល់បន្ថែមក្នុងពេលស្រង់វត្តមាន
            </label>
            <input
              type="text"
              disabled={isTakeReadOnly}
              value={classNote}
              onChange={(e) => setClassNote(e.target.value)}
              placeholder="ឧ. អនាម័យថ្នាក់ស្អាត, សិស្សសុំចេញទៅបន្ទប់ពេទ្យ..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          {/* Floating Sticky Action Bar (Always above mobile bottom nav & never clips on 360px screens) */}
          <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 inset-x-2.5 sm:inset-x-3 lg:left-[304px] lg:right-6 z-30 mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white/95 px-2.5 py-2 shadow-xl backdrop-blur-md flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 text-[11px] font-extrabold min-w-0">
              <span className="rounded-lg bg-emerald-50 px-1.5 sm:px-2 py-1 text-emerald-700">
                ✓ {liveCounts.present}
              </span>
              <span className="rounded-lg bg-amber-50 px-1.5 sm:px-2 py-1 text-amber-700">
                P {liveCounts.permission}
              </span>
              <span className="rounded-lg bg-rose-50 px-1.5 sm:px-2 py-1 text-rose-700">
                A {liveCounts.absent}
              </span>
            </div>

            <button
              type="button"
              disabled={isTakeReadOnly}
              onClick={handleSaveAttendance}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 sm:px-4 py-2 text-xs font-extrabold text-white shadow-sm active:scale-95 transition whitespace-nowrap shrink-0 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
            >
              {isTakeReadOnly ? (
                <>
                  <Lock className="h-3.5 w-3.5 shrink-0" />{' '}
                  {isLeaderDateLocked ? 'មើលបានប៉ុណ្ណោះ' : 'បានចាក់សោ'}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 shrink-0" /> រក្សាទុកវត្តមាន
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB: DAILY / WEEKLY / MONTHLY ATTENDANCE REPORT ==================== */}
      {subTab === 'report' && (
        <AttendanceReportPanel
          db={db}
          activeClass={activeClass}
          records={classRecords}
          isReadOnlyViewer={!isManager}
          selectedMonth={reportMonth}
          onChangeMonth={onChangeReportMonth}
          onOpenSeatingChart={onOpenSeatingChart}
        />
      )}

      {/* ==================== TAB 2: HISTORY ==================== */}
      {subTab === 'history' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  សង្ខេបវត្តមានសិស្ស ({attSummaries.totalRecords} ដងស្រង់)
                </h3>
                <p className="text-[11px] text-slate-500">
                  អត្រាវត្តមានរួម៖ <strong className="text-emerald-700">{attSummaries.overallAttendanceRate}%</strong>
                </p>
              </div>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold"
              />
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-2 text-left">ល.រ • សិស្ស</th>
                    <th className="py-2 px-1.5 text-center">មក</th>
                    <th className="py-2 px-1.5 text-center">P</th>
                    <th className="py-2 px-1.5 text-center">A</th>
                    <th className="py-2 px-2 text-right">អត្រា</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attSummaries.rows.map((r, i) => (
                    <tr key={r.student.id} className={r.isAtRisk ? 'bg-rose-50/50' : ''}>
                      <td className="py-1.5 px-2 font-semibold text-slate-800">
                        {i + 1}. {r.student.fullNameKh}
                        {r.isAtRisk && (
                          <span className="ml-1 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-rose-700">
                            ព្រមាន
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-1.5 text-center text-emerald-700 font-bold">{r.present}</td>
                      <td className="py-1.5 px-1.5 text-center text-amber-700 font-bold">{r.permission}</td>
                      <td className="py-1.5 px-1.5 text-center text-rose-700 font-bold">{r.absent}</td>
                      <td className="py-1.5 px-2 text-right font-extrabold">{r.attendanceRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">ប្រវត្តិការស្រង់វត្តមានទាំងអស់</h3>
            {classRecords.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">មិនទាន់មានកំណត់ត្រាវត្តមាននៅឡើយទេ។</p>
            ) : (
            <div className="space-y-2">
              {classRecords.slice(0, 20).map((rec) => {
                const pCnt = Object.values(rec.entries).filter((e) => e.status === 'permission').length;
                const aCnt = Object.values(rec.entries).filter((e) => e.status === 'absent').length;
                const roleLabel = getRecorderRoleLabel(rec.recordedByRole);
                const timeStr = formatShortTime(rec.recordedAt);
                const roleBadgeClass =
                  rec.recordedByRole === 'admin'
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                    : rec.recordedByRole === 'class_leader'
                    ? 'border-sky-200 bg-sky-50 text-sky-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800';
                return (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800">
                          {rec.date} • {rec.session}
                          {rec.periodSlot && rec.periodSlot !== 'session' ? ` (${rec.periodSlot})` : ''}
                          {rec.subjectId ? ` • ${subjectMap.get(rec.subjectId) || rec.subjectId}` : ''}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${roleBadgeClass}`}>
                          {roleLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        ច្បាប់ {pCnt} • អត់ {aCnt}
                        {rec.recordedByName ? ` • កត់ដោយ៖ ${rec.recordedByName}` : ''}
                        {timeStr ? ` • ម៉ោង ${timeStr}` : ''}
                        {rec.teacherName ? ` • គ្រូ៖ ${rec.teacherName}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {canRecord && (
                      <button
                        onClick={() => loadRecordIntoEditor(rec)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-700"
                      >
                        បើក
                      </button>
                      )}
                      {isManager && (
                        <button
                          onClick={() => onDeleteAttendanceRecord(rec.id)}
                          className="rounded-lg p-1.5 text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: DAILY CLASS JOURNAL ==================== */}
      {subTab === 'journal' && (
        <div className="space-y-4">
          {canRecord && (
          <form
            onSubmit={handleAddDailyLog}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Plus className="h-4 w-4 text-indigo-600" />
              កំណត់ហេតុប្រចាំថ្ងៃថ្នាក់ ({activeClass.name})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">កាលបរិច្ឆេទ</label>
                <AppDatePicker
                  value={journalForm.date}
                  onChange={(v) => setJournalForm({ ...journalForm, date: v })}
                  title="កាលបរិច្ឆេទកំណត់ហេតុ"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">វេន</label>
                <AppSelect
                  value={journalForm.session}
                  onChange={(v) =>
                    setJournalForm({ ...journalForm, session: v as 'ព្រឹក' | 'រសៀល' })
                  }
                  title="វេន"
                  options={[
                    { value: 'ព្រឹក', label: 'ព្រឹក' },
                    { value: 'រសៀល', label: 'រសៀល' },
                  ]}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">អនាម័យថ្នាក់</label>
                <AppSelect
                  value={journalForm.cleanliness}
                  onChange={(v) =>
                    setJournalForm({
                      ...journalForm,
                      cleanliness: v as ClassDailyLog['cleanliness'],
                    })
                  }
                  title="អនាម័យថ្នាក់"
                  options={[
                    { value: 'ល្អ', label: 'ល្អ' },
                    { value: 'មធ្យម', label: 'មធ្យម' },
                    { value: 'ត្រូវកែលម្អ', label: 'ត្រូវកែលម្អ' },
                  ]}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">ក្រុមវេនសម្អាត</label>
                <input
                  type="text"
                  value={journalForm.dutyGroup}
                  onChange={(e) => setJournalForm({ ...journalForm, dutyGroup: e.target.value })}
                  placeholder="ឧ. ក្រុមទី ១"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <input
              type="text"
              value={journalForm.teacherPresenceNote}
              onChange={(e) => setJournalForm({ ...journalForm, teacherPresenceNote: e.target.value })}
              placeholder="វត្តមានគ្រូតាមម៉ោង (ឧ. គ្រូមកបង្រៀនគ្រប់ម៉ោង)..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <textarea
              rows={2}
              value={journalForm.disciplineNote}
              onChange={(e) => setJournalForm({ ...journalForm, disciplineNote: e.target.value })}
              placeholder="ស្ថានភាពវិន័យ និងសម្គាល់ផ្សេងៗ..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full sm:w-auto rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white"
            >
              រក្សាទុកកំណត់ហេតុថ្នាក់
            </button>
          </form>
          )}

          <div className="space-y-2">
            {dailyLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-1 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-slate-900">
                    {log.date} • {log.session} • អនាម័យ៖ {log.cleanliness} ({log.dutyGroup})
                  </span>
                  {isManager && (
                    <button onClick={() => onDeleteClassDailyLog(log.id)} className="text-rose-500 p-1">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {log.teacherPresenceNote && <p className="text-slate-700">{log.teacherPresenceNote}</p>}
                {log.disciplineNote && <p className="text-slate-600">{log.disciplineNote}</p>}
                <p className="text-[10px] text-slate-400">កត់ត្រាដោយ៖ {log.recordedByName}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
