import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CalendarOff,
  CheckSquare,
  Clock,
  Edit3,
  Eraser,
  GraduationCap,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Classroom,
  SubjectConfig,
  TeacherAccount,
  TeachingLog,
  TimetableSlot,
} from '../types';
import {
  DAYS_OF_WEEK_KH,
  TIMETABLE_PERIOD_ROWS,
  TimetablePeriodRowDef,
  TRACK_LABEL_MAP,
  resolveTimetableRowForSlot,
} from '../utils/constants';
import { AppDatePicker, AppSelect } from './ui/SystemControls';
import {
  getAttendanceDayOffInfo,
  getCambodiaTodayIso,
  parseLocalIsoDate,
} from '../utils/cambodiaHolidays';

export interface TimetableViewRequest {
  subTab?: 'logs' | 'timetable';
  teacherId?: string;
  key: number;
}

interface TeachingAndAttendanceViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  initialViewRequest?: TimetableViewRequest | null;
  onSelectClass?: (classId: string) => void;
  onOpenSubjectSettings?: (classId: string) => void;
  onSaveTeachingLog: (log: TeachingLog) => void;
  onDeleteTeachingLog: (logId: string) => void;
  onUpdateClassroom: (classroom: Classroom) => void;
  onTakeAttendanceForSlot?: (target: {
    classId: string;
    date: string;
    session: 'ព្រឹក' | 'រសៀល';
    periodSlot: string;
    subjectId: string;
  }) => void;
}

function resolveDefaultSubjectForTeacher(
  cls: Classroom,
  teacher?: TeacherAccount
): string {
  if (!cls.subjects || cls.subjects.length === 0) return '';
  const specialtyRaw = (teacher?.teachingSubjects || '').trim().toLowerCase();
  if (specialtyRaw) {
    const tokens = specialtyRaw
      .split(/[,/|•&]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      const matched = cls.subjects.find(
        (s) =>
          s.name.toLowerCase().includes(token) ||
          token.includes(s.name.toLowerCase()) ||
          (s.shortName &&
            (s.shortName.toLowerCase().includes(token) ||
              token.includes(s.shortName.toLowerCase()))) ||
          (s.isForeignLanguage &&
            (token.includes('អង់គ្លេស') || token.includes('បរទេស') || token.includes('eng')))
      );
      if (matched) return matched.id;
    }
  }
  const core = cls.subjects.find((s) => !s.isSubComponentOf && !s.isScheduleOnly);
  return core?.id || cls.subjects[0]?.id || '';
}

function getSubjectChipStyle(sub?: SubjectConfig): string {
  if (!sub) return 'bg-indigo-50 text-indigo-950 border-indigo-200';
  if (sub.isScheduleOnly || sub.maxScore <= 0) {
    return 'bg-teal-50 text-teal-900 border-teal-200';
  }
  const key = `${sub.id} ${sub.name}`.toLowerCase();
  if (key.includes('ខ្មែរ') || key.includes('khmer')) {
    return 'bg-amber-50 text-amber-950 border-amber-200';
  }
  if (key.includes('គណិត') || key.includes('math')) {
    return 'bg-indigo-50 text-indigo-950 border-indigo-200';
  }
  if (key.includes('អង់គ្លេស') || key.includes('បរទេស') || key.includes('eng')) {
    return 'bg-sky-50 text-sky-950 border-sky-200';
  }
  if (key.includes('រូប') || key.includes('គីមី') || key.includes('ជីវ') || key.includes('ផែនដី')) {
    return 'bg-emerald-50 text-emerald-950 border-emerald-200';
  }
  if (key.includes('ប្រវត្តិ') || key.includes('ភូមិ') || key.includes('សីលធម៌')) {
    return 'bg-purple-50 text-purple-950 border-purple-200';
  }
  return 'bg-slate-100 text-slate-900 border-slate-200';
}

function getDateIsoForWeekday(dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6): string {
  const today = parseLocalIsoDate(getCambodiaTodayIso()) || new Date();
  const jsDay = today.getDay(); // 0=Sun, 1=Mon..6=Sat
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const target = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + mondayOffset + (dayOfWeek - 1)
  );
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Lesson Log (កំណត់ត្រាមេរៀនផ្សេងៗ) & Weekly Timetable Grid:
 * - Class Leaders (ប្រធាន & អនុប្រធាន ៣ នាក់) have FULL permission to record & edit lesson logs and view/take attendance from the timetable.
 * - Teachers & Admin can edit the 8-period x 6-day image-format timetable grid (Classroom & Teacher views).
 */
export const TeachingAndAttendanceView: React.FC<TeachingAndAttendanceViewProps> = ({
  db,
  activeClass,
  session,
  initialViewRequest,
  onSelectClass,
  onOpenSubjectSettings,
  onSaveTeachingLog,
  onDeleteTeachingLog,
  onUpdateClassroom,
  onTakeAttendanceForSlot,
}) => {
  const isManager = session.role === 'admin' || session.role === 'teacher';
  const canEditLogs = isManager || session.role === 'class_leader';
  const canEditClassTimetable = isManager || session.role === 'class_leader';

  const [subTab, setSubTab] = useState<'logs' | 'timetable'>(
    initialViewRequest?.subTab || 'timetable'
  );
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [editingLog, setEditingLog] = useState<TeachingLog | null>(null);
  const [timetableMode, setTimetableMode] = useState<'classroom' | 'teacher'>(
    initialViewRequest?.teacherId ? 'teacher' : 'classroom'
  );
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    initialViewRequest?.teacherId ||
      (session.role === 'teacher' ? session.accountId || '' : db.teachers[0]?.id || '')
  );

  useEffect(() => {
    if (!isManager && timetableMode === 'teacher') {
      setTimetableMode('classroom');
    }
  }, [isManager, timetableMode]);

  useEffect(() => {
    if (!initialViewRequest) return;
    if (initialViewRequest.subTab) {
      setSubTab(initialViewRequest.subTab);
    }
    if (initialViewRequest.teacherId && isManager) {
      setTimetableMode('teacher');
      setSelectedTeacherId(initialViewRequest.teacherId);
    } else if (initialViewRequest.subTab === 'timetable') {
      setTimetableMode('classroom');
    }
  }, [initialViewRequest?.key, initialViewRequest?.subTab, initialViewRequest?.teacherId, isManager]);

  useEffect(() => {
    if (!selectedTeacherId && db.teachers.length > 0) {
      setSelectedTeacherId(db.teachers[0].id);
    }
  }, [db.teachers, selectedTeacherId]);

  const [quickPaintClassId, setQuickPaintClassId] = useState<string | null>(null);
  const [cellModal, setCellModal] = useState<{
    dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6;
    row: TimetablePeriodRowDef;
    classId: string;
    subjectId: string;
    teacherId: string;
    teacherName: string;
    applyDoubleBlock: boolean;
    existingSlotId?: string;
  } | null>(null);

  const subjectMap = useMemo(
    () => new Map(activeClass.subjects.map((s) => [s.id, s.name])),
    [activeClass.subjects]
  );

  const classStudentStats = useMemo(() => {
    const activeStus = db.students.filter(
      (s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា'
    );
    const male = activeStus.filter((s) => s.gender === 'ប្រុស').length;
    const female = activeStus.filter((s) => s.gender === 'ស្រី').length;
    return {
      total: activeStus.length,
      male,
      female,
    };
  }, [db.students, activeClass.id]);

  const selectedTeacher = useMemo(
    () => db.teachers.find((t) => t.id === selectedTeacherId) || db.teachers[0],
    [db.teachers, selectedTeacherId]
  );

  const teacherHomeroomClass = useMemo(() => {
    if (!selectedTeacher) return undefined;
    return (
      db.classes.find((c) => c.id === selectedTeacher.homeroomClassId) ||
      db.classes.find((c) => c.homeroomTeacherId === selectedTeacher.id)
    );
  }, [db.classes, selectedTeacher]);

  const filteredLogs = useMemo(() => {
    return db.teachingLogs
      .filter((l) => l.classId === activeClass.id)
      .filter((l) => subjectFilter === 'all' || l.subjectId === subjectFilter)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [db.teachingLogs, activeClass.id, subjectFilter]);

  const todayIso = getCambodiaTodayIso();
  const todayDayOffInfo = useMemo(() => getAttendanceDayOffInfo(todayIso), [todayIso]);

  const openNewLog = () => {
    setEditingLog({
      id: `log_${Date.now()}`,
      classId: activeClass.id,
      subjectId: activeClass.subjects[0]?.id || '',
      date: getCambodiaTodayIso(),
      timeSlot: '07:00 - 08:00',
      chapter: '',
      lessonTitle: '',
      activities: '',
      homeworkGiven: '',
      nextLessonPlan: '',
      issuesNotes: '',
      progressPct: 50,
      teacherName: '',
      recordedByRole: session.role,
      recordedByName: session.displayName,
    });
  };

  const handleSaveLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog || !editingLog.lessonTitle.trim()) return;
    onSaveTeachingLog({
      ...editingLog,
      lessonTitle: editingLog.lessonTitle.trim(),
      recordedByRole: editingLog.recordedByRole || session.role,
      recordedByName: editingLog.recordedByName || session.displayName,
    });
    setEditingLog(null);
  };

  const teacherWeeklyEntries = useMemo(() => {
    if (!selectedTeacher) return [] as Array<{ cls: Classroom; slot: TimetableSlot; row: TimetablePeriodRowDef }>;
    const list: Array<{ cls: Classroom; slot: TimetableSlot; row: TimetablePeriodRowDef }> = [];
    for (const cls of db.classes) {
      for (const slot of cls.timetable || []) {
        const matchById = slot.teacherId && slot.teacherId === selectedTeacher.id;
        const matchByName =
          selectedTeacher.fullName &&
          slot.teacherName?.trim().toLowerCase() === selectedTeacher.fullName.trim().toLowerCase();
        if (matchById || matchByName) {
          list.push({
            cls,
            slot,
            row: resolveTimetableRowForSlot(slot),
          });
        }
      }
    }
    return list;
  }, [db.classes, selectedTeacher]);

  const teacherDisplayClasses = useMemo(() => {
    if (!selectedTeacher) return [] as Classroom[];
    const idSet = new Set<string>([
      ...(selectedTeacher.homeroomClassId ? [selectedTeacher.homeroomClassId] : []),
      ...(selectedTeacher.teachingClassIds || []),
      ...(selectedTeacher.assignedClassIds || []),
      ...teacherWeeklyEntries.map((e) => e.cls.id),
    ]);
    const list = db.classes.filter((c) => idSet.has(c.id));
    const hrId = teacherHomeroomClass?.id || selectedTeacher.homeroomClassId;
    if (hrId) {
      list.sort((a, b) => (a.id === hrId ? -1 : b.id === hrId ? 1 : a.name.localeCompare(b.name)));
    }
    return list;
  }, [db.classes, selectedTeacher, teacherWeeklyEntries, teacherHomeroomClass?.id]);

  const getPairedNextRow = (row: TimetablePeriodRowDef): TimetablePeriodRowDef | undefined => {
    if (row.periodIndex === 1) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 2);
    if (row.periodIndex === 3) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 4);
    if (row.periodIndex === 5) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 6);
    if (row.periodIndex === 7) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 8);
    return undefined;
  };

  const handleQuickPaintTeacherCell = (
    dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6,
    row: TimetablePeriodRowDef,
    existingEntries: Array<{ cls: Classroom; slot: TimetableSlot; row: TimetablePeriodRowDef }>
  ) => {
    if (!isManager || !selectedTeacher || !quickPaintClassId) return;
    if (quickPaintClassId === '__clear__') {
      existingEntries.forEach((entry) => {
        onUpdateClassroom({
          ...entry.cls,
          timetable: (entry.cls.timetable || []).filter((s) => s.id !== entry.slot.id),
        });
      });
      return;
    }
    const targetCls = db.classes.find((c) => c.id === quickPaintClassId);
    if (!targetCls) return;

    const alreadySameClass = existingEntries.find((e) => e.cls.id === targetCls.id);
    if (alreadySameClass) {
      onUpdateClassroom({
        ...targetCls,
        timetable: (targetCls.timetable || []).filter((s) => s.id !== alreadySameClass.slot.id),
      });
      return;
    }

    existingEntries.forEach((entry) => {
      if (entry.cls.id !== targetCls.id) {
        onUpdateClassroom({
          ...entry.cls,
          timetable: (entry.cls.timetable || []).filter((s) => s.id !== entry.slot.id),
        });
      }
    });

    const filteredTarget = (targetCls.timetable || []).filter(
      (s) =>
        !(
          s.dayOfWeek === dayOfWeek &&
          resolveTimetableRowForSlot(s).periodIndex === row.periodIndex
        )
    );
    const defaultSubjectId = resolveDefaultSubjectForTeacher(targetCls, selectedTeacher);
    const newSlot: TimetableSlot = {
      id: `tt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      dayOfWeek,
      periodIndex: row.periodIndex,
      timeLabel: row.timeLabel,
      session: row.session,
      subjectId: defaultSubjectId,
      teacherId: selectedTeacher.id,
      teacherName: selectedTeacher.fullName,
    };
    onUpdateClassroom({
      ...targetCls,
      timetable: [...filteredTarget, newSlot],
    });
  };

  const openCellModal = (
    dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6,
    row: TimetablePeriodRowDef,
    existing?: { cls: Classroom; slot: TimetableSlot } | null
  ) => {
    const defaultTeacherClass =
      timetableMode === 'teacher'
        ? teacherHomeroomClass || teacherDisplayClasses[0] || activeClass
        : activeClass;
    const targetCls = existing?.cls || defaultTeacherClass;

    const matchedTeacher = existing?.slot.teacherId
      ? db.teachers.find((t) => t.id === existing.slot.teacherId)
      : timetableMode === 'teacher' && selectedTeacher
      ? selectedTeacher
      : existing?.slot.teacherName
      ? db.teachers.find((t) => t.fullName === existing.slot.teacherName)
      : undefined;

    const resolvedTeacherName =
      existing?.slot.teacherName ??
      matchedTeacher?.fullName ??
      (timetableMode === 'teacher' ? selectedTeacher?.fullName || '' : '');

    const canEditThisSlot =
      isManager || (canEditClassTimetable && timetableMode === 'classroom');
    if (!canEditThisSlot && !existing) return;

    const defaultSubId =
      existing?.slot.subjectId ||
      (timetableMode === 'teacher'
        ? resolveDefaultSubjectForTeacher(targetCls, matchedTeacher || selectedTeacher)
        : targetCls.subjects[0]?.id || '');

    setCellModal({
      dayOfWeek,
      row,
      classId: targetCls.id,
      subjectId: defaultSubId,
      teacherId: matchedTeacher?.id || (resolvedTeacherName ? '__custom__' : '__none__'),
      teacherName: resolvedTeacherName,
      applyDoubleBlock: !existing && Boolean(getPairedNextRow(row)),
      existingSlotId: existing?.slot.id,
    });
  };

  const handleSaveCellModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cellModal) return;
    const targetCls = db.classes.find((c) => c.id === cellModal.classId) || activeClass;
    const pickedTeacher =
      cellModal.teacherId &&
      cellModal.teacherId !== '__custom__' &&
      cellModal.teacherId !== '__none__'
        ? db.teachers.find((t) => t.id === cellModal.teacherId)
        : undefined;
    const finalTeacherName =
      cellModal.teacherId === '__none__'
        ? ''
        : (pickedTeacher?.fullName || cellModal.teacherName || '').trim();
    const finalTeacherId =
      cellModal.teacherId === '__none__' ? undefined : pickedTeacher?.id;

    const targetRows: TimetablePeriodRowDef[] = [cellModal.row];
    const nextRow = cellModal.applyDoubleBlock ? getPairedNextRow(cellModal.row) : undefined;
    if (nextRow) targetRows.push(nextRow);

    const targetPeriodIndices = new Set(targetRows.map((r) => r.periodIndex));
    const filteredExisting = (targetCls.timetable || []).filter(
      (s) =>
        !(
          s.dayOfWeek === cellModal.dayOfWeek &&
          targetPeriodIndices.has(resolveTimetableRowForSlot(s).periodIndex)
        )
    );

    const nowTs = Date.now();
    const newSlots: TimetableSlot[] = targetRows.map((r, idx) => ({
      id: `tt_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      dayOfWeek: cellModal.dayOfWeek,
      periodIndex: r.periodIndex,
      timeLabel: r.timeLabel,
      session: r.session,
      subjectId: cellModal.subjectId || targetCls.subjects[0]?.id || '',
      teacherName: finalTeacherName,
      ...(finalTeacherId ? { teacherId: finalTeacherId } : {}),
    }));

    onUpdateClassroom({
      ...targetCls,
      timetable: [...filteredExisting, ...newSlots],
    });
    setCellModal(null);
  };

  const handleDeleteCellSlot = () => {
    if (!cellModal) return;
    const targetCls = db.classes.find((c) => c.id === cellModal.classId) || activeClass;
    onUpdateClassroom({
      ...targetCls,
      timetable: (targetCls.timetable || []).filter(
        (s) =>
          s.id !== cellModal.existingSlotId &&
          !(
            s.dayOfWeek === cellModal.dayOfWeek &&
            resolveTimetableRowForSlot(s).periodIndex === cellModal.row.periodIndex
          )
      ),
    });
    setCellModal(null);
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs & Primary Add Button (Enabled for ALL 3 Roles: Admin, Teacher, and 3 Class Leaders!) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubTab('timetable')}
            className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
              subTab === 'timetable'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            <Calendar className="h-4 w-4" />
            កាលវិភាគសប្ដាហ៍
          </button>
          <button
            onClick={() => setSubTab('logs')}
            className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
              subTab === 'logs'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            កំណត់ត្រាមេរៀន
          </button>
        </div>

        {subTab === 'logs' && canEditLogs && (
          <button
            onClick={openNewLog}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-sm active:scale-95 transition"
          >
            <Plus className="h-4 w-4" /> កត់ត្រាមេរៀនថ្មី
          </button>
        )}

        {subTab === 'timetable' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" /> បោះពុម្ព
            </button>
            {canEditClassTimetable && timetableMode === 'classroom' && (
              <button
                type="button"
                onClick={() =>
                  openCellModal(1, TIMETABLE_PERIOD_ROWS[0], null)
                }
                className="no-print inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm"
              >
                <Plus className="h-4 w-4" /> បន្ថែមម៉ោង
              </button>
            )}
          </div>
        )}
      </div>

      {/* ==================== LESSON LOGS ==================== */}
      {subTab === 'logs' && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setSubjectFilter('all')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                subjectFilter === 'all'
                  ? 'bg-indigo-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              គ្រប់មុខវិជ្ជា ({filteredLogs.length})
            </button>
            {activeClass.subjects.map((sub) => (
              <button
                key={sub.id}
                onClick={() => setSubjectFilter(sub.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                  subjectFilter === sub.id
                    ? 'bg-indigo-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {sub.shortName}
              </button>
            ))}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <BookOpen className="h-8 w-8 mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-600">មិនទាន់មានកំណត់ត្រាមេរៀនទេ</p>
              <p className="text-xs text-slate-400 mt-1">
                ប្រធានថ្នាក់ អនុប្រធាន ឬគ្រូបង្រៀន អាចចុច «កត់ត្រាមេរៀនថ្មី» ខាងលើ
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-700">
                          {subjectMap.get(log.subjectId) || log.subjectId}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {log.date} • {log.timeSlot}
                        </span>
                        {log.teacherName && (
                          <span className="text-[11px] font-semibold text-teal-700">
                            • បង្រៀនដោយ៖ {log.teacherName}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900">{log.lessonTitle}</h4>
                      {log.chapter && (
                        <p className="text-xs font-semibold text-indigo-700">{log.chapter}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {canEditLogs && (
                        <button
                          onClick={() => setEditingLog(log)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                          title="កែសម្រួល"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      )}
                      {isManager && (
                        <button
                          onClick={() => onDeleteTeachingLog(log.id)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                          title="លុប"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-3">
                    {log.activities && (
                      <p>
                        <strong className="text-slate-800">ខ្លឹមសារសង្ខេប៖</strong> {log.activities}
                      </p>
                    )}
                    {log.homeworkGiven && (
                      <p>
                        <strong className="text-slate-800">កិច្ចការផ្ទះ៖</strong> {log.homeworkGiven}
                      </p>
                    )}
                    {log.nextLessonPlan && (
                      <p>
                        <strong className="text-slate-800">មេរៀនបន្ទាប់៖</strong> {log.nextLessonPlan}
                      </p>
                    )}
                    {log.issuesNotes && (
                      <p>
                        <strong className="text-slate-800">សម្គាល់៖</strong> {log.issuesNotes}
                      </p>
                    )}
                  </div>

                  <p className="text-[10px] text-slate-400">
                    កត់ត្រាដោយ៖ {log.recordedByName || log.teacherName || 'គណៈកម្មការថ្នាក់'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== WEEKLY TIMETABLE GRID (CLASSROOM & TEACHER FORMAT MATCHING SCHOOL SCHEDULE) ==================== */}
      {subTab === 'timetable' && (
        <div className="space-y-3">
          {todayDayOffInfo.isDayOff && (
            <div
              className={`no-print flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs min-w-0 ${
                todayDayOffInfo.isPublicHoliday
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-rose-200 bg-rose-50/80 text-rose-950'
              }`}
            >
              <CalendarOff className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      todayDayOffInfo.isPublicHoliday
                        ? 'bg-amber-200 text-amber-900'
                        : 'bg-rose-200 text-rose-900'
                    }`}
                  >
                    {todayDayOffInfo.badgeLabel}
                  </span>
                  <span className="font-mono text-[11px] font-bold opacity-75">{todayIso}</span>
                </div>
                <p className="font-bold mt-0.5 break-words">
                  ថ្ងៃនេះ៖ {todayDayOffInfo.primaryLabel} — មិនចាំបាច់ចុះវត្តមានទេ។
                </p>
              </div>
            </div>
          )}

          {/* Mode Switcher + Teacher Selector */}
          <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTimetableMode('classroom')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold ${
                  timetableMode === 'classroom'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" /> កាលវិភាគថ្នាក់រៀន ({activeClass.name})
              </button>
              {isManager && (
                <button
                  type="button"
                  onClick={() => setTimetableMode('teacher')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold ${
                    timetableMode === 'teacher'
                      ? 'bg-purple-700 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" /> កាលវិភាគគ្រូបង្រៀន
                </button>
              )}
            </div>

            {isManager && timetableMode === 'classroom' && db.classes.length > 0 && onSelectClass && (
              <div className="w-full sm:w-56 min-w-0">
                <AppSelect
                  value={activeClass.id}
                  onChange={(val) => onSelectClass(val)}
                  title="ជ្រើសថ្នាក់រៀន"
                  options={db.classes.map((c) => ({
                    value: c.id,
                    label: `ថ្នាក់ ${c.name}`,
                    subLabel: `${c.gradeLevel} • ${TRACK_LABEL_MAP[c.track]}`,
                  }))}
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-bold text-indigo-950"
                />
              </div>
            )}

            {timetableMode === 'teacher' && (
              <div className="w-full sm:w-64 min-w-0">
                <AppSelect
                  value={selectedTeacher?.id || ''}
                  onChange={(val) => setSelectedTeacherId(val)}
                  title="ជ្រើសគ្រូបង្រៀន"
                  searchable={db.teachers.length > 6}
                  options={
                    db.teachers.length > 0
                      ? db.teachers.map((t) => ({
                          value: t.id,
                          label: t.fullName,
                          subLabel: t.scheduleCode
                            ? `${t.scheduleCode} • ${t.teachingSubjects || ''}`
                            : t.teachingSubjects || undefined,
                        }))
                      : [{ value: '', label: 'មិនទាន់មានឈ្មោះគ្រូក្នុង Setting' }]
                  }
                  className="w-full rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2 text-xs font-bold text-purple-950"
                />
              </div>
            )}
          </div>

          {timetableMode === 'teacher' && !selectedTeacher ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
              <Users className="h-8 w-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                មិនទាន់មានបញ្ជីគ្រូបង្រៀនក្នុង Setting ទេ
              </p>
              <p className="text-xs text-slate-500">
                សូមបន្ថែមឈ្មោះគ្រូបង្រៀននៅក្នុង «Setting → គ្រូបង្រៀនក្នុងសាលា» (មិនចាំបាច់មានគណនី App ក៏បាន) ឬបញ្ចូលកាលវិភាគតាមថ្នាក់រៀនជាមុន។
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Quick Class Entry Toolbar for Teacher Timetable */}
              {timetableMode === 'teacher' && isManager && selectedTeacher && (
                <div className="no-print rounded-2xl border border-purple-200 bg-gradient-to-r from-purple-50 via-white to-indigo-50 p-3 shadow-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-purple-950 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                      ចុចរើសថ្នាក់រួចចុចលើតារាង ដើម្បីបញ្ចូលឈ្មោះថ្នាក់ចូលកាលវិភាគគ្រូភ្លាមៗ៖
                    </span>
                    {quickPaintClassId && (
                      <button
                        type="button"
                        onClick={() => setQuickPaintClassId(null)}
                        className="text-[11px] font-bold text-purple-700 hover:underline"
                      >
                        ត្រឡប់ទៅបើកផ្ទាំងកែលម្អិត
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setQuickPaintClassId(null)}
                      className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold border transition ${
                        quickPaintClassId === null
                          ? 'bg-slate-900 border-slate-900 text-white shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Edit3 className="h-3 w-3 inline mr-1" />
                      បើកផ្ទាំងកែ (Modal)
                    </button>
                    {(teacherDisplayClasses.length > 0 ? teacherDisplayClasses : db.classes).map((cls) => {
                      const isHr = teacherHomeroomClass?.id === cls.id;
                      const activePaint = quickPaintClassId === cls.id;
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() =>
                            setQuickPaintClassId(activePaint ? null : cls.id)
                          }
                          className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold border transition ${
                            activePaint
                              ? 'bg-purple-700 border-purple-700 text-white shadow-sm scale-[1.02]'
                              : isHr
                              ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100'
                              : 'bg-white border-purple-200 text-purple-900 hover:bg-purple-50'
                          }`}
                        >
                          {isHr ? `⭐ ${cls.name}` : cls.name}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        setQuickPaintClassId(quickPaintClassId === '__clear__' ? null : '__clear__')
                      }
                      className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold border transition ${
                        quickPaintClassId === '__clear__'
                          ? 'bg-rose-600 border-rose-600 text-white shadow-2xs'
                          : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <Eraser className="h-3 w-3 inline mr-1" />
                      លុបម៉ោង
                    </button>
                  </div>
                </div>
              )}

              <div className="print-area rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                {/* Screen Decorative Top Bar */}
                <div
                  className={`no-print h-1.5 w-full ${
                    timetableMode === 'classroom'
                      ? 'bg-gradient-to-r from-indigo-600 via-sky-500 to-teal-500'
                      : 'bg-gradient-to-r from-purple-700 via-indigo-600 to-amber-500'
                  }`}
                />

                <div className="p-3.5 sm:p-6 space-y-4">
                  {/* Official Schedule Header */}
                  <div className="text-center space-y-1">
                    {db.settings.departmentName && (
                      <p className="text-[11px] font-semibold text-slate-500">
                        {db.settings.departmentName}
                      </p>
                    )}
                    <div className="inline-flex items-center justify-center gap-2">
                      <GraduationCap className="no-print h-5 w-5 text-indigo-700 shrink-0" />
                      <h2 className="text-sm sm:text-lg font-extrabold tracking-tight text-slate-900">
                        {db.settings.schoolName || 'សាលារៀន'}{' '}
                        {activeClass.academicYear || db.settings.academicYear || '២០២៦-២០២៧'}
                      </h2>
                    </div>
                    <p className="text-xs sm:text-sm font-extrabold text-indigo-900">
                      {timetableMode === 'classroom'
                        ? `កាលវិភាគប្រចាំថ្នាក់រៀន (កាលវិភាគសិស្ស) — ថ្នាក់ ${activeClass.name}`
                        : `កាលវិភាគបង្រៀនប្រចាំគ្រូ — ${selectedTeacher?.fullName || ''}`}
                    </p>
                  </div>

                  {/* Rich Metadata Summary Strip */}
                  {timetableMode === 'classroom' ? (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                      <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">ថ្នាក់រៀន</p>
                        <p className="font-extrabold text-slate-900 mt-0.5 truncate">
                          ថ្នាក់ {activeClass.name}
                          <span className="ml-1 text-[10px] font-semibold text-slate-500">
                            ({TRACK_LABEL_MAP[activeClass.track]})
                          </span>
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">ចំនួនសិស្ស</p>
                        <p className="font-extrabold text-indigo-950 mt-0.5">
                          សរុប {classStudentStats.total} នាក់{' '}
                          <span className="text-[11px] font-bold text-slate-600">
                            (ប្រុស {classStudentStats.male} • ស្រី {classStudentStats.female})
                          </span>
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">គ្រូបន្ទុកថ្នាក់</p>
                        <p className="font-extrabold text-slate-900 mt-0.5 truncate">
                          {activeClass.homeroomTeacher || 'មិនទាន់កំណត់'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">ចំនួនម៉ោងរៀន / សប្ដាហ៍</p>
                        <p className="font-extrabold text-emerald-700 print:text-black mt-0.5">
                          {(activeClass.timetable || []).length} ម៉ោង / សប្ដាហ៍
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl border border-purple-200/80 bg-purple-50/40 print:bg-white print:border-slate-400 p-3 text-xs">
                      <div className="rounded-xl bg-white border border-purple-100 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">គ្រូបង្រៀន</p>
                        <p className="font-extrabold text-slate-900 mt-0.5 truncate">
                          {selectedTeacher?.fullName}
                          {(selectedTeacher?.scheduleCode || selectedTeacher?.accessCode) ? (
                            <span className="ml-1.5 rounded bg-purple-100 px-1.5 py-0.5 font-mono text-[10px] text-purple-900 print:bg-transparent print:text-black">
                              {selectedTeacher?.scheduleCode || selectedTeacher?.accessCode}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-amber-200/80 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">ថ្នាក់ទទួលបន្ទុក</p>
                        <p className="font-extrabold text-amber-800 print:text-black mt-0.5 truncate">
                          {teacherHomeroomClass ? `ថ្នាក់ ${teacherHomeroomClass.name}` : 'មិនទាន់កំណត់'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-indigo-100 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">ថ្នាក់ដែលត្រូវបង្ហាញ / បង្រៀន</p>
                        <p className="font-extrabold text-indigo-950 print:text-black mt-0.5 truncate">
                          {teacherDisplayClasses.length > 0
                            ? teacherDisplayClasses.map((c) => c.name).join(', ')
                            : 'មិនទាន់កំណត់'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-emerald-200/80 px-3 py-2 print:border-slate-400">
                        <p className="text-[10px] font-bold text-slate-500">ចំនួនម៉ោងបង្រៀនក្នុង១សប្ដាហ៍</p>
                        <p className="font-extrabold text-emerald-700 print:text-black mt-0.5">
                          {teacherWeeklyEntries.length} ម៉ោង / សប្ដាហ៍
                          {(selectedTeacher?.extraHours || 0) > 0 && (
                            <span className="ml-1.5 text-[11px] font-bold text-slate-600">
                              (ថែម {selectedTeacher?.extraHours})
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* 8-Period x 6-Day Grid with Beautiful CSS & Print Layout */}
                  <div className="w-full max-w-full overflow-x-auto rounded-2xl border-2 border-slate-800 shadow-2xs">
                    <table className="ks-tt-table w-full min-w-[580px] border-collapse text-center text-xs sm:text-[13px]">
                      <thead>
                        <tr className="bg-gradient-to-r from-slate-100 via-indigo-50/70 to-slate-100 print:bg-white border-b-2 border-slate-800">
                          <th className="w-[86px] border-r border-slate-700 py-2.5 px-2 font-extrabold text-slate-900">
                            ម៉ោង
                          </th>
                          {DAYS_OF_WEEK_KH.map((d) => {
                            const wIso = getDateIsoForWeekday(d.id);
                            const wInfo = getAttendanceDayOffInfo(wIso);
                            return (
                              <th
                                key={d.id}
                                title={wInfo.isPublicHoliday ? `${wIso}: ${wInfo.primaryLabel}` : undefined}
                                className={`border-r last:border-r-0 border-slate-700 py-2.5 px-1.5 font-extrabold ${
                                  wInfo.isPublicHoliday
                                    ? 'bg-amber-50/80 text-amber-950 print:bg-white print:text-slate-900'
                                    : 'text-slate-900'
                                }`}
                              >
                                <div className="flex flex-col items-center justify-center gap-0.5 leading-tight">
                                  <span>{d.short}</span>
                                  {wInfo.isPublicHoliday && (
                                    <span className="no-print rounded bg-amber-200/90 px-1 py-0.2 text-[9px] font-extrabold text-amber-950">
                                      បុណ្យ
                                    </span>
                                  )}
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { rows: TIMETABLE_PERIOD_ROWS.slice(0, 4), key: 'morning' },
                          { rows: [] as TimetablePeriodRowDef[], key: 'separator' },
                          { rows: TIMETABLE_PERIOD_ROWS.slice(4), key: 'afternoon' },
                        ].map((block) => {
                          if (block.key === 'separator') {
                            return (
                              <tr key="sep-row" className="ks-tt-lunch border-y-2 border-slate-700">
                                <td
                                  colSpan={7}
                                  className="py-1 px-2 text-[10px] font-extrabold tracking-wide text-slate-500 print:text-transparent print:py-1.5"
                                >
                                  សម្រាកថ្ងៃត្រង់ • ម៉ោងរសៀល ១:០០ – ៥:០០
                                </td>
                              </tr>
                            );
                          }

                          return block.rows.map((row) => (
                            <tr
                              key={row.slotId}
                              className="border-b last:border-b-0 border-slate-700"
                            >
                              <td className="border-r border-slate-700 bg-slate-50/80 print:bg-white py-2.5 px-2 font-extrabold text-slate-900 whitespace-nowrap">
                                {row.timeLabel}
                              </td>

                              {DAYS_OF_WEEK_KH.map((d) => {
                                if (timetableMode === 'classroom') {
                                  const matchedSlot = (activeClass.timetable || []).find(
                                    (s) =>
                                      s.dayOfWeek === d.id &&
                                      resolveTimetableRowForSlot(s).periodIndex === row.periodIndex
                                  );
                                  const subObj = matchedSlot
                                    ? activeClass.subjects.find((sub) => sub.id === matchedSlot.subjectId)
                                    : undefined;
                                  const subLabel =
                                    subObj?.shortName || subObj?.name || matchedSlot?.subjectId || '';
                                  const chipCls = getSubjectChipStyle(subObj);

                                  return (
                                    <td
                                      key={`${d.id}-${row.slotId}`}
                                      onClick={() =>
                                        openCellModal(
                                          d.id,
                                          row,
                                          matchedSlot ? { cls: activeClass, slot: matchedSlot } : null
                                        )
                                      }
                                      className={`border-r last:border-r-0 border-slate-700 p-1.5 align-middle transition ${
                                        matchedSlot
                                          ? 'bg-white hover:bg-indigo-50/70 cursor-pointer'
                                          : canEditClassTimetable
                                          ? 'ks-tt-hatch hover:bg-slate-200/80 cursor-pointer'
                                          : 'ks-tt-hatch'
                                      }`}
                                    >
                                      {matchedSlot ? (
                                        <div className="flex flex-col items-center justify-center min-h-[42px] gap-0.5 leading-tight">
                                          <span
                                            className={`ks-tt-pill inline-block rounded-lg border px-2 py-0.5 font-extrabold text-xs ${chipCls}`}
                                          >
                                            {subLabel}
                                          </span>
                                          {matchedSlot.teacherName && (
                                            <span className="text-[9.5px] sm:text-[10px] font-semibold text-slate-600 print:text-slate-700 truncate max-w-[96px]">
                                              {matchedSlot.teacherName}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="min-h-[42px] flex items-center justify-center text-xs font-bold text-slate-400 opacity-0 hover:opacity-100 no-print">
                                          {canEditClassTimetable ? '+' : ''}
                                        </div>
                                      )}
                                    </td>
                                  );
                                }

                                // Teacher mode: show taught class names cleanly inside the grid (and allow 1-tap Quick-Fill or Modal)
                                const cellEntries = teacherWeeklyEntries.filter(
                                  (entry) =>
                                    entry.slot.dayOfWeek === d.id &&
                                    entry.row.periodIndex === row.periodIndex
                                );
                                const primaryEntry = cellEntries[0];
                                const primarySub = primaryEntry
                                  ? primaryEntry.cls.subjects.find(
                                      (sub) => sub.id === primaryEntry.slot.subjectId
                                    )
                                  : undefined;

                                return (
                                  <td
                                    key={`${d.id}-${row.slotId}`}
                                    onClick={() => {
                                      if (quickPaintClassId && isManager) {
                                        handleQuickPaintTeacherCell(d.id, row, cellEntries);
                                      } else {
                                        openCellModal(
                                          d.id,
                                          row,
                                          primaryEntry
                                            ? { cls: primaryEntry.cls, slot: primaryEntry.slot }
                                            : null
                                        );
                                      }
                                    }}
                                    className={`border-r last:border-r-0 border-slate-700 p-1.5 align-middle transition ${
                                      cellEntries.length > 0
                                        ? 'bg-white hover:bg-purple-50/70 cursor-pointer'
                                        : isManager
                                        ? 'ks-tt-hatch hover:bg-purple-100/70 cursor-pointer'
                                        : 'ks-tt-hatch'
                                    }`}
                                  >
                                    {cellEntries.length > 0 ? (
                                      <div className="flex flex-col items-center justify-center min-h-[42px] gap-0.5 leading-tight">
                                        <span className="ks-tt-pill inline-block rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-0.5 font-extrabold text-purple-950 text-xs sm:text-[13px]">
                                          {cellEntries.map((e) => e.cls.name).join(' / ')}
                                        </span>
                                        {cellEntries.length === 1 && (primarySub?.shortName || primarySub?.name) && (
                                          <span className="no-print text-[9.5px] font-semibold text-slate-500 truncate max-w-[96px]">
                                            {primarySub?.shortName || primarySub?.name}
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <div className="min-h-[42px] flex items-center justify-center text-xs font-bold text-purple-500 opacity-0 hover:opacity-100 no-print">
                                        {isManager
                                          ? quickPaintClassId && quickPaintClassId !== '__clear__'
                                            ? db.classes.find((c) => c.id === quickPaintClassId)?.name || '+'
                                            : '+'
                                          : ''}
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>

                  {timetableMode === 'classroom' && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-slate-700">
                          កំណត់សម្គាល់អក្សរកាត់មុខវិជ្ជា ({activeClass.name})៖
                        </span>
                        {isManager && onOpenSubjectSettings && (
                          <button
                            type="button"
                            onClick={() => onOpenSubjectSettings(activeClass.id)}
                            className="no-print text-[11px] font-extrabold text-emerald-700 hover:underline"
                          >
                            កំណត់អក្សរកាត់ & មុខវិជ្ជាមិនប្រឡង →
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeClass.subjects.map((sub) => (
                          <span
                            key={sub.id}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] ${getSubjectChipStyle(
                              sub
                            )}`}
                          >
                            <strong>{sub.shortName || sub.name}</strong>
                            {sub.shortName && sub.shortName !== sub.name ? `= ${sub.name}` : ''}
                            {sub.isScheduleOnly && (
                              <span className="text-[9px] font-extrabold opacity-75">(មិនប្រឡង)</span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="no-print text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {isManager
                        ? timetableMode === 'teacher'
                          ? '💡 ចុចជ្រើសថ្នាក់ខាងលើរួចចុចលើប្រអប់ម៉ោងដើម្បីដាក់ឈ្មោះថ្នាក់រហ័ស ឬបើកផ្ទាំងកែលម្អិត & ស្រង់វត្តមាន។'
                          : '💡 ចុចលើប្រអប់ម៉ោងណាមួយ ដើម្បីកំណត់មុខវិជ្ជា គ្រូបង្រៀន ឬចុច «ស្រង់វត្តមានម៉ោងនេះ» ភ្លាមៗ។'
                        : '💡 ចុចលើម៉ោងសិក្សាណាមួយ ដើម្បីចូលស្រង់វត្តមានតាមម៉ោងនោះភ្លាមៗ។'}
                    </span>
                    <span className="text-slate-400">
                      ប្រអប់ឆ្នូតប្រផេះ = ម៉ោងទំនេរ • ប្រអប់ពណ៌ស = ម៉ោងមានសកម្មភាព
                    </span>
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL: ADD/EDIT LESSON LOG ==================== */}
      {editingLog && (
        <div className="ks-modal-backdrop no-print">
          <form
            onSubmit={handleSaveLogSubmit}
            className="ks-modal-sheet max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900">កត់កំណត់ត្រាមេរៀនផ្សេងៗ</h3>
              <button type="button" onClick={() => setEditingLog(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">មុខវិជ្ជា</label>
                <AppSelect
                  value={editingLog.subjectId}
                  onChange={(v) => setEditingLog({ ...editingLog, subjectId: v })}
                  title="មុខវិជ្ជា"
                  searchable={activeClass.subjects.length > 6}
                  options={activeClass.subjects.map((s) => ({
                    value: s.id,
                    label: s.name,
                  }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">កាលបរិច្ឆេទ</label>
                <AppDatePicker
                  value={editingLog.date}
                  onChange={(v) => setEditingLog({ ...editingLog, date: v })}
                  title="កាលបរិច្ឆេទបង្រៀន"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោងសិក្សា</label>
                <input
                  type="text"
                  value={editingLog.timeSlot}
                  onChange={(e) => setEditingLog({ ...editingLog, timeSlot: e.target.value })}
                  placeholder="07:00 - 08:00"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ឈ្មោះគ្រូបង្រៀនមុខវិជ្ជា</label>
                <input
                  type="text"
                  value={editingLog.teacherName || ''}
                  onChange={(e) => setEditingLog({ ...editingLog, teacherName: e.target.value })}
                  placeholder="ឧ. លោកគ្រូ ហេង វុទ្ធី"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ជំពូក / ផ្នែក</label>
              <input
                type="text"
                value={editingLog.chapter}
                onChange={(e) => setEditingLog({ ...editingLog, chapter: e.target.value })}
                placeholder="ឧ. ជំពូកទី ៣៖ អាំងតេក្រាល"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ចំណងជើងមេរៀន *</label>
              <input
                type="text"
                required
                value={editingLog.lessonTitle}
                onChange={(e) => setEditingLog({ ...editingLog, lessonTitle: e.target.value })}
                placeholder="បញ្ចូលចំណងជើងមេរៀនថ្ងៃនេះ..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ខ្លឹមសារសង្ខេប / សកម្មភាព</label>
              <textarea
                rows={2}
                value={editingLog.activities}
                onChange={(e) => setEditingLog({ ...editingLog, activities: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">កិច្ចការផ្ទះ / លំហាត់</label>
                <input
                  type="text"
                  value={editingLog.homeworkGiven}
                  onChange={(e) => setEditingLog({ ...editingLog, homeworkGiven: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">សម្គាល់ផ្សេងៗ</label>
                <input
                  type="text"
                  value={editingLog.issuesNotes}
                  onChange={(e) => setEditingLog({ ...editingLog, issuesNotes: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white"
            >
              <Save className="h-4 w-4" /> រក្សាទុកកំណត់ត្រាមេរៀន
            </button>
          </form>
        </div>
      )}

      {/* ==================== MODAL: TIMETABLE CELL EDITOR & ATTENDANCE JUMP ==================== */}
      {cellModal && (() => {
        const targetCls = db.classes.find((c) => c.id === cellModal.classId) || activeClass;
        const dayLabel = DAYS_OF_WEEK_KH.find((d) => d.id === cellModal.dayOfWeek)?.label || '';
        const pairedNext = getPairedNextRow(cellModal.row);
        const subName =
          targetCls.subjects.find((s) => s.id === cellModal.subjectId)?.name ||
          cellModal.subjectId;

        return (
          <div
            className="ks-modal-backdrop no-print"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCellModal(null);
            }}
          >
            <form
              onSubmit={handleSaveCellModal}
              className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl space-y-3.5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 truncate">
                    {isManager || (canEditClassTimetable && timetableMode === 'classroom')
                      ? 'កែសម្រួលម៉ោងកាលវិភាគ'
                      : 'ព័ត៌មានម៉ោងសិក្សា'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {dayLabel} • <strong>{cellModal.row.timeLabel}</strong> ({cellModal.row.session})
                  </p>
                </div>
                <button type="button" onClick={() => setCellModal(null)}>
                  <X className="h-5 w-5 text-slate-400" />
                </button>
              </div>

              {isManager || (canEditClassTimetable && timetableMode === 'classroom') ? (
                <>
                  {timetableMode === 'teacher' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ថ្ងៃ</label>
                        <AppSelect
                          value={String(cellModal.dayOfWeek)}
                          onChange={(v) =>
                            setCellModal({
                              ...cellModal,
                              dayOfWeek: Number(v) as 1 | 2 | 3 | 4 | 5 | 6,
                            })
                          }
                          title="ថ្ងៃក្នុងសប្ដាហ៍"
                          options={DAYS_OF_WEEK_KH.map((d) => ({
                            value: String(d.id),
                            label: d.label,
                          }))}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោង</label>
                        <AppSelect
                          value={cellModal.row.slotId}
                          onChange={(v) => {
                            const nextR = TIMETABLE_PERIOD_ROWS.find((r) => r.slotId === v);
                            if (nextR) setCellModal({ ...cellModal, row: nextR });
                          }}
                          title="ម៉ោងសិក្សា"
                          options={TIMETABLE_PERIOD_ROWS.map((r) => ({
                            value: r.slotId,
                            label: `${r.timeLabel} (${r.session})`,
                          }))}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                        />
                      </div>
                    </div>
                  )}

                  {timetableMode === 'classroom' ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ថ្ងៃ</label>
                        <AppSelect
                          value={String(cellModal.dayOfWeek)}
                          onChange={(v) =>
                            setCellModal({
                              ...cellModal,
                              dayOfWeek: Number(v) as 1 | 2 | 3 | 4 | 5 | 6,
                            })
                          }
                          title="ថ្ងៃក្នុងសប្ដាហ៍"
                          options={DAYS_OF_WEEK_KH.map((d) => ({
                            value: String(d.id),
                            label: d.label,
                          }))}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោង</label>
                        <AppSelect
                          value={cellModal.row.slotId}
                          onChange={(v) => {
                            const nextR = TIMETABLE_PERIOD_ROWS.find((r) => r.slotId === v);
                            if (nextR) setCellModal({ ...cellModal, row: nextR });
                          }}
                          title="ម៉ោងសិក្សា"
                          options={TIMETABLE_PERIOD_ROWS.map((r) => ({
                            value: r.slotId,
                            label: `${r.timeLabel} (${r.session})`,
                          }))}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-700">ថ្នាក់រៀន *</label>
                      {teacherDisplayClasses.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {teacherDisplayClasses.map((cls) => {
                            const active = cellModal.classId === cls.id;
                            const isHr = teacherHomeroomClass?.id === cls.id;
                            return (
                              <button
                                key={cls.id}
                                type="button"
                                onClick={() =>
                                  setCellModal({
                                    ...cellModal,
                                    classId: cls.id,
                                    subjectId: resolveDefaultSubjectForTeacher(cls, selectedTeacher),
                                  })
                                }
                                className={`rounded-xl border px-2.5 py-1 text-[11px] font-extrabold transition ${
                                  active
                                    ? 'bg-purple-700 border-purple-700 text-white'
                                    : isHr
                                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-purple-50'
                                }`}
                              >
                                {isHr ? `⭐ ${cls.name}` : cls.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <AppSelect
                        value={cellModal.classId}
                        onChange={(clsId) => {
                          const pickedCls = db.classes.find((c) => c.id === clsId);
                          setCellModal({
                            ...cellModal,
                            classId: clsId,
                            subjectId: pickedCls
                              ? resolveDefaultSubjectForTeacher(pickedCls, selectedTeacher)
                              : '',
                          });
                        }}
                        title="ជ្រើសថ្នាក់រៀន"
                        searchable={db.classes.length > 6}
                        options={db.classes.map((c) => ({
                          value: c.id,
                          label: c.name,
                          subLabel: c.gradeLevel,
                        }))}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">មុខវិជ្ជា / សកម្មភាព *</label>
                    <AppSelect
                      value={cellModal.subjectId}
                      onChange={(v) => setCellModal({ ...cellModal, subjectId: v })}
                      title="មុខវិជ្ជា / សកម្មភាព"
                      searchable={targetCls.subjects.length > 6}
                      options={targetCls.subjects.map((s) => ({
                        value: s.id,
                        label: s.name,
                        subLabel: s.isScheduleOnly
                          ? `${s.shortName || s.name} • មិនប្រឡង (កាលវិភាគ)`
                          : s.shortName,
                        group: s.isScheduleOnly
                          ? 'មុខវិជ្ជាបន្ថែម (មិនប្រឡង)'
                          : 'មុខវិជ្ជាសិក្សា (ប្រឡង)',
                      }))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      គ្រូបង្រៀន (បង្ហាញតូចពីក្រោម បើមាន)
                    </label>
                    {db.teachers.length > 0 ? (
                      <div className="space-y-1.5">
                        <AppSelect
                          value={cellModal.teacherId}
                          onChange={(val) => {
                            const picked = db.teachers.find((t) => t.id === val);
                            setCellModal({
                              ...cellModal,
                              teacherId: val,
                              teacherName: picked
                                ? picked.fullName
                                : val === '__custom__'
                                ? cellModal.teacherName
                                : '',
                            });
                          }}
                          title="ជ្រើសគ្រូបង្រៀន"
                          options={[
                            { value: '__none__', label: '— មិនបង្ហាញឈ្មោះគ្រូ —' },
                            ...db.teachers.map((t) => ({
                              value: t.id,
                              label: t.fullName,
                              subLabel: t.teachingSubjects || undefined,
                            })),
                            { value: '__custom__', label: '— បញ្ចូលឈ្មោះគ្រូផ្ទាល់ —' },
                          ]}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                        />
                        {cellModal.teacherId === '__custom__' && (
                          <input
                            type="text"
                            value={cellModal.teacherName}
                            onChange={(e) =>
                              setCellModal({ ...cellModal, teacherName: e.target.value })
                            }
                            placeholder="ឈ្មោះគ្រូបង្រៀន..."
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                          />
                        )}
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={cellModal.teacherName}
                        onChange={(e) =>
                          setCellModal({ ...cellModal, teacherName: e.target.value })
                        }
                        placeholder="ឈ្មោះគ្រូបង្រៀន..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    )}
                  </div>

                  {pairedNext && (
                    <label className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs font-bold text-indigo-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cellModal.applyDoubleBlock}
                        onChange={(e) =>
                          setCellModal({ ...cellModal, applyDoubleBlock: e.target.checked })
                        }
                        className="rounded border-indigo-300 text-indigo-600"
                      />
                      <span>
                        បំពេញ ២ ម៉ោងជាប់គ្នា ({cellModal.row.timeLabel} + {pairedNext.timeLabel})
                      </span>
                    </label>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex-1 rounded-2xl bg-indigo-600 py-2.5 px-4 text-xs font-extrabold text-white shadow-sm"
                    >
                      រក្សាទុកម៉ោង
                    </button>
                    {cellModal.existingSlotId && (
                      <button
                        type="button"
                        onClick={handleDeleteCellSlot}
                        className="rounded-2xl border border-rose-200 bg-rose-50 py-2.5 px-3.5 text-xs font-bold text-rose-600"
                      >
                        លុប
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5 space-y-1">
                  <p className="text-sm font-extrabold text-slate-900">{subName}</p>
                  <p className="text-xs text-slate-600">
                    ថ្នាក់៖ {targetCls.name} • គ្រូ៖ {cellModal.teacherName || '—'}
                  </p>
                </div>
              )}

              {cellModal.existingSlotId && onTakeAttendanceForSlot && (() => {
                const slotDateIso = getDateIsoForWeekday(cellModal.dayOfWeek);
                const slotDayOff = getAttendanceDayOffInfo(slotDateIso);
                return (
                  <div className="space-y-1.5">
                    {slotDayOff.isDayOff && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 break-words">
                        សម្គាល់៖ ថ្ងៃ {slotDateIso} ជា <strong>{slotDayOff.primaryLabel}</strong> (ថ្ងៃឈប់សម្រាក — មិនចាំបាច់ចុះវត្តមានទេ)។
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onTakeAttendanceForSlot({
                          classId: targetCls.id,
                          date: slotDateIso,
                          session: cellModal.row.session,
                          periodSlot: cellModal.row.slotId,
                          subjectId: cellModal.subjectId,
                        });
                        setCellModal(null);
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 py-2.5 px-4 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
                    >
                      <CheckSquare className="h-4 w-4" /> ស្រង់វត្តមានម៉ោងនេះ ({cellModal.row.timeLabel}) →
                    </button>
                  </div>
                );
              })()}
            </form>
          </div>
        );
      })()}
    </div>
  );
};
