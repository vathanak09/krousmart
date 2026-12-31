import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  FlipVertical2,
  Grid,
  Image,
  List,
  MessageSquare,
  Phone,
  StickyNote,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AttendanceStatus,
  Classroom,
  Student,
  StudentNoteTagKey,
} from '../types';
import {
  STUDENT_NOTE_TAGS,
  StudentNoteSummary,
} from '../utils/studentNotes';
import { StudentNoteTagBadge } from './StudentNoteTagBadge';
import {
  ATTENDANCE_STATUS_MAP,
  getStudentPrimaryContactPhone,
  resolveStudentAvatarUrl,
} from '../utils/constants';
import {
  clampSeatingRows,
  DoorSidePosition,
  getDeskKey,
  getDeskSides,
  getSeatOccupantId,
  getSeatingConfig,
  TeacherDeskPosition,
} from '../utils/seatingLayout';

export type SeatingAttendanceStatus = 'present' | 'permission' | 'absent' | 'none';

interface AttendanceSeatingGridProps {
  activeClass: Classroom;
  classStudents: Student[];
  /** Status & note lookup per student id. */
  getEntry: (studentId: string) => { status: SeatingAttendanceStatus; note?: string };
  /** Read-only mode (used in Daily Report). */
  readOnly?: boolean;
  /** Disable mutations (e.g. leader date lock / teacher edit lock). */
  disabled?: boolean;
  /** Show Telegram copy & phone call buttons inside detail modal. */
  showContactActions?: boolean;
  /** Optional subtitle inside the modal (e.g. date/session). */
  contextLabel?: string;
  onSetStudentStatus?: (studentId: string, status: AttendanceStatus) => void;
  onSetStudentNote?: (studentId: string, note: string) => void;
  onCopyGuardianAlert?: (studentName: string, status: AttendanceStatus) => void;
  onOpenSeatingChart?: () => void;
  onSwitchToList?: () => void;
  noteSummaryByStudent?: Map<string, StudentNoteSummary>;
  onOpenStudentNotes?: (student: Student) => void;
  onQuickTagStudent?: (student: Student, tagKey: StudentNoteTagKey) => Promise<void>;
  notesReadOnly?: boolean;
}

/** One-tap fastest roll-call cycle: present (✓) -> absent (A) -> permission (P) -> present (✓). */
function nextCycleStatus(cur: SeatingAttendanceStatus): AttendanceStatus {
  if (cur === 'present' || cur === 'none') return 'absent';
  if (cur === 'absent') return 'permission';
  return 'present';
}

function getAttendanceCellClasses(status: SeatingAttendanceStatus): {
  cell: string;
  badge: string;
  badgeText: string;
} {
  if (status === 'absent') {
    return {
      cell: 'ring-2 ring-inset ring-rose-500 bg-rose-50/80 hover:bg-rose-100/70',
      badge: 'bg-rose-600 text-white',
      badgeText: 'A',
    };
  }
  if (status === 'permission') {
    return {
      cell: 'ring-2 ring-inset ring-amber-400 bg-amber-50/80 hover:bg-amber-100/70',
      badge: 'bg-amber-500 text-white',
      badgeText: 'P',
    };
  }
  if (status === 'none') {
    return {
      cell: 'bg-slate-50/80 hover:bg-slate-100/80',
      badge: 'bg-slate-200 text-slate-500',
      badgeText: '·',
    };
  }
  return {
    cell: 'bg-white hover:bg-indigo-50/70',
    badge: 'bg-emerald-100 text-emerald-700',
    badgeText: '✓',
  };
}

export const AttendanceSeatingGrid: React.FC<AttendanceSeatingGridProps> = ({
  activeClass,
  classStudents,
  getEntry,
  readOnly = false,
  disabled = false,
  showContactActions = false,
  contextLabel,
  onSetStudentStatus,
  onSetStudentNote,
  onCopyGuardianAlert,
  onOpenSeatingChart,
  onSwitchToList,
  noteSummaryByStudent,
  onOpenStudentNotes,
  onQuickTagStudent,
  notesReadOnly = false,
}) => {
  // Default to student view (board & teacher desk at top, row 1 at top)
  const [perspective, setPerspective] = useState<'teacher' | 'student'>('student');
  // Show student photos by default, matching SeatingChartView
  const [showPhotos, setShowPhotos] = useState<boolean>(true);
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null);
  const [quickTagSavingKey, setQuickTagSavingKey] = useState<StudentNoteTagKey | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const rawMap = activeClass.seatingMap || {};
  const seatingRows = clampSeatingRows(activeClass.seatingRows);
  const config = useMemo(() => getSeatingConfig(rawMap), [rawMap]);
  const hiddenDeskSet = useMemo(() => new Set(config.hiddenDesks), [config.hiddenDesks]);
  const tripleDeskSet = useMemo(() => new Set(config.tripleDesks), [config.tripleDesks]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    classStudents.forEach((s) => map.set(s.id, s));
    return map;
  }, [classStudents]);

  const { seatedIds, hasAnySeated } = useMemo(() => {
    const ids = new Set<string>();
    for (let r = 0; r < seatingRows; r++) {
      for (let c = 0; c < 4; c++) {
        if (hiddenDeskSet.has(getDeskKey(r, c))) continue;
        const sides = getDeskSides(tripleDeskSet, r, c, 'student');
        for (const side of sides) {
          const occId = getSeatOccupantId(rawMap, r, c, side);
          if (occId && studentById.has(occId)) {
            ids.add(occId);
          }
        }
      }
    }
    return { seatedIds: ids, hasAnySeated: ids.size > 0 };
  }, [rawMap, seatingRows, hiddenDeskSet, tripleDeskSet, studentById]);

  const unassignedStudents = useMemo(
    () => classStudents.filter((s) => !seatedIds.has(s.id)),
    [classStudents, seatedIds]
  );

  // Perspective-adjusted indices (matches SeatingChartView exactly)
  const displayRows = useMemo(
    () =>
      perspective === 'student'
        ? Array.from({ length: seatingRows }, (_, i) => i)
        : Array.from({ length: seatingRows }, (_, i) => seatingRows - 1 - i),
    [perspective, seatingRows]
  );
  const displayCols = useMemo(
    () => (perspective === 'student' ? [0, 1, 2, 3] : [3, 2, 1, 0]),
    [perspective]
  );
  const visualDeskPos: TeacherDeskPosition =
    perspective === 'student'
      ? config.deskPos
      : config.deskPos === 'left'
      ? 'right'
      : config.deskPos === 'right'
      ? 'left'
      : 'center';
  const visualDoorSide: DoorSidePosition =
    perspective === 'student'
      ? config.doorSide
      : config.doorSide === 'left'
      ? 'right'
      : 'left';
  const visualWinLeft = perspective === 'student' ? config.winLeft : config.winRight;
  const visualWinRight = perspective === 'student' ? config.winRight : config.winLeft;

  const canInteract = !readOnly && !disabled;

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleSeatPointerDown = (studentId: string) => {
    longPressTriggeredRef.current = false;
    cancelLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setDetailStudentId(studentId);
    }, 520);
  };

  const handleSeatClick = (studentId: string) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (readOnly) {
      setDetailStudentId(studentId);
      return;
    }
    if (disabled || !onSetStudentStatus) return;
    const cur = getEntry(studentId).status;
    onSetStudentStatus(studentId, nextCycleStatus(cur));
  };

  const renderTeacherDeskAndBoard = () => {
    const deskAlignCls =
      visualDeskPos === 'left'
        ? 'justify-start'
        : visualDeskPos === 'right'
        ? 'justify-end'
        : 'justify-center';

    const teacherDeskNode = (
      <div className={`flex ${deskAlignCls} w-full`}>
        <div className="inline-flex items-center gap-2 rounded-xl border-2 border-amber-500/80 bg-amber-50 px-4 py-1.5 text-xs font-extrabold text-amber-950 shadow-2xs">
          <UserCheck className="h-3.5 w-3.5 text-amber-700 shrink-0" />
          <span>តុគ្រូ{activeClass.homeroomTeacher ? ` • ${activeClass.homeroomTeacher}` : ''}</span>
        </div>
      </div>
    );

    const boardNode = (
      <div className="rounded-xl bg-gradient-to-r from-emerald-900 via-teal-800 to-emerald-900 py-2 px-4 text-center text-xs font-extrabold text-white shadow-xs border-b-4 border-amber-700/70">
        ក្ដារខៀន (មុខថ្នាក់) — {perspective === 'student' ? 'ទិដ្ឋភាពសិស្ស' : 'ទិដ្ឋភាពគ្រូ (ត្រឡប់ 180°)'}
      </div>
    );

    return perspective === 'student' ? (
      <div className="space-y-2">
        {boardNode}
        {teacherDeskNode}
      </div>
    ) : (
      <div className="space-y-2">
        {teacherDeskNode}
        {boardNode}
      </div>
    );
  };

  const renderSeatButton = (
    seatKey: string,
    stu: Student,
    seed: number,
    tripleSeat = false,
    standalone = false
  ) => {
    const { status, note } = getEntry(stu.id);
    const sty = getAttendanceCellClasses(status);
    const hasNote = Boolean(note && note.trim());
    const isLeaderStu =
      stu.role === 'ប្រធានថ្នាក់' || stu.role === 'អនុប្រធានទី១' || stu.role === 'អនុប្រធានទី២';
    const noteSum = noteSummaryByStudent?.get(stu.id);

    return (
      <div
        key={seatKey}
        style={{ WebkitTouchCallout: 'none' }}
        onPointerDown={() => handleSeatPointerDown(stu.id)}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onClick={() => handleSeatClick(stu.id)}
        title={`${stu.fullNameKh}${hasNote ? ` — ${note}` : ''}`}
        className={`relative flex flex-col items-center justify-center ${
          tripleSeat ? 'p-1' : 'p-1.5'
        } text-center min-w-0 min-h-[68px] select-none transition ${sty.cell} ${
          standalone ? 'rounded-xl border border-slate-200 shadow-2xs' : ''
        } ${canInteract ? 'cursor-pointer active:scale-[0.97]' : readOnly ? 'cursor-pointer' : 'opacity-80'}`}
      >
        {/* Leader amber indicator dot (identical to SeatingChartView) */}
        {isLeaderStu && (
          <span
            className="absolute top-1 left-1 h-2 w-2 rounded-full bg-amber-400 ring-1 ring-amber-600"
            title={stu.role}
          />
        )}

        {/* Attendance status badge */}
        <span
          className={`absolute top-1 right-1 rounded px-1 text-[8.5px] font-extrabold leading-4 ${sty.badge}`}
        >
          {sty.badgeText}
        </span>

        {showPhotos && (
          <img
            src={resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender, seed)}
            alt={stu.fullNameKh}
            draggable={false}
            className="h-8 w-8 rounded-md object-cover mb-0.5 shrink-0 border border-slate-200 pointer-events-none"
          />
        )}

        <p className="text-[10.5px] font-bold text-slate-900 leading-tight w-full break-words">
          {stu.fullNameKh}
        </p>

        {noteSum && (
          <StudentNoteTagBadge
            note={noteSum.latest}
            count={noteSum.count}
            size="xs"
            maxLabelWidthClass="max-w-[64px]"
            className="mt-0.5"
          />
        )}

        {isLeaderStu && (
          <span className="text-[8.5px] font-bold text-amber-700 truncate max-w-full">
            {stu.role}
          </span>
        )}

        {!readOnly && status !== 'present' && status !== 'none' && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setDetailStudentId(stu.id);
            }}
            className="mt-1 inline-flex max-w-full items-center justify-center gap-0.5 rounded bg-white/90 hover:bg-white border border-black/10 px-1.5 py-0.5 text-[9px] font-bold text-slate-700 truncate"
          >
            <MessageSquare className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{hasNote ? note : 'មូលហេតុ'}</span>
          </button>
        )}

        {readOnly && hasNote && (
          <span className="mt-0.5 text-[8.5px] font-semibold text-slate-600 truncate max-w-full">
            ✎ {note}
          </span>
        )}
      </div>
    );
  };

  const detailStudent = detailStudentId ? studentById.get(detailStudentId) || null : null;
  const detailEntry: { status: SeatingAttendanceStatus; note?: string } = detailStudent
    ? getEntry(detailStudent.id)
    : { status: 'present', note: '' };
  const detailPhone = detailStudent ? getStudentPrimaryContactPhone(detailStudent) : '';

  if (classStudents.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
        មិនទាន់មានសិស្សនៅក្នុង {activeClass.name} ទេ។
      </div>
    );
  }

  if (!hasAnySeated) {
    return (
      <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 p-6 text-center space-y-3">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
          <Grid className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-extrabold text-slate-900">
            មិនទាន់បានរៀបប្លង់តុសម្រាប់ {activeClass.name} ទេ
          </p>
          <p className="text-xs text-slate-600">
            សូមរៀបទីតាំងអង្គុយសិស្សក្នុង «ប្លង់តុ» ជាមុនសិន ដើម្បីអាចចុះវត្តមានតាមប្លង់តុបាន។
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onOpenSeatingChart && (
            <button
              type="button"
              onClick={onOpenSeatingChart}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs"
            >
              <Grid className="h-3.5 w-3.5" /> បើកប្លង់តុ
            </button>
          )}
          {onSwitchToList && (
            <button
              type="button"
              onClick={onSwitchToList}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700"
            >
              <List className="h-3.5 w-3.5" /> ប្រើទម្រង់បញ្ជី
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar: Legend + Perspective Flip + Photo Toggle */}
      <div className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold text-slate-600 min-w-0">
          {!readOnly ? (
            <span className="rounded-lg bg-indigo-50 px-2 py-1 text-indigo-800 border border-indigo-200">
              ចុចប៉ះម្ដងប្ដូរ៖ ✓ → A → P → ✓
            </span>
          ) : (
            <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
              ប្លង់តុវត្តមាន (Read-Only)
            </span>
          )}
          <span className="text-slate-400 hidden sm:inline">• ចុចសង្កត់ ឬ «មូលហេតុ» ដើម្បីកត់ចំណាំ</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPerspective((p) => (p === 'student' ? 'teacher' : 'student'))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            title="ត្រឡប់ទិសមើល"
          >
            <FlipVertical2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
            {perspective === 'student' ? 'ទិសសិស្ស' : 'ទិសគ្រូ'}
          </button>

          <button
            type="button"
            onClick={() => setShowPhotos((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition ${
              showPhotos
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Image className="h-3.5 w-3.5 shrink-0" />
            រូបភាព
          </button>
        </div>
      </div>

      {/* Scroll-guarded Seating Grid matching SeatingChartView 2D layout verbatim */}
      <div className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-4 shadow-xs">
        <div className="w-full max-w-full overflow-x-auto pb-1">
          <div className="min-w-[820px] space-y-3">
            {perspective === 'student' && renderTeacherDeskAndBoard()}

            <div className="flex items-stretch gap-2">
              {/* Left Side Wall (Configurable Windows + Optional Door) */}
              <div className="w-8 rounded-xl border border-slate-200 bg-slate-50/80 py-2 px-1 flex flex-col items-center justify-between gap-2 shrink-0">
                {visualDoorSide === 'left' && perspective === 'student' && (
                  <div className="rounded-md border border-emerald-400 bg-emerald-100 px-0.5 py-2 text-[9px] font-extrabold text-emerald-800">
                    <span className="[writing-mode:vertical-rl]">🚪 ទ្វារ</span>
                  </div>
                )}
                <div className="flex-1 flex flex-col items-center justify-evenly gap-2 w-full">
                  {Array.from({ length: visualWinLeft }).map((_, wIdx) => (
                    <div
                      key={wIdx}
                      title={`បង្អួចឆ្វេង ${wIdx + 1}`}
                      className="w-3.5 h-10 rounded-sm border-2 border-sky-500 bg-gradient-to-b from-sky-200 via-sky-100 to-cyan-200 shadow-2xs flex flex-col justify-center"
                    >
                      <span className="h-px w-full bg-sky-500/70" />
                    </div>
                  ))}
                  {visualWinLeft === 0 && (
                    <span className="text-[8px] font-bold text-slate-300 [writing-mode:vertical-rl]">ជញ្ជាំង</span>
                  )}
                </div>
                {visualDoorSide === 'left' && perspective === 'teacher' && (
                  <div className="rounded-md border border-emerald-400 bg-emerald-100 px-0.5 py-2 text-[9px] font-extrabold text-emerald-800">
                    <span className="[writing-mode:vertical-rl] rotate-180">🚪 ទ្វារ</span>
                  </div>
                )}
              </div>

              {/* 4 Columns × seatingRows Paired/Triple Desks */}
              <div className="flex-1 space-y-2 min-w-0">
                <div className="grid grid-cols-4 gap-3 text-center">
                  {displayCols.map((colIdx) => (
                    <div
                      key={colIdx}
                      className="rounded-lg bg-slate-100 border border-slate-200 py-1 text-[11px] font-extrabold text-slate-700"
                    >
                      ជួរទី {colIdx + 1}
                    </div>
                  ))}
                </div>

                {displayRows.map((r) => (
                  <div key={r} className="grid grid-cols-4 gap-3">
                    {displayCols.map((c) => {
                      const dk = getDeskKey(r, c);
                      const isHidden = hiddenDeskSet.has(dk);
                      const isTriple = tripleDeskSet.has(dk);
                      if (isHidden) {
                        return (
                          <div
                            key={dk}
                            className="rounded-xl border border-dashed border-slate-200 bg-slate-50/40 min-h-[76px] flex flex-col items-center justify-center gap-1 p-2 text-center"
                          >
                            <span className="text-[9.5px] font-bold text-slate-300">
                              គ្មានតុ ({r + 1}-{c + 1})
                            </span>
                          </div>
                        );
                      }

                      const sides = getDeskSides(tripleDeskSet, r, c, perspective);
                      return (
                        <div
                          key={dk}
                          className={`rounded-xl border bg-white overflow-hidden shadow-2xs ${
                            isTriple ? 'border-purple-300 ring-1 ring-purple-200/70' : 'border-slate-300'
                          }`}
                        >
                          <div
                            className={`border-b px-1.5 py-0.5 flex items-center justify-between gap-1 text-[9.5px] font-bold ${
                              isTriple
                                ? 'border-purple-200 bg-purple-50/80 text-purple-900'
                                : 'border-slate-200 bg-slate-50 text-slate-500'
                            }`}
                          >
                            <span className="truncate">
                              តុ {r + 1}{isTriple ? ' (៣)' : ''}
                            </span>
                          </div>
                          <div
                            className={`grid ${
                              isTriple ? 'grid-cols-3' : 'grid-cols-2'
                            } divide-x divide-slate-200`}
                          >
                            {sides.map((side) => {
                              const seatKey = `${r}-${c}-${side}`;
                              const occId = getSeatOccupantId(rawMap, r, c, side);
                              const stu = occId ? studentById.get(occId) : null;
                              const label =
                                side === 'L' ? 'ឆ្វេង' : side === 'M' ? 'កណ្ដាល' : 'ស្ដាំ';
                              if (!stu) {
                                return (
                                  <div
                                    key={seatKey}
                                    className="flex min-h-[68px] items-center justify-center bg-slate-50/70 p-1.5 text-[9.5px] font-semibold text-slate-400"
                                  >
                                    {label}
                                  </div>
                                );
                              }
                              return renderSeatButton(seatKey, stu, r * 10 + c, isTriple, false);
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Right Side Wall (Configurable Windows + Optional Door) */}
              <div className="w-8 rounded-xl border border-slate-200 bg-slate-50/80 py-2 px-1 flex flex-col items-center justify-between gap-2 shrink-0">
                {visualDoorSide === 'right' && perspective === 'student' && (
                  <div className="rounded-md border border-emerald-400 bg-emerald-100 px-0.5 py-2 text-[9px] font-extrabold text-emerald-800">
                    <span className="[writing-mode:vertical-rl]">🚪 ទ្វារ</span>
                  </div>
                )}
                <div className="flex-1 flex flex-col items-center justify-evenly gap-2 w-full">
                  {Array.from({ length: visualWinRight }).map((_, wIdx) => (
                    <div
                      key={wIdx}
                      title={`បង្អួចស្ដាំ ${wIdx + 1}`}
                      className="w-3.5 h-10 rounded-sm border-2 border-sky-500 bg-gradient-to-b from-sky-200 via-sky-100 to-cyan-200 shadow-2xs flex flex-col justify-center"
                    >
                      <span className="h-px w-full bg-sky-500/70" />
                    </div>
                  ))}
                  {visualWinRight === 0 && (
                    <span className="text-[8px] font-bold text-slate-300 [writing-mode:vertical-rl]">ជញ្ជាំង</span>
                  )}
                </div>
                {visualDoorSide === 'right' && perspective === 'teacher' && (
                  <div className="rounded-md border border-emerald-400 bg-emerald-100 px-0.5 py-2 text-[9px] font-extrabold text-emerald-800">
                    <span className="[writing-mode:vertical-rl] rotate-180">🚪 ទ្វារ</span>
                  </div>
                )}
              </div>
            </div>

            {perspective === 'teacher' && renderTeacherDeskAndBoard()}
          </div>
        </div>
        <p className="mt-1.5 text-center text-[10px] text-slate-400 lg:hidden">
          ← អូសឆ្វេង/ស្ដាំ ដើម្បីមើលតុទាំង ៤ ជួរ →
        </p>
      </div>

      {/* Unassigned Students Tray (never miss a student who hasn't been seated yet) */}
      {unassignedStudents.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold text-amber-950">
              សិស្សមិនទាន់មានតុ ({unassignedStudents.length} នាក់)
            </h4>
            {onOpenSeatingChart && (
              <button
                type="button"
                onClick={onOpenSeatingChart}
                className="text-[11px] font-bold text-indigo-700 hover:underline"
              >
                រៀបចូលប្លង់តុ →
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {unassignedStudents.map((stu, idx) =>
              renderSeatButton(`unassigned-${stu.id}`, stu, idx, false, true)
            )}
          </div>
        </div>
      )}

      {/* Mobile-Safe Student Attendance Detail / Note Modal (.ks-modal-backdrop z-[60]) */}
      {detailStudent && (
        <div
          className="ks-modal-backdrop"
          onClick={() => setDetailStudentId(null)}
        >
          <div
            className="ks-modal-sheet max-w-md w-full p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={resolveStudentAvatarUrl(
                    detailStudent.photoUrl,
                    detailStudent.fullNameKh,
                    detailStudent.gender
                  )}
                  alt={detailStudent.fullNameKh}
                  className="h-11 w-11 rounded-2xl object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 truncate">
                    {detailStudent.fullNameKh}
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {detailStudent.gender} • {detailStudent.studentCode}
                    {contextLabel ? ` • ${contextLabel}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailStudentId(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!readOnly && onSetStudentStatus ? (
              <div className="grid grid-cols-3 gap-2">
                {(['present', 'absent', 'permission'] as AttendanceStatus[]).map((st) => {
                  const active = detailEntry.status === st;
                  const cfg = ATTENDANCE_STATUS_MAP[st];
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={disabled}
                      onClick={() => onSetStudentStatus(detailStudent.id, st)}
                      className={`rounded-xl border px-2 py-2.5 text-xs font-extrabold transition disabled:opacity-50 ${
                        active
                          ? `${cfg.color} border-transparent shadow-sm`
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {cfg.code} • {cfg.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-800">
                ស្ថានភាព៖{' '}
                {detailEntry.status === 'absent'
                  ? 'អត់ច្បាប់ (A)'
                  : detailEntry.status === 'permission'
                  ? 'សុំច្បាប់ (P)'
                  : detailEntry.status === 'present'
                  ? 'មករៀន (✓)'
                  : 'មិនទាន់ស្រង់'}
              </div>
            )}

            {!readOnly && onSetStudentNote ? (
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-600">
                  មូលហេតុ / កំណត់សម្គាល់
                </label>
                <input
                  type="text"
                  disabled={disabled}
                  value={detailEntry.note || ''}
                  onChange={(e) => onSetStudentNote(detailStudent.id, e.target.value)}
                  placeholder="ឧ. ឈឺ, មានធុរៈគ្រួសារ..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-60"
                />
              </div>
            ) : (
              detailEntry.note && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  មូលហេតុ៖ <strong>{detailEntry.note}</strong>
                </div>
              )
            )}

            {showContactActions &&
              detailEntry.status !== 'present' &&
              detailEntry.status !== 'none' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {onCopyGuardianAlert && (
                    <button
                      type="button"
                      onClick={() =>
                        onCopyGuardianAlert(
                          detailStudent.fullNameKh,
                          detailEntry.status as AttendanceStatus
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs font-extrabold text-sky-800"
                    >
                      <Copy className="h-3.5 w-3.5" /> ចម្លងសារ Telegram
                    </button>
                  )}
                  {detailPhone && (
                    <a
                      href={`tel:${detailPhone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-extrabold text-emerald-800"
                    >
                      <Phone className="h-3.5 w-3.5" /> {detailPhone}
                    </a>
                  )}
                </div>
              )}

            {(onOpenStudentNotes || onQuickTagStudent) && (() => {
              const ns = noteSummaryByStudent?.get(detailStudent.id);
              const handleQuick = async (tagKey: StudentNoteTagKey) => {
                if (!onQuickTagStudent || notesReadOnly || quickTagSavingKey) return;
                setQuickTagSavingKey(tagKey);
                try {
                  await onQuickTagStudent(detailStudent, tagKey);
                } finally {
                  setQuickTagSavingKey(null);
                }
              };
              return (
                <div className="no-print rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-700 min-w-0">
                      <StickyNote className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span className="truncate">ការវាយតម្លៃសិស្សរួម</span>
                    </span>
                    {onOpenStudentNotes && (
                      <button
                        type="button"
                        onClick={() => {
                          const stu = detailStudent;
                          setDetailStudentId(null);
                          onOpenStudentNotes(stu);
                        }}
                        className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50 shrink-0"
                      >
                        បើក Note ({ns?.count || 0})
                      </button>
                    )}
                  </div>
                  {ns && (
                    <div>
                      <StudentNoteTagBadge
                        note={ns.latest}
                        count={ns.count}
                        maxLabelWidthClass="max-w-[140px]"
                      />
                    </div>
                  )}
                  {onQuickTagStudent && !notesReadOnly && (
                    <div className="flex flex-wrap gap-1">
                      {STUDENT_NOTE_TAGS.filter((t) => t.key !== 'other').map((tag) => {
                        const isActive = ns?.latest.tagKey === tag.key;
                        const isSavingThis = quickTagSavingKey === tag.key;
                        return (
                          <button
                            key={tag.key}
                            type="button"
                            disabled={Boolean(quickTagSavingKey)}
                            onClick={() => void handleQuick(tag.key)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold transition hover:opacity-90 disabled:opacity-50 ${
                              isActive ? tag.activeClass : tag.badgeClass
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                isActive ? 'bg-white' : tag.dotClass
                              }`}
                            />
                            <span>{isSavingThis ? '...' : tag.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            <button
              type="button"
              onClick={() => setDetailStudentId(null)}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white"
            >
              រួចរាល់
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
