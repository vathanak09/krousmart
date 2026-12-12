import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Clock,
  Edit3,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Classroom,
  TeachingLog,
  TimetableSlot,
} from '../types';
import { DAYS_OF_WEEK_KH } from '../utils/constants';
import { AppDatePicker, AppSelect } from './ui/SystemControls';

interface TeachingAndAttendanceViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  onSaveTeachingLog: (log: TeachingLog) => void;
  onDeleteTeachingLog: (logId: string) => void;
  onUpdateClassroom: (classroom: Classroom) => void;
}

/**
 * Lesson Log (កំណត់ត្រាមេរៀនផ្សេងៗ) & Weekly Timetable:
 * - Class Leaders (ប្រធាន & អនុប្រធាន ៣ នាក់) have FULL permission to record & edit lesson logs!
 * - Teachers & Admin can record/edit/delete lesson logs and edit the weekly timetable.
 */
export const TeachingAndAttendanceView: React.FC<TeachingAndAttendanceViewProps> = ({
  db,
  activeClass,
  session,
  onSaveTeachingLog,
  onDeleteTeachingLog,
  onUpdateClassroom,
}) => {
  const isManager = session.role === 'admin' || session.role === 'teacher';

  const [subTab, setSubTab] = useState<'logs' | 'timetable'>('logs');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [editingLog, setEditingLog] = useState<TeachingLog | null>(null);
  const [selectedDay, setSelectedDay] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [addingSlot, setAddingSlot] = useState(false);

  const [slotForm, setSlotForm] = useState<{
    dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6;
    periodIndex: number;
    timeLabel: string;
    session: 'ព្រឹក' | 'រសៀល';
    subjectId: string;
    teacherName: string;
  }>({
    dayOfWeek: 1,
    periodIndex: 1,
    timeLabel: '07:00 - 08:00',
    session: 'ព្រឹក',
    subjectId: activeClass.subjects[0]?.id || '',
    teacherName: activeClass.homeroomTeacher,
  });

  const subjectMap = useMemo(
    () => new Map(activeClass.subjects.map((s) => [s.id, s.name])),
    [activeClass.subjects]
  );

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

  const handleAddTimetableSlot = (e: React.FormEvent) => {
    e.preventDefault();
    const newSlot: TimetableSlot = {
      id: `tt_${Date.now()}`,
      ...slotForm,
      teacherName: slotForm.teacherName.trim() || activeClass.homeroomTeacher,
    };
    onUpdateClassroom({
      ...activeClass,
      timetable: [...(activeClass.timetable || []), newSlot],
    });
    setAddingSlot(false);
  };

  const handleDeleteTimetableSlot = (slotId: string) => {
    onUpdateClassroom({
      ...activeClass,
      timetable: (activeClass.timetable || []).filter((t) => t.id !== slotId),
    });
  };

  const daySlots = useMemo(
    () =>
      (activeClass.timetable || [])
        .filter((t) => t.dayOfWeek === selectedDay)
        .sort((a, b) => a.periodIndex - b.periodIndex),
    [activeClass.timetable, selectedDay]
  );

  return (
    <div className="space-y-4">
      {/* Sub-tabs & Primary Add Button (Enabled for ALL 3 Roles: Admin, Teacher, and 3 Class Leaders!) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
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
        </div>

        {subTab === 'logs' && (
          <button
            onClick={openNewLog}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-sm active:scale-95 transition"
          >
            <Plus className="h-4 w-4" /> កត់ត្រាមេរៀនថ្មី
          </button>
        )}

        {subTab === 'timetable' && isManager && (
          <button
            onClick={() => {
              setSlotForm((prev) => ({
                ...prev,
                dayOfWeek: selectedDay,
                subjectId: activeClass.subjects[0]?.id || '',
              }));
              setAddingSlot(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm"
          >
            <Plus className="h-4 w-4" /> បន្ថែមម៉ោង
          </button>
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

      {/* ==================== WEEKLY TIMETABLE ==================== */}
      {subTab === 'timetable' && (
        <div className="space-y-3">
          <div className="grid grid-cols-6 gap-1.5">
            {DAYS_OF_WEEK_KH.map((d) => {
              const count = (activeClass.timetable || []).filter((t) => t.dayOfWeek === d.id).length;
              return (
                <button
                  key={d.id}
                  onClick={() => setSelectedDay(d.id)}
                  className={`flex flex-col items-center rounded-2xl py-2.5 text-xs font-bold transition ${
                    selectedDay === d.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  <span>{d.short}</span>
                  <span
                    className={`mt-0.5 text-[10px] ${
                      selectedDay === d.id ? 'text-indigo-200' : 'text-slate-400'
                    }`}
                  >
                    {count} ម៉ោង
                  </span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-indigo-600" />
              កាលវិភាគ {DAYS_OF_WEEK_KH.find((d) => d.id === selectedDay)?.label} ({activeClass.name})
            </h3>
            {daySlots.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                មិនទាន់មានម៉ោងសិក្សាសម្រាប់ថ្ងៃនេះទេ។
              </p>
            ) : (
              <div className="space-y-2">
                {daySlots.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-900 text-xs font-extrabold shrink-0">
                        ម៉ោង {slot.periodIndex}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {subjectMap.get(slot.subjectId) || slot.subjectId}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {slot.timeLabel} • វេន{slot.session} • {slot.teacherName}
                        </p>
                      </div>
                    </div>
                    {isManager && (
                      <button
                        onClick={() => handleDeleteTimetableSlot(slot.id)}
                        className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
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

      {/* ==================== MODAL: ADD TIMETABLE SLOT ==================== */}
      {addingSlot && isManager && (
        <div className="ks-modal-backdrop no-print">
          <form
            onSubmit={handleAddTimetableSlot}
            className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900">បន្ថែមម៉ោងក្នុងកាលវិភាគ</h3>
              <button type="button" onClick={() => setAddingSlot(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <AppSelect
                value={String(slotForm.dayOfWeek)}
                onChange={(v) =>
                  setSlotForm({ ...slotForm, dayOfWeek: Number(v) as 1 | 2 | 3 | 4 | 5 | 6 })
                }
                title="ថ្ងៃក្នុងសប្ដាហ៍"
                options={DAYS_OF_WEEK_KH.map((d) => ({
                  value: String(d.id),
                  label: d.label,
                }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
              <AppSelect
                value={String(slotForm.periodIndex)}
                onChange={(v) => setSlotForm({ ...slotForm, periodIndex: Number(v) })}
                title="ម៉ោងសិក្សា"
                options={[1, 2, 3, 4, 5, 6].map((n) => ({
                  value: String(n),
                  label: `ម៉ោងទី ${n}`,
                }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={slotForm.timeLabel}
                onChange={(e) => setSlotForm({ ...slotForm, timeLabel: e.target.value })}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <AppSelect
                value={slotForm.subjectId}
                onChange={(v) => setSlotForm({ ...slotForm, subjectId: v })}
                title="មុខវិជ្ជា"
                searchable={activeClass.subjects.length > 6}
                options={activeClass.subjects.map((s) => ({
                  value: s.id,
                  label: s.name,
                }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
            </div>
            <input
              type="text"
              value={slotForm.teacherName}
              onChange={(e) => setSlotForm({ ...slotForm, teacherName: e.target.value })}
              placeholder="ឈ្មោះគ្រូបង្រៀន..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white">
              បន្ថែមចូលកាលវិភាគ
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
