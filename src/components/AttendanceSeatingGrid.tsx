import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  FlipVertical2,
  Grid,
  Image,
  List,
  MessageSquare,
  Phone,
  X,
} from 'lucide-react';
import {
  AttendanceStatus,
  Classroom,
  Student,
} from '../types';
import {
  ATTENDANCE_STATUS_MAP,
  getStudentPrimaryContactPhone,
  resolveStudentAvatarUrl,
} from '../utils/constants';
import {
  clampSeatingRows,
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
}

/** One-tap fastest roll-call cycle: present (✓) -> absent (A) -> permission (P) -> present (✓). */
function nextCycleStatus(cur: SeatingAttendanceStatus): AttendanceStatus {
  if (cur === 'present' || cur === 'none') return 'absent';
  if (cur === 'absent') return 'permission';
  return 'present';
}

function getShortDisplayName(fullNameKh: string): string {
  const parts = (fullNameKh || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  return parts[parts.length - 1];
}

function getStatusClasses(status: SeatingAttendanceStatus): {
  card: string;
  badge: string;
  badgeText: string;
} {
  if (status === 'absent') {
    return {
      card: 'border-rose-400 bg-rose-50 text-rose-950 shadow-xs ring-1 ring-rose-300',
      badge: 'bg-rose-600 text-white',
      badgeText: 'A',
    };
  }
  if (status === 'permission') {
    return {
      card: 'border-amber-400 bg-amber-50 text-amber-950 shadow-xs ring-1 ring-amber-300',
      badge: 'bg-amber-500 text-white',
      badgeText: 'P',
    };
  }
  if (status === 'none') {
    return {
      card: 'border-slate-200 bg-slate-50 text-slate-600',
      badge: 'bg-slate-200 text-slate-500',
      badgeText: '·',
    };
  }
  return {
    card: 'border-emerald-200/90 bg-white text-slate-900 hover:border-emerald-400 hover:bg-emerald-50/40',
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
}) => {
  const [perspective, setPerspective] = useState<'teacher' | 'student'>('teacher');
  const [showPhotos, setShowPhotos] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : false
  );
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null);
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

  const renderBoardAndDesk = () => (
    <div className="space-y-1.5 px-1">
      <div className="flex items-center justify-center rounded-xl border border-emerald-700/30 bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-800 py-1.5 px-3 text-[11px] font-extrabold text-white shadow-xs">
        ក្តារខៀន (មុខថ្នាក់)
      </div>
      <div
        className={`flex ${
          visualDeskPos === 'left'
            ? 'justify-start'
            : visualDeskPos === 'right'
            ? 'justify-end'
            : 'justify-center'
        }`}
      >
        <div className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-1 text-[10px] font-extrabold text-amber-950 shadow-2xs">
          តុគ្រូ
        </div>
      </div>
    </div>
  );

  const renderSeatButton = (stu: Student, compact = false) => {
    const { status, note } = getEntry(stu.id);
    const sty = getStatusClasses(status);
    const hasNote = Boolean(note && note.trim());
    const avatarUrl = showPhotos
      ? resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender)
      : '';
    const shortName = getShortDisplayName(stu.fullNameKh);

    return (
      <div
        key={stu.id}
        className={`relative flex flex-col justify-between rounded-xl border transition select-none min-w-0 ${sty.card} ${
          compact ? 'px-2 py-1.5' : 'p-1.5'
        } ${canInteract ? 'active:scale-[0.96] cursor-pointer' : readOnly ? 'cursor-pointer' : 'opacity-80'}`}
        onPointerDown={() => handleSeatPointerDown(stu.id)}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onClick={() => handleSeatClick(stu.id)}
        title={`${stu.fullNameKh}${hasNote ? ` — ${note}` : ''}`}
      >
        <div className="flex items-start justify-between gap-1 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            {showPhotos && (
              <img
                src={avatarUrl}
                alt={stu.fullNameKh}
                className="h-6 w-6 rounded-md object-cover border border-white shadow-2xs shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold leading-tight truncate">
                {compact ? stu.fullNameKh : shortName}
              </p>
              {!compact && (
                <p className="text-[9px] text-slate-500 leading-tight truncate">
                  {stu.gender === 'ស្រី' ? 'ស' : 'ប'}
                  {hasNote ? ' • ✎' : ''}
                </p>
              )}
            </div>
          </div>
          <span
            className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md px-1 text-[10px] font-extrabold shrink-0 ${sty.badge}`}
          >
            {sty.badgeText}
          </span>
        </div>

        {/* Dedicated small note/detail button so users don't need to rely on long-press alone */}
        {!readOnly && status !== 'present' && status !== 'none' && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setDetailStudentId(stu.id);
            }}
            className="mt-1 flex items-center justify-center gap-1 rounded-md bg-white/80 hover:bg-white border border-black/10 px-1 py-0.5 text-[9.5px] font-bold text-slate-700 w-full truncate"
          >
            <MessageSquare className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{hasNote ? note : 'សរសេរមូលហេតុ'}</span>
          </button>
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
          <span className="text-slate-400 hidden sm:inline">• ចុចសង្កត់ ឬ ✎ ដើម្បីសរសេរមូលហេតុ</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPerspective((p) => (p === 'teacher' ? 'student' : 'teacher'))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            title="ត្រឡប់ទិសមើល"
          >
            <FlipVertical2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
            {perspective === 'teacher' ? 'ទិសគ្រូ' : 'ទិសសិស្ស'}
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

      {/* Scroll-guarded Seating Grid (never causes horizontal overflow on 360px phones) */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2 sm:p-3 shadow-xs">
        <div className="w-full max-w-full overflow-x-auto pb-1">
          <div className="min-w-[540px] space-y-2">
            {perspective === 'student' && renderBoardAndDesk()}

            <div className="space-y-1.5">
              {displayRows.map((r) => (
                <div key={r} className="flex items-stretch gap-1.5">
                  <div className="flex w-5 shrink-0 items-center justify-center rounded-lg bg-slate-200/70 text-[10px] font-extrabold text-slate-600">
                    {r + 1}
                  </div>
                  <div className="grid flex-1 grid-cols-4 gap-1.5">
                    {displayCols.map((c) => {
                      const deskKey = getDeskKey(r, c);
                      if (hiddenDeskSet.has(deskKey)) {
                        return (
                          <div
                            key={deskKey}
                            className="rounded-xl border border-dashed border-slate-200/70 bg-transparent min-h-[48px]"
                          />
                        );
                      }
                      const sides = getDeskSides(tripleDeskSet, r, c, perspective);
                      return (
                        <div
                          key={deskKey}
                          className={`grid gap-1 rounded-xl border border-slate-300/70 bg-white/60 p-1 ${
                            sides.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                          }`}
                        >
                          {sides.map((side) => {
                            const occId = getSeatOccupantId(rawMap, r, c, side);
                            const stu = occId ? studentById.get(occId) : undefined;
                            if (!stu) {
                              return (
                                <div
                                  key={`${deskKey}-${side}`}
                                  className="flex min-h-[42px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 text-[9px] text-slate-300"
                                >
                                  ទទេ
                                </div>
                              );
                            }
                            return renderSeatButton(stu);
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {perspective === 'teacher' && renderBoardAndDesk()}
          </div>
        </div>
        <p className="mt-1.5 text-center text-[10px] text-slate-400 sm:hidden">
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
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
            {unassignedStudents.map((stu) => renderSeatButton(stu, true))}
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
