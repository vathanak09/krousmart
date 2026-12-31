import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Box,
  Check,
  DoorOpen,
  Eye,
  FlipVertical2,
  Grid,
  Info,
  Layers,
  MapPin,
  Orbit,
  Pause,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Shuffle,
  StickyNote,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ActiveSession, AppDatabase, AttendanceStatus, Classroom, Student, StudentNote, StudentNoteTagKey } from '../types';
import {
  ATTENDANCE_STATUS_MAP,
  calculateAgeFromDob,
  composeKhmerLocation,
  formatIsoDobToDmy,
  resolveStudentAvatarUrl,
} from '../utils/constants';
import {
  applySeatingPreset,
  AutoArrangeMode,
  buildAutoArrangedSeats,
  clampSeatingRows,
  clampWindowCount,
  clearDeskSeats,
  clearPureSeatsPreservingMeta,
  DoorSidePosition,
  extractPureSeats,
  getDeskKey,
  getDeskSides,
  getSeatOccupantId,
  getSeatingConfig,
  MAX_SEATING_PRESETS,
  resolveSeatValue,
  SEATING_DESK_COLS,
  SEATING_MAX_WINDOWS,
  SeatingPreset,
  SeatSide,
  setSeatMapValue,
  TeacherDeskPosition,
  withSeatingConfig,
} from '../utils/seatingLayout';
import { OfficialSchoolHeader } from './OfficialSchoolHeader';
import { SaveStudentNoteInput, StudentNotesModal } from './StudentNotesModal';
import { StudentNoteTagBadge } from './StudentNoteTagBadge';
import {
  getNoteDisplayLabel,
  getNoteSummaryByStudent,
  getNoteTagMeta,
  STUDENT_NOTE_TAGS,
} from '../utils/studentNotes';
import { PhotoViewerModal } from './ui/PhotoViewerModal';
import { AppSelect } from './ui/SystemControls';

interface SeatingChartViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  onSelectClass?: (classId: string) => void;
  onUpdateClassroom: (classroom: Classroom) => void;
  studentNotes?: StudentNote[];
  onSaveStudentNote?: (input: SaveStudentNoteInput) => Promise<boolean>;
  onDeleteStudentNote?: (note: StudentNote) => Promise<boolean>;
  notesMissingTable?: boolean;
  notesReadOnly?: boolean;
}

type PerspectiveMode = 'student' | 'teacher';
type ViewMode = '2d' | '3d';
type InfoDensity = 'compact' | 'standard' | 'detailed';

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const MIN_ZOOM_3D = 0.45;
const MAX_ZOOM_3D = 2.0;
const clampZoom3d = (z: number) => Math.max(MIN_ZOOM_3D, Math.min(MAX_ZOOM_3D, Number(z.toFixed(3))));

function formatSeatLabel(seatKey: string): string {
  const parts = seatKey.split('-');
  const r = Number(parts[0]);
  const c = Number(parts[1]);
  const side =
    parts[2] === 'R'
      ? 'ស្ដាំ'
      : parts[2] === 'M'
      ? 'កណ្ដាល'
      : parts[2] === 'L'
      ? 'ឆ្វេង'
      : '';
  if (!Number.isFinite(r) || !Number.isFinite(c)) return seatKey;
  return side ? `តុ ${r + 1}-${c + 1} (${side})` : `តុ ${r + 1}-${c + 1}`;
}

type PickerFilterMode = 'all' | 'unassigned' | 'boy' | 'girl';

export const SeatingChartView: React.FC<SeatingChartViewProps> = ({
  db,
  activeClass,
  session,
  onSelectClass,
  onUpdateClassroom,
  studentNotes = [],
  onSaveStudentNote,
  onDeleteStudentNote,
  notesMissingTable = false,
  notesReadOnly = false,
}) => {
  const isManager = session.role === 'admin' || session.role === 'teacher';
  const isLeader = session.role === 'class_leader';
  const canEdit = isManager || isLeader;
  const isRestrictedViewer =
    session.role === 'class_leader' || session.role === 'student' || session.role === 'guest';
  const isGuest = session.role === 'guest';

  const [perspective, setPerspective] = useState<PerspectiveMode>('student');
  const [viewMode, setViewMode] = useState<ViewMode>('2d');
  const [infoDensity, setInfoDensity] = useState<InfoDensity>('standard');
  const [showAttendanceRing, setShowAttendanceRing] = useState(true);
  const [showAssessmentTags, setShowAssessmentTags] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('krou_smart_show_note_tags');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [arrangeMode, setArrangeMode] = useState<AutoArrangeMode>('order');
  const [notesModalStudent, setNotesModalStudent] = useState<Student | null>(null);
  const [quickTagSavingKey, setQuickTagSavingKey] = useState<StudentNoteTagKey | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('krou_smart_show_note_tags', showAssessmentTags ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, [showAssessmentTags]);

  const noteSummaryMap = useMemo(
    () => (isManager ? getNoteSummaryByStudent(studentNotes) : new Map()),
    [isManager, studentNotes]
  );

  const handleQuickTag = async (stu: Student, tagKey: StudentNoteTagKey) => {
    if (!onSaveStudentNote || notesReadOnly || quickTagSavingKey) return;
    setQuickTagSavingKey(tagKey);
    try {
      await onSaveStudentNote({
        classId: stu.classId,
        studentId: stu.id,
        tagKey,
        customTag: '',
        subjectId: '',
        content: '',
        source: 'seating',
      });
    } finally {
      setQuickTagSavingKey(null);
    }
  };

  // Seat editing, swap mode & inspection modals
  const [swapSourceSeatKey, setSwapSourceSeatKey] = useState<string | null>(null);
  const [pickerSeatKey, setPickerSeatKey] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerFilter, setPickerFilter] = useState<PickerFilterMode>('all');
  const pickerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [viewingStudent, setViewingStudent] = useState<Student | null>(null);
  const [viewingSeatKey, setViewingSeatKey] = useState<string | null>(null);
  const [photoViewer, setPhotoViewer] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

  // Long-press gesture refs (shared across 2D & 3D seat buttons)
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<{ x: number; y: number; seatKey: string } | null>(null);
  const suppressClickRef = useRef(false);

  // Preset save modal
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Pure CSS 3D camera state (0 KB external library!)
  const [cam, setCam] = useState({ rotX: 54, rotZ: -18, zoom: 0.9 });
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [billboardEnabled, setBillboardEnabled] = useState(true);
  const [dragging3d, setDragging3d] = useState(false);
  const [wheelZooming3d, setWheelZooming3d] = useState(false);
  const stage3dRef = useRef<HTMLDivElement | null>(null);
  const camRef = useRef(cam);
  const drag3dRef = useRef<{ x: number; y: number; rotX: number; rotZ: number } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const wheelTimerRef = useRef<number | null>(null);

  useEffect(() => {
    camRef.current = cam;
  }, [cam]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2400);
  };

  useEffect(() => {
    setSwapSourceSeatKey(null);
    setPickerSeatKey(null);
    setViewingStudent(null);
    setViewingSeatKey(null);
  }, [activeClass.id]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!pickerSeatKey) return;
    setPickerSearch('');
    setPickerFilter('all');
    if (window.innerWidth >= 640) {
      const t = window.setTimeout(() => pickerSearchInputRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [pickerSeatKey]);

  useEffect(() => {
    if (!autoOrbit || viewMode !== '3d') return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      setCam((prev) => ({
        ...prev,
        rotZ: (prev.rotZ + dt * 0.025) % 360,
      }));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [autoOrbit, viewMode]);

  const classStudents = useMemo(
    () =>
      db.students.filter(
        (s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា'
      ),
    [db.students, activeClass.id]
  );

  const studentById = useMemo(
    () => new Map(db.students.filter((s) => s.classId === activeClass.id).map((s) => [s.id, s])),
    [db.students, activeClass.id]
  );

  // Today's latest attendance status per student for live classroom ring overlay
  const todayAttendanceMap = useMemo(() => {
    const todayIso = getTodayIsoLocal();
    const map = new Map<string, AttendanceStatus>();
    const todays = db.attendanceRecords
      .filter((r) => r.classId === activeClass.id && r.date === todayIso)
      .sort((a, b) => (a.recordedAt || '').localeCompare(b.recordedAt || ''));
    for (const rec of todays) {
      for (const [stuId, entry] of Object.entries(rec.entries || {})) {
        map.set(stuId, entry.status);
      }
    }
    return map;
  }, [db.attendanceRecords, activeClass.id]);

  const rawMap = activeClass.seatingMap || {};
  const seatingRows = clampSeatingRows(activeClass.seatingRows);
  const config = useMemo(() => getSeatingConfig(rawMap), [rawMap]);
  const hiddenDeskSet = useMemo(() => new Set(config.hiddenDesks), [config.hiddenDesks]);
  const tripleDeskSet = useMemo(() => new Set(config.tripleDesks), [config.tripleDesks]);

  const {
    assignedIds,
    unassignedCount,
    totalCapacity,
    studentSeatKeyMap,
    activeDesksCount,
    hiddenDeskVisibleCount,
    tripleDeskVisibleCount,
  } = useMemo(() => {
    const ids = new Set<string>();
    const stuToSeat = new Map<string, string>();
    let capacity = 0;
    let deskCount = 0;
    let hiddenCount = 0;
    let tripleCount = 0;

    for (let r = 0; r < seatingRows; r++) {
      for (let c = 0; c < SEATING_DESK_COLS; c++) {
        const dk = getDeskKey(r, c);
        if (hiddenDeskSet.has(dk)) {
          hiddenCount += 1;
          continue;
        }
        deskCount += 1;
        const sides = getDeskSides(tripleDeskSet, r, c, 'student');
        if (sides.length === 3) tripleCount += 1;
        capacity += sides.length;
        for (const side of sides) {
          const occId = getSeatOccupantId(rawMap, r, c, side);
          if (occId && studentById.has(occId)) {
            ids.add(occId);
            stuToSeat.set(occId, `${r}-${c}-${side}`);
          }
        }
      }
    }
    return {
      assignedIds: ids,
      unassignedCount: classStudents.filter((s) => !ids.has(s.id)).length,
      totalCapacity: capacity,
      studentSeatKeyMap: stuToSeat,
      activeDesksCount: deskCount,
      hiddenDeskVisibleCount: hiddenCount,
      tripleDeskVisibleCount: tripleCount,
    };
  }, [rawMap, seatingRows, studentById, classStudents, hiddenDeskSet, tripleDeskSet]);

  const pickerSeatOccupantId = pickerSeatKey ? resolveSeatValue(rawMap, pickerSeatKey) : '';
  const pickerSeatStudent = pickerSeatOccupantId ? studentById.get(pickerSeatOccupantId) : undefined;
  const swapSourceStudent = swapSourceSeatKey
    ? studentById.get(resolveSeatValue(rawMap, swapSourceSeatKey))
    : undefined;

  const pickerStudents = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return [...classStudents]
      .filter((s) => {
        if (pickerFilter === 'unassigned' && assignedIds.has(s.id)) return false;
        if (pickerFilter === 'boy' && s.gender !== 'ប្រុស') return false;
        if (pickerFilter === 'girl' && s.gender !== 'ស្រី') return false;
        if (!q) return true;
        return (
          s.fullNameKh.toLowerCase().includes(q) ||
          (s.fullNameEn || '').toLowerCase().includes(q) ||
          (s.studentCode || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aCurrent = a.id === pickerSeatOccupantId ? -1 : 0;
        const bCurrent = b.id === pickerSeatOccupantId ? -1 : 0;
        if (aCurrent !== bCurrent) return aCurrent - bCurrent;
        const aUn = assignedIds.has(a.id) ? 1 : 0;
        const bUn = assignedIds.has(b.id) ? 1 : 0;
        if (aUn !== bUn) return aUn - bUn;
        return a.fullNameKh.localeCompare(b.fullNameKh, 'km');
      });
  }, [classStudents, pickerSearch, pickerFilter, assignedIds, pickerSeatOccupantId]);

  // Perspective-adjusted indices (Teacher View rotates 180°: bottom board, flipped left<->right)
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
  const isBillboardActive = billboardEnabled && cam.rotX >= 20;

  const commitMapUpdate = (nextMap: Record<string, string>, nextRows = seatingRows) => {
    onUpdateClassroom({
      ...activeClass,
      seatingCols: SEATING_DESK_COLS,
      seatingRows: clampSeatingRows(nextRows),
      seatingMap: nextMap,
    });
  };

  const handleRowCountChange = (rows: number) => {
    if (!canEdit) return;
    commitMapUpdate({ ...rawMap }, rows);
    setSwapSourceSeatKey(null);
    setPickerSeatKey(null);
  };

  const handleDeskPosChange = (deskPos: TeacherDeskPosition) => {
    if (!canEdit) return;
    commitMapUpdate(withSeatingConfig(rawMap, { deskPos }));
  };

  const handleDoorSideChange = (doorSide: DoorSidePosition) => {
    if (!canEdit) return;
    commitMapUpdate(withSeatingConfig(rawMap, { doorSide }));
  };

  const handleWindowCountChange = (side: 'left' | 'right', nextCount: number) => {
    if (!canEdit) return;
    const clamped = clampWindowCount(nextCount);
    commitMapUpdate(
      withSeatingConfig(rawMap, side === 'left' ? { winLeft: clamped } : { winRight: clamped })
    );
  };

  const handleAutoArrange = () => {
    if (!canEdit) return;
    const { seats, rows } = buildAutoArrangedSeats(classStudents, arrangeMode, {
      hiddenDesks: config.hiddenDesks,
      tripleDesks: config.tripleDesks,
      currentRows: seatingRows,
    });
    const nextMap = withSeatingConfig(seats, {
      deskPos: config.deskPos,
      doorSide: config.doorSide,
      winLeft: config.winLeft,
      winRight: config.winRight,
      hiddenDesks: config.hiddenDesks,
      tripleDesks: config.tripleDesks,
      presets: config.presets,
    });
    commitMapUpdate(nextMap, rows);
    setSwapSourceSeatKey(null);
    setPickerSeatKey(null);
    showToast(
      arrangeMode === 'alternate_gender'
        ? 'បានរៀបប្លង់តុឆ្លាស់ប្រុស–ស្រីរួចរាល់!'
        : 'បានរៀបប្លង់តុតាមលំដាប់រួចរាល់!'
    );
  };

  const handleToggleDeskHidden = (r: number, c: number) => {
    if (!canEdit) return;
    const dk = getDeskKey(r, c);
    const nextMap = { ...rawMap };
    if (hiddenDeskSet.has(dk)) {
      const nextHidden = config.hiddenDesks.filter((k) => k !== dk);
      commitMapUpdate(withSeatingConfig(nextMap, { hiddenDesks: nextHidden }));
      showToast(`បានបន្ថែមតុ ${r + 1}-${c + 1} ចូលវិញ!`);
      return;
    }

    const sides = getDeskSides(tripleDeskSet, r, c, 'student');
    const hasOccupied = sides.some((side) => {
      const occ = getSeatOccupantId(rawMap, r, c, side);
      return Boolean(occ && studentById.has(occ));
    });
    if (
      hasOccupied &&
      !window.confirm(`លុបតុ ${r + 1}-${c + 1} មែនទេ? សិស្សដែលអង្គុយតុនេះនឹងត្រូវដកចេញ។`)
    ) {
      return;
    }

    clearDeskSeats(nextMap, r, c);
    const nextHidden = Array.from(new Set([...config.hiddenDesks, dk]));
    const nextTriple = config.tripleDesks.filter((k) => k !== dk);
    if (swapSourceSeatKey?.startsWith(`${dk}-`)) setSwapSourceSeatKey(null);
    if (pickerSeatKey?.startsWith(`${dk}-`)) setPickerSeatKey(null);
    commitMapUpdate(withSeatingConfig(nextMap, { hiddenDesks: nextHidden, tripleDesks: nextTriple }));
    showToast(`បានលុបតុ ${r + 1}-${c + 1} (គ្មានតុ)។`);
  };

  const handleRestoreAllHiddenDesks = () => {
    if (!canEdit || config.hiddenDesks.length === 0) return;
    commitMapUpdate(withSeatingConfig(rawMap, { hiddenDesks: [] }));
    showToast('បានស្ដារតុទាំងអស់ឡើងវិញ!');
  };

  const handleToggleDeskTriple = (r: number, c: number) => {
    if (!canEdit) return;
    const dk = getDeskKey(r, c);
    const isTriple = tripleDeskSet.has(dk);
    const nextMap = { ...rawMap };

    if (isTriple) {
      const midOcc = getSeatOccupantId(rawMap, r, c, 'M');
      if (
        midOcc &&
        studentById.has(midOcc) &&
        !window.confirm(`ប្ដូរតុ ${r + 1}-${c + 1} មក ២ នាក់វិញ? សិស្សកៅអីកណ្ដាលនឹងត្រូវដកចេញ។`)
      ) {
        return;
      }
      delete nextMap[`${dk}-M`];
      if (swapSourceSeatKey === `${dk}-M`) setSwapSourceSeatKey(null);
      if (pickerSeatKey === `${dk}-M`) setPickerSeatKey(null);
      const nextTriple = config.tripleDesks.filter((k) => k !== dk);
      commitMapUpdate(withSeatingConfig(nextMap, { tripleDesks: nextTriple }));
      showToast(`តុ ${r + 1}-${c + 1} → ២ នាក់។`);
    } else {
      const nextTriple = Array.from(new Set([...config.tripleDesks, dk]));
      commitMapUpdate(withSeatingConfig(nextMap, { tripleDesks: nextTriple }));
      showToast(`តុ ${r + 1}-${c + 1} → ៣ នាក់ (ឆ្វេង • កណ្ដាល • ស្ដាំ)!`);
    }
  };

  const handleClearSeats = () => {
    if (!canEdit) return;
    if (!window.confirm(`សម្អាតឈ្មោះសិស្សទាំងអស់ពីប្លង់តុថ្នាក់ ${activeClass.name} មែនទេ?`)) return;
    commitMapUpdate(clearPureSeatsPreservingMeta(rawMap));
    setSwapSourceSeatKey(null);
    setPickerSeatKey(null);
    showToast('បានសម្អាតប្លង់តុរួចរាល់ (ឈុតប្លង់ដែលបានរក្សាទុកនៅដដែល)។');
  };

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
  };

  const openSeatPicker = (seatKey: string) => {
    if (!canEdit) return;
    setViewingStudent(null);
    setViewingSeatKey(null);
    setSwapSourceSeatKey(null);
    setPickerSeatKey(seatKey);
  };

  const handleSeatClick = (seatKey: string, occupant?: Student | null) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (swapSourceSeatKey && canEdit) {
      if (swapSourceSeatKey === seatKey) {
        setSwapSourceSeatKey(null);
        return;
      }
      const nextMap = { ...rawMap };
      const firstStu = resolveSeatValue(nextMap, swapSourceSeatKey);
      const secondStu = resolveSeatValue(nextMap, seatKey);
      setSeatMapValue(nextMap, swapSourceSeatKey, secondStu);
      setSeatMapValue(nextMap, seatKey, firstStu);
      commitMapUpdate(nextMap);
      setSwapSourceSeatKey(null);
      showToast('បានដូរកន្លែងអង្គុយរួចរាល់!');
      return;
    }
    if (occupant) {
      setViewingStudent(occupant);
      setViewingSeatKey(seatKey);
      return;
    }
    if (canEdit) {
      openSeatPicker(seatKey);
    }
  };

  const makeSeatGestureHandlers = (seatKey: string, occupant?: Student | null) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      suppressClickRef.current = false;
      clearHoldTimer();
      if (!canEdit || !occupant || swapSourceSeatKey) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      holdStartRef.current = { x: e.clientX, y: e.clientY, seatKey };
      holdTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = true;
        holdTimerRef.current = null;
        holdStartRef.current = null;
        try {
          navigator.vibrate?.(25);
        } catch {
          // ignore vibrate unsupported
        }
        openSeatPicker(seatKey);
      }, 450);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const start = holdStartRef.current;
      if (!start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
        clearHoldTimer();
      }
    },
    onPointerUp: clearHoldTimer,
    onPointerCancel: clearHoldTimer,
    onPointerLeave: clearHoldTimer,
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      if (canEdit && occupant && !swapSourceSeatKey) {
        e.preventDefault();
        clearHoldTimer();
        openSeatPicker(seatKey);
      }
    },
  });

  const handleAssignStudentToSeat = (seatKey: string, studentId: string) => {
    if (!canEdit || !seatKey) return;
    const nextMap = { ...rawMap };
    if (studentId) {
      for (const [k, v] of Object.entries(nextMap)) {
        if (!k.startsWith('__meta__') && v === studentId) {
          delete nextMap[k];
        }
      }
    }
    setSeatMapValue(nextMap, seatKey, studentId);
    commitMapUpdate(nextMap);
    setPickerSeatKey(null);
    if (studentId) {
      const stu = studentById.get(studentId);
      showToast(`បានដាក់ ${stu?.fullNameKh || 'សិស្ស'} ចូល ${formatSeatLabel(seatKey)}!`);
    } else {
      showToast(`បានដកសិស្សចេញពី ${formatSeatLabel(seatKey)}។`);
    }
  };

  // ==================== MULTIPLE LAYOUT PRESETS CRUD ====================
  const handleSaveNewPreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const cleanName = newPresetName.trim().slice(0, 60);
    if (!cleanName) return;
    if (config.presets.length >= MAX_SEATING_PRESETS) {
      showToast(`អាចរក្សាទុកបានអតិបរមា ${MAX_SEATING_PRESETS} ឈុតប៉ុណ្ណោះ។ សូមលុបឈុតចាស់សិន។`);
      return;
    }
    const preset: SeatingPreset = {
      id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      rows: seatingRows,
      deskPos: config.deskPos,
      doorSide: config.doorSide,
      winLeft: config.winLeft,
      winRight: config.winRight,
      hiddenDesks: config.hiddenDesks,
      tripleDesks: config.tripleDesks,
      seats: extractPureSeats(rawMap),
      savedAt: new Date().toISOString(),
    };
    const nextPresets = [...config.presets, preset];
    commitMapUpdate(withSeatingConfig(rawMap, { presets: nextPresets }));
    setNewPresetName('');
    setPresetModalOpen(false);
    showToast(`បានរក្សាទុកឈុត «${cleanName}» រួចរាល់!`);
  };

  const handleLoadPreset = (preset: SeatingPreset) => {
    if (!canEdit) return;
    onUpdateClassroom(applySeatingPreset(activeClass, preset));
    setSwapSourceSeatKey(null);
    setPickerSeatKey(null);
    showToast(`បានផ្ទុកឈុត «${preset.name}»!`);
  };

  const handleOverwritePreset = (preset: SeatingPreset) => {
    if (!canEdit) return;
    if (!window.confirm(`ជំនួសទិន្នន័យឈុត «${preset.name}» ដោយប្លង់បច្ចុប្បន្នមែនទេ?`)) return;
    const updated: SeatingPreset = {
      ...preset,
      rows: seatingRows,
      deskPos: config.deskPos,
      doorSide: config.doorSide,
      winLeft: config.winLeft,
      winRight: config.winRight,
      hiddenDesks: config.hiddenDesks,
      tripleDesks: config.tripleDesks,
      seats: extractPureSeats(rawMap),
      savedAt: new Date().toISOString(),
    };
    const nextPresets = config.presets.map((p) => (p.id === preset.id ? updated : p));
    commitMapUpdate(withSeatingConfig(rawMap, { presets: nextPresets }));
    showToast(`បានធ្វើបច្ចុប្បន្នភាពឈុត «${preset.name}»!`);
  };

  const handleDeletePreset = (preset: SeatingPreset) => {
    if (!canEdit) return;
    if (!window.confirm(`លុបឈុតប្លង់តុ «${preset.name}» មែនទេ?`)) return;
    const nextPresets = config.presets.filter((p) => p.id !== preset.id);
    commitMapUpdate(withSeatingConfig(rawMap, { presets: nextPresets }));
    showToast(`បានលុបឈុត «${preset.name}»។`);
  };

  // ==================== 3D CAMERA PRESETS & ORBIT ====================
  const applyCameraPreset = (preset: 'top' | 'side' | 'teacher' | 'student' | 'iso') => {
    setAutoOrbit(false);
    if (preset === 'top') setCam({ rotX: 6, rotZ: 0, zoom: 0.92 });
    else if (preset === 'side') setCam({ rotX: 66, rotZ: 88, zoom: 0.85 });
    else if (preset === 'teacher') setCam({ rotX: 52, rotZ: 180, zoom: 0.92 });
    else if (preset === 'student') setCam({ rotX: 52, rotZ: 0, zoom: 0.92 });
    else setCam({ rotX: 54, rotZ: -24, zoom: 0.88 });
  };

  useEffect(() => {
    if (viewMode !== '3d') return;
    const el = stage3dRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Normalize mouse wheel (line/page) vs trackpad pixel / pinch (ctrlKey) deltas
      const unitScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
      const dy = e.deltaY * unitScale;
      if (dy === 0) return;
      const sensitivity = e.ctrlKey ? 0.01 : 0.0018;
      const factor = Math.exp(-dy * sensitivity);
      setWheelZooming3d(true);
      setCam((prev) => ({
        ...prev,
        zoom: clampZoom3d(prev.zoom * factor),
      }));
      if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => {
        setWheelZooming3d(false);
        wheelTimerRef.current = null;
      }, 140);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
        wheelTimerRef.current = null;
      }
      setWheelZooming3d(false);
      activePointersRef.current.clear();
      pinchRef.current = null;
      drag3dRef.current = null;
      setDragging3d(false);
    };
  }, [viewMode]);

  const handle3dPointerDown = (e: React.PointerEvent) => {
    // Allow single-finger taps on student standee buttons to trigger click normally
    if (activePointersRef.current.size === 0 && e.target instanceof HTMLElement && e.target.closest('button')) {
      return;
    }
    setAutoOrbit(false);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const [p1, p2] = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchRef.current = { startDist: Math.max(10, dist), startZoom: camRef.current.zoom };
      drag3dRef.current = null;
      setDragging3d(true);
      return;
    }

    if (activePointersRef.current.size === 1) {
      setDragging3d(true);
      drag3dRef.current = {
        x: e.clientX,
        y: e.clientY,
        rotX: camRef.current.rotX,
        rotZ: camRef.current.rotZ,
      };
    }
  };

  const handle3dPointerMove = (e: React.PointerEvent) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size >= 2) {
      const [p1, p2] = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (!pinchRef.current) {
        pinchRef.current = { startDist: Math.max(10, dist), startZoom: camRef.current.zoom };
      }
      const nextZoom = clampZoom3d(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
      setCam((prev) => ({ ...prev, zoom: nextZoom }));
      return;
    }

    const drag = drag3dRef.current;
    if (!drag) return;
    const nextRotZ = drag.rotZ + (e.clientX - drag.x) * 0.45;
    const nextRotX = Math.max(5, Math.min(82, drag.rotX - (e.clientY - drag.y) * 0.35));
    camRef.current = { ...camRef.current, rotZ: nextRotZ, rotX: nextRotX };
    setCam((prev) => ({
      ...prev,
      rotZ: nextRotZ,
      rotX: nextRotX,
    }));
  };

  const handle3dPointerUp = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (activePointersRef.current.size === 1) {
      const [rem] = Array.from(activePointersRef.current.values());
      drag3dRef.current = {
        x: rem.x,
        y: rem.y,
        rotX: camRef.current.rotX,
        rotZ: camRef.current.rotZ,
      };
      setDragging3d(true);
      return;
    }
    setDragging3d(false);
    drag3dRef.current = null;
  };

  const getAttendanceRingCls = (stuId: string): string => {
    if (!showAttendanceRing) return '';
    const st = todayAttendanceMap.get(stuId);
    if (st === 'absent') return 'ring-2 ring-inset ring-rose-500 bg-rose-50/60';
    if (st === 'permission') return 'ring-2 ring-inset ring-amber-400 bg-amber-50/60';
    if (st === 'late') return 'ring-2 ring-inset ring-indigo-400 bg-indigo-50/60';
    return '';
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
    stu: Student | null | undefined,
    fallbackLabel: string,
    seed: number,
    compact3d = false,
    tripleSeat = false
  ) => {
    const isSel = swapSourceSeatKey === seatKey || pickerSeatKey === seatKey;
    const attStatus = stu && showAttendanceRing ? todayAttendanceMap.get(stu.id) : undefined;
    const attRing = stu ? getAttendanceRingCls(stu.id) : '';
    const isLeaderStu =
      stu && (stu.role === 'ប្រធានថ្នាក់' || stu.role === 'អនុប្រធានទី១' || stu.role === 'អនុប្រធានទី២');
    const noteSummary = isManager && showAssessmentTags && stu ? noteSummaryMap.get(stu.id) : undefined;
    const noteTagMeta = noteSummary ? getNoteTagMeta(noteSummary.latest.tagKey) : undefined;

    return (
      <button
        key={seatKey}
        type="button"
        {...makeSeatGestureHandlers(seatKey, stu)}
        onClick={() => handleSeatClick(seatKey, stu)}
        style={{ WebkitTouchCallout: 'none' }}
        title={
          stu
            ? canEdit
              ? `${stu.fullNameKh} — ចុចមើលព័ត៌មាន • សង្កត់/Right-click ដើម្បីប្ដូរ`
              : stu.fullNameKh
            : canEdit
            ? 'ចុចដើម្បីជ្រើសសិស្សដាក់តុ'
            : fallbackLabel
        }
        className={`relative flex flex-col items-center justify-center ${
          tripleSeat ? 'p-1' : 'p-1.5'
        } text-center min-w-0 select-none transition ${
          compact3d ? 'min-h-[54px]' : infoDensity === 'compact' ? 'min-h-[44px]' : infoDensity === 'detailed' ? 'min-h-[78px]' : 'min-h-[66px]'
        } ${
          isSel
            ? 'bg-amber-100 ring-2 ring-inset ring-amber-500 animate-pulse'
            : attRing
            ? attRing
            : stu
            ? 'bg-white hover:bg-indigo-50/70'
            : canEdit
            ? 'bg-slate-50/70 hover:bg-indigo-50/50 cursor-pointer'
            : 'bg-slate-50/70'
        }`}
      >
        {stu ? (
          <>
            {attStatus && attStatus !== 'present' && (
              <span
                className={`absolute top-1 right-1 rounded px-1 text-[8.5px] font-extrabold ${ATTENDANCE_STATUS_MAP[attStatus].color}`}
                title={ATTENDANCE_STATUS_MAP[attStatus].label}
              >
                {ATTENDANCE_STATUS_MAP[attStatus].code}
              </span>
            )}
            {isLeaderStu && (
              <span
                className="absolute top-1 left-1 h-2 w-2 rounded-full bg-amber-400 ring-1 ring-amber-600"
                title={stu.role}
              />
            )}
            {noteSummary && noteTagMeta && (
              <span
                className={`no-print absolute bottom-1 right-1 h-2 w-2 rounded-full ring-1 ring-white ${noteTagMeta.dotClass}`}
                title={`${getNoteDisplayLabel(noteSummary.latest)} (${noteSummary.count})`}
              />
            )}
            {(infoDensity !== 'compact' || compact3d) && (
              <img
                src={resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender, seed)}
                alt={stu.fullNameKh}
                draggable={false}
                className={`${compact3d ? 'h-6 w-6' : 'h-7 w-7'} rounded-md object-cover mb-0.5 shrink-0 border border-slate-200 pointer-events-none`}
              />
            )}
            <p className={`${compact3d ? 'text-[9.5px]' : 'text-[10.5px]'} font-bold text-slate-900 leading-tight line-clamp-1 w-full`}>
              {stu.fullNameKh}
            </p>
            {infoDensity === 'compact' && !compact3d && (
              <span className={`text-[8.5px] font-bold ${stu.gender === 'ស្រី' ? 'text-pink-600' : 'text-sky-600'}`}>
                {stu.gender}
              </span>
            )}
            {infoDensity === 'standard' && !compact3d && isLeaderStu && (
              <span className="text-[8.5px] font-bold text-amber-700 truncate max-w-full">
                {stu.role}
              </span>
            )}
            {infoDensity === 'detailed' && !compact3d && (
              <span className="text-[8.5px] font-mono text-slate-500 truncate max-w-full">
                {stu.studentCode || stu.gender}
              </span>
            )}
            {noteSummary && !compact3d && infoDensity !== 'compact' && (
              <StudentNoteTagBadge
                note={noteSummary.latest}
                count={noteSummary.count}
                size="xs"
                maxLabelWidthClass="max-w-[68px]"
                className="mt-0.5"
              />
            )}
          </>
        ) : (
          <span className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-slate-400">
            {canEdit && <Plus className="h-2.5 w-2.5 text-slate-300" />}
            {fallbackLabel}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl no-print">
          <Check className="h-4 w-4 text-emerald-400 shrink-0" />
          <span className="min-w-0 leading-snug">{toastMsg}</span>
        </div>
      )}

      {/* ==================== HEADER & PRIMARY VIEW SWITCHES ==================== */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 no-print">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-moul text-base sm:text-lg text-slate-900 flex items-center gap-2">
                <Grid className="h-5 w-5 text-indigo-600 shrink-0" />
                ប្លង់តុអង្គុយ ({activeClass.name})
              </h1>
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10.5px] font-extrabold text-indigo-800">
                {activeDesksCount} តុ ({totalCapacity} កៅអី)
                {tripleDeskVisibleCount > 0 ? ` • ${tripleDeskVisibleCount} តុ ៣ នាក់` : ''}
                {hiddenDeskVisibleCount > 0 ? ` • លុប ${hiddenDeskVisibleCount}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-800">
                បានរៀប {assignedIds.size}/{classStudents.length} នាក់
              </span>
              {unassignedCount > 0 && (
                <span className="rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800">
                  នៅសល់ {unassignedCount} នាក់
                </span>
              )}
              {todayAttendanceMap.size > 0 && showAttendanceRing && (
                <span className="rounded-lg bg-rose-50 border border-rose-200 px-2 py-0.5 text-rose-700">
                  វត្តមានថ្ងៃនេះ៖ {Array.from(todayAttendanceMap.values()).filter((s) => s === 'absent').length} អវត្តមាន •{' '}
                  {Array.from(todayAttendanceMap.values()).filter((s) => s === 'permission').length} ច្បាប់
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isManager && db.classes.length > 1 && onSelectClass && (
              <div className="w-full sm:w-44 min-w-0">
                <AppSelect
                  value={activeClass.id}
                  onChange={onSelectClass}
                  title="ជ្រើសថ្នាក់រៀន"
                  options={db.classes.map((c) => ({
                    value: c.id,
                    label: `ថ្នាក់ ${c.name}`,
                    subLabel: c.gradeLevel,
                  }))}
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-bold text-indigo-950"
                />
              </div>
            )}

            {/* Perspective Toggle */}
            <button
              type="button"
              onClick={() => setPerspective((p) => (p === 'student' ? 'teacher' : 'student'))}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                perspective === 'teacher'
                  ? 'border-amber-400 bg-amber-100 text-amber-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              {perspective === 'student' ? 'ទិដ្ឋភាពសិស្ស' : 'ទិដ្ឋភាពគ្រូ (180°)'}
            </button>

            {/* 2D / 3D Switch */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setViewMode('2d');
                  setAutoOrbit(false);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                  viewMode === '2d' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Grid className="h-3.5 w-3.5" /> 2D
              </button>
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                  viewMode === '3d' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Box className="h-3.5 w-3.5" /> 3D
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
        </div>

        {/* Display Options & Attendance Ring Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1">
              <Eye className="h-3.5 w-3.5 text-indigo-500" /> បង្ហាញ៖
            </span>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  ['compact', 'បង្រួម'],
                  ['standard', 'ស្ដង់ដារ'],
                  ['detailed', 'លម្អិត'],
                ] as Array<[InfoDensity, string]>
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setInfoDensity(val)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    infoDensity === val ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAttendanceRing((v) => !v)}
              className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                showAttendanceRing
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              វត្តមានថ្ងៃនេះ {showAttendanceRing ? '✓' : ''}
            </button>
            {isManager && (
              <button
                type="button"
                onClick={() => setShowAssessmentTags((v) => !v)}
                className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                  showAssessmentTags
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-500'
                }`}
              >
                បង្ហាញ Tag វាយតម្លៃ {showAssessmentTags ? '✓' : ''}
              </button>
            )}
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {/* Rows 6–9 */}
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                <span className="px-1.5 font-bold text-slate-500">ជួរដេក:</span>
                {[6, 7, 8, 9].map((rOpt) => (
                  <button
                    key={rOpt}
                    type="button"
                    onClick={() => handleRowCountChange(rOpt)}
                    className={`rounded-lg px-2 py-1 font-extrabold transition ${
                      seatingRows === rOpt ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {rOpt}
                  </button>
                ))}
              </div>

              {/* Teacher Desk Position */}
              <div className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/70 p-0.5">
                <span className="px-1.5 font-bold text-amber-800">តុគ្រូ:</span>
                {(
                  [
                    ['left', 'ឆ្វេង'],
                    ['center', 'កណ្ដាល'],
                    ['right', 'ស្ដាំ'],
                  ] as Array<[TeacherDeskPosition, string]>
                ).map(([pos, label]) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => handleDeskPosChange(pos)}
                    className={`rounded-lg px-2 py-1 font-bold transition ${
                      config.deskPos === pos ? 'bg-amber-500 text-white' : 'text-amber-900 hover:bg-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Door / Window Side + Configurable Window Counts (Default 3 each side, 0–5) */}
              <button
                type="button"
                onClick={() => handleDoorSideChange(config.doorSide === 'left' ? 'right' : 'left')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-50"
                title="ប្ដូរទីតាំងទ្វារ"
              >
                <DoorOpen className="h-3.5 w-3.5 text-emerald-600" />
                ទ្វារ{config.doorSide === 'left' ? 'ឆ្វេង' : 'ស្ដាំ'}
              </button>

              <div className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50/70 p-0.5">
                <span className="px-1.5 font-bold text-sky-900">បង្អួចឆ្វេង:</span>
                <button
                  type="button"
                  disabled={config.winLeft <= 0}
                  onClick={() => handleWindowCountChange('left', config.winLeft - 1)}
                  className="h-6 w-6 rounded-lg bg-white font-extrabold text-sky-800 border border-sky-200 disabled:opacity-40"
                >
                  −
                </button>
                <span className="w-4 text-center font-extrabold text-sky-950">{config.winLeft}</span>
                <button
                  type="button"
                  disabled={config.winLeft >= SEATING_MAX_WINDOWS}
                  onClick={() => handleWindowCountChange('left', config.winLeft + 1)}
                  className="h-6 w-6 rounded-lg bg-white font-extrabold text-sky-800 border border-sky-200 disabled:opacity-40"
                >
                  +
                </button>
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50/70 p-0.5">
                <span className="px-1.5 font-bold text-sky-900">បង្អួចស្ដាំ:</span>
                <button
                  type="button"
                  disabled={config.winRight <= 0}
                  onClick={() => handleWindowCountChange('right', config.winRight - 1)}
                  className="h-6 w-6 rounded-lg bg-white font-extrabold text-sky-800 border border-sky-200 disabled:opacity-40"
                >
                  −
                </button>
                <span className="w-4 text-center font-extrabold text-sky-950">{config.winRight}</span>
                <button
                  type="button"
                  disabled={config.winRight >= SEATING_MAX_WINDOWS}
                  onClick={() => handleWindowCountChange('right', config.winRight + 1)}
                  className="h-6 w-6 rounded-lg bg-white font-extrabold text-sky-800 border border-sky-200 disabled:opacity-40"
                >
                  +
                </button>
              </div>

              {/* Smart Auto-Arrange + Mode */}
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setArrangeMode((m) => (m === 'order' ? 'alternate_gender' : 'order'))
                  }
                  className="rounded-xl border border-indigo-200 bg-white px-2 py-1.5 font-bold text-indigo-700 hover:bg-indigo-50"
                  title="ប្ដូរវិធីរៀបស្វ័យប្រវត្តិ"
                >
                  {arrangeMode === 'order' ? 'តាមលំដាប់' : 'ឆ្លាស់ ប្រុស–ស្រី'}
                </button>
                <button
                  type="button"
                  onClick={handleAutoArrange}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1.5 font-bold text-white hover:bg-indigo-700"
                >
                  <Shuffle className="h-3.5 w-3.5" /> រៀប Auto
                </button>
                <button
                  type="button"
                  onClick={handleClearSeats}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> សម្អាត
                </button>
                {config.hiddenDesks.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRestoreAllHiddenDesks}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-bold text-emerald-700 hover:bg-emerald-100"
                    title="បង្ហាញតុដែលបានលុបទាំងអស់ឡើងវិញ"
                  >
                    <Plus className="h-3.5 w-3.5" /> ស្ដារតុ ({hiddenDeskVisibleCount})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ==================== MULTIPLE SAVED LAYOUT PRESETS BAR ==================== */}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
            <span className="text-[11px] font-extrabold text-slate-600 inline-flex items-center gap-1 shrink-0">
              <Layers className="h-3.5 w-3.5 text-purple-600" />
              ឈុតប្លង់តុ ({config.presets.length}/{MAX_SEATING_PRESETS})៖
            </span>

            <button
              type="button"
              onClick={() => {
                setNewPresetName(`ឈុតទី ${config.presets.length + 1}`);
                setPresetModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-purple-300 bg-purple-50 px-3 py-1 text-[11px] font-extrabold text-purple-800 hover:bg-purple-100 shrink-0"
            >
              <Plus className="h-3 w-3" /> រក្សាទុកជាឈុតថ្មី
            </button>

            <div className="flex flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
              {config.presets.length === 0 ? (
                <span className="text-[11px] text-slate-400">
                  មិនទាន់មានឈុតរក្សាទុកទេ — អាចរក្សាទុកច្រើនឈុត (ឧ. ដើមឆ្នាំ, ប្រឡង, ក្រុមសិក្សា)។
                </span>
              ) : (
                config.presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 pl-2.5 pr-1 py-0.5 text-[11px] shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadPreset(preset)}
                      className="inline-flex items-center gap-1 font-bold text-slate-800 hover:text-indigo-700"
                      title={`អនុវត្តឈុត «${preset.name}» (${preset.rows} ជួរដេក)`}
                    >
                      <Bookmark className="h-3 w-3 text-purple-600" />
                      <span className="max-w-[130px] truncate">{preset.name}</span>
                      <span className="text-[9.5px] text-slate-400">({preset.rows}r)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOverwritePreset(preset)}
                      className="rounded-full p-1 text-slate-400 hover:bg-indigo-100 hover:text-indigo-700"
                      title="រក្សាទុកជាន់លើឈុតនេះ"
                    >
                      <Save className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(preset)}
                      className="rounded-full p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                      title="លុបឈុតនេះ"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Active Swap Mode Banner */}
      {swapSourceSeatKey && canEdit ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50 border-2 border-amber-400 px-3.5 py-2.5 text-xs shadow-xs no-print">
          <div className="flex items-center gap-2 min-w-0 font-extrabold text-amber-950">
            <ArrowLeftRight className="h-4 w-4 text-amber-600 shrink-0" />
            <span className="truncate">
              កំពុងដូរតុ៖ ជ្រើសតុគោលដៅដើម្បីដូរជាមួយ{' '}
              {swapSourceStudent ? `«${swapSourceStudent.fullNameKh}»` : formatSeatLabel(swapSourceSeatKey)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSwapSourceSeatKey(null)}
            className="rounded-xl bg-white px-3 py-1.5 font-bold text-slate-700 border border-amber-300 hover:bg-amber-100 shrink-0"
          >
            បោះបង់
          </button>
        </div>
      ) : canEdit ? (
        <p className="text-[11px] text-slate-500 px-1 flex flex-wrap items-center gap-x-3 gap-y-1 no-print">
          <span>💡 ចុចតុទំនេរ៖ បញ្ចូលសិស្ស</span>
          <span>• ចុចសិស្ស៖ មើលព័ត៌មាន</span>
          <span>• សង្កត់/Right-click៖ ប្ដូរ / ដូរតុ</span>
          <span>• លើក្បាលតុ៖ ចុច <strong>២↔៣នាក់</strong> ឬ <strong>×</strong> លុបតុ</span>
        </p>
      ) : null}

      {/* ==================== 2D PRINTABLE SEATING CHART ==================== */}
      {viewMode === '2d' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs space-y-3 print-area">
          <div className="print-only hidden">
            <OfficialSchoolHeader
              settings={db.settings}
              title={`ប្លង់តុអង្គុយសិស្ស ${activeClass.name}`}
              subtitle={`បន្ទប់ ${activeClass.roomNumber} • ${activeDesksCount} តុ (${totalCapacity} កៅអី) • ${
                perspective === 'student' ? 'ទិដ្ឋភាពសិស្ស' : 'ទិដ្ឋភាពគ្រូ'
              } • ឆ្នាំសិក្សា ${activeClass.academicYear}`}
            />
          </div>

          {perspective === 'student' && renderTeacherDeskAndBoard()}

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[700px] flex items-stretch gap-2">
              {/* Left Side Wall (Configurable Windows + Optional Door) */}
              <div className="w-8 rounded-xl border border-slate-200 bg-slate-50/80 py-2 px-1 flex flex-col items-center justify-between gap-2 shrink-0">
                {visualDoorSide === 'left' && perspective === 'student' && (
                  <div className="rounded-md border border-emerald-400 bg-emerald-100 px-0.5 py-2 text-[9px] font-extrabold text-emerald-800">
                    <span className="[writing-mode:vertical-rl] rotate-180">🚪 ទ្វារ</span>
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

              {/* 4 Columns × seatingRows Paired Desks */}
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
                            className="print:invisible rounded-xl border border-dashed border-slate-200 bg-slate-50/40 min-h-[76px] flex flex-col items-center justify-center gap-1 p-2 text-center"
                          >
                            <span className="text-[9.5px] font-bold text-slate-300">
                              គ្មានតុ ({r + 1}-{c + 1})
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleToggleDeskHidden(r, c)}
                                className="no-print inline-flex items-center gap-0.5 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                              >
                                <Plus className="h-3 w-3" /> បន្ថែមតុវិញ
                              </button>
                            )}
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
                            {canEdit && (
                              <div className="no-print flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleDeskTriple(r, c)}
                                  title={isTriple ? 'ប្ដូរទៅ ២ នាក់' : 'ប្ដូរតុនេះជា ៣ នាក់'}
                                  className={`rounded px-1.5 py-px text-[9px] font-extrabold transition ${
                                    isTriple
                                      ? 'bg-purple-600 text-white hover:bg-purple-700'
                                      : 'bg-white border border-slate-200 text-slate-600 hover:border-purple-300 hover:text-purple-700'
                                  }`}
                                >
                                  {isTriple ? '៣នាក់' : '២នាក់'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleDeskHidden(r, c)}
                                  title={`លុបតុ ${r + 1}-${c + 1} (មិនមានតុ)`}
                                  className="rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            )}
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
                              return renderSeatButton(seatKey, stu, label, r * 10 + c, false, isTriple);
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
                    <span className="[writing-mode:vertical-rl]">🚪 ទ្វារ</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {perspective === 'teacher' && renderTeacherDeskAndBoard()}
        </div>
      )}

      {/* ==================== PURE CSS 3D ORBIT VIEW (SIDE / 360°) ==================== */}
      {viewMode === '3d' && (
        <div className="rounded-3xl border border-slate-200 bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 p-3 sm:p-5 text-white shadow-xl space-y-3 no-print">
          {/* 3D Camera Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(
                [
                  ['iso', 'មុំ 3/4'],
                  ['top', 'ពីលើ'],
                  ['side', 'ចំហៀង (Side)'],
                  ['student', 'មុខសិស្ស'],
                  ['teacher', 'មុខគ្រូ'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyCameraPreset(id)}
                  className="rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 font-bold text-white hover:bg-white/20 transition"
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAutoOrbit((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-extrabold transition ${
                  autoOrbit ? 'bg-amber-400 text-slate-950' : 'border border-amber-300/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                }`}
              >
                {autoOrbit ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                360° Auto
              </button>
              <button
                type="button"
                onClick={() => setBillboardEnabled((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-extrabold transition ${
                  billboardEnabled
                    ? 'bg-emerald-400 text-slate-950'
                    : 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
                title="ឱ្យកាតរូប & ឈ្មោះសិស្សងើបឈរ ងាកតាមភ្នែកអ្នកមើល"
              >
                <Eye className="h-3 w-3" />
                កាតងើប (Billboard)
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCam((c) => ({ ...c, zoom: clampZoom3d(c.zoom - 0.1) }))}
                className="rounded-lg border border-white/20 bg-white/10 p-1.5 hover:bg-white/20"
                title="បង្រួម"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="text-[11px] font-mono w-10 text-center">{Math.round(cam.zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setCam((c) => ({ ...c, zoom: clampZoom3d(c.zoom + 0.1) }))}
                className="rounded-lg border border-white/20 bg-white/10 p-1.5 hover:bg-white/20"
                title="ពង្រីក"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('iso')}
                className="rounded-lg border border-white/20 bg-white/10 p-1.5 hover:bg-white/20"
                title="កំណត់មុំដើម"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <p className="text-[11px] text-indigo-200 flex items-center gap-1.5">
            <Orbit className="h-3.5 w-3.5 text-amber-300 shrink-0" />
            អូសដើម្បីបង្វិល 360° • Mouse wheel / Trackpad ឬខ្ទាស់ម្រាមដៃ 2 ដើម្បី Zoom ({Math.round(cam.rotX)}° tilt • {Math.round(((cam.rotZ % 360) + 360) % 360)}° orbit)
          </p>

          {/* 3D Interactive Stage */}
          <div
            ref={stage3dRef}
            onPointerDown={handle3dPointerDown}
            onPointerMove={handle3dPointerMove}
            onPointerUp={handle3dPointerUp}
            onPointerCancel={handle3dPointerUp}
            className={`relative h-[420px] sm:h-[520px] w-full overflow-hidden rounded-2xl border border-white/15 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.18),rgba(15,23,42,0.95))] flex items-center justify-center touch-none select-none ${
              dragging3d ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{
              perspective: '1200px',
              ['--cam-rx' as string]: `${cam.rotX}deg`,
              ['--cam-rz' as string]: `${cam.rotZ}deg`,
            }}
          >
            <div
              className="relative rounded-2xl border-4 border-slate-500/80 bg-gradient-to-br from-slate-100 via-white to-slate-200 p-4 shadow-2xl text-slate-900"
              style={{
                width: '760px',
                transformStyle: 'preserve-3d',
                transform: `scale(${cam.zoom}) rotateX(${cam.rotX}deg) rotateZ(${cam.rotZ}deg)`,
                transition:
                  dragging3d || wheelZooming3d || autoOrbit
                    ? 'none'
                    : 'transform 360ms cubic-bezier(0.22,1,0.36,1)',
              }}
            >
              {/* Upright 3D Blackboard Wall */}
              <div
                className="mx-auto mb-3 w-[86%] rounded-t-xl border-4 border-amber-800/80 bg-gradient-to-r from-emerald-900 via-teal-800 to-emerald-900 py-2.5 text-center text-sm font-extrabold text-white shadow-xl"
                style={{
                  transformOrigin: 'bottom center',
                  transform: 'translateZ(4px) rotateX(-75deg)',
                }}
              >
                ក្ដារខៀន — {activeClass.name} ({activeClass.roomNumber})
              </div>

              {/* 3D Teacher Desk (Configurable Position + Optional Billboard Label) */}
              <div
                className={`mb-5 flex w-full ${
                  config.deskPos === 'left'
                    ? 'justify-start pl-8'
                    : config.deskPos === 'right'
                    ? 'justify-end pr-8'
                    : 'justify-center'
                }`}
                style={{ transformStyle: 'preserve-3d' }}
              >
                <div
                  className="relative rounded-xl border-2 border-amber-700 bg-gradient-to-b from-amber-200 to-amber-300 px-6 py-2 text-xs font-extrabold text-amber-950 shadow-[0_8px_0_#92400e,0_14px_20px_rgba(15,23,42,0.28)]"
                  style={{ transform: 'translateZ(18px)', transformStyle: 'preserve-3d' }}
                >
                  <span
                    className="inline-block whitespace-nowrap"
                    style={
                      isBillboardActive
                        ? {
                            transformOrigin: 'center bottom',
                            transform:
                              'translateZ(10px) rotateZ(calc(var(--cam-rz) * -1)) rotateX(calc(var(--cam-rx) * -1))',
                          }
                        : undefined
                    }
                  >
                    តុគ្រូ{activeClass.homeroomTeacher ? ` • ${activeClass.homeroomTeacher}` : ''}
                  </span>
                </div>
              </div>

              {/* 3D Left Upright Glass-Window & Door Wall (hinged at left edge -> rotateY(-82deg) rises to +Z) */}
              <div
                className="pointer-events-none absolute left-0 top-14 bottom-4 w-16 bg-slate-200/45 border-r-2 border-slate-400/70 backdrop-blur-[1px] flex flex-col justify-evenly items-start py-3"
                style={{
                  transformOrigin: 'left center',
                  transform: 'rotateY(-82deg)',
                }}
              >
                {config.doorSide === 'left' && (
                  <div className="w-[82%] h-12 rounded-r-sm border-2 border-amber-800 bg-amber-600/80 shadow-inner flex items-center justify-center">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-200" />
                  </div>
                )}
                {Array.from({ length: config.winLeft }).map((_, wIdx) => (
                  <div
                    key={wIdx}
                    className="ml-4 w-9 h-12 rounded-sm border-2 border-sky-700 bg-gradient-to-r from-sky-200/85 via-cyan-100/75 to-sky-300/80 shadow-inner flex items-center justify-center"
                  >
                    <span className="w-0.5 h-full bg-sky-700/60" />
                  </div>
                ))}
              </div>

              {/* 3D Right Upright Glass-Window & Door Wall (hinged at right edge -> rotateY(82deg) rises to +Z) */}
              <div
                className="pointer-events-none absolute right-0 top-14 bottom-4 w-16 bg-slate-200/45 border-l-2 border-slate-400/70 backdrop-blur-[1px] flex flex-col justify-evenly items-end py-3"
                style={{
                  transformOrigin: 'right center',
                  transform: 'rotateY(82deg)',
                }}
              >
                {config.doorSide === 'right' && (
                  <div className="w-[82%] h-12 rounded-l-sm border-2 border-amber-800 bg-amber-600/80 shadow-inner flex items-center justify-center">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-200" />
                  </div>
                )}
                {Array.from({ length: config.winRight }).map((_, wIdx) => (
                  <div
                    key={wIdx}
                    className="mr-4 w-9 h-12 rounded-sm border-2 border-sky-700 bg-gradient-to-l from-sky-200/85 via-cyan-100/75 to-sky-300/80 shadow-inner flex items-center justify-center"
                  >
                    <span className="w-0.5 h-full bg-sky-700/60" />
                  </div>
                ))}
              </div>

              {/* 3D Raised Student Desks with Eye-Facing Billboard Standees */}
              <div className="space-y-3 px-6" style={{ transformStyle: 'preserve-3d' }}>
                {Array.from({ length: seatingRows }).map((_, r) => (
                  <div key={r} className="grid grid-cols-4 gap-3" style={{ transformStyle: 'preserve-3d' }}>
                    {Array.from({ length: SEATING_DESK_COLS }).map((__, c) => {
                      const dk = getDeskKey(r, c);
                      if (hiddenDeskSet.has(dk)) {
                        return <div key={dk} className="min-h-[68px]" aria-hidden="true" />;
                      }
                      const isTriple = tripleDeskSet.has(dk);
                      const sides: SeatSide[] = isTriple ? ['L', 'M', 'R'] : ['L', 'R'];

                      return (
                        <div
                          key={dk}
                          className={`relative rounded-xl border bg-gradient-to-b shadow-[0_8px_0_#92400e,0_12px_18px_rgba(15,23,42,0.28)] ${
                            isTriple
                              ? 'border-purple-700/80 from-purple-50 to-amber-100/90'
                              : 'border-amber-700/70 from-amber-50 to-amber-100/90'
                          }`}
                          style={{ transform: 'translateZ(14px)', transformStyle: 'preserve-3d' }}
                        >
                          <div
                            className={`rounded-t-xl border-b px-1 py-px text-center text-[8.5px] font-extrabold ${
                              isTriple
                                ? 'bg-purple-200/80 border-purple-400/60 text-purple-950'
                                : 'bg-amber-200/80 border-amber-400/60 text-amber-950'
                            }`}
                          >
                            តុ {r + 1}-{c + 1}{isTriple ? ' (៣)' : ''}
                          </div>
                          <div
                            className={`grid ${isTriple ? 'grid-cols-3' : 'grid-cols-2'} divide-x divide-amber-300/70`}
                            style={{ transformStyle: 'preserve-3d' }}
                          >
                            {sides.map((side) => {
                              const seatKey = `${r}-${c}-${side}`;
                              const occId = getSeatOccupantId(rawMap, r, c, side);
                              const stu = occId ? studentById.get(occId) : null;
                              const shortSide = side === 'L' ? 'ឆ' : side === 'M' ? 'ក' : 'ស';
                              if (!isBillboardActive || !stu) {
                                return renderSeatButton(seatKey, stu, shortSide, r * 10 + c, true, isTriple);
                              }
                              const isSel = swapSourceSeatKey === seatKey || pickerSeatKey === seatKey;
                              const attStatus = showAttendanceRing ? todayAttendanceMap.get(stu.id) : undefined;
                              const isLeaderStu =
                                stu.role === 'ប្រធានថ្នាក់' ||
                                stu.role === 'អនុប្រធានទី១' ||
                                stu.role === 'អនុប្រធានទី២';
                              const ringColor =
                                isSel
                                  ? 'border-amber-500 ring-2 ring-amber-400'
                                  : attStatus === 'absent'
                                  ? 'border-rose-500 ring-2 ring-rose-400'
                                  : attStatus === 'permission'
                                  ? 'border-amber-400 ring-2 ring-amber-300'
                                  : attStatus === 'late'
                                  ? 'border-indigo-400 ring-2 ring-indigo-300'
                                  : stu.gender === 'ស្រី'
                                  ? 'border-pink-400'
                                  : 'border-sky-400';

                              return (
                                <div
                                  key={seatKey}
                                  className="relative h-12 flex items-end justify-center"
                                  style={{ transformStyle: 'preserve-3d' }}
                                >
                                  <button
                                    type="button"
                                    {...makeSeatGestureHandlers(seatKey, stu)}
                                    onClick={() => handleSeatClick(seatKey, stu)}
                                    title={
                                      canEdit
                                        ? `${stu.fullNameKh} — ចុចមើលព័ត៌មាន • សង្កត់/Right-click ដើម្បីប្ដូរ`
                                        : stu.fullNameKh
                                    }
                                    className="group absolute bottom-1.5 flex flex-col items-center cursor-pointer select-none focus:outline-none"
                                    style={{
                                      WebkitTouchCallout: 'none',
                                      transformOrigin: 'bottom center',
                                      transform:
                                        'translateZ(6px) rotateZ(calc(var(--cam-rz) * -1)) rotateX(calc(var(--cam-rx) * -1))',
                                      transition: dragging3d || autoOrbit ? 'none' : 'transform 360ms cubic-bezier(0.22,1,0.36,1)',
                                    }}
                                  >
                                    <div className="relative">
                                      <img
                                        src={resolveStudentAvatarUrl(
                                          stu.photoUrl,
                                          stu.fullNameKh,
                                          stu.gender,
                                          r * 10 + c
                                        )}
                                        alt={stu.fullNameKh}
                                        draggable={false}
                                        className={`${isTriple ? 'h-7 w-7' : 'h-8 w-8'} rounded-full object-cover bg-white border-2 shadow-md pointer-events-none ${ringColor}`}
                                      />
                                      {isLeaderStu && (
                                        <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-white" />
                                      )}
                                      {isManager && showAssessmentTags && (() => {
                                        const bSum = noteSummaryMap.get(stu.id);
                                        if (!bSum) return null;
                                        const bMeta = getNoteTagMeta(bSum.latest.tagKey);
                                        return (
                                          <span
                                            className={`no-print absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-1 ring-white ${bMeta.dotClass}`}
                                            title={`${getNoteDisplayLabel(bSum.latest)} (${bSum.count})`}
                                          />
                                        );
                                      })()}
                                    </div>
                                    <span
                                      className={`mt-0.5 ${
                                        isTriple ? 'max-w-[56px] text-[8px]' : 'max-w-[78px] text-[8.5px]'
                                      } truncate rounded-full bg-white/95 px-1.5 py-px font-extrabold text-slate-900 shadow-sm border border-slate-200/80 whitespace-nowrap`}
                                    >
                                      {stu.fullNameKh}
                                    </span>
                                    <span className="h-2.5 w-0.5 bg-amber-800/70 rounded-full" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SAVE NEW PRESET ==================== */}
      {presetModalOpen && canEdit && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveNewPreset}
            className="ks-modal-sheet max-w-sm rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Layers className="h-4 w-4 text-purple-600" /> រក្សាទុកឈុតប្លង់តុថ្មី
              </h3>
              <button type="button" onClick={() => setPresetModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ឈ្មោះឈុតប្លង់ *</label>
              <input
                type="text"
                required
                maxLength={60}
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="ឧ. ឈុតដើមឆ្នាំ, ឈុតប្រឡងឆមាស..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold focus:border-purple-500 focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                នឹងរក្សាទុក៖ {assignedIds.size} នាក់ • {activeDesksCount} តុ ({totalCapacity} កៅអី) • តុគ្រូ ({config.deskPos}) • ទ្វារ ({config.doorSide}) • បង្អួច {config.winLeft}/{config.winRight}
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPresetModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="rounded-xl bg-purple-700 px-5 py-2 text-xs font-extrabold text-white hover:bg-purple-800"
              >
                រក្សាទុកឈុត
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: SEARCH & SELECT STUDENT FOR SEAT ==================== */}
      {pickerSeatKey && canEdit && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerSeatKey(null);
          }}
        >
          <div className="ks-modal-card max-w-md w-full rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl">
            <div className="shrink-0 p-4 pb-3 border-b border-slate-100 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <UserPlus className="h-4 w-4 text-indigo-600 shrink-0" />
                    <span className="truncate">
                      {pickerSeatStudent ? 'ប្ដូរ / កែប្រែសិស្ស' : 'បញ្ចូលសិស្សចូលតុ'} — {formatSeatLabel(pickerSeatKey)}
                    </span>
                  </h3>
                  {pickerSeatStudent && (
                    <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                      កំពុងអង្គុយ៖ <strong className="text-slate-800">{pickerSeatStudent.fullNameKh}</strong>
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPickerSeatKey(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 shrink-0"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {pickerSeatStudent && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSwapSourceSeatKey(pickerSeatKey);
                      setPickerSeatKey(null);
                    }}
                    className="inline-flex flex-1 min-w-[120px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                    ដូរកន្លែង (Swap)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewingStudent(pickerSeatStudent);
                      setViewingSeatKey(pickerSeatKey);
                      setPickerSeatKey(null);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                  >
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    ព័ត៌មាន
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAssignStudentToSeat(pickerSeatKey, '')}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <UserMinus className="h-3.5 w-3.5 shrink-0" />
                    ដកចេញ
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  ref={pickerSearchInputRef}
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="ស្វែងរកឈ្មោះសិស្ស ឬអត្តលេខ..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-8 py-2 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                {pickerSearch && (
                  <button
                    type="button"
                    onClick={() => setPickerSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                {(
                  [
                    ['all', `ទាំងអស់ (${classStudents.length})`],
                    ['unassigned', `មិនទាន់មានតុ (${unassignedCount})`],
                    ['boy', 'ប្រុស'],
                    ['girl', 'ស្រី'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPickerFilter(id)}
                    className={`rounded-full px-2.5 py-1 border transition ${
                      pickerFilter === id
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-2.5 space-y-1.5 safe-bottom">
              {pickerStudents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  រកមិនឃើញសិស្សត្រូវនឹងលក្ខខណ្ឌទេ។
                </div>
              ) : (
                pickerStudents.map((stu, idx) => {
                  const isCurrent = stu.id === pickerSeatOccupantId;
                  const existingSeat = studentSeatKeyMap.get(stu.id);
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => handleAssignStudentToSeat(pickerSeatKey, stu.id)}
                      className={`w-full flex items-center gap-2.5 rounded-2xl border p-2 text-left transition min-w-0 ${
                        isCurrent
                          ? 'border-indigo-400 bg-indigo-50'
                          : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40'
                      }`}
                    >
                      <img
                        src={resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender, idx)}
                        alt={stu.fullNameKh}
                        className="h-9 w-9 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 truncate">
                          {stu.fullNameKh}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="font-mono text-slate-500">{stu.studentCode || '—'}</span>
                          <span
                            className={`rounded px-1.5 py-px font-bold ${
                              stu.gender === 'ស្រី'
                                ? 'bg-pink-50 text-pink-700'
                                : 'bg-sky-50 text-sky-700'
                            }`}
                          >
                            {stu.gender}
                          </span>
                          {isCurrent ? (
                            <span className="rounded bg-indigo-100 px-1.5 py-px font-bold text-indigo-800">
                              កំពុងអង្គុយតុនេះ
                            </span>
                          ) : existingSeat ? (
                            <span className="rounded bg-amber-50 px-1.5 py-px font-bold text-amber-800">
                              {formatSeatLabel(existingSeat)}
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-50 px-1.5 py-px font-bold text-emerald-700">
                              មិនទាន់មានតុ
                            </span>
                          )}
                          {isManager && (() => {
                            const pSum = noteSummaryMap.get(stu.id);
                            if (!pSum) return null;
                            return (
                              <StudentNoteTagBadge
                                note={pSum.latest}
                                count={pSum.count}
                                size="xs"
                                maxLabelWidthClass="max-w-[90px]"
                              />
                            );
                          })()}
                        </div>
                      </div>
                      {isCurrent && <Check className="h-4 w-4 text-indigo-600 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: STUDENT INFO CARD (Privacy-Safe per Role) ==================== */}
      {viewingStudent && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setViewingStudent(null);
              setViewingSeatKey(null);
            }
          }}
        >
          <div className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl space-y-3.5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    setPhotoViewer({
                      src: resolveStudentAvatarUrl(
                        viewingStudent.photoUrl,
                        viewingStudent.fullNameKh,
                        viewingStudent.gender
                      ),
                      title: viewingStudent.fullNameKh,
                      subtitle: `ថ្នាក់ ${activeClass.name} • អត្តលេខ ${viewingStudent.studentCode || '—'}`,
                    })
                  }
                  className="h-14 w-14 rounded-2xl overflow-hidden border border-slate-200 shrink-0 cursor-zoom-in"
                >
                  <img
                    src={resolveStudentAvatarUrl(
                      viewingStudent.photoUrl,
                      viewingStudent.fullNameKh,
                      viewingStudent.gender
                    )}
                    alt={viewingStudent.fullNameKh}
                    className="h-full w-full object-cover"
                  />
                </button>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 truncate">
                    {viewingStudent.fullNameKh}
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {viewingStudent.fullNameEn || '—'} • {viewingStudent.studentCode}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      {viewingStudent.gender}
                    </span>
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      {viewingStudent.role}
                    </span>
                    {todayAttendanceMap.get(viewingStudent.id) && (
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          ATTENDANCE_STATUS_MAP[todayAttendanceMap.get(viewingStudent.id)!].color
                        }`}
                      >
                        ថ្ងៃនេះ៖ {ATTENDANCE_STATUS_MAP[todayAttendanceMap.get(viewingStudent.id)!].label}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewingStudent(null);
                  setViewingSeatKey(null);
                }}
              >
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 p-3.5 text-xs space-y-2 text-slate-700">
              {!isGuest && viewingStudent.dob && (
                <p>
                  <strong>ថ្ងៃកំណើត៖</strong> {formatIsoDobToDmy(viewingStudent.dob)}{' '}
                  {calculateAgeFromDob(viewingStudent.dob)
                    ? `(${calculateAgeFromDob(viewingStudent.dob)} ឆ្នាំ)`
                    : ''}
                </p>
              )}
              <p className="flex items-start gap-1">
                <MapPin className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                <span>
                  <strong>ទីកន្លែងកំណើត៖</strong>{' '}
                  {composeKhmerLocation(
                    viewingStudent.pobVillage,
                    viewingStudent.pobCommune,
                    viewingStudent.pobDistrict,
                    viewingStudent.pob,
                    viewingStudent.pobProvince
                  ) || '—'}
                </span>
              </p>
              <p className="flex items-start gap-1">
                <MapPin className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <strong>ទីលំនៅបច្ចុប្បន្ន៖</strong>{' '}
                  {composeKhmerLocation(
                    viewingStudent.addrVillage,
                    viewingStudent.addrCommune,
                    viewingStudent.addrDistrict,
                    viewingStudent.address,
                    viewingStudent.addrProvince
                  ) || 'មិនទាន់បំពេញ'}
                </span>
              </p>
              {!isRestrictedViewer && (
                <div className="pt-2 border-t border-slate-200/70 space-y-1">
                  <p>
                    <Users className="inline h-3.5 w-3.5 mr-1 text-slate-500" />
                    <strong>ទូរស័ព្ទសិស្ស៖</strong> {viewingStudent.studentPhone || '—'}
                  </p>
                  <p>
                    <strong>ឪពុក៖</strong> {viewingStudent.fatherName || '—'} ({viewingStudent.fatherPhone || '—'})
                  </p>
                  <p>
                    <strong>ម្ដាយ៖</strong> {viewingStudent.motherName || '—'} ({viewingStudent.motherPhone || '—'})
                  </p>
                </div>
              )}
            </div>

            {isManager && (() => {
              const vSum = noteSummaryMap.get(viewingStudent.id);
              return (
                <div className="no-print rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700 min-w-0">
                      <StickyNote className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span className="truncate">ការវាយតម្លៃសិស្សរួម (Note & Tag)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotesModalStudent(viewingStudent)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[10.5px] font-bold text-indigo-700 hover:bg-indigo-100 shrink-0"
                    >
                      កត់ Note / មើលទាំងអស់ ({vSum?.count || 0})
                    </button>
                  </div>
                  {onSaveStudentNote && !notesReadOnly && (
                    <div className="flex flex-wrap gap-1">
                      {STUDENT_NOTE_TAGS.filter((t) => t.key !== 'other').map((tag) => {
                        const isActive = vSum?.latest.tagKey === tag.key;
                        const isSavingThis = quickTagSavingKey === tag.key;
                        return (
                          <button
                            key={tag.key}
                            type="button"
                            disabled={Boolean(quickTagSavingKey)}
                            onClick={() => void handleQuickTag(viewingStudent, tag.key)}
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
                  {vSum && (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <StudentNoteTagBadge
                          note={vSum.latest}
                          count={vSum.count}
                          maxLabelWidthClass="max-w-[140px]"
                        />
                        <span className="text-[10px] text-slate-500 truncate">
                          ដោយ {vSum.latest.authorName || 'គ្រូបង្រៀន'}
                        </span>
                      </div>
                      {vSum.latest.content && (
                        <p className="text-[11px] text-slate-700 line-clamp-2 break-words">
                          {vSum.latest.content}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {canEdit && viewingSeatKey && (
              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => openSeatPicker(viewingSeatKey)}
                  className="inline-flex flex-1 min-w-[110px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-indigo-700"
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" />
                  ប្ដូរសិស្ស
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSwapSourceSeatKey(viewingSeatKey);
                    setViewingStudent(null);
                    setViewingSeatKey(null);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                  ដូរកន្លែង
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleAssignStudentToSeat(viewingSeatKey, '');
                    setViewingStudent(null);
                    setViewingSeatKey(null);
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  <UserMinus className="h-3.5 w-3.5 shrink-0" />
                  ដកចេញ
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <PhotoViewerModal
        open={Boolean(photoViewer)}
        src={photoViewer?.src || ''}
        title={photoViewer?.title}
        subtitle={photoViewer?.subtitle}
        onClose={() => setPhotoViewer(null)}
      />

      {isManager && notesModalStudent && onSaveStudentNote && onDeleteStudentNote && (
        <StudentNotesModal
          open={Boolean(notesModalStudent)}
          onClose={() => setNotesModalStudent(null)}
          student={notesModalStudent}
          classroom={activeClass}
          session={session}
          notes={studentNotes}
          defaultSource="seating"
          onSaveNote={onSaveStudentNote}
          onDeleteNote={onDeleteStudentNote}
          readOnly={notesReadOnly}
          missingTable={notesMissingTable}
        />
      )}
    </div>
  );
};
