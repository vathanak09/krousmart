import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Eye,
  LayoutDashboard,
  LogOut,
  Search,
  Users,
} from 'lucide-react';
import { AppDatabase } from '../types';
import {
  DAYS_OF_WEEK_KH,
  resolveTimetableRowForSlot,
  TIMETABLE_PERIOD_ROWS,
} from '../utils/constants';

interface GuestPortalViewProps {
  db: AppDatabase;
  onSignOut: () => Promise<void>;
}

type GuestTab = 'overview' | 'timetable' | 'roster';

export const GuestPortalView: React.FC<GuestPortalViewProps> = ({ db, onSignOut }) => {
  const [tab, setTab] = useState<GuestTab>('overview');
  const [search, setSearch] = useState('');

  const classroom = db.classes[0];
  const activeStudents = useMemo(
    () => db.students.filter((s) => s.status === 'កំពុងសិក្សា'),
    [db.students]
  );
  const maleCount = useMemo(
    () => activeStudents.filter((s) => s.gender === 'ប្រុស').length,
    [activeStudents]
  );
  const femaleCount = activeStudents.length - maleCount;

  const teacherNameMap = useMemo(() => {
    const map = new Map<string, string>();
    db.teachers.forEach((t) => map.set(t.id, t.fullName));
    return map;
  }, [db.teachers]);

  const timetableGrid = useMemo(() => {
    const grid = new Map<string, { subjectName: string; teacherName: string }>();
    if (!classroom) return grid;
    for (const slot of classroom.timetable || []) {
      const row = resolveTimetableRowForSlot(slot);
      const sub = classroom.subjects.find((s) => s.id === slot.subjectId);
      const tName =
        slot.teacherName || (slot.teacherId ? teacherNameMap.get(slot.teacherId) || '' : '');
      grid.set(`${row.periodIndex}_${slot.dayOfWeek}`, {
        subjectName: sub?.name || sub?.shortName || slot.subjectId,
        teacherName: tName,
      });
    }
    return grid;
  }, [classroom, teacherNameMap]);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...activeStudents].sort((a, b) => a.fullNameKh.localeCompare(b.fullNameKh, 'km'));
    if (!q) return list;
    return list.filter(
      (s) =>
        s.fullNameKh.toLowerCase().includes(q) ||
        s.fullNameEn.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q)
    );
  }, [activeStudents, search]);

  if (!classroom) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="rounded-3xl bg-white p-6 shadow-md border border-slate-200 text-center space-y-3 max-w-sm">
          <p className="text-sm font-extrabold text-slate-800">មិនទាន់មានទិន្នន័យថ្នាក់រៀនទេ</p>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white"
          >
            <LogOut className="h-4 w-4" /> ចាកចេញ
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-sky-50/40 to-indigo-50/30 pb-16">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-extrabold text-slate-900 truncate">
                ថ្នាក់ {classroom.name}
              </p>
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 border border-sky-200 px-2 py-0.5 text-[10px] font-extrabold text-sky-900 shrink-0">
                <Eye className="h-3 w-3" /> ភ្ញៀវ (មើលប៉ុណ្ណោះ)
              </span>
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              {db.settings.schoolName || 'Krou.Smart'} • {classroom.academicYear || db.settings.academicYear}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-100 shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>ចាកចេញ</span>
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto p-4 sm:p-5 space-y-4">
        {/* Tabs */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white p-1.5 border border-slate-200 shadow-2xs">
          {(
            [
              { id: 'overview', label: 'ទិដ្ឋភាពរួម', icon: LayoutDashboard },
              { id: 'timetable', label: 'កាលវិភាគ', icon: CalendarDays },
              { id: 'roster', label: 'បញ្ជីឈ្មោះសិស្ស', icon: Users },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-extrabold transition min-w-0 ${
                  active ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Overview */}
        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
                <p className="text-[11px] font-bold text-indigo-700">សិស្សសរុប</p>
                <p className="text-2xl font-black text-indigo-950 mt-0.5">{activeStudents.length}</p>
              </div>
              <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
                <p className="text-[11px] font-bold text-sky-700">សិស្សប្រុស</p>
                <p className="text-2xl font-black text-sky-950 mt-0.5">{maleCount}</p>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                <p className="text-[11px] font-bold text-rose-700">សិស្សស្រី</p>
                <p className="text-2xl font-black text-rose-950 mt-0.5">{femaleCount}</p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                <p className="text-[11px] font-bold text-emerald-700">ម៉ោង/សប្ដាហ៍</p>
                <p className="text-2xl font-black text-emerald-950 mt-0.5">
                  {classroom.timetable.length}
                </p>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 text-xs">
              <h2 className="text-sm font-extrabold text-slate-900">ព័ត៌មានទូទៅថ្នាក់ {classroom.name}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-700">
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                  <p className="text-[11px] text-slate-500">គ្រូបន្ទុកថ្នាក់</p>
                  <p className="font-extrabold text-slate-900 mt-0.5">
                    {classroom.homeroomTeacher || '—'}
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                  <p className="text-[11px] text-slate-500">កម្រិតថ្នាក់ / បន្ទប់</p>
                  <p className="font-extrabold text-slate-900 mt-0.5">
                    {classroom.gradeLevel || classroom.name}
                    {classroom.roomNumber ? ` • បន្ទប់ ${classroom.roomNumber}` : ''}
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                  <p className="text-[11px] text-slate-500">ឆ្នាំសិក្សា</p>
                  <p className="font-extrabold text-slate-900 mt-0.5">
                    {classroom.academicYear || db.settings.academicYear}
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                  <p className="text-[11px] text-slate-500">សាលារៀន</p>
                  <p className="font-extrabold text-slate-900 mt-0.5">
                    {db.settings.schoolName || '—'}
                  </p>
                </div>
              </div>
              <p className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-[11px] text-sky-900">
                គណនីភ្ញៀវមានសិទ្ធិមើលប៉ុណ្ណោះ (Read-Only)។ លេខទូរស័ព្ទ អាសយដ្ឋាន ពិន្ទុ និងកំណត់ត្រាវិន័យត្រូវបានលាក់ដើម្បីសុវត្ថិភាពសិស្ស។
              </p>
            </div>
          </div>
        )}

        {/* Timetable */}
        {tab === 'timetable' && (
          <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-extrabold text-slate-900">
              កាលវិភាគថ្នាក់ {classroom.name}
            </h2>
            <div className="overflow-x-auto">
              <table className="min-w-[640px] w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-sky-900 text-white">
                    <th className="border border-sky-800 px-2 py-2.5 w-24">ម៉ោង</th>
                    {DAYS_OF_WEEK_KH.map((d) => (
                      <th key={d.id} className="border border-sky-800 px-2 py-2.5">
                        {d.short}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {TIMETABLE_PERIOD_ROWS.map((row, idx) => (
                    <React.Fragment key={row.periodIndex}>
                      {idx === 4 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="bg-amber-50 border border-slate-200 py-1 text-center text-[10px] font-extrabold text-amber-800"
                          >
                            រសៀល
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td className="border border-slate-200 bg-slate-50 px-2 py-2 text-center font-bold text-slate-700 whitespace-nowrap">
                          {row.timeLabel}
                        </td>
                        {DAYS_OF_WEEK_KH.map((d) => {
                          const cell = timetableGrid.get(`${row.periodIndex}_${d.id}`);
                          return (
                            <td
                              key={d.id}
                              className={`border border-slate-200 px-2 py-2 text-center ${
                                cell ? 'bg-white' : 'bg-slate-100/70'
                              }`}
                            >
                              {cell ? (
                                <div className="space-y-0.5">
                                  <p className="font-extrabold text-slate-900 leading-tight">
                                    {cell.subjectName}
                                  </p>
                                  {cell.teacherName && (
                                    <p className="text-[10px] text-slate-500 leading-tight">
                                      {cell.teacherName}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Basic Student Roster (Names, Gender, Role only — zero PII) */}
        {tab === 'roster' && (
          <div className="rounded-3xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                បញ្ជីឈ្មោះសិស្សមូលដ្ឋាន ({filteredRoster.length} នាក់)
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ស្វែងរកឈ្មោះសិស្ស..."
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-xs">
                <thead className="bg-slate-50 text-[11px] font-extrabold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 text-left w-10">#</th>
                    <th className="px-3 py-2.5 text-left">អត្តលេខ</th>
                    <th className="px-3 py-2.5 text-left">គោត្តនាម និងនាម</th>
                    <th className="px-3 py-2.5 text-center">ភេទ</th>
                    <th className="px-3 py-2.5 text-left">តួនាទី</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRoster.map((s, idx) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 text-slate-400 font-bold">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-600">
                        {s.studentCode || '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-bold text-slate-900">{s.fullNameKh}</p>
                        {s.fullNameEn && (
                          <p className="text-[10.5px] text-slate-500">{s.fullNameEn}</p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">{s.gender}</td>
                      <td className="px-3 py-2.5">
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-700">
                          {s.role}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
