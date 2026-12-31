import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Dices,
  Eye,
  EyeOff,
  Filter,
  Grid,
  History,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Star,
  StickyNote,
  Timer,
  Trash2,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ActiveSession, AppDatabase, AttendanceStatus, Classroom, Student, StudentNote, StudentNoteTagKey } from '../types';
import { resolveStudentAvatarUrl } from '../utils/constants';
import {
  createEmptyPayload,
  DEFAULT_PICKER_SETTINGS,
  deletePickerSessionCloud,
  fetchPickerSessionsCloud,
  findStudentSeatLabel,
  generateStudentGroups,
  PickerHistoryItem,
  PickerMode,
  PickerResultTag,
  PickerSession,
  PickerSessionPayload,
  PickerSettings,
  playTimerBeep,
  playWheelTick,
  playWinnerChime,
  readLocalPickerSessions,
  savePickerSessionCloud,
  WHEEL_PALETTE,
  writeLocalPickerSessions,
} from '../utils/pickerUtils';
import { AppSelect } from './ui/SystemControls';
import { SaveStudentNoteInput, StudentNotesModal } from './StudentNotesModal';
import { StudentNoteTagBadge } from './StudentNoteTagBadge';
import {
  getNoteSummaryByStudent,
  STUDENT_NOTE_TAGS,
} from '../utils/studentNotes';

interface StudentPickerViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  isStaffMode: boolean;
  adminUserId?: string;
  onSelectClass?: (classId: string) => void;
  onOpenSeatingChart?: () => void;
  studentNotes?: StudentNote[];
  onSaveStudentNote?: (input: SaveStudentNoteInput) => Promise<boolean>;
  onDeleteStudentNote?: (note: StudentNote) => Promise<boolean>;
  notesMissingTable?: boolean;
  notesReadOnly?: boolean;
}

interface ConfettiPiece {
  id: number;
  leftPct: number;
  color: string;
  delayMs: number;
  durationMs: number;
  rotateDeg: number;
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shortKhmerName(fullName: string): string {
  const clean = fullName.trim();
  return clean.length > 18 ? `${clean.slice(0, 17)}…` : clean;
}

function formatTimeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('km-KH', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

const TAG_META: Record<PickerResultTag, { label: string; badge: string; short: string }> = {
  star: { label: 'ឆ្លើយល្អ', badge: 'bg-amber-100 text-amber-800 border-amber-300', short: '⭐' },
  ok: { label: 'ឆ្លើយបាន', badge: 'bg-emerald-100 text-emerald-800 border-emerald-300', short: '✓' },
  retry: { label: 'ហៅម្ដងទៀត', badge: 'bg-sky-100 text-sky-800 border-sky-300', short: '↻' },
  absent: { label: 'អវត្តមាន', badge: 'bg-rose-100 text-rose-800 border-rose-300', short: '✕' },
};

export const StudentPickerView: React.FC<StudentPickerViewProps> = ({
  db,
  activeClass,
  session,
  isStaffMode,
  adminUserId,
  onSelectClass,
  onOpenSeatingChart,
  studentNotes = [],
  onSaveStudentNote,
  onDeleteStudentNote,
  notesMissingTable = false,
  notesReadOnly = false,
}) => {
  const yearId = db.activeAcademicYearId || '2026-2027';
  const ownerAccountId =
    session.role === 'admin' ? 'school_admin' : session.accountId || 'teacher_default';

  // Sessions & Cloud sync state
  const [sessions, setSessions] = useState<PickerSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved' | 'local' | 'error'>('idle');
  const [missingTable, setMissingTable] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Create / rename session modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionModalName, setSessionModalName] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [excludeModalOpen, setExcludeModalOpen] = useState(false);

  // Live animation state
  const [isSpinning, setIsSpinning] = useState(false);
  const [wheelAngle, setWheelAngle] = useState(0); // radians
  const [shuffleCandidate, setShuffleCandidate] = useState<Student | null>(null);
  const [winnerStudent, setWinnerStudent] = useState<Student | null>(null);
  const [winnerHistoryId, setWinnerHistoryId] = useState<string | null>(null);
  const [winnerTag, setWinnerTag] = useState<PickerResultTag | undefined>(undefined);
  const [confetti, setConfetti] = useState<ConfettiPiece[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Default ON in normal view; automatically turns OFF when entering Fullscreen (Projector)
  const [showNotesInPicker, setShowNotesInPicker] = useState(true);
  const [notesModalStudent, setNotesModalStudent] = useState<Student | null>(null);
  const [quickTagSavingKey, setQuickTagSavingKey] = useState<StudentNoteTagKey | null>(null);

  const noteSummaryMap = useMemo(
    () => getNoteSummaryByStudent(studentNotes),
    [studentNotes]
  );

  const openNotesModalSafely = (stu: Student) => {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    setIsFullscreen(false);
    setNotesModalStudent(stu);
  };

  const handleQuickAssessmentTag = async (stu: Student, tagKey: StudentNoteTagKey) => {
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
        source: 'picker',
      });
    } finally {
      setQuickTagSavingKey(null);
    }
  };

  // Countdown timer inside winner spotlight
  const [timerRemaining, setTimerRemaining] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRafRef = useRef<number | null>(null);
  const shuffleTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<PickerSession | null>(null);
  const wheelAngleRef = useRef(0);
  const activeSessionRef = useRef<PickerSession | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2500);
  };

  // Active students of this class
  const classStudents = useMemo(
    () =>
      db.students
        .filter((s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា')
        .sort((a, b) => a.fullNameKh.localeCompare(b.fullNameKh, 'km')),
    [db.students, activeClass.id]
  );

  const studentById = useMemo(
    () => new Map(classStudents.map((s) => [s.id, s])),
    [classStudents]
  );

  // Today's attendance statuses (absent / permission excluded when excludeAbsent is on)
  const todayAbsentIds = useMemo(() => {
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
    const absentSet = new Set<string>();
    map.forEach((st, stuId) => {
      if (st === 'absent' || st === 'permission') absentSet.add(stuId);
    });
    return absentSet;
  }, [db.attendanceRecords, activeClass.id]);

  // Helper to construct a default first session when a class has none
  const buildDefaultSession = useCallback(
    (name = `ហៅឈ្មោះ ${activeClass.name}`): PickerSession => {
      const now = new Date().toISOString();
      return {
        id: `pk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        classId: activeClass.id,
        academicYearId: yearId,
        ownerAccountId,
        name,
        mode: 'wheel',
        payload: createEmptyPayload(),
        createdAt: now,
        updatedAt: now,
      };
    },
    [activeClass.id, activeClass.name, yearId, ownerAccountId]
  );

  // Load sessions for current teacher + class + year
  const loadSessions = useCallback(async () => {
    setLoadingCloud(true);
    const localFirst = readLocalPickerSessions(ownerAccountId, yearId, activeClass.id);
    if (localFirst.length > 0) {
      setSessions(localFirst);
      setActiveSessionId((prev) =>
        localFirst.some((s) => s.id === prev) ? prev : localFirst[0].id
      );
    }

    const res = await fetchPickerSessionsCloud({
      isStaffMode,
      adminUserId,
      ownerAccountId,
      classId: activeClass.id,
      yearId,
    });
    setMissingTable(res.missingTable);
    setLoadingCloud(false);

    if (res.sessions.length > 0) {
      setSessions(res.sessions);
      setActiveSessionId((prev) =>
        res.sessions.some((s) => s.id === prev) ? prev : res.sessions[0].id
      );
      setSyncState(res.source === 'cloud' ? 'saved' : res.missingTable ? 'local' : 'error');
    } else if (localFirst.length > 0 && res.source === 'cloud') {
      // Cloud returned empty but local cache had sessions (e.g. saved before SQL was run)
      setSessions(localFirst);
      setActiveSessionId(localFirst[0].id);
      setSyncState('local');
    } else {
      const starter = buildDefaultSession();
      setSessions([starter]);
      setActiveSessionId(starter.id);
      writeLocalPickerSessions(ownerAccountId, yearId, activeClass.id, [starter]);
      setSyncState(res.source === 'cloud' ? 'saved' : 'local');
    }
  }, [ownerAccountId, yearId, activeClass.id, isStaffMode, adminUserId, buildDefaultSession]);

  useEffect(() => {
    setWinnerStudent(null);
    setShuffleCandidate(null);
    setIsSpinning(false);
    setTimerRunning(false);
    void loadSessions();
    return () => {
      if (animRafRef.current !== null) cancelAnimationFrame(animRafRef.current);
      if (shuffleTimerRef.current !== null) window.clearTimeout(shuffleTimerRef.current);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, [loadSessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0] || null,
    [sessions, activeSessionId]
  );

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  const settings: PickerSettings = activeSession?.payload.settings || DEFAULT_PICKER_SETTINGS;
  const calledSet = useMemo(
    () => new Set(activeSession?.payload.calledIds || []),
    [activeSession?.payload.calledIds]
  );
  const excludedSet = useMemo(() => new Set(settings.excludedIds || []), [settings.excludedIds]);

  // Base pool (after attendance, gender & manual excludes — used for Group Maker & total count)
  const baseEligibleStudents = useMemo(
    () =>
      classStudents.filter((s) => {
        if (excludedSet.has(s.id)) return false;
        if (settings.excludeAbsent && todayAbsentIds.has(s.id)) return false;
        if (settings.genderFilter === 'boy' && s.gender !== 'ប្រុស') return false;
        if (settings.genderFilter === 'girl' && s.gender !== 'ស្រី') return false;
        return true;
      }),
    [classStudents, excludedSet, settings.excludeAbsent, settings.genderFilter, todayAbsentIds]
  );

  // Active picker pool (further removes already-called students when noRepeat is ON)
  const poolStudents = useMemo(
    () =>
      settings.noRepeat
        ? baseEligibleStudents.filter((s) => !calledSet.has(s.id))
        : baseEligibleStudents,
    [baseEligibleStudents, settings.noRepeat, calledSet]
  );

  const calledEligibleCount = useMemo(
    () => baseEligibleStudents.filter((s) => calledSet.has(s.id)).length,
    [baseEligibleStudents, calledSet]
  );

  // Persist helper (optimistic localStorage immediately + debounced Supabase sync)
  const flushSaveCloud = useCallback(
    async (target: PickerSession) => {
      setSyncState('saving');
      const res = await savePickerSessionCloud({
        isStaffMode,
        adminUserId,
        session: target,
      });
      if (res.missingTable) {
        setMissingTable(true);
        setSyncState('local');
        return;
      }
      if (res.ok) {
        setMissingTable(false);
        setSyncState('saved');
        setSessions((prev) => {
          const next = prev.map((s) => (s.id === res.session.id ? res.session : s));
          writeLocalPickerSessions(ownerAccountId, yearId, activeClass.id, next);
          return next;
        });
      } else {
        setSyncState('error');
      }
    },
    [isStaffMode, adminUserId, ownerAccountId, yearId, activeClass.id]
  );

  const updateActiveSession = useCallback(
    (updater: (prev: PickerSession) => PickerSession, immediateCloud = false) => {
      const current = activeSessionRef.current;
      if (!current) return;
      const updated: PickerSession = {
        ...updater(current),
        updatedAt: new Date().toISOString(),
      };
      activeSessionRef.current = updated;
      pendingSaveRef.current = updated;

      setSessions((prev) => {
        const next = prev.map((s) => (s.id === updated.id ? updated : s));
        writeLocalPickerSessions(ownerAccountId, yearId, activeClass.id, next);
        return next;
      });

      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (immediateCloud) {
        void flushSaveCloud(updated);
      } else {
        setSyncState('saving');
        saveTimerRef.current = window.setTimeout(() => {
          const toSave = pendingSaveRef.current;
          saveTimerRef.current = null;
          if (toSave) void flushSaveCloud(toSave);
        }, 450);
      }
    },
    [ownerAccountId, yearId, activeClass.id, flushSaveCloud]
  );

  const updateSettings = (patch: Partial<PickerSettings>) => {
    updateActiveSession((s) => ({
      ...s,
      payload: {
        ...s.payload,
        settings: { ...s.payload.settings, ...patch },
      },
    }));
  };

  const setMode = (mode: PickerMode) => {
    if (isSpinning) return;
    updateActiveSession((s) => ({ ...s, mode }));
  };

  // ==================== CONFETTI & TIMER ====================
  const triggerConfetti = () => {
    const pieces: ConfettiPiece[] = Array.from({ length: 34 }, (_, i) => ({
      id: Date.now() + i,
      leftPct: 10 + Math.random() * 80,
      color: WHEEL_PALETTE[i % WHEEL_PALETTE.length],
      delayMs: Math.random() * 240,
      durationMs: 1400 + Math.random() * 900,
      rotateDeg: Math.random() * 360,
    }));
    setConfetti(pieces);
    window.setTimeout(() => setConfetti([]), 2600);
  };

  useEffect(() => {
    if (!timerRunning || timerRemaining <= 0) return;
    const id = window.setTimeout(() => {
      setTimerRemaining((prev) => {
        const next = prev - 1;
        if (next === 0) {
          setTimerRunning(false);
          playTimerBeep(settings.soundEnabled, true);
        } else if (next <= 3) {
          playTimerBeep(settings.soundEnabled, false);
        }
        return Math.max(0, next);
      });
    }, 1000);
    return () => window.clearTimeout(id);
  }, [timerRunning, timerRemaining, settings.soundEnabled]);

  useEffect(() => {
    const onFsChange = () => {
      const enteringFs = Boolean(document.fullscreenElement);
      setIsFullscreen(enteringFs);
      if (enteringFs) {
        setShowNotesInPicker(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!isFullscreen) {
      setShowNotesInPicker(false);
      if (stageRef.current?.requestFullscreen) {
        try {
          await stageRef.current.requestFullscreen();
          return;
        } catch {
          // fallback below
        }
      }
      setIsFullscreen(true);
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  };

  // ==================== HIGH-DPI SPIN WHEEL CANVAS RENDER ====================
  useEffect(() => {
    if (!activeSession || activeSession.mode !== 'wheel') return;
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = canvas.clientWidth || 360;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 10;

    if (poolStudents.length === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#94a3b8';
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.font = '700 14px "Kantumruy Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ហៅអស់ហើយ / គ្មានសិស្ស', cx, cy);
      return;
    }

    const n = poolStudents.length;
    const step = (Math.PI * 2) / n;
    const fontSize = n > 42 ? 8 : n > 28 ? 9.5 : n > 18 ? 11 : n > 10 ? 12.5 : 14;

    // Outer subtle rim shadow
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.restore();

    for (let i = 0; i < n; i++) {
      const start = wheelAngle + i * step;
      const end = start + step;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = WHEEL_PALETTE[i % WHEEL_PALETTE.length];
      ctx.fill();
      ctx.lineWidth = n > 30 ? 0.8 : 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.stroke();

      // Label
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + step / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${fontSize}px "Kantumruy Pro", sans-serif`;
      ctx.shadowColor = 'rgba(15,23,42,0.45)';
      ctx.shadowBlur = 2;
      const maxTextW = radius - 34;
      const label = n > 45 ? `${i + 1}. ${shortKhmerName(poolStudents[i].fullNameKh)}` : shortKhmerName(poolStudents[i].fullNameKh);
      ctx.fillText(label, radius - 12, 0, maxTextW);
      ctx.restore();
    }

    // Center hub
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#1e1b4b';
    ctx.stroke();
    ctx.fillStyle = '#4f46e5';
    ctx.font = '800 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), cx, cy);
  }, [poolStudents, wheelAngle, activeSession?.mode, isFullscreen]);

  // Record winner in session history + calledIds
  const finalizeWinner = useCallback(
    (stu: Student) => {
      const histItem: PickerHistoryItem = {
        id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        studentId: stu.id,
        studentName: stu.fullNameKh,
        gender: stu.gender,
        calledAt: new Date().toISOString(),
      };
      updateActiveSession(
        (s) => ({
          ...s,
          payload: {
            ...s.payload,
            calledIds: Array.from(new Set([...s.payload.calledIds, stu.id])),
            history: [histItem, ...s.payload.history].slice(0, 250),
          },
        }),
        true
      );
      setWinnerStudent(stu);
      setWinnerHistoryId(histItem.id);
      setWinnerTag(undefined);
      setTimerRemaining(settings.timerSec);
      setTimerRunning(false);
      playWinnerChime(settings.soundEnabled);
      triggerConfetti();
    },
    [updateActiveSession, settings.soundEnabled, settings.timerSec]
  );

  // Spin Wheel animation (pointer is at TOP = -Math.PI/2)
  const handleSpinWheel = () => {
    if (isSpinning || poolStudents.length === 0) return;
    setIsSpinning(true);
    setWinnerStudent(null);

    const n = poolStudents.length;
    const step = (Math.PI * 2) / n;
    const winnerIndex = Math.floor(Math.random() * n);
    const pointerAngle = -Math.PI / 2;

    // Normalize desired final angle so slice winnerIndex sits cleanly under top pointer
    const randomOffset = (0.18 + Math.random() * 0.64) * step;
    const current = wheelAngleRef.current;
    const targetMod = pointerAngle - (winnerIndex * step + randomOffset);
    const extraSpins = (5 + Math.floor(Math.random() * 3)) * Math.PI * 2;
    const delta = ((targetMod - current) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const finalAngle = current + extraSpins + delta;

    const duration = 4200;
    const startTime = performance.now();
    let lastSliceIdx = -1;

    const frame = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const easeOut = 1 - Math.pow(1 - t, 3.6);
      const angle = current + (finalAngle - current) * easeOut;
      wheelAngleRef.current = angle;
      setWheelAngle(angle);

      const rel = ((pointerAngle - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const sliceIdx = Math.floor(rel / step) % n;
      if (sliceIdx !== lastSliceIdx) {
        lastSliceIdx = sliceIdx;
        playWheelTick(settings.soundEnabled);
      }

      if (t < 1) {
        animRafRef.current = requestAnimationFrame(frame);
      } else {
        animRafRef.current = null;
        setIsSpinning(false);
        finalizeWinner(poolStudents[winnerIndex]);
      }
    };
    animRafRef.current = requestAnimationFrame(frame);
  };

  // Shuffle / Slot Roll animation
  const handleShufflePick = () => {
    if (isSpinning || poolStudents.length === 0) return;
    setIsSpinning(true);
    setWinnerStudent(null);

    const winner = poolStudents[Math.floor(Math.random() * poolStudents.length)];
    let stepCount = 0;
    const totalSteps = 22;

    const tick = () => {
      stepCount += 1;
      if (stepCount < totalSteps) {
        const randStu = poolStudents[Math.floor(Math.random() * poolStudents.length)];
        setShuffleCandidate(randStu);
        playWheelTick(settings.soundEnabled);
        const delay = 55 + Math.pow(stepCount / totalSteps, 2.2) * 260;
        shuffleTimerRef.current = window.setTimeout(tick, delay);
      } else {
        shuffleTimerRef.current = null;
        setShuffleCandidate(winner);
        setIsSpinning(false);
        finalizeWinner(winner);
      }
    };
    tick();
  };

  // Group Maker
  const handleGenerateGroups = () => {
    if (baseEligibleStudents.length === 0) return;
    const groups = generateStudentGroups(
      baseEligibleStudents,
      settings.groupCount,
      settings.groupMode
    );
    updateActiveSession(
      (s) => ({
        ...s,
        mode: 'group',
        payload: { ...s.payload, groups },
      }),
      true
    );
    playWinnerChime(settings.soundEnabled);
    showToast(`បានចែកសិស្សជា ${groups.length} ក្រុម និងរក្សាទុករួចរាល់!`);
  };

  const handleCopyGroupsText = async () => {
    const groups = activeSession?.payload.groups || [];
    if (groups.length === 0) return;
    const text = [
      `ការចែកក្រុម — ថ្នាក់ ${activeClass.name} (${activeSession?.name || ''})`,
      ...groups.map((g) => {
        const members = g.studentIds
          .map((id) => studentById.get(id)?.fullNameKh)
          .filter(Boolean)
          .join(', ');
        return `• ${g.name} (${g.studentIds.length} នាក់): ${members}`;
      }),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('បានចម្លងបញ្ជីក្រុមរួចរាល់!');
    } catch {
      showToast('មិនអាចចម្លងបានទេ។');
    }
  };

  // History tagging, Undo & Round Reset
  const handleTagHistory = (historyId: string, tag: PickerResultTag, studentId?: string) => {
    updateActiveSession((s) => {
      const nextHistory = s.payload.history.map((h) => (h.id === historyId ? { ...h, tag } : h));
      let nextCalled = s.payload.calledIds;
      // "retry" puts student back into the wheel pool so teacher can call them again!
      if (tag === 'retry' && studentId) {
        nextCalled = s.payload.calledIds.filter((id) => id !== studentId);
      }
      return {
        ...s,
        payload: { ...s.payload, history: nextHistory, calledIds: nextCalled },
      };
    }, true);
    if (historyId === winnerHistoryId) {
      setWinnerTag(tag);
    }
  };

  const handleUndoLast = () => {
    const last = activeSession?.payload.history[0];
    if (!last) return;
    updateActiveSession(
      (s) => ({
        ...s,
        payload: {
          ...s.payload,
          history: s.payload.history.slice(1),
          calledIds: s.payload.calledIds.filter((id) => id !== last.studentId),
        },
      }),
      true
    );
    showToast(`បានត្រឡប់ ${last.studentName} ចូលកង់វិញ!`);
  };

  const handleResetRound = () => {
    if (!window.confirm('ចាប់ផ្ដើមជុំថ្មី? (សិស្សទាំងអស់នឹងត្រឡប់ចូលកង់វិញ ប៉ុន្តែប្រវត្តិចាស់នៅរក្សាទុក)')) {
      return;
    }
    updateActiveSession(
      (s) => ({ ...s, payload: { ...s.payload, calledIds: [] } }),
      true
    );
    showToast('បានចាប់ផ្ដើមជុំថ្មីរួចរាល់!');
  };

  const handleClearHistory = () => {
    if (!window.confirm('លុបប្រវត្តិការហៅឈ្មោះទាំងអស់ក្នុងឈុតនេះមែនទេ?')) return;
    updateActiveSession(
      (s) => ({ ...s, payload: { ...s.payload, calledIds: [], history: [] } }),
      true
    );
    showToast('បានសម្អាតប្រវត្តិរួចរាល់។');
  };

  // ==================== SESSION CRUD ====================
  const handleSubmitSessionModal = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sessionModalName.trim().slice(0, 100);
    if (!cleanName) return;

    if (editingSessionId) {
      const target = sessions.find((s) => s.id === editingSessionId);
      if (target) {
        const updated: PickerSession = {
          ...target,
          name: cleanName,
          updatedAt: new Date().toISOString(),
        };
        setSessions((prev) => {
          const next = prev.map((s) => (s.id === updated.id ? updated : s));
          writeLocalPickerSessions(ownerAccountId, yearId, activeClass.id, next);
          return next;
        });
        void flushSaveCloud(updated);
        showToast(`បានប្ដូរឈ្មោះឈុតទៅ «${cleanName}»!`);
      }
    } else {
      const created = buildDefaultSession(cleanName);
      if (activeSession) {
        created.mode = activeSession.mode;
        created.payload.settings = { ...activeSession.payload.settings };
      }
      setSessions((prev) => {
        const next = [created, ...prev];
        writeLocalPickerSessions(ownerAccountId, yearId, activeClass.id, next);
        return next;
      });
      setActiveSessionId(created.id);
      void flushSaveCloud(created);
      showToast(`បានបង្កើតឈុត «${cleanName}»!`);
    }
    setSessionModalOpen(false);
    setSessionModalName('');
    setEditingSessionId(null);
  };

  const handleDeleteSession = async (target: PickerSession) => {
    if (!window.confirm(`លុបឈុត «${target.name}» មែនទេ?`)) return;
    const remaining = sessions.filter((s) => s.id !== target.id);
    if (remaining.length === 0) {
      const fresh = buildDefaultSession();
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
      writeLocalPickerSessions(ownerAccountId, yearId, activeClass.id, [fresh]);
    } else {
      setSessions(remaining);
      if (activeSessionId === target.id) setActiveSessionId(remaining[0].id);
      writeLocalPickerSessions(ownerAccountId, yearId, activeClass.id, remaining);
    }
    await deletePickerSessionCloud({
      isStaffMode,
      adminUserId,
      ownerAccountId,
      classId: activeClass.id,
      id: target.id,
    });
    showToast(`បានលុបឈុត «${target.name}»។`);
  };

  const toggleExcludedStudent = (studentId: string) => {
    const next = excludedSet.has(studentId)
      ? settings.excludedIds.filter((id) => id !== studentId)
      : [...settings.excludedIds, studentId];
    updateSettings({ excludedIds: next });
  };

  const progressPct =
    baseEligibleStudents.length > 0
      ? Math.round((calledEligibleCount / baseEligibleStudents.length) * 100)
      : 0;

  const winnerSeatLabel = winnerStudent ? findStudentSeatLabel(activeClass, winnerStudent.id) : null;

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl no-print">
          <Check className="h-4 w-4 text-emerald-400 shrink-0" />
          <span className="min-w-0 leading-snug">{toastMsg}</span>
        </div>
      )}

      {/* ==================== HEADER & SYNC STATUS ==================== */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-moul text-base sm:text-lg text-slate-900 flex items-center gap-2">
                <Dices className="h-5 w-5 text-indigo-600 shrink-0" />
                ហៅឈ្មោះសិស្ស & ចែកក្រុម ({activeClass.name})
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold border ${
                  syncState === 'saved'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : syncState === 'saving'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : syncState === 'error'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {syncState === 'saving' || loadingCloud ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Cloud className="h-3 w-3" />
                )}
                {syncState === 'saved'
                  ? 'Sync Cloud រួច'
                  : syncState === 'saving'
                  ? 'កំពុង Sync...'
                  : syncState === 'error'
                  ? 'Sync បរាជ័យ'
                  : 'Local Cache'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              ទិន្នន័យរក្សាទុកដាច់ដោយឡែកតាមគ្រូ ({session.displayName}) និងតាមថ្នាក់ {activeClass.name}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {db.classes.length > 1 && onSelectClass && (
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
            <button
              type="button"
              onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                settings.soundEnabled
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
              title="បើក/បិទសំឡេង"
            >
              {settings.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{settings.soundEnabled ? 'សំឡេង' : 'បិទ'}</span>
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              title="បញ្ចាំងពេញអេក្រង់ (Projector)"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">ពេញអេក្រង់</span>
            </button>
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
              title="ទាញទិន្នន័យចុងក្រោយពី Cloud"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Missing SQL table notice */}
        {missingTable && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0 leading-relaxed">
              <strong>មិនទាន់មានតារាង Cloud Sync ទេ៖</strong> ប្រព័ន្ធកំពុងរក្សាទុកក្នុងឧបករណ៍នេះសិន។ សូមឱ្យ Admin ដំណើរការឯកសារ{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">
                supabase/017_student_picker_sessions.sql
              </code>{' '}
              ក្នុង Supabase SQL Editor ម្ដង ដើម្បី Sync ឆ្លងទូរស័ព្ទ & PC។
            </div>
          </div>
        )}

        {/* Saved Sessions Strip */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
          <span className="text-[11px] font-extrabold text-slate-600 inline-flex items-center gap-1 shrink-0">
            <Bookmark className="h-3.5 w-3.5 text-purple-600" />
            ឈុតដែលរក្សាទុក ({sessions.length})៖
          </span>
          <button
            type="button"
            onClick={() => {
              setEditingSessionId(null);
              setSessionModalName(`សួរមេរៀន ${activeClass.name} (${sessions.length + 1})`);
              setSessionModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-purple-300 bg-purple-50 px-3 py-1 text-[11px] font-extrabold text-purple-800 hover:bg-purple-100 shrink-0"
          >
            <Plus className="h-3 w-3" /> បង្កើតឈុតថ្មី
          </button>

          <div className="flex flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
            {sessions.map((s) => {
              const isActive = s.id === activeSession?.id;
              return (
                <div
                  key={s.id}
                  className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-[11px] shrink-0 transition ${
                    isActive
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-950 font-extrabold'
                      : 'border-slate-200 bg-slate-50 text-slate-700 font-bold'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!isSpinning) setActiveSessionId(s.id);
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <span className="max-w-[140px] truncate">{s.name}</span>
                    <span className="text-[9.5px] opacity-65">({s.payload.calledIds.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSessionId(s.id);
                      setSessionModalName(s.name);
                      setSessionModalOpen(true);
                    }}
                    className="rounded-full p-1 text-slate-400 hover:bg-white hover:text-indigo-700"
                    title="ប្ដូរឈ្មោះឈុត"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSession(s)}
                    className="rounded-full p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                    title="លុបឈុត"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ==================== MODE SWITCH & SMART FILTERS ==================== */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 self-start">
          {(
            [
              ['wheel', 'បង្វិលកង់', <Dices className="h-3.5 w-3.5" />],
              ['shuffle', 'ក្រឡុក', <Shuffle className="h-3.5 w-3.5" />],
              ['group', 'ចែកក្រុម', <Users className="h-3.5 w-3.5" />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                activeSession?.mode === id
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => updateSettings({ excludeAbsent: !settings.excludeAbsent })}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 transition ${
              settings.excludeAbsent
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            ដកអវត្តមានថ្ងៃនេះ {todayAbsentIds.size > 0 ? `(-${todayAbsentIds.size})` : ''}
          </button>

          {activeSession?.mode !== 'group' && (
            <button
              type="button"
              onClick={() => updateSettings({ noRepeat: !settings.noRepeat })}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 transition ${
                settings.noRepeat
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              កុំចេញស្ទួន
            </button>
          )}

          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
            {(
              [
                ['all', 'ទាំងអស់'],
                ['boy', 'ប្រុស'],
                ['girl', 'ស្រី'],
              ] as const
            ).map(([g, label]) => (
              <button
                key={g}
                type="button"
                onClick={() => updateSettings({ genderFilter: g })}
                className={`rounded-full px-2 py-0.5 transition ${
                  settings.genderFilter === g ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setExcludeModalOpen(true)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 transition ${
              excludedSet.size > 0
                ? 'border-rose-300 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Filter className="h-3 w-3" />
            ដកឈ្មោះ {excludedSet.size > 0 ? `(${excludedSet.size})` : ''}
          </button>

          <button
            type="button"
            onClick={() => setShowNotesInPicker((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 transition ${
              showNotesInPicker
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
            }`}
            title="បិទជាលំនាំដើម ដើម្បីការពារការបង្ហាញលើ Projector / Screen-share"
          >
            {showNotesInPicker ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            បង្ហាញ Note/Tag ពេលហៅ {showNotesInPicker ? '✓' : ''}
          </button>
        </div>
      </div>

      {/* ==================== MAIN STAGE + HISTORY PANEL ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_0.85fr] gap-4 items-start">
        {/* Interactive Stage (also supports Fullscreen Projector Mode) */}
        <div
          ref={stageRef}
          className={`relative rounded-3xl border border-slate-200 bg-white shadow-sm overflow-hidden ${
            isFullscreen
              ? 'fixed inset-0 z-[55] rounded-none border-0 bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 text-white p-5 flex flex-col items-center justify-center'
              : 'p-4 sm:p-6'
          }`}
        >
          {/* Confetti overlay */}
          {confetti.length > 0 && (
            <div className="pointer-events-none fixed inset-0 z-[68] overflow-hidden">
              {confetti.map((p) => (
                <span
                  key={p.id}
                  style={{
                    left: `${p.leftPct}%`,
                    backgroundColor: p.color,
                    animationDelay: `${p.delayMs}ms`,
                    animationDuration: `${p.durationMs}ms`,
                    transform: `rotate(${p.rotateDeg}deg)`,
                  }}
                  className="absolute -top-4 h-3 w-2 rounded-xs animate-bounce opacity-90"
                />
              ))}
            </div>
          )}

          {isFullscreen && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="absolute top-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))] right-4 inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-2 text-xs font-extrabold text-white hover:bg-white/25"
            >
              <Minimize2 className="h-4 w-4" /> ចាកចេញ
            </button>
          )}

          {/* MODE 1: SPIN WHEEL */}
          {activeSession?.mode === 'wheel' && (
            <div className="flex flex-col items-center gap-4 w-full">
              <div className="text-center space-y-0.5">
                <p className={`text-xs font-extrabold ${isFullscreen ? 'text-indigo-200' : 'text-slate-500'}`}>
                  {activeSession.name} • នៅសល់ <span className={isFullscreen ? 'text-amber-300' : 'text-indigo-700'}>{poolStudents.length}</span> / {baseEligibleStudents.length} នាក់
                </p>
              </div>

              <div className="relative flex items-center justify-center w-full max-w-[340px] sm:max-w-[420px] aspect-square">
                {/* Top Pointer Triangle */}
                <div
                  className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[14px] border-l-transparent border-r-[14px] border-r-transparent border-t-[26px] border-t-amber-400 drop-shadow-md"
                />
                <canvas
                  ref={wheelCanvasRef}
                  className="w-full h-full rounded-full drop-shadow-lg"
                />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isSpinning || poolStudents.length === 0}
                  onClick={handleSpinWheel}
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 px-7 py-3 text-sm font-extrabold text-white shadow-lg hover:from-indigo-700 hover:to-purple-700 active:scale-[0.98] disabled:opacity-45 transition"
                >
                  <Dices className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
                  {isSpinning ? 'កំពុងបង្វិល...' : 'បង្វិលកង់!'}
                </button>
                {poolStudents.length === 0 && baseEligibleStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetRound}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-4 w-4" /> ចាប់ផ្ដើមជុំថ្មី
                  </button>
                )}
              </div>
            </div>
          )}

          {/* MODE 2: SHUFFLE / SLOT ROLL */}
          {activeSession?.mode === 'shuffle' && (
            <div className="flex flex-col items-center gap-5 w-full py-6">
              <p className={`text-xs font-extrabold ${isFullscreen ? 'text-indigo-200' : 'text-slate-500'}`}>
                ក្រឡុករើសសិស្ស • នៅសល់ {poolStudents.length} / {baseEligibleStudents.length} នាក់
              </p>

              <div
                className={`w-full max-w-sm rounded-3xl border-4 p-6 text-center shadow-lg transition ${
                  isSpinning
                    ? 'border-amber-400 bg-gradient-to-b from-amber-50 to-indigo-50 text-slate-900 scale-[1.02]'
                    : 'border-indigo-200 bg-gradient-to-b from-indigo-50/70 to-white text-slate-900'
                }`}
              >
                {shuffleCandidate ? (
                  <div className="flex flex-col items-center gap-3">
                    <img
                      src={resolveStudentAvatarUrl(
                        shuffleCandidate.photoUrl,
                        shuffleCandidate.fullNameKh,
                        shuffleCandidate.gender
                      )}
                      alt={shuffleCandidate.fullNameKh}
                      className="h-24 w-24 rounded-full object-cover border-4 border-white shadow-md bg-white"
                    />
                    <div className="min-w-0">
                      <p className="font-moul text-lg text-indigo-950 truncate">
                        {shuffleCandidate.fullNameKh}
                      </p>
                      <p className="text-xs font-bold text-slate-500 mt-0.5">
                        {shuffleCandidate.gender} • {shuffleCandidate.studentCode || '—'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="py-6 space-y-2 text-slate-400">
                    <Shuffle className="h-12 w-12 mx-auto text-indigo-300" />
                    <p className="text-xs font-bold">ចុច «ក្រឡុកឈ្មោះ!» ដើម្បីចាប់ផ្ដើម</p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isSpinning || poolStudents.length === 0}
                  onClick={handleShufflePick}
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 px-7 py-3 text-sm font-extrabold text-white shadow-lg hover:from-amber-600 hover:to-rose-600 active:scale-[0.98] disabled:opacity-45 transition"
                >
                  <Shuffle className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
                  {isSpinning ? 'កំពុងក្រឡុក...' : 'ក្រឡុកឈ្មោះ!'}
                </button>
                {poolStudents.length === 0 && baseEligibleStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetRound}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-extrabold text-amber-900"
                  >
                    <RotateCcw className="h-4 w-4" /> ជុំថ្មី
                  </button>
                )}
              </div>
            </div>
          )}

          {/* MODE 3: GROUP MAKER */}
          {activeSession?.mode === 'group' && (
            <div className="w-full space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                    <span className="px-2 font-bold text-slate-700">ចំនួនក្រុម:</span>
                    <button
                      type="button"
                      disabled={settings.groupCount <= 2}
                      onClick={() => updateSettings({ groupCount: Math.max(2, settings.groupCount - 1) })}
                      className="h-7 w-7 rounded-lg bg-white border border-slate-200 font-extrabold text-slate-800 disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="w-6 text-center font-extrabold text-indigo-800">{settings.groupCount}</span>
                    <button
                      type="button"
                      disabled={settings.groupCount >= 12}
                      onClick={() => updateSettings({ groupCount: Math.min(12, settings.groupCount + 1) })}
                      className="h-7 w-7 rounded-lg bg-white border border-slate-200 font-extrabold text-slate-800 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        groupMode: settings.groupMode === 'alternate_gender' ? 'random' : 'alternate_gender',
                      })
                    }
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-bold text-indigo-800 hover:bg-indigo-100"
                  >
                    {settings.groupMode === 'alternate_gender' ? 'ឆ្លាស់ប្រុស–ស្រី' : 'ចៃដន្យសុទ្ធ'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(activeSession.payload.groups || []).length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleCopyGroupsText()}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" /> ចម្លង
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={baseEligibleStudents.length === 0}
                    onClick={handleGenerateGroups}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    <Shuffle className="h-3.5 w-3.5" /> ចែកក្រុមថ្មី!
                  </button>
                </div>
              </div>

              {(activeSession.payload.groups || []).length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 space-y-2">
                  <Users className="h-10 w-10 mx-auto text-slate-300" />
                  <p>
                    ជ្រើសចំនួនក្រុម រួចចុច <strong>«ចែកក្រុមថ្មី!»</strong> ({baseEligibleStudents.length} នាក់)
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-0.5">
                  {activeSession.payload.groups.map((grp, idx) => {
                    const members = grp.studentIds
                      .map((id) => studentById.get(id))
                      .filter(Boolean) as Student[];
                    const boys = members.filter((m) => m.gender === 'ប្រុស').length;
                    const girls = members.filter((m) => m.gender === 'ស្រី').length;
                    const accent = WHEEL_PALETTE[idx % WHEEL_PALETTE.length];
                    return (
                      <div
                        key={grp.id}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden"
                      >
                        <div
                          style={{ backgroundColor: accent }}
                          className="flex items-center justify-between px-3 py-2 text-white"
                        >
                          <span className="text-xs font-extrabold">{grp.name}</span>
                          <span className="text-[10.5px] font-bold bg-white/20 rounded-full px-2 py-0.5">
                            {members.length} នាក់ (ប:{boys} / ស:{girls})
                          </span>
                        </div>
                        <ul className="p-2.5 space-y-1.5 text-xs">
                          {members.map((m, mi) => (
                            <li
                              key={m.id}
                              className="flex items-center gap-2 rounded-xl bg-white border border-slate-200/70 px-2 py-1.5 min-w-0"
                            >
                              <span className="text-[10px] font-mono text-slate-400 w-4 shrink-0">
                                {mi + 1}.
                              </span>
                              <img
                                src={resolveStudentAvatarUrl(m.photoUrl, m.fullNameKh, m.gender, mi)}
                                alt={m.fullNameKh}
                                className="h-6 w-6 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                              <span className="flex-1 truncate font-bold text-slate-800">
                                {m.fullNameKh}
                              </span>
                              <span
                                className={`text-[9.5px] font-bold px-1.5 py-px rounded shrink-0 ${
                                  m.gender === 'ស្រី'
                                    ? 'bg-pink-50 text-pink-700'
                                    : 'bg-sky-50 text-sky-700'
                                }`}
                              >
                                {m.gender}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== WINNER SPOTLIGHT MODAL (Inside stageRef so it works in Fullscreen!) ==================== */}
          {winnerStudent && (
            <div
              className="ks-modal-backdrop no-print text-slate-900"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setWinnerStudent(null);
                  setTimerRunning(false);
                }
              }}
            >
              <div className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl space-y-4 text-center">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-extrabold text-indigo-700 inline-flex items-center gap-1">
                    <Star className="h-4 w-4 text-amber-500 fill-amber-400" />
                    សិស្សដែលត្រូវបានហៅឈ្មោះ!
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setWinnerStudent(null);
                      setTimerRunning(false);
                    }}
                  >
                    <X className="h-5 w-5 text-slate-400" />
                  </button>
                </div>

                <div className="flex flex-col items-center gap-2.5">
                  <img
                    src={resolveStudentAvatarUrl(
                      winnerStudent.photoUrl,
                      winnerStudent.fullNameKh,
                      winnerStudent.gender
                    )}
                    alt={winnerStudent.fullNameKh}
                    className="h-24 w-24 rounded-full object-cover border-4 border-amber-400 shadow-lg bg-white"
                  />
                  <div>
                    <h3 className="font-moul text-xl text-indigo-950">{winnerStudent.fullNameKh}</h3>
                    <p className="text-xs font-bold text-slate-500 mt-0.5">
                      {winnerStudent.gender} • អត្តលេខ {winnerStudent.studentCode || '—'}
                    </p>
                  </div>
                  {winnerSeatLabel && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-800">
                      <MapPin className="h-3.5 w-3.5" />
                      ទីតាំងតុ៖ {winnerSeatLabel}
                      {onOpenSeatingChart && (
                        <button
                          type="button"
                          onClick={() => {
                            if (document.fullscreenElement && document.exitFullscreen) {
                              document.exitFullscreen().catch(() => {});
                            }
                            setIsFullscreen(false);
                            setWinnerStudent(null);
                            onOpenSeatingChart();
                          }}
                          className="ml-1 underline inline-flex items-center gap-0.5 text-indigo-950"
                        >
                          <Grid className="h-3 w-3" /> មើលប្លង់តុ
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="flex items-center justify-center gap-2">
                    <Timer className="h-4 w-4 text-indigo-600" />
                    <span
                      className={`font-mono text-2xl font-extrabold ${
                        timerRemaining <= 5 && timerRemaining > 0 ? 'text-rose-600 animate-pulse' : 'text-slate-900'
                      }`}
                    >
                      {timerRemaining}s
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
                    {[10, 15, 30, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          updateSettings({ timerSec: sec });
                          setTimerRemaining(sec);
                          setTimerRunning(false);
                        }}
                        className={`rounded-lg px-2 py-1 border ${
                          settings.timerSec === sec
                            ? 'border-indigo-500 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        if (timerRemaining === 0) setTimerRemaining(settings.timerSec || 30);
                        setTimerRunning((r) => !r);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-white font-extrabold hover:bg-emerald-700"
                    >
                      {timerRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      {timerRunning ? 'ផ្អាក' : 'រាប់ម៉ោង'}
                    </button>
                  </div>
                </div>

                {winnerHistoryId && (
                  <div className="space-y-1.5 text-left">
                    <p className="text-[10.5px] font-extrabold text-slate-500">
                      លទ្ធផលឆ្លើយជុំនេះ
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-bold">
                      {(['star', 'ok', 'retry', 'absent'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleTagHistory(winnerHistoryId, t, winnerStudent.id)}
                          className={`rounded-xl border px-2 py-2 transition ${
                            winnerTag === t
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50'
                          }`}
                        >
                          {TAG_META[t].short} {TAG_META[t].label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Shared Student Assessment Note/Tag (Auto-OFF in Fullscreen/Projector) */}
                {(onSaveStudentNote || showNotesInPicker) && (() => {
                  const wSum = noteSummaryMap.get(winnerStudent.id);
                  return (
                    <div className="no-print rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2 text-left">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold text-slate-700 min-w-0">
                          <StickyNote className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          <span className="truncate">ការវាយតម្លៃសិស្សរួម (បង្ហាញគ្រប់ទំព័រ)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => openNotesModalSafely(winnerStudent)}
                          className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50 shrink-0"
                        >
                          បើក Note ({wSum?.count || 0})
                        </button>
                      </div>

                      {showNotesInPicker && wSum && (
                        <div className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <StudentNoteTagBadge
                              note={wSum.latest}
                              count={wSum.count}
                              maxLabelWidthClass="max-w-[140px]"
                            />
                            <span className="text-[9.5px] text-slate-400 truncate">
                              {wSum.latest.authorName}
                            </span>
                          </div>
                          {wSum.latest.content && (
                            <p className="text-[10.5px] text-slate-600 line-clamp-2 break-words">
                              {wSum.latest.content}
                            </p>
                          )}
                        </div>
                      )}

                      {onSaveStudentNote && !notesReadOnly && (
                        <div className="flex flex-wrap gap-1">
                          {STUDENT_NOTE_TAGS.filter((t) => t.key !== 'other').map((tag) => {
                            const isActive = wSum?.latest.tagKey === tag.key;
                            const isSavingThis = quickTagSavingKey === tag.key;
                            return (
                              <button
                                key={tag.key}
                                type="button"
                                disabled={Boolean(quickTagSavingKey)}
                                onClick={() => void handleQuickAssessmentTag(winnerStudent, tag.key)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold transition hover:opacity-90 disabled:opacity-50 ${
                                  isActive ? tag.activeClass : tag.badgeClass
                                }`}
                                title={`រក្សាទុក Tag៖ ${tag.label}`}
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

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setWinnerStudent(null);
                      setTimerRunning(false);
                    }}
                    className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600"
                  >
                    បិទ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWinnerStudent(null);
                      setTimerRunning(false);
                      if (activeSession?.mode === 'shuffle') handleShufflePick();
                      else handleSpinWheel();
                    }}
                    disabled={poolStudents.length === 0}
                    className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    ហៅបន្ទាប់!
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ==================== RIGHT PANEL: PROGRESS & HISTORY ==================== */}
        <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
              <History className="h-4 w-4 text-indigo-600" />
              ប្រវត្តិការហៅឈ្មោះ ({activeSession?.payload.history.length || 0})
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!activeSession?.payload.history.length}
                onClick={handleUndoLast}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                title="ត្រឡប់សិស្សចុងក្រោយចូលកង់វិញ"
              >
                <Undo2 className="h-3 w-3" /> Undo
              </button>
              <button
                type="button"
                onClick={handleResetRound}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10.5px] font-bold text-amber-900 hover:bg-amber-100"
                title="ចាប់ផ្ដើមជុំថ្មី"
              >
                <RotateCcw className="h-3 w-3" /> ជុំថ្មី
              </button>
            </div>
          </div>

          {/* Round progress bar */}
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-bold text-slate-600">
              <span>បានហៅក្នុងជុំនេះ៖ {calledEligibleCount} / {baseEligibleStudents.length}</span>
              <span className="text-indigo-700">{progressPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* History list */}
          <div className="max-h-[420px] overflow-y-auto space-y-1.5 pr-0.5">
            {!activeSession || activeSession.payload.history.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                មិនទាន់មានប្រវត្តិហៅឈ្មោះនៅឡើយទេ។
              </div>
            ) : (
              activeSession.payload.history.map((item) => {
                const stu = studentById.get(item.studentId);
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 flex items-center justify-between gap-2 min-w-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={resolveStudentAvatarUrl(stu?.photoUrl, item.studentName, item.gender)}
                        alt={item.studentName}
                        className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0 bg-white"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 truncate">
                          {item.studentName}
                        </p>
                        <p className="text-[10px] text-slate-500 flex flex-wrap items-center gap-1">
                          <span>{formatTimeShort(item.calledAt)}</span>
                          {item.tag && (
                            <span className={`rounded border px-1.5 py-px font-bold ${TAG_META[item.tag].badge}`}>
                              {TAG_META[item.tag].short} {TAG_META[item.tag].label}
                            </span>
                          )}
                          {showNotesInPicker && stu && (() => {
                            const hSum = noteSummaryMap.get(stu.id);
                            if (!hSum) return null;
                            return (
                              <StudentNoteTagBadge
                                note={hSum.latest}
                                count={hSum.count}
                                size="xs"
                                maxLabelWidthClass="max-w-[90px]"
                              />
                            );
                          })()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {(['star', 'ok', 'retry', 'absent'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleTagHistory(item.id, t, item.studentId)}
                          title={TAG_META[t].label}
                          className={`h-6 w-6 rounded-lg text-[11px] font-bold transition ${
                            item.tag === t
                              ? 'bg-indigo-600 text-white shadow-2xs'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-indigo-50'
                          }`}
                        >
                          {TAG_META[t].short}
                        </button>
                      ))}
                      {stu && onSaveStudentNote && (
                        <button
                          type="button"
                          onClick={() => openNotesModalSafely(stu)}
                          title="Note & Tag វាយតម្លៃ"
                          className="h-6 w-6 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 flex items-center justify-center ml-0.5"
                        >
                          <StickyNote className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {(activeSession?.payload.history.length || 0) > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="w-full rounded-xl border border-rose-200 bg-rose-50/70 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
            >
              សម្អាតប្រវត្តិទាំងអស់
            </button>
          )}
        </div>
      </div>

      {/* ==================== CREATE / RENAME SESSION MODAL ==================== */}
      {sessionModalOpen && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSessionModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitSessionModal}
            className="ks-modal-sheet max-w-sm rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900">
                {editingSessionId ? 'ប្ដូរឈ្មោះឈុតហៅឈ្មោះ' : 'បង្កើតឈុតហៅឈ្មោះថ្មី'}
              </h3>
              <button type="button" onClick={() => setSessionModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ឈ្មោះឈុត *</label>
              <input
                type="text"
                required
                maxLength={100}
                value={sessionModalName}
                onChange={(e) => setSessionModalName(e.target.value)}
                placeholder="ឧ. សួរមេរៀនជំពូក ៣, អានអត្ថបទ..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSessionModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-indigo-700"
              >
                រក្សាទុក
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MANUAL EXCLUDE STUDENTS MODAL ==================== */}
      {excludeModalOpen && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExcludeModalOpen(false);
          }}
        >
          <div className="ks-modal-card max-w-md w-full rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl">
            <div className="shrink-0 p-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900">
                  ជ្រើសដកឈ្មោះសិស្សបណ្ដោះអាសន្ន
                </h3>
                <p className="text-[11px] text-slate-500">
                  បានដក {excludedSet.size} នាក់ • ប្រើបាន {baseEligibleStudents.length} នាក់
                </p>
              </div>
              <button type="button" onClick={() => setExcludeModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-1.5 safe-bottom">
              {classStudents.map((s) => {
                const isExcluded = excludedSet.has(s.id);
                const isAbsent = todayAbsentIds.has(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleExcludedStudent(s.id)}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      isExcluded
                        ? 'border-rose-300 bg-rose-50 text-rose-800 line-through opacity-80'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate font-bold">
                      {s.fullNameKh}
                      {isAbsent && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-px text-[10px] text-amber-800 no-underline inline-block">
                          អវត្តមានថ្ងៃនេះ
                        </span>
                      )}
                    </span>
                    <span className="text-[10.5px] font-bold shrink-0">
                      {isExcluded ? 'បានដក' : 'រួមបញ្ចូល'}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="shrink-0 border-t border-slate-100 p-3 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ excludedIds: [] })}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600"
              >
                រួមទាំងអស់វិញ
              </button>
              <button
                type="button"
                onClick={() => setExcludeModalOpen(false)}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-extrabold text-white"
              >
                រួចរាល់
              </button>
            </div>
          </div>
        </div>
      )}

      {notesModalStudent && onSaveStudentNote && onDeleteStudentNote && (
        <StudentNotesModal
          open={Boolean(notesModalStudent)}
          onClose={() => setNotesModalStudent(null)}
          student={notesModalStudent}
          classroom={activeClass}
          session={session}
          notes={studentNotes}
          defaultSource="picker"
          onSaveNote={onSaveStudentNote}
          onDeleteNote={onDeleteStudentNote}
          readOnly={notesReadOnly}
          missingTable={notesMissingTable}
        />
      )}
    </div>
  );
};
