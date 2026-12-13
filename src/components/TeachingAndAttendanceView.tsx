import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  Clock,
  Edit3,
  Plus,
  Printer,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Classroom,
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

function getDateIsoForWeekday(dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6): string {
  const now = new Date();
  const jsDay = now.getDay(); // 0=Sun, 1=Mon..6=Sat
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset + (dayOfWeek - 1));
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
    if (!initialViewRequest) return;
    if (initialViewRequest.subTab) {
      setSubTab(initialViewRequest.subTab);
    }
    if (initialViewRequest.teacherId) {
      setTimetableMode('teacher');
      setSelectedTeacherId(initialViewRequest.teacherId);
    } else if (initialViewRequest.subTab === 'timetable') {
      setTimetableMode('classroom');
    }
  }, [initialViewRequest?.key, initialViewRequest?.subTab, initialViewRequest?.teacherId]);

  useEffect(() => {
    if (!selectedTeacherId && db.teachers.length > 0) {
      setSelectedTeacherId(db.teachers[0].id);
    }
  }, [db.teachers, selectedTeacherId]);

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

  const openNewLog = () => {
    setEditingLog({
      id: `log_${Date.now()}`,
      classId: activeClass.id,
      subjectId: activeClass.subjects[0]?.id || '',
      date: new Date().toISOString().slice(0, 10),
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

  const getPairedNextRow = (row: TimetablePeriodRowDef): TimetablePeriodRowDef | undefined => {
    if (row.periodIndex === 1) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 2);
    if (row.periodIndex === 3) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 4);
    if (row.periodIndex === 5) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 6);
    if (row.periodIndex === 7) return TIMETABLE_PERIOD_ROWS.find((r) => r.periodIndex === 8);
    return undefined;
  };

  const openCellModal = (
    dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6,
    row: TimetablePeriodRowDef,
    existing?: { cls: Classroom; slot: TimetableSlot } | null
  ) => {
    const targetCls = existing?.cls || activeClass;
    const matchedTeacher = existing?.slot.teacherId
      ? db.teachers.find((t) => t.id === existing.slot.teacherId)
      : timetableMode === 'teacher' && selectedTeacher
      ? selectedTeacher
      : db.teachers.find((t) => t.fullName === existing?.slot.teacherName) ||
        (targetCls.homeroomTeacherId
          ? db.teachers.find((t) => t.id === targetCls.homeroomTeacherId)
          : undefined);

    const resolvedTeacherName =
      existing?.slot.teacherName ||
      matchedTeacher?.fullName ||
      targetCls.homeroomTeacher ||
      '';

    if (!isManager && !existing) return;

    setCellModal({
      dayOfWeek,
      row,
      classId: targetCls.id,
      subjectId: existing?.slot.subjectId || targetCls.subjects[0]?.id || '',
      teacherId: matchedTeacher?.id || (resolvedTeacherName ? '__custom__' : ''),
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
      cellModal.teacherId && cellModal.teacherId !== '__custom__'
        ? db.teachers.find((t) => t.id === cellModal.teacherId)
        : undefined;
    const finalTeacherName = (pickedTeacher?.fullName || cellModal.teacherName || targetCls.homeroomTeacher || '').trim();
    const finalTeacherId = pickedTeacher?.id;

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

        {subTab === 'logs' && (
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
            {isManager && (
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
                      <button
                        onClick={() => setEditingLog(log)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        title="កែសម្រួល"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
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
            </div>

            {timetableMode === 'classroom' && db.classes.length > 0 && onSelectClass && (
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
            <div className="print-area rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 shadow-xs space-y-3">
              {/* Official Header matching Reference Image */}
              <div className="space-y-1.5 text-slate-900">
                <div className="text-center space-y-0.5">
                  <p className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900">
                    {db.settings.schoolName || 'សាលារៀន'}{' '}
                    {activeClass.academicYear || db.settings.academicYear || '2026-2027'}
                  </p>
                  {timetableMode === 'classroom' && (
                    <p className="text-xs sm:text-sm font-extrabold text-indigo-900">
                      កាលវិភាគប្រចាំថ្នាក់រៀន (កាលវិភាគសិស្ស)
                    </p>
                  )}
                </div>

                {timetableMode === 'classroom' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[13px] pt-1 border-b border-slate-200 pb-2">
                    <div className="flex flex-wrap items-center gap-2 font-extrabold">
                      <span>ថ្នាក់ {activeClass.name}</span>
                      <span className="text-xs font-semibold text-slate-500">
                        ({activeClass.gradeLevel} • {TRACK_LABEL_MAP[activeClass.track]})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-slate-700 font-semibold">
                      <span>
                        បន្ទុកថ្នាក់៖ <strong>{activeClass.homeroomTeacher || '—'}</strong>
                      </span>
                      <span>
                        សរុបម៉ោងសិក្សា៖ <strong>{(activeClass.timetable || []).length}</strong> ម៉ោង/សប្ដាហ៍
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[13px] pt-1 border-b border-slate-200 pb-2">
                    <span className="font-extrabold text-slate-900">
                      {teacherHomeroomClass ? `បន្ទុកថ្នាក់ ${teacherHomeroomClass.name}` : 'គ្រូបង្រៀន'}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-slate-800">
                      <span>
                        <strong>{selectedTeacher?.fullName}</strong>:
                      </span>
                      {selectedTeacher?.scheduleCode && (
                        <span className="font-mono font-extrabold text-slate-900">
                          {selectedTeacher.scheduleCode}
                        </span>
                      )}
                      <span className="font-bold">
                        ម៉ោងបង្រៀន{teacherWeeklyEntries.length} ម៉ោងថែម{selectedTeacher?.extraHours || 0}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Exact 8-Period x 6-Day Grid with Morning/Afternoon Separator */}
              <div className="w-full max-w-full overflow-x-auto rounded-lg border-2 border-slate-800">
                <table className="w-full min-w-[560px] border-collapse text-center text-xs sm:text-[13px]">
                  <thead>
                    <tr className="bg-white border-b-2 border-slate-800">
                      <th className="w-[78px] border-r border-slate-700 py-2 px-1.5 font-extrabold text-slate-900">
                        ម៉ោង
                      </th>
                      {DAYS_OF_WEEK_KH.map((d) => (
                        <th
                          key={d.id}
                          className="border-r last:border-r-0 border-slate-700 py-2 px-1 font-extrabold text-slate-900"
                        >
                          {d.short}
                        </th>
                      ))}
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
                          <tr key="sep-row" className="h-5 bg-white border-y border-slate-700">
                            <td className="border-r border-slate-700" />
                            {DAYS_OF_WEEK_KH.map((d) => (
                              <td
                                key={`sep-${d.id}`}
                                className="border-r last:border-r-0 border-slate-700"
                              />
                            ))}
                          </tr>
                        );
                      }

                      return block.rows.map((row) => (
                        <tr
                          key={row.slotId}
                          className="border-b last:border-b-0 border-slate-700"
                        >
                          <td className="border-r border-slate-700 bg-white py-2 px-1.5 font-bold text-slate-900 whitespace-nowrap">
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
                                  className={`border-r last:border-r-0 border-slate-700 p-1 align-middle transition ${
                                    matchedSlot
                                      ? 'bg-white hover:bg-indigo-50/70 cursor-pointer'
                                      : isManager
                                      ? 'bg-slate-200/80 hover:bg-slate-300/80 cursor-pointer'
                                      : 'bg-slate-200/80'
                                  }`}
                                >
                                  {matchedSlot ? (
                                    <div className="flex flex-col items-center justify-center min-h-[34px] leading-tight">
                                      <span className="font-extrabold text-slate-900 text-xs">
                                        {subLabel}
                                      </span>
                                      {matchedSlot.teacherName && (
                                        <span className="text-[10px] font-medium text-slate-500 truncate max-w-[92px]">
                                          {matchedSlot.teacherName}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="min-h-[34px] flex items-center justify-center text-[10px] text-slate-400 opacity-0 hover:opacity-100 no-print">
                                      {isManager ? '+' : ''}
                                    </div>
                                  )}
                                </td>
                              );
                            }

                            // Teacher mode: show taught classes (e.g. 10B, 10A, 10D, 10C) matching photo
                            const cellEntries = teacherWeeklyEntries.filter(
                              (entry) =>
                                entry.slot.dayOfWeek === d.id &&
                                entry.row.periodIndex === row.periodIndex
                            );
                            const primaryEntry = cellEntries[0];

                            return (
                              <td
                                key={`${d.id}-${row.slotId}`}
                                onClick={() =>
                                  openCellModal(
                                    d.id,
                                    row,
                                    primaryEntry
                                      ? { cls: primaryEntry.cls, slot: primaryEntry.slot }
                                      : null
                                  )
                                }
                                className={`border-r last:border-r-0 border-slate-700 p-1 align-middle transition ${
                                  cellEntries.length > 0
                                    ? 'bg-white hover:bg-purple-50/70 cursor-pointer'
                                    : isManager
                                    ? 'bg-slate-200/80 hover:bg-slate-300/80 cursor-pointer'
                                    : 'bg-slate-200/80'
                                }`}
                              >
                                {cellEntries.length > 0 ? (
                                  <div className="flex flex-col items-center justify-center min-h-[34px] leading-tight">
                                    <span className="font-extrabold text-slate-950 text-xs sm:text-[13px]">
                                      {cellEntries.map((e) => e.cls.name).join(' / ')}
                                    </span>
                                    {cellEntries.length === 1 && (
                                      <span className="no-print text-[10px] font-medium text-slate-500 truncate max-w-[92px]">
                                        {primaryEntry.cls.subjects.find(
                                          (sub) => sub.id === primaryEntry.slot.subjectId
                                        )?.shortName || ''}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <div className="min-h-[34px] flex items-center justify-center text-[10px] text-slate-400 opacity-0 hover:opacity-100 no-print">
                                    {isManager ? '+' : ''}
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
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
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
                        កំណត់អក្សរកាត់មុខវិជ្ជា →
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeClass.subjects.map((sub) => (
                      <span
                        key={sub.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                      >
                        <strong className="text-indigo-900">{sub.shortName || sub.name}</strong>
                        {sub.shortName && sub.shortName !== sub.name ? `= ${sub.name}` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <p className="no-print text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isManager
                    ? '💡 ចុចលើប្រអប់ម៉ោងណាមួយ ដើម្បីកំណត់មុខវិជ្ជា គ្រូបង្រៀន ឬចុច «ស្រង់វត្តមានម៉ោងនេះ» ភ្លាមៗ។'
                    : '💡 ចុចលើម៉ោងសិក្សាណាមួយ ដើម្បីចូលស្រង់វត្តមានតាមម៉ោងនោះភ្លាមៗ។'}
                </span>
                <span className="text-slate-400">
                  ប្រអប់ពណ៌ប្រផេះ = ម៉ោងទំនេរ • ប្រអប់ពណ៌ស = ម៉ោងមានថ្នាក់បង្រៀន
                </span>
              </p>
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
                    {isManager ? 'កែសម្រួលម៉ោងកាលវិភាគ' : 'ព័ត៌មានម៉ោងសិក្សា'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {dayLabel} • <strong>{cellModal.row.timeLabel}</strong> ({cellModal.row.session})
                  </p>
                </div>
                <button type="button" onClick={() => setCellModal(null)}>
                  <X className="h-5 w-5 text-slate-400" />
                </button>
              </div>

              {isManager ? (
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
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">ថ្នាក់រៀន *</label>
                      <AppSelect
                        value={cellModal.classId}
                        onChange={(clsId) => {
                          const pickedCls = db.classes.find((c) => c.id === clsId);
                          setCellModal({
                            ...cellModal,
                            classId: clsId,
                            subjectId: pickedCls?.subjects[0]?.id || '',
                          });
                        }}
                        title="ជ្រើសថ្នាក់រៀន"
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
                    <label className="block text-xs font-bold text-slate-700 mb-1">មុខវិជ្ជា *</label>
                    <AppSelect
                      value={cellModal.subjectId}
                      onChange={(v) => setCellModal({ ...cellModal, subjectId: v })}
                      title="មុខវិជ្ជា"
                      searchable={targetCls.subjects.length > 6}
                      options={targetCls.subjects.map((s) => ({
                        value: s.id,
                        label: s.name,
                        subLabel: s.shortName,
                      }))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      គ្រូបង្រៀន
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

              {cellModal.existingSlotId && onTakeAttendanceForSlot && (
                <button
                  type="button"
                  onClick={() => {
                    onTakeAttendanceForSlot({
                      classId: targetCls.id,
                      date: getDateIsoForWeekday(cellModal.dayOfWeek),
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
              )}
            </form>
          </div>
        );
      })()}
    </div>
  );
};
