import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Crown,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Phone,
  Settings,
  Sparkles,
  Star,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ActiveSession,
  ActiveTab,
  AppDatabase,
  ClassAccessAccount,
  Classroom,
  TeacherAccount,
} from '../types';
import {
  DAYS_OF_WEEK_KH,
  getStudentPrimaryContactPhone,
  resolveStudentAvatarUrl,
  SCORE_PERIODS,
  TRACK_LABEL_MAP,
} from '../utils/constants';
import {
  getAttendanceDayOffInfo,
  getCambodiaTodayIso,
  parseLocalIsoDate,
} from '../utils/cambodiaHolidays';
import {
  calculateAttendanceSummaries,
  calculatePeriodResults,
} from '../utils/grading';

interface DashboardViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  onNavigate: (tab: ActiveTab) => void;
  onSelectClass?: (classId: string) => void;
  onOpenReport?: (reportKey: string) => void;
  onOpenTimetable?: (subTab?: 'logs' | 'timetable') => void;
  onActAsTeacher?: (teacher: TeacherAccount) => void;
  onActAsClassLeader?: (leader: ClassAccessAccount) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  db,
  activeClass,
  session,
  onNavigate,
  onSelectClass,
  onOpenReport,
  onOpenTimetable,
  onActAsTeacher,
  onActAsClassLeader,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);

  const classStudents = useMemo(
    () =>
      db.students.filter(
        (s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា'
      ),
    [db.students, activeClass.id]
  );

  const femaleCount = useMemo(
    () => classStudents.filter((s) => s.gender === 'ស្រី').length,
    [classStudents]
  );

  const classAttendance = useMemo(
    () =>
      db.attendanceRecords
        .filter((r) => r.classId === activeClass.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [db.attendanceRecords, activeClass.id]
  );

  const attSummary = useMemo(
    () => calculateAttendanceSummaries(classStudents, classAttendance),
    [classStudents, classAttendance]
  );

  const latestAttendance = classAttendance[0];
  const latestAttCounts = useMemo(() => {
    if (!latestAttendance) {
      return { present: classStudents.length, permission: 0, absent: 0, late: 0 };
    }
    const counts = { present: 0, permission: 0, absent: 0, late: 0 };
    classStudents.forEach((s) => {
      const st = latestAttendance.entries[s.id]?.status || 'present';
      if (st === 'late') counts.present += 1;
      else counts[st] += 1;
    });
    return counts;
  }, [latestAttendance, classStudents]);

  const latestScoreData = useMemo(() => {
    const sheets = db.scoreSheets.filter((s) => s.classId === activeClass.id);
    for (let i = SCORE_PERIODS.length - 1; i >= 0; i--) {
      const p = SCORE_PERIODS[i];
      const sh = sheets.find((s) => s.periodId === p.id);
      if (sh) {
        const calc = calculatePeriodResults(activeClass, classStudents, sh);
        if (calc.stats.gradedStudents > 0) {
          return { period: p, sheet: sh, ...calc };
        }
      }
    }
    return null;
  }, [db.scoreSheets, activeClass, classStudents]);

  const top5Students = useMemo(() => {
    if (!latestScoreData) return [];
    return [...latestScoreData.results]
      .filter((r) => r.hasAnyScore && r.rank !== null)
      .sort((a, b) => (a.rank || 99) - (b.rank || 99))
      .slice(0, 5);
  }, [latestScoreData]);

  const todayIso = getCambodiaTodayIso();
  const todayDayOffInfo = useMemo(() => getAttendanceDayOffInfo(todayIso), [todayIso]);
  const todayJsDay = useMemo(() => parseLocalIsoDate(todayIso)?.getDay() ?? 0, [todayIso]);
  const khDay = (todayJsDay >= 1 && todayJsDay <= 6 ? todayJsDay : null) as
    | (1 | 2 | 3 | 4 | 5 | 6)
    | null;
  const todaySlots = useMemo(
    () =>
      khDay === null
        ? []
        : (activeClass.timetable || [])
            .filter((t) => t.dayOfWeek === khDay)
            .sort((a, b) => a.periodIndex - b.periodIndex),
    [activeClass.timetable, khDay]
  );

  const subjectMap = useMemo(
    () => new Map(activeClass.subjects.map((s) => [s.id, s])),
    [activeClass.subjects]
  );

  const recentLessonLogs = useMemo(
    () =>
      db.teachingLogs
        .filter((l) => l.classId === activeClass.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        .slice(0, 3),
    [db.teachingLogs, activeClass.id]
  );

  const appointedLeaders = useMemo(
    () => db.accessAccounts.filter((a) => a.classId === activeClass.id && a.active),
    [db.accessAccounts, activeClass.id]
  );

  const copyClassCode = () => {
    navigator.clipboard?.writeText(activeClass.classCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  // ==================== 1. CLASS LEADER / STUDENT / GUEST (Unified Single-Class View) ====================
  if (session.role === 'class_leader' || session.role === 'student' || session.role === 'guest') {
    const isLeaderRole = session.role === 'class_leader';
    const isStudentRole = session.role === 'student';
    const todayRecs = classAttendance.filter((r) => r.date === todayIso);
    const heroGradient = isLeaderRole
      ? 'from-amber-500 via-amber-600 to-orange-600'
      : isStudentRole
      ? 'from-emerald-600 via-teal-600 to-indigo-700'
      : 'from-sky-600 via-blue-700 to-indigo-800';
    const badgeLabel = isLeaderRole
      ? session.leaderPosition || 'ប្រធាន/អនុប្រធានថ្នាក់'
      : isStudentRole
      ? 'សិស្ស'
      : 'ភ្ញៀវ (មើលប៉ុណ្ណោះ)';

    return (
      <div className="space-y-4">
        <div className={`rounded-3xl bg-gradient-to-br ${heroGradient} p-5 text-white shadow-lg`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
                <UserCheck className="h-3.5 w-3.5" /> {badgeLabel}
              </span>
              <h2 className="mt-2 text-lg font-extrabold">{session.displayName}</h2>
              <p className="text-xs text-white/85 mt-0.5">
                {activeClass.name} • {db.settings.schoolName} • សិស្ស {classStudents.length} នាក់
              </p>
            </div>
            <div className="rounded-2xl bg-white/20 px-3 py-2 text-center backdrop-blur-xs shrink-0">
              <p className="text-[10px] text-white/85">ថ្ងៃនេះ</p>
              <p className="text-lg font-extrabold">{todayRecs.length}</p>
              <p className="text-[10px] text-white/85">ដងស្រង់</p>
            </div>
          </div>

          {todayDayOffInfo.isDayOff && (
            <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200/50 bg-amber-400/20 px-3 py-2 text-xs text-white min-w-0">
              <CalendarOff className="h-4 w-4 text-amber-200 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="font-extrabold break-words">
                  ថ្ងៃនេះ ({todayIso})៖ {todayDayOffInfo.primaryLabel}
                </p>
                <p className="text-[11px] text-white/90 break-words">
                  ថ្ងៃឈប់សម្រាក • មិនចាំបាច់ចុះវត្តមានទេ
                </p>
              </div>
            </div>
          )}

          {/* 2 Primary Quick Actions */}
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {isLeaderRole ? (
              <>
                <button
                  onClick={() => onNavigate('attendance')}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3.5 text-sm font-extrabold text-amber-700 shadow-md active:scale-[0.98] transition"
                >
                  <CalendarCheck className="h-5 w-5" />
                  ចុះវត្តមានសិស្សថ្ងៃនេះ
                </button>
                <button
                  onClick={() => onNavigate('teaching')}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-950/90 px-4 py-3.5 text-sm font-extrabold text-white shadow-md active:scale-[0.98] transition"
                >
                  <BookOpen className="h-5 w-5 text-amber-300" />
                  កត់កំណត់ត្រាមេរៀន
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => onNavigate('students')}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3.5 text-sm font-extrabold text-indigo-900 shadow-md active:scale-[0.98] transition"
                >
                  <Users className="h-5 w-5 text-indigo-600" />
                  {isStudentRole ? 'ព័ត៌មានផ្ទាល់ខ្លួន & បញ្ជីថ្នាក់' : 'បញ្ជីសិស្ស & អាសយដ្ឋាន'}
                </button>
                <button
                  onClick={() => onNavigate('gradebook')}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-950/90 px-4 py-3.5 text-sm font-extrabold text-white shadow-md active:scale-[0.98] transition"
                >
                  <BookOpen className="h-5 w-5 text-amber-300" />
                  {isStudentRole ? 'មើលពិន្ទុ & ចំណាត់ថ្នាក់' : 'ស្វែងរកពិន្ទុតាមឈ្មោះ'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Today's Attendance Counters */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-emerald-100 bg-white p-3.5 text-center shadow-xs">
            <p className="text-[11px] font-semibold text-slate-500">មករៀនចុងក្រោយ</p>
            <p className="text-xl font-extrabold text-emerald-600 mt-0.5">{latestAttCounts.present}</p>
          </div>
          <div className="rounded-2xl border border-amber-100 bg-white p-3.5 text-center shadow-xs">
            <p className="text-[11px] font-semibold text-slate-500">សុំច្បាប់ (P)</p>
            <p className="text-xl font-extrabold text-amber-600 mt-0.5">{latestAttCounts.permission}</p>
          </div>
          <div className="rounded-2xl border border-rose-100 bg-white p-3.5 text-center shadow-xs">
            <p className="text-[11px] font-semibold text-slate-500">អត់ច្បាប់ (A)</p>
            <p className="text-xl font-extrabold text-rose-600 mt-0.5">{latestAttCounts.absent}</p>
          </div>
        </div>

        {/* Recent Lesson Logs Recorded by the 3 Class Leaders */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              កំណត់ត្រាមេរៀនថ្មីៗក្នុងថ្នាក់
            </h3>
            <button onClick={() => onNavigate('teaching')} className="text-xs font-bold text-indigo-600">
              {isLeaderRole ? '+ កត់ត្រាថ្មី →' : 'មើលទាំងអស់ →'}
            </button>
          </div>
          {recentLessonLogs.length === 0 ? (
            <p className="text-xs text-slate-500">មិនទាន់មានកំណត់ត្រាមេរៀនទេ។</p>
          ) : (
            recentLessonLogs.map((log) => (
              <div key={log.id} className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between font-bold">
                  <span className="text-indigo-800">
                    {subjectMap.get(log.subjectId)?.name || log.subjectId}
                  </span>
                  <span className="text-[10px] text-slate-500">{log.date} • {log.timeSlot}</span>
                </div>
                <p className="font-bold text-slate-800">{log.lessonTitle}</p>
                {log.homeworkGiven && (
                  <p className="text-slate-600">កិច្ចការផ្ទះ៖ {log.homeworkGiven}</p>
                )}
                <p className="text-[10px] text-slate-400">
                  កត់ត្រាដោយ៖ {log.recordedByName || log.teacherName}
                </p>
              </div>
            ))
          )}
        </div>

        {/* Today's Schedule */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5 min-w-0">
              <Clock className="h-4 w-4 text-indigo-600 shrink-0" />
              <span className="break-words">
                កាលវិភាគសិស្សថ្ងៃនេះ (
                {khDay
                  ? DAYS_OF_WEEK_KH.find((d) => d.id === khDay)?.label
                  : 'ថ្ងៃអាទិត្យ'}
                )
              </span>
            </h3>
            <button
              type="button"
              onClick={() => (onOpenTimetable ? onOpenTimetable('timetable') : onNavigate('teaching'))}
              className="text-xs font-bold text-indigo-600 shrink-0"
            >
              តារាងកាលវិភាគពេញ →
            </button>
          </div>
          {!khDay ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5 text-xs font-semibold text-rose-800 break-words">
              ថ្ងៃអាទិត្យ (សម្រាកប្រចាំសប្តាហ៍ — គ្មានម៉ោងសិក្សា)
              {todayDayOffInfo.isPublicHoliday ? ` • ${todayDayOffInfo.holidays.map((h) => h.name).join(' • ')}` : ''}
            </div>
          ) : (
            <>
              {todayDayOffInfo.isPublicHoliday && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 break-words">
                  ថ្ងៃឈប់សម្រាកបុណ្យជាតិ៖ {todayDayOffInfo.primaryLabel} — មិនមានការចុះវត្តមានធម្មតាទេ។
                </div>
              )}
              {todaySlots.length === 0 ? (
                <p className="text-xs text-slate-500">មិនមានម៉ោងសិក្សាក្នុងកាលវិភាគសម្រាប់ថ្ងៃនេះទេ។</p>
              ) : (
                todaySlots.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-slate-800">
                      ម៉ោង {slot.periodIndex} • {subjectMap.get(slot.subjectId)?.shortName || subjectMap.get(slot.subjectId)?.name}
                    </span>
                    <span className="text-[11px] font-semibold text-indigo-700">{slot.timeLabel}</span>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // ==================== 2. ADMIN & 3. HOMEROOM TEACHER DASHBOARD ====================
  const schoolActiveStudents = db.students.filter((s) => s.status === 'កំពុងសិក្សា').length;

  const currentTeacher =
    session.role === 'teacher' ? db.teachers.find((t) => t.id === session.accountId) : undefined;
  const teacherHomeroomClass = currentTeacher?.homeroomClassId
    ? db.classes.find((c) => c.id === currentTeacher.homeroomClassId)
    : undefined;
  const teacherTeachingClasses = currentTeacher
    ? db.classes.filter(
        (c) => (currentTeacher.teachingClassIds || []).includes(c.id) && c.id !== currentTeacher.homeroomClassId
      )
    : [];
  const isViewingHomeroom =
    session.role === 'admin' || (teacherHomeroomClass && teacherHomeroomClass.id === activeClass.id);

  return (
    <div className="space-y-4">
      {/* ADMIN SCHOOL-WIDE COMMAND CENTER + 1-TAP ACT-AS-TEACHER */}
      {session.role === 'admin' && (
        <div className="rounded-3xl bg-gradient-to-br from-purple-950 via-indigo-950 to-indigo-900 p-5 text-white shadow-lg space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 border border-amber-300/40 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                  <Crown className="h-3 w-3" /> ADMIN សាលា • សិទ្ធិពេញលេញ
                </span>
                {todayDayOffInfo.isDayOff && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/25 border border-rose-200/40 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-100">
                    <CalendarOff className="h-3 w-3 shrink-0" />
                    {todayDayOffInfo.badgeLabel} ({todayIso})
                  </span>
                )}
              </div>
              <h2 className="mt-1.5 font-moul text-base sm:text-lg leading-relaxed">
                {db.settings.schoolName || 'ប្រព័ន្ធគ្រប់គ្រងសាលារៀន'}
              </h2>
              <p className="text-xs text-indigo-200">
                កម្រិតថ្នាក់ទី ៧ ដល់ ១២ • ឆ្នាំសិក្សា {db.settings.academicYear}
              </p>
            </div>
            <div className="rounded-2xl bg-white/15 px-3 py-2 text-center shrink-0">
              <p className="text-[10px] text-indigo-200">សិស្សសរុបសាលា</p>
              <p className="text-xl font-extrabold">{schoolActiveStudents}</p>
              <p className="text-[10px] text-amber-200">{db.classes.length} ថ្នាក់</p>
            </div>
          </div>

          {/* 1-Tap Act As Any Teacher (No Code Needed!) */}
          <div className="rounded-2xl bg-white/10 p-3.5 backdrop-blur-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                ចូលជាគ្រូបង្រៀនណាមួយភ្លាមៗ (មិនបាច់កូដ)
              </p>
              <button
                onClick={() => onNavigate('settings')}
                className="text-[11px] font-bold text-indigo-200 underline"
              >
                គ្រប់គ្រងគ្រូ ({db.teachers.length})
              </button>
            </div>

            {db.teachers.filter((t) => t.active !== false).length === 0 ? (
              <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-3 text-xs text-indigo-100 flex items-center justify-between gap-2">
                <span>មិនទាន់មានបញ្ជីគ្រូបង្រៀនក្នុងសាលានៅឡើយទេ។</span>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-indigo-950 shrink-0"
                >
                  + បញ្ជីគ្រូ
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {db.teachers
                .filter((t) => t.active !== false)
                .map((tch) => {
                  const hrCls = db.classes.find((c) => c.id === tch.homeroomClassId);
                  const teachCnt = (tch.teachingClassIds || []).filter(
                    (id) => id !== tch.homeroomClassId
                  ).length;
                  const stuCnt = db.students.filter(
                    (s) => tch.assignedClassIds.includes(s.classId) && s.status === 'កំពុងសិក្សា'
                  ).length;
                  return (
                    <button
                      key={tch.id}
                      type="button"
                      onClick={() => onActAsTeacher?.(tch)}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-left text-slate-900 shadow-xs hover:bg-amber-50 active:scale-[0.98] transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {tch.photoUrl ? (
                          <img
                            src={tch.photoUrl}
                            alt={tch.fullName}
                            className="h-8 w-8 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center text-xs font-extrabold shrink-0">
                            {(tch.fullName || 'គ').trim().charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold truncate">{tch.fullName}</p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {hrCls ? `⭐ ${hrCls.name}` : 'បង្រៀន'}
                            {teachCnt > 0 ? ` + 📘 ${teachCnt} ថ្នាក់` : ''} • {stuCnt} នាក់
                          </p>
                        </div>
                      </div>
                      <span className="rounded-lg bg-purple-700 px-2 py-1 text-[10px] font-bold text-white shrink-0">
                        ចូលភ្លាម →
                      </span>
                    </button>
                  );
                })}
            </div>
            )}
          </div>

          {/* Quick 1-Tap Act as Class Leaders of Active Class for Admin */}
          {appointedLeaders.length > 0 && onActAsClassLeader && (
            <div className="border-t border-white/15 pt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-amber-200 mr-1">
                ដើរតួជាប្រធាន/អនុ ({activeClass.name})៖
              </span>
              {appointedLeaders.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => onActAsClassLeader(acc)}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400/90 px-2.5 py-1 text-[11px] font-extrabold text-indigo-950 hover:bg-amber-300 active:scale-95 transition"
                >
                  <UserCheck className="h-3 w-3" />
                  {acc.leaderPosition}: {acc.displayName} →
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Teacher Multi-Class Quick Switcher (1 Homeroom + 3-4 Teaching Classes) */}
      {session.role === 'teacher' && currentTeacher && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-3.5 shadow-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
              <Star className="h-4 w-4 text-amber-500 fill-amber-400 shrink-0" />
              <span>
                ថ្នាក់របស់ខ្ញុំ (បន្ទុក {teacherHomeroomClass ? '១' : '០'} • បង្រៀន {teacherTeachingClasses.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-extrabold text-indigo-800 hover:bg-indigo-100"
            >
              <Settings className="h-3.5 w-3.5" /> កំណត់ / បង្កើតថ្នាក់
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {teacherHomeroomClass && (
              <button
                type="button"
                onClick={() => onSelectClass?.(teacherHomeroomClass.id)}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold border transition ${
                  activeClass.id === teacherHomeroomClass.id
                    ? 'bg-amber-500 border-amber-500 text-white shadow-xs'
                    : 'bg-amber-50 border-amber-200 text-amber-950 hover:bg-amber-100'
                }`}
              >
                ⭐ {teacherHomeroomClass.name} (បន្ទុកថ្នាក់)
              </button>
            )}
            {teacherTeachingClasses.map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => onSelectClass?.(cls.id)}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                  activeClass.id === cls.id
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                📘 {cls.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Teacher Quick Act-As Class Leader Strip */}
      {session.role === 'teacher' && appointedLeaders.length > 0 && onActAsClassLeader && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
            <UserCheck className="h-4 w-4 text-amber-600 shrink-0" />
            <span>ដើរតួជា ប្រធាន / អនុប្រធាន ({activeClass.name})៖</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {appointedLeaders.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => onActAsClassLeader(acc)}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-2xs hover:bg-amber-600 active:scale-95 transition"
              >
                {acc.leaderPosition} ({acc.displayName}) →
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CURRENT CLASS HERO CARD (Teacher View / Admin Active Class) */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-800 to-blue-700 p-5 text-white shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 border border-amber-300/40 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                <GraduationCap className="h-3 w-3" /> {TRACK_LABEL_MAP[activeClass.track]}
              </span>
              <button
                type="button"
                onClick={copyClassCode}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white"
              >
                <Copy className="h-2.5 w-2.5" />
                {copiedCode ? 'បានចម្លង!' : `កូដ៖ ${activeClass.classCode}`}
              </button>
              {session.role === 'teacher' && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                    isViewingHomeroom
                      ? 'bg-emerald-400/25 border border-emerald-300/40 text-emerald-100'
                      : 'bg-sky-400/25 border border-sky-300/40 text-sky-100'
                  }`}
                >
                  {isViewingHomeroom
                    ? '⭐ ថ្នាក់ទទួលបន្ទុក • ចេញលិខិតរដ្ឋបាលបាន'
                    : `📘 ថ្នាក់បង្រៀន • លិខិតរដ្ឋបាលលើ ${teacherHomeroomClass?.name || 'ថ្នាក់បន្ទុក'}`}
                </span>
              )}
            </div>
            <h2 className="mt-2 font-moul text-lg sm:text-xl leading-relaxed">
              {activeClass.name}
            </h2>
            <p className="text-xs text-indigo-100/90">
              គ្រូបន្ទុកថ្នាក់៖ {activeClass.homeroomTeacher} • ប្រធាន/អនុប្រធាន {appointedLeaders.length}/៣ នាក់
            </p>
          </div>
          <div className="rounded-2xl bg-white/15 px-3 py-2 text-center backdrop-blur-xs shrink-0">
            <p className="text-[10px] text-indigo-100">សិស្សសរុប</p>
            <p className="text-xl font-extrabold leading-tight">{classStudents.length}</p>
            <p className="text-[10px] text-amber-200 font-semibold">ស្រី {femaleCount}</p>
          </div>
        </div>

        {todayDayOffInfo.isDayOff && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300/40 bg-amber-400/15 px-3 py-2 text-xs text-white min-w-0">
            <CalendarOff className="h-4 w-4 text-amber-200 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold break-words">
                ថ្ងៃនេះ ({todayIso})៖ {todayDayOffInfo.primaryLabel}
              </p>
              <p className="text-[11px] text-indigo-100 break-words">
                ថ្ងៃឈប់សម្រាក • មិនចាំបាច់ចុះវត្តមានទេ
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 4 Compact Mobile KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">អត្រាវត្តមាន</span>
            <CalendarCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">
            {attSummary.overallAttendanceRate}%
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            ច្បាប់ {latestAttCounts.permission} • អត់ {latestAttCounts.absent} • យឺត {latestAttCounts.late}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">មធ្យមភាគថ្នាក់</span>
            <Sparkles className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-1 text-xl font-extrabold text-indigo-900">
            {latestScoreData ? latestScoreData.stats.classAverage.toFixed(2) : '--'}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 truncate">
            {latestScoreData
              ? latestScoreData.period.label
              : session.role === 'admin' && !session.impersonatingFromAdmin
              ? 'បញ្ចូលពិន្ទុ Excel ដើម្បីគណនា'
              : 'រង់ចាំទាញពិន្ទុពី Admin'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500">អត្រាជាប់</span>
            <CheckCircle2 className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-1 text-xl font-extrabold text-teal-700">
            {latestScoreData ? `${latestScoreData.stats.passRate}%` : '--'}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {latestScoreData
              ? `ជាប់ ${latestScoreData.stats.passedTotal} • ធ្លាក់ ${latestScoreData.stats.failedTotal}`
              : 'ស្តង់ដារ MoEYS'}
          </p>
        </div>

        <button
          onClick={() => onNavigate('settings')}
          className="rounded-2xl border border-amber-200 bg-amber-50/40 p-3.5 shadow-xs text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-800">ប្រធាន/អនុប្រធាន</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1 text-xl font-extrabold text-amber-950">
            {appointedLeaders.length} / ៣
          </p>
          <p className="text-[10px] text-amber-700 font-semibold mt-0.5">ចុចចាត់តាំង/មើល PIN →</p>
        </button>
      </div>

      {/* Thumb-Friendly Quick Actions Grid */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-3">
          ការងារសំខាន់ៗប្រចាំខែ
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {[
            {
              label: 'វត្តមានសិស្ស',
              icon: <CalendarCheck className="h-5 w-5" />,
              cls: 'bg-emerald-50 text-emerald-700 border-emerald-100',
              onClick: () => onNavigate('attendance'),
            },
            {
              label:
                session.role === 'admin' && !session.impersonatingFromAdmin
                  ? 'បញ្ចូលពិន្ទុ ៧–១២'
                  : 'ទាញពិន្ទុ & លទ្ធផល',
              icon: <FileSpreadsheet className="h-5 w-5" />,
              cls: 'bg-indigo-50 text-indigo-700 border-indigo-100',
              onClick: () => onNavigate('gradebook'),
            },
            {
              label: 'សៀវភៅតាមដាន',
              icon: <FileText className="h-5 w-5" />,
              cls: 'bg-blue-50 text-blue-700 border-blue-100',
              onClick: () => (onOpenReport ? onOpenReport('tracking_book') : onNavigate('reports')),
            },
            {
              label: 'សិក្ខាគារិក',
              icon: <GraduationCap className="h-5 w-5" />,
              cls: 'bg-purple-50 text-purple-700 border-purple-100',
              onClick: () => (onOpenReport ? onOpenReport('sikkha_karik') : onNavigate('reports')),
            },
            {
              label: 'របាយការណ៍ឆ្នាំ',
              icon: <Sparkles className="h-5 w-5" />,
              cls: 'bg-amber-50 text-amber-700 border-amber-100',
              onClick: () => (onOpenReport ? onOpenReport('year_end') : onNavigate('reports')),
            },
            {
              label: 'កាលវិភាគសិស្ស',
              icon: <Clock className="h-5 w-5" />,
              cls: 'bg-sky-50 text-sky-700 border-sky-100',
              onClick: () => (onOpenTimetable ? onOpenTimetable('timetable') : onNavigate('teaching')),
            },
            {
              label: 'កំណត់ត្រាមេរៀន',
              icon: <BookOpen className="h-5 w-5" />,
              cls: 'bg-teal-50 text-teal-700 border-teal-100',
              onClick: () => (onOpenTimetable ? onOpenTimetable('logs') : onNavigate('teaching')),
            },
          ].map((item) => (
            <button
              key={item.label}
              onClick={item.onClick}
              className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 text-center active:scale-95 transition min-h-[76px] ${item.cls}`}
            >
              {item.icon}
              <span className="text-[11px] font-bold leading-tight">{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* At-Risk Students & Top 5 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-rose-200/80 bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              សិស្សអវត្តមានច្រើនត្រូវតាមដាន
            </h3>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
              {attSummary.atRiskStudents.length} នាក់
            </span>
          </div>
          {attSummary.atRiskStudents.length === 0 ? (
            <div className="rounded-xl bg-emerald-50/70 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              មិនមានសិស្សអវត្តមានលើសកម្រិតព្រមានទេ!
            </div>
          ) : (
            <div className="space-y-2">
              {attSummary.atRiskStudents.slice(0, 4).map((item) => (
                <div
                  key={item.student.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/50 p-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={resolveStudentAvatarUrl(item.student.photoUrl, item.student.fullNameKh, item.student.gender)}
                      alt={item.student.fullNameKh}
                      className="h-9 w-9 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{item.student.fullNameKh}</p>
                      <p className="text-[11px] text-rose-700 font-semibold">
                        អត់ច្បាប់ {item.absent} ដង • ច្បាប់ {item.permission} ដង
                      </p>
                    </div>
                  </div>
                  {getStudentPrimaryContactPhone(item.student) && (
                    <a
                      href={`tel:${getStudentPrimaryContactPhone(item.student).replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-[11px] font-bold text-white shrink-0"
                    >
                      <Phone className="h-3.5 w-3.5" /> ហៅ
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="h-4 w-4 text-amber-500" />
              សិស្សពូកែ Top 5 ({latestScoreData?.period.shortLabel || 'ថ្មីៗ'})
            </h3>
            <button
              onClick={() => (onOpenReport ? onOpenReport('honor_roll') : onNavigate('reports'))}
              className="text-xs font-bold text-indigo-600"
            >
              តារាងកិត្តិយស →
            </button>
          </div>
          {top5Students.length === 0 ? (
            <p className="text-xs text-slate-500">
              {session.role === 'admin' && !session.impersonatingFromAdmin
                ? 'សូម Admin បញ្ចូលតារាងពិន្ទុ Excel ប្រចាំខែដើម្បីបង្ហាញលទ្ធផល។'
                : 'មិនទាន់មានទិន្នន័យពិន្ទុទេ។ សូមចូល «ពិន្ទុ» រួចចុចទាញទិន្នន័យពី Database។'}
            </p>
          ) : (
            <div className="space-y-2">
              {top5Students.map((r) => (
                <div
                  key={r.student.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold shrink-0 ${
                        r.rank === 1
                          ? 'bg-amber-400 text-amber-950'
                          : r.rank === 2
                          ? 'bg-slate-300 text-slate-800'
                          : r.rank === 3
                          ? 'bg-orange-300 text-orange-950'
                          : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {r.rank}
                    </span>
                    <img
                      src={resolveStudentAvatarUrl(r.student.photoUrl, r.student.fullNameKh, r.student.gender, r.rank)}
                      alt={r.student.fullNameKh}
                      className="h-8 w-8 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">{r.student.fullNameKh}</p>
                      <p className="text-[10px] text-slate-500">{r.student.studentCode}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-extrabold text-indigo-900">{r.average.toFixed(2)}</p>
                    <span className={`inline-block rounded px-1.5 text-[10px] font-bold border ${r.grade.badgeClass}`}>
                      {r.grade.letter}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Lesson Logs Recorded by Class Leaders */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-teal-600" />
            កំណត់ត្រាមេរៀនពីប្រធាន / អនុប្រធានថ្នាក់
          </h3>
          <button onClick={() => onNavigate('teaching')} className="text-xs font-bold text-indigo-600">
            មើលទាំងអស់ →
          </button>
        </div>
        {recentLessonLogs.length === 0 ? (
          <p className="text-xs text-slate-500">មិនទាន់មានកំណត់ត្រាមេរៀនទេ។</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {recentLessonLogs.map((log) => (
              <div key={log.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-indigo-800">
                    {subjectMap.get(log.subjectId)?.name || log.subjectId}
                  </span>
                  <span className="text-[10px] text-slate-500">{log.date}</span>
                </div>
                <p className="font-bold text-slate-800">{log.lessonTitle}</p>
                <p className="text-[10px] text-slate-400">
                  កត់ត្រាដោយ៖ {log.recordedByName || log.teacherName}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
