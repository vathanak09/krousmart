import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Cloud,
  Crown,
  Dices,
  FileBarChart2,
  FileSpreadsheet,
  FolderPlus,
  GraduationCap,
  Grid,
  Home,
  LayoutGrid,
  Loader2,
  LogOut,
  PanelLeft,
  PanelTop,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  ActiveTab,
  AppDatabase,
  AttendanceRecord,
  BehaviorLog,
  ClassAccessAccount,
  ClassDailyLog,
  Classroom,
  ClassScoreSheet,
  EditLocksConfig,
  HomeroomNarrativeReport,
  LeaderPosition,
  NavMenuConfig,
  PeriodGradingConfig,
  PriorYearTranscript,
  SchoolSettings,
  Student,
  StudentExamMeta,
  TeacherAccount,
  TeachingLog,
} from './types';
import { isSupabaseConfigured } from './lib/supabase';
import { useAuth } from './context/AuthContext';
import {
  AppRoutePath,
  getPathForTab,
  getRouteDefByPath,
  normalizePathname,
} from './utils/routes';
import { ProtectedRoute, RoleRoute } from './components/auth/ProtectedRoute';
import {
  clearCloudSyncMemory,
  clearQueuedCloudDeletesForUser,
  CloudRealtimeStatus,
  enqueueCloudDeletes,
  fetchCloudDatabase,
  fetchCloudDeltaUpdate,
  fetchCloudSyncHeader,
  fetchMissingCloudTables,
  fetchScopedClassUpdate,
  getCloudSessionMeta,
  hasQueuedCloudDeletes,
  seedCloudSyncBaseline,
  syncCloudBaselineRefs,
  switchActiveCloudAcademicYear,
  syncDatabaseToCloud,
} from './utils/supabaseSync';
import {
  clearStaffSyncMemory,
  fetchStaffCloudHeader,
  fetchStaffDatabase,
  fetchStaffMissingTables,
  fetchStaffScopedClass,
  getStaffCloudKey,
  getStaffSessionMeta,
  seedStaffSyncBaseline,
  StaffApiError,
  syncStaffBaselineRefs,
  syncStaffDatabaseToCloud,
  toggleStaffClassLeaderEditLock,
} from './utils/staffClient';
import { getRoleEditLockStatus, normalizeEditLocksConfig } from './utils/editLocks';
import {
  createEmptyDatabase,
  normalizeDatabase,
  normalizeTeacherAccount,
} from './utils/seedData';
import { applyTypographyCssVariables } from './utils/khmerFonts';
import { applyPresetMaxScoresToSubjects, SUBJECT_PRESETS } from './utils/constants';
import { deleteUploadedMediaUrls } from './utils/imageHelper';
import {
  clearAppCachesAndReload,
  isChunkLoadError,
  triggerOneShotChunkReload,
} from './utils/chunkRecovery';
import { DashboardView } from './components/DashboardView';
import { AttendanceView, type AttendanceSlotTarget } from './components/AttendanceView';
import type { TimetableViewRequest } from './components/TeachingAndAttendanceView';
import type { ReportSectionKey } from './components/ReportsHubView';
import type { SettingsSubTabRequest } from './components/SettingsView';
import { RoleLoginPortal } from './components/RoleLoginPortal';
import { FullScreenNavMenu, NavMenuItemDef } from './components/FullScreenNavMenu';
import { AppSelect } from './components/ui/SystemControls';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      if (!isChunkLoadError(firstErr)) throw firstErr;
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      try {
        return await factory();
      } catch (secondErr) {
        if (isChunkLoadError(secondErr) && triggerOneShotChunkReload()) {
          return await new Promise<{ default: T }>(() => {});
        }
        throw secondErr;
      }
    }
  });
}

const StudentsView = lazyWithRetry(() =>
  import('./components/StudentsView').then((m) => ({ default: m.StudentsView }))
);
const SeatingChartView = lazyWithRetry(() =>
  import('./components/SeatingChartView').then((m) => ({ default: m.SeatingChartView }))
);
const StudentPickerView = lazyWithRetry(() =>
  import('./components/StudentPickerView').then((m) => ({ default: m.StudentPickerView }))
);
const TeachingAndAttendanceView = lazyWithRetry(() =>
  import('./components/TeachingAndAttendanceView').then((m) => ({
    default: m.TeachingAndAttendanceView,
  }))
);
const GradebookAndReportsView = lazyWithRetry(() =>
  import('./components/GradebookAndReportsView').then((m) => ({
    default: m.GradebookAndReportsView,
  }))
);
const ReportsHubView = lazyWithRetry(() =>
  import('./components/ReportsHubView').then((m) => ({ default: m.ReportsHubView }))
);
const SettingsView = lazyWithRetry(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const SupabaseCloudModal = lazyWithRetry(() =>
  import('./components/SupabaseCloudModal').then((m) => ({ default: m.SupabaseCloudModal }))
);
const AcademicYearModal = lazyWithRetry(() =>
  import('./components/AcademicYearModal').then((m) => ({ default: m.AcademicYearModal }))
);

const LazyViewFallback: React.FC = () => (
  <div className="flex min-h-[260px] items-center justify-center">
    <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
      <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
      <span className="text-xs font-bold text-slate-600">កំពុងបើកទំព័រ...</span>
    </div>
  </div>
);

/** Stores one single year-scoped copy of `db` in localStorage (halves storage usage to avoid 5MB quota errors). */
function persistDbToLocalStorage(userId: string | null | undefined, snapshot: AppDatabase): void {
  const yearKey = getDbStorageKey(userId, snapshot.activeAcademicYearId);
  const legacyKey = getDbStorageKey(userId);
  try {
    const serialized = JSON.stringify(snapshot);
    localStorage.setItem(yearKey, serialized);
    if (legacyKey !== yearKey && localStorage.getItem(legacyKey) !== null) {
      localStorage.removeItem(legacyKey);
    }
  } catch (err) {
    // Free legacy duplicate copy and retry once if browser quota was full
    try {
      if (legacyKey !== yearKey) localStorage.removeItem(legacyKey);
      localStorage.setItem(yearKey, JSON.stringify(snapshot));
    } catch {
      console.warn('[App] localStorage quota exceeded while caching database:', err);
    }
  }
}
import { applyNavMenuOrderAndVisibility } from './utils/navMenuConfig';
import { Calendar, Lock, Unlock } from 'lucide-react';
import {
  buildNewAcademicYearDatabase,
  NewYearCopyMode,
  normalizeAcademicYearId,
} from './utils/academicYear';

const LOCAL_STORAGE_KEY = 'krou_smart_db_v5';
const SESSION_STORAGE_KEY = 'krou_smart_session_v5';
const NAV_LAYOUT_STORAGE_KEY = 'krou_smart_nav_layout';

const getActiveYearStorageKey = (userId?: string | null) =>
  userId ? `krou_smart_active_year_${userId}` : 'krou_smart_active_year';

const getSavedActiveYearId = (userId?: string | null): string | null => {
  try {
    return localStorage.getItem(getActiveYearStorageKey(userId));
  } catch {
    return null;
  }
};

const setSavedActiveYearId = (userId?: string | null, yearId?: string | null) => {
  if (!yearId) return;
  try {
    localStorage.setItem(getActiveYearStorageKey(userId), yearId);
  } catch {
    // ignore
  }
};

const getDbStorageKey = (userId?: string | null, yearId?: string | null) => {
  const base = userId ? `${LOCAL_STORAGE_KEY}_${userId}` : LOCAL_STORAGE_KEY;
  return yearId ? `${base}_y_${yearId}` : base;
};

const getPendingSyncKey = (userId?: string | null, yearId?: string | null) =>
  userId
    ? yearId
      ? `krou_smart_pending_sync_${userId}_y_${yearId}`
      : `krou_smart_pending_sync_${userId}`
    : '';

const getPendingTablesKey = (userId?: string | null, yearId?: string | null) =>
  userId && yearId ? `krou_smart_pending_tables_${userId}_y_${yearId}` : '';

const readPendingTables = (userId?: string | null, yearId?: string | null): string[] => {
  const key = getPendingTablesKey(userId, yearId);
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && Boolean(x)) : [];
  } catch {
    return [];
  }
};

const writePendingTables = (userId: string | null | undefined, yearId: string | null | undefined, tables: Iterable<string>) => {
  const key = getPendingTablesKey(userId, yearId);
  if (!key) return;
  try {
    const list = Array.from(new Set(tables));
    if (list.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // ignore
  }
};

const clearPendingSyncFlags = (userId: string | null | undefined, yearId?: string | null) => {
  try {
    const pendingYearKey = getPendingSyncKey(userId, yearId);
    const pendingLegacyKey = getPendingSyncKey(userId);
    const tablesKey = getPendingTablesKey(userId, yearId);
    if (pendingYearKey) localStorage.removeItem(pendingYearKey);
    if (pendingLegacyKey) localStorage.removeItem(pendingLegacyKey);
    if (tablesKey) localStorage.removeItem(tablesKey);
  } catch {
    // ignore
  }
};

interface LocalCloudCacheMeta {
  cloudUpdatedAt: string;
  loadedTables: string[];
  verifiedAt: number;
}

const CLOUD_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

const TAB_REQUIRED_TABLES: Record<ActiveTab, string[]> = {
  dashboard: ['attendance_records', 'class_score_sheets', 'teaching_logs'],
  attendance: ['attendance_records', 'class_daily_logs'],
  students: ['attendance_records', 'behavior_logs', 'class_score_sheets'],
  seating: ['attendance_records'],
  picker: ['attendance_records'],
  teaching: ['teaching_logs'],
  gradebook: ['attendance_records', 'class_score_sheets'],
  reports: [
    'attendance_records',
    'class_score_sheets',
    'student_prior_transcripts',
    'homeroom_narrative_reports',
  ],
  settings: ['attendance_records', 'class_score_sheets', 'teaching_logs'],
};

const getCloudMetaStorageKey = (userId?: string | null, yearId?: string | null) =>
  userId
    ? `krou_smart_cloud_meta_${userId}_y_${normalizeAcademicYearId(yearId || '2026-2027')}`
    : '';

const readCloudCacheMeta = (userId?: string | null, yearId?: string | null): LocalCloudCacheMeta | null => {
  const key = getCloudMetaStorageKey(userId, yearId);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalCloudCacheMeta>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      cloudUpdatedAt: String(parsed.cloudUpdatedAt || ''),
      loadedTables: Array.isArray(parsed.loadedTables) ? parsed.loadedTables.map(String) : [],
      verifiedAt: typeof parsed.verifiedAt === 'number' ? parsed.verifiedAt : 0,
    };
  } catch {
    return null;
  }
};

const writeCloudCacheMeta = (
  userId: string | null | undefined,
  yearId: string | null | undefined,
  meta: LocalCloudCacheMeta
) => {
  const key = getCloudMetaStorageKey(userId, yearId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(meta));
  } catch {
    // ignore
  }
};

const clearCloudCacheMetaForUser = (userId?: string | null) => {
  if (!userId) return;
  try {
    const prefix = `krou_smart_cloud_meta_${userId}_`;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
};

function getChangedDatabaseTables(a: AppDatabase | null, b: AppDatabase): string[] {
  if (!a) return [];
  const changed: string[] = [];
  if (a.activeAcademicYearId !== b.activeAcademicYearId || a.settings !== b.settings) {
    changed.push('teacher_profiles');
  }
  if (a.academicYears !== b.academicYears) changed.push('school_academic_years');
  if (a.teachers !== b.teachers) changed.push('school_teacher_accounts');
  if (a.classes !== b.classes) changed.push('classrooms');
  if (a.students !== b.students) changed.push('students');
  if (a.teachingLogs !== b.teachingLogs) changed.push('teaching_logs');
  if (a.attendanceRecords !== b.attendanceRecords) changed.push('attendance_records');
  if (a.assignments !== b.assignments) changed.push('assignments');
  if (a.submissions !== b.submissions) changed.push('assignment_submissions');
  if (a.scoreSheets !== b.scoreSheets) changed.push('class_score_sheets');
  if (a.accessAccounts !== b.accessAccounts) changed.push('class_access_accounts');
  if (a.behaviorLogs !== b.behaviorLogs) changed.push('behavior_logs');
  if (a.classDailyLogs !== b.classDailyLogs) changed.push('class_daily_logs');
  if (a.priorTranscripts !== b.priorTranscripts) changed.push('student_prior_transcripts');
  if (a.homeroomReports !== b.homeroomReports) changed.push('homeroom_narrative_reports');
  return changed;
}

interface WorkspaceProps {
  currentPath: AppRoutePath;
  onNavigatePath: (path: string) => void;
}

class WorkspaceErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Krou.Smart render error:', error, info);
  }

  render() {
    if (this.state.error) {
      const chunkError = isChunkLoadError(this.state.error);
      return (
        <div
          className="flex min-h-screen items-center justify-center bg-slate-50 p-4"
          style={{
            display: 'flex',
            minHeight: '100vh',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#f8fafc',
            padding: '16px',
            fontFamily: "'Kantumruy Pro', 'Battambang', system-ui, sans-serif",
          }}
        >
          <div
            className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-6 shadow-md space-y-3 text-center"
            style={{
              maxWidth: '28rem',
              width: '100%',
              borderRadius: '16px',
              border: '1px solid #fecdd3',
              backgroundColor: '#ffffff',
              padding: '24px',
              boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
              textAlign: 'center',
            }}
          >
            <h2
              className="text-base font-extrabold text-rose-700"
              style={{ fontSize: '16px', fontWeight: 800, color: '#be123c', margin: '0 0 8px' }}
            >
              {chunkError
                ? 'ប្រព័ន្ធទើបអាប់ដេតកំណែថ្មី'
                : 'មានបញ្ហាក្នុងការបង្ហាញទំព័រ (Render Error)'}
            </h2>
            {chunkError && (
              <p
                className="text-xs text-slate-600"
                style={{ fontSize: '12px', color: '#475569', margin: '0 0 10px' }}
              >
                សូមចុចប៊ូតុងខាងក្រោមដើម្បីសម្អាត cache ចាស់ និងផ្ទុកទំព័រកំណែថ្មី។
              </p>
            )}
            <p
              className="text-xs text-slate-600 break-words bg-slate-50 rounded-xl p-3 border border-slate-200 font-mono text-left"
              style={{
                fontSize: '11px',
                color: '#475569',
                wordBreak: 'break-word',
                backgroundColor: '#f8fafc',
                borderRadius: '12px',
                padding: '12px',
                border: '1px solid #e2e8f0',
                fontFamily: 'ui-monospace, monospace',
                textAlign: 'left',
                margin: '0 0 12px',
              }}
            >
              {this.state.error.message || 'Unknown error'}
            </p>
            <button
              type="button"
              onClick={() => clearAppCachesAndReload()}
              className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-700"
              style={{
                width: '100%',
                borderRadius: '12px',
                backgroundColor: '#4f46e5',
                color: '#ffffff',
                padding: '10px 16px',
                fontSize: '12px',
                fontWeight: 800,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              ផ្ទុកទំព័រឡើងវិញ (Reload)
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const [currentPath, setCurrentPath] = useState<AppRoutePath>(() =>
    normalizePathname(window.location.pathname)
  );

  const navigateToPath = useCallback((rawPath: string) => {
    const normalized = normalizePathname(rawPath);
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setCurrentPath(normalized);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(normalizePathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <WorkspaceErrorBoundary>
      <ProtectedRoute currentPath={currentPath} onNavigatePath={navigateToPath}>
        <AuthenticatedWorkspace currentPath={currentPath} onNavigatePath={navigateToPath} />
      </ProtectedRoute>
    </WorkspaceErrorBoundary>
  );
};

const AuthenticatedWorkspace: React.FC<WorkspaceProps> = ({ currentPath, onNavigatePath }) => {
  const { user: cloudUser, staffSession, signOut } = useAuth();
  const isStaffMode = Boolean(staffSession && !cloudUser);
  const cloudKey = cloudUser?.id || (staffSession ? getStaffCloudKey(staffSession) : null);
  const hasCloudSession = Boolean(cloudUser || staffSession);
  const accountLabel = cloudUser?.email || staffSession?.displayName || '';
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    currentPath === '/login' || currentPath === '/reset-password'
      ? 'dashboard'
      : getRouteDefByPath(currentPath).tab
  );
  const [navLayout, setNavLayout] = useState<'sidebar' | 'topbar'>(() => {
    try {
      return localStorage.getItem(NAV_LAYOUT_STORAGE_KEY) === 'topbar' ? 'topbar' : 'sidebar';
    } catch {
      return 'sidebar';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(NAV_LAYOUT_STORAGE_KEY, navLayout);
    } catch {
      // ignore
    }
  }, [navLayout]);
  const [initialReportKey, setInitialReportKey] = useState<ReportSectionKey>('tracking_book');
  const [timetableRequest, setTimetableRequest] = useState<TimetableViewRequest | null>(null);
  const [settingsSubTabRequest, setSettingsSubTabRequest] = useState<SettingsSubTabRequest | null>(
    null
  );
  const [attendanceTarget, setAttendanceTarget] = useState<AttendanceSlotTarget | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'dirty' | 'error'>('saved');

  useEffect(() => {
    if (currentPath !== '/login' && currentPath !== '/reset-password') {
      setActiveTab(getRouteDefByPath(currentPath).tab);
    }
  }, [currentPath]);

  const navigateToTab = useCallback(
    (tab: ActiveTab) => {
      setActiveTab(tab);
      onNavigatePath(getPathForTab(tab));
    },
    [onNavigatePath]
  );

  const handleOpenTimetable = useCallback(
    (classId?: string, teacherId?: string, subTab: 'logs' | 'timetable' = 'timetable') => {
      if (classId) {
        setDb((prev) => (prev ? { ...prev, activeClassId: classId } : prev));
      }
      setTimetableRequest({
        subTab,
        teacherId,
        key: Date.now(),
      });
      navigateToTab('teaching');
    },
    [navigateToTab]
  );

  const handleOpenSubjectSettings = useCallback(
    (classId?: string) => {
      setSettingsSubTabRequest({
        tab: 'subjects',
        classId,
        key: Date.now(),
      });
      navigateToTab('settings');
    },
    [navigateToTab]
  );

  const handleTakeAttendanceFromTimetable = useCallback(
    (target: {
      classId: string;
      date: string;
      session: 'ព្រឹក' | 'រសៀល';
      periodSlot: string;
      subjectId: string;
    }) => {
      if (target.classId) {
        setDb((prev) => (prev ? { ...prev, activeClassId: target.classId } : prev));
      }
      setAttendanceTarget({
        ...target,
        key: Date.now(),
      });
      navigateToTab('attendance');
    },
    [navigateToTab]
  );

  // Default to Admin for Supabase Auth school owners; lock to staffSession for direct Teacher/Leader login
  const [session, setSession] = useState<ActiveSession>(() => {
    if (staffSession && !cloudUser) {
      return {
        role: staffSession.role,
        accountId: staffSession.accountId,
        displayName: staffSession.displayName,
        leaderPosition: staffSession.leaderPosition as ActiveSession['leaderPosition'],
        assignedClassIds: staffSession.assignedClassIds,
        impersonatingFromAdmin: false,
      };
    }
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ActiveSession;
        if (parsed.role === 'admin' || parsed.role === 'teacher' || parsed.role === 'class_leader') {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return {
      role: 'admin',
      accountId: 'school_admin',
      displayName: 'Admin សាលា',
      assignedClassIds: [],
      impersonatingFromAdmin: false,
    };
  });

  useEffect(() => {
    if (!isStaffMode || !staffSession) return;
    setSession({
      role: staffSession.role,
      accountId: staffSession.accountId,
      displayName: staffSession.displayName,
      leaderPosition: staffSession.leaderPosition as ActiveSession['leaderPosition'],
      assignedClassIds: staffSession.assignedClassIds,
      impersonatingFromAdmin: false,
    });
    setRoleModalOpen(false);
  }, [isStaffMode, staffSession]);

  // Supabase Cloud Sync & Realtime state
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudPulling, setCloudPulling] = useState(false);
  const [dirtyTablesCount, setDirtyTablesCount] = useState(0);
  const [hasStaleBootDraft, setHasStaleBootDraft] = useState(false);
  const [saveDoneToast, setSaveDoneToast] = useState('');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudRealtimeStatus, setCloudRealtimeStatus] =
    useState<CloudRealtimeStatus>('disconnected');
  const [lastRealtimeSyncAt, setLastRealtimeSyncAt] = useState<string | null>(null);
  const [realtimeToastMsg, setRealtimeToastMsg] = useState('');

  const lastHydratedRef = useRef<AppDatabase | null>(null);
  const lastCloudBasisRef = useRef<AppDatabase | null>(null);
  const pendingCloudSnapshotRef = useRef<AppDatabase | null>(null);
  const pendingCloudOwnerRef = useRef<string | null>(null);
  const pendingCloudTablesRef = useRef<Set<string>>(new Set());
  const syncRevisionRef = useRef(0);
  const immediateFlushRef = useRef(false);
  const queuedImmediatePushRef = useRef(false);
  const saveToastTimerRef = useRef<number | null>(null);
  const isPushingCloudRef = useRef(false);
  const hydratedUserIdRef = useRef<string | null>(null);
  const initialCloudHydratedRef = useRef(false);
  const lastHeaderCheckAtRef = useRef(0);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  const dbRef = useRef<AppDatabase | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const localSaveTimerRef = useRef<number | null>(null);
  const [dbOwnerKey, setDbOwnerKey] = useState<string | null>(null);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    if (isStaffMode) return;
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session, isStaffMode]);

  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yearSwitching, setYearSwitching] = useState(false);
  const [yearGuardToast, setYearGuardToast] = useState<string | null>(null);

  const showSaveDoneToast = useCallback((msg = 'បានរក្សាទុកចូល Database រួចរាល់ ✓') => {
    if (saveToastTimerRef.current) {
      window.clearTimeout(saveToastTimerRef.current);
      saveToastTimerRef.current = null;
    }
    setSaveDoneToast(msg);
    saveToastTimerRef.current = window.setTimeout(() => {
      setSaveDoneToast('');
      saveToastTimerRef.current = null;
    }, 2600);
  }, []);

  const resetAccountDbMemory = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (localSaveTimerRef.current) {
      window.clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    if (saveToastTimerRef.current) {
      window.clearTimeout(saveToastTimerRef.current);
      saveToastTimerRef.current = null;
    }
    pendingCloudSnapshotRef.current = null;
    pendingCloudOwnerRef.current = null;
    pendingCloudTablesRef.current.clear();
    queuedImmediatePushRef.current = false;
    lastHydratedRef.current = null;
    lastCloudBasisRef.current = null;
    dbRef.current = null;
    setDirtyTablesCount(0);
    setHasStaleBootDraft(false);
    setCloudSyncing(false);
    setCloudPulling(false);
    setSaveDoneToast('');
    setDb(null);
    setDbOwnerKey(null);
  }, []);

  const applyHydratedDb = useCallback((nextDb: AppDatabase, userId?: string | null) => {
    const normalized = normalizeDatabase(nextDb);
    lastHydratedRef.current = normalized;
    lastCloudBasisRef.current = normalized;
    dbRef.current = normalized;
    setDb(normalized);
    setDbOwnerKey(userId || null);
    if (userId) {
      if (isStaffMode && staffSession) {
        syncStaffBaselineRefs(staffSession, normalized);
      } else {
        syncCloudBaselineRefs(userId, normalized);
      }
    }
    applyTypographyCssVariables(normalized.settings.typography);
    setSavedActiveYearId(userId, normalized.activeAcademicYearId);
    persistDbToLocalStorage(userId, normalized);
    return normalized;
  }, [isStaffMode, staffSession]);

  useEffect(() => {
    if (db?.settings?.typography) {
      applyTypographyCssVariables(db.settings.typography);
    }
  }, [db?.settings?.typography]);

  const handleStaffAuthExpired = useCallback(async () => {
    clearCloudCacheMetaForUser(cloudKey);
    resetAccountDbMemory();
    await signOut();
    setCloudSyncError(null);
    onNavigatePath('/login');
  }, [cloudKey, resetAccountDbMemory, signOut, onNavigatePath]);

  const performSignOut = useCallback(async () => {
    clearCloudCacheMetaForUser(cloudKey);
    resetAccountDbMemory();
    await signOut();
    setCloudRealtimeStatus('disconnected');
    setCloudModalOpen(false);
    setMobileMenuOpen(false);
    onNavigatePath('/login');
  }, [cloudKey, resetAccountDbMemory, signOut, onNavigatePath]);

  const pushDbToCloudNow = useCallback(
    async (
      syncKey: string,
      snapshot: AppDatabase,
      options?: { forceFull?: boolean; onlyTables?: string[]; notifyOnSuccess?: boolean }
    ): Promise<boolean> => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const pushedRevision = syncRevisionRef.current;
      const queuedTables =
        !options?.forceFull && options?.onlyTables && options.onlyTables.length > 0
          ? options.onlyTables
          : !options?.forceFull && pendingCloudTablesRef.current.size > 0
          ? Array.from(pendingCloudTablesRef.current)
          : undefined;
      isPushingCloudRef.current = true;
      setCloudSyncing(true);
      setSaveStatus('saving');
      let shouldFollowUp = false;
      try {
        const res =
          isStaffMode && staffSession
            ? await syncStaffDatabaseToCloud(staffSession, snapshot, options)
            : await syncDatabaseToCloud(syncKey, snapshot, {
                forceFull: options?.forceFull,
                onlyTables: queuedTables,
              });
        if (res.cloudUpdatedAt) {
          writeCloudCacheMeta(syncKey, snapshot.activeAcademicYearId, {
            cloudUpdatedAt: res.cloudUpdatedAt,
            loadedTables: res.loadedTables,
            verifiedAt: Date.now(),
          });
        }
        lastHeaderCheckAtRef.current = Date.now();
        // Only mark fully saved if NO newer edits arrived while this upload was in flight
        const hasNewerPending =
          pushedRevision !== syncRevisionRef.current &&
          pendingCloudSnapshotRef.current !== null &&
          pendingCloudOwnerRef.current === syncKey &&
          hydratedUserIdRef.current === syncKey;

        if (!hasNewerPending) {
          pendingCloudSnapshotRef.current = null;
          pendingCloudOwnerRef.current = null;
          pendingCloudTablesRef.current.clear();
          queuedImmediatePushRef.current = false;
          setDirtyTablesCount(0);
          setHasStaleBootDraft(false);
          clearPendingSyncFlags(syncKey, snapshot.activeAcademicYearId);
          setCloudSyncError(null);
          setSaveStatus('saved');
          setLastRealtimeSyncAt(new Date().toISOString());
          if (options?.notifyOnSuccess) {
            showSaveDoneToast();
          }
        } else if (queuedImmediatePushRef.current) {
          // Only chain-push when the newer change came from an explicit Save button action
          shouldFollowUp = true;
        } else {
          // Newer edits are unsaved inline drafts — keep them dirty until user presses Save
          setDirtyTablesCount(pendingCloudTablesRef.current.size);
          setCloudSyncError(null);
          setSaveStatus('dirty');
        }
        return true;
      } catch (err) {
        if (err instanceof StaffApiError && err.status === 401) {
          await handleStaffAuthExpired();
          return false;
        }
        const msg = err instanceof Error ? err.message : String(err);
        console.error('Supabase cloud sync error:', err);
        setCloudSyncError(msg);
        setSaveStatus('error');
        return false;
      } finally {
        isPushingCloudRef.current = false;
        if (
          shouldFollowUp &&
          pendingCloudSnapshotRef.current &&
          pendingCloudOwnerRef.current === syncKey &&
          hydratedUserIdRef.current === syncKey
        ) {
          queuedImmediatePushRef.current = false;
          void pushDbToCloudNow(syncKey, pendingCloudSnapshotRef.current, {
            notifyOnSuccess: true,
          });
        } else {
          setCloudSyncing(false);
        }
      }
    },
    [isStaffMode, staffSession, handleStaffAuthExpired, showSaveDoneToast]
  );

  // 1 & 2. Unified startup + Cache-Version-Gated Cloud hydration (0 data-table egress on unchanged F5 reloads)
  useEffect(() => {
    if (!cloudKey) {
      hydratedUserIdRef.current = null;
      initialCloudHydratedRef.current = false;
      resetAccountDbMemory();
      clearCloudSyncMemory();
      clearStaffSyncMemory();
      setCloudRealtimeStatus('disconnected');
      return;
    }
    if (hydratedUserIdRef.current === cloudKey && dbRef.current) return;
    if (hydratedUserIdRef.current && hydratedUserIdRef.current !== cloudKey) {
      resetAccountDbMemory();
      clearCloudSyncMemory();
      clearStaffSyncMemory();
    }
    hydratedUserIdRef.current = cloudKey;
    initialCloudHydratedRef.current = false;

    let active = true;
    const savedYearId = getSavedActiveYearId(cloudKey);
    const legacyDbKey = getDbStorageKey(cloudKey);
    const scopedYearDbKey = savedYearId ? getDbStorageKey(cloudKey, savedYearId) : legacyDbKey;

    let localParsed: AppDatabase | null = null;
    try {
      const rawScoped = localStorage.getItem(scopedYearDbKey) || localStorage.getItem(legacyDbKey);
      if (rawScoped) {
        localParsed = normalizeDatabase(JSON.parse(rawScoped));
      }
    } catch {
      // ignore
    }
    const targetPendingYear = savedYearId || localParsed?.activeAcademicYearId;
    const pendingYearKey = getPendingSyncKey(cloudKey, targetPendingYear);
    const pendingLegacyKey = getPendingSyncKey(cloudKey);
    const hasPendingLocalSync = Boolean(
      (pendingYearKey && localStorage.getItem(pendingYearKey)) ||
        (pendingLegacyKey && localStorage.getItem(pendingLegacyKey))
    );

    if (localParsed) {
      applyHydratedDb(localParsed, cloudKey);
    } else {
      applyHydratedDb(createEmptyDatabase(), cloudKey);
    }

    (async () => {
      const tBootStart = performance.now();
      let headerMs = 0;
      let bootMode = 'full';
      setCloudPulling(true);
      try {
        const neededTablesForCurrentTab = TAB_REQUIRED_TABLES[activeTabRef.current] || [];

        const localHasData = Boolean(
          localParsed &&
            (localParsed.classes.length > 0 ||
              localParsed.students.length > 0 ||
              localParsed.teachers.length > 0 ||
              hasQueuedCloudDeletes(cloudKey, localParsed.activeAcademicYearId))
        );
        const suspectSanitizedTeachers = Boolean(
          !isStaffMode &&
            localParsed &&
            localParsed.teachers.length > 0 &&
            localParsed.teachers.every(
              (t) => !(t.photoUrl || '').trim() && !(t.homeroomClassId || '').trim()
            ) &&
            localParsed.teachers.reduce(
              (sum, t) => sum + (t.assignedClassIds?.length || 0),
              0
            ) <= 1
        );
        const pendingTablesOnBoot = localParsed
          ? readPendingTables(cloudKey, localParsed.activeAcademicYearId)
          : [];
        if (
          hasPendingLocalSync &&
          localParsed &&
          localHasData &&
          !suspectSanitizedTeachers &&
          (!isStaffMode || staffSession?.role === 'student')
        ) {
          if (pendingTablesOnBoot.length > 0) {
            // Never auto-push cached edits on reload — keep the draft and ask user to Save or Discard & Pull Cloud
            pendingCloudTablesRef.current.clear();
            pendingTablesOnBoot.forEach((tbl) => pendingCloudTablesRef.current.add(tbl));
            pendingCloudSnapshotRef.current = localParsed;
            pendingCloudOwnerRef.current = cloudKey;
            setDirtyTablesCount(pendingCloudTablesRef.current.size);
            setHasStaleBootDraft(true);
            setCloudSyncError(null);
            setSaveStatus('dirty');
            return;
          } else {
            // Legacy/stale pending flag without dirty-table metadata: clear it and run normal fast Delta/Cloud pull
            clearPendingSyncFlags(cloudKey, localParsed.activeAcademicYearId);
          }
        }
        if (hasPendingLocalSync && suspectSanitizedTeachers) {
          console.warn(
            '[App] Skipped blind startup push because cached teacher rows look stripped; pulling Cloud instead.'
          );
          if (localParsed) clearPendingSyncFlags(cloudKey, localParsed.activeAcademicYearId);
        }

        // Fast ~150-byte cloud version gate before pulling tables
        const cacheMeta = localParsed
          ? readCloudCacheMeta(cloudKey, localParsed.activeAcademicYearId)
          : null;
        const canUseCacheMeta = Boolean(
          localParsed &&
            cacheMeta?.cloudUpdatedAt &&
            cacheMeta.loadedTables.length > 0 &&
            Date.now() - cacheMeta.verifiedAt < CLOUD_CACHE_TTL_MS
        );
        const canUseDeltaSync = Boolean(
          canUseCacheMeta &&
            cacheMeta &&
            Date.now() - cacheMeta.verifiedAt < CLOUD_CACHE_TTL_MS &&
            (!isStaffMode ||
              staffSession?.role === 'teacher' ||
              staffSession?.role === 'class_leader')
        );
        let checkedHeader: { updatedAt: string; activeAcademicYearId: string } | null = null;
        if (canUseCacheMeta && cacheMeta && localParsed) {
          const tHeader = performance.now();
          checkedHeader =
            isStaffMode && staffSession
              ? await fetchStaffCloudHeader()
              : await fetchCloudSyncHeader(cloudKey);
          headerMs = Math.round(performance.now() - tHeader);
          if (!active) return;
          const headerYear =
            checkedHeader?.activeAcademicYearId || localParsed.activeAcademicYearId;
          if (
            checkedHeader &&
            checkedHeader.updatedAt &&
            checkedHeader.updatedAt === cacheMeta.cloudUpdatedAt &&
            headerYear === localParsed.activeAcademicYearId
          ) {
            if (isStaffMode && staffSession) {
              seedStaffSyncBaseline(
                staffSession,
                localParsed.activeAcademicYearId,
                localParsed,
                checkedHeader.updatedAt,
                cacheMeta.loadedTables
              );
            } else {
              seedCloudSyncBaseline(
                cloudKey,
                localParsed.activeAcademicYearId,
                localParsed,
                checkedHeader.updatedAt,
                cacheMeta.loadedTables
              );
            }
            const { db: withTabTables, fetchedTables } =
              isStaffMode && staffSession
                ? await fetchStaffMissingTables(
                    staffSession,
                    localParsed,
                    neededTablesForCurrentTab
                  )
                : await fetchMissingCloudTables(
                    cloudKey,
                    localParsed,
                    neededTablesForCurrentTab
                  );
            if (!active) return;
            if (fetchedTables.length > 0) {
              applyHydratedDb(withTabTables, cloudKey);
            }
            const nextMeta =
              isStaffMode && staffSession
                ? getStaffSessionMeta(cloudKey, localParsed.activeAcademicYearId)
                : getCloudSessionMeta(cloudKey, localParsed.activeAcademicYearId);
            writeCloudCacheMeta(cloudKey, localParsed.activeAcademicYearId, {
              cloudUpdatedAt: checkedHeader.updatedAt,
              loadedTables: nextMeta?.loadedTables || cacheMeta.loadedTables,
              verifiedAt: Date.now(),
            });
            setCloudSyncError(null);
            setSaveStatus('saved');
            lastHeaderCheckAtRef.current = Date.now();
            setLastRealtimeSyncAt(new Date().toISOString());
            return;
          }
        }

        // Cloud version changed: run fast Delta Sync (only changed rows for active tab) instead of re-downloading all tables
        const useDeltaNow = Boolean(
          canUseDeltaSync &&
            cacheMeta &&
            localParsed &&
            (!checkedHeader?.activeAcademicYearId ||
              checkedHeader.activeAcademicYearId === localParsed.activeAcademicYearId)
        );
        bootMode = useDeltaNow ? 'delta' : 'full';
        const tData = performance.now();
        const cloudDb = useDeltaNow && cacheMeta && localParsed
          ? isStaffMode && staffSession
            ? await fetchStaffDatabase(staffSession, undefined, {
                tables: neededTablesForCurrentTab,
                fallbackBaseDb: localParsed,
                sinceUpdatedAt: cacheMeta.cloudUpdatedAt,
              })
            : await fetchCloudDeltaUpdate(
                cloudKey,
                localParsed,
                cacheMeta.cloudUpdatedAt,
                neededTablesForCurrentTab,
                cacheMeta.loadedTables
              )
          : isStaffMode && staffSession
          ? await fetchStaffDatabase(staffSession, undefined, {
              tables: neededTablesForCurrentTab,
              fallbackBaseDb: localParsed,
            })
          : await fetchCloudDatabase(cloudKey, undefined, {
              tables: neededTablesForCurrentTab,
              fallbackBaseDb: localParsed,
            });
        const totalMs = Math.round(performance.now() - tBootStart);
        if (totalMs > 1500) {
          console.warn(
            `[sync] Slow startup pull (${totalMs}ms, mode=${bootMode}, header=${headerMs}ms, data=${Math.round(
              performance.now() - tData
            )}ms, tab=${activeTabRef.current})`
          );
        }
        if (!active) return;

        if (cloudDb) {
          const preferredClassId = dbRef.current?.activeClassId || localParsed?.activeClassId;
          const hydratedCloud =
            preferredClassId && cloudDb.classes.some((c) => c.id === preferredClassId)
              ? { ...cloudDb, activeClassId: preferredClassId }
              : cloudDb;
          applyHydratedDb(hydratedCloud, cloudKey);
          const sessionMeta =
            isStaffMode && staffSession
              ? getStaffSessionMeta(cloudKey, hydratedCloud.activeAcademicYearId)
              : getCloudSessionMeta(cloudKey, hydratedCloud.activeAcademicYearId);
          if (sessionMeta?.cloudUpdatedAt) {
            writeCloudCacheMeta(cloudKey, hydratedCloud.activeAcademicYearId, {
              cloudUpdatedAt: sessionMeta.cloudUpdatedAt,
              loadedTables: sessionMeta.loadedTables,
              verifiedAt: Date.now(),
            });
          }
          setCloudSyncError(null);
          setSaveStatus('saved');
          lastHeaderCheckAtRef.current = Date.now();
          setLastRealtimeSyncAt(new Date().toISOString());
        } else if (
          !isStaffMode &&
          localParsed &&
          (localParsed.classes.length > 0 ||
            localParsed.teachers.length > 0 ||
            Boolean(localParsed.settings.schoolName))
        ) {
          await pushDbToCloudNow(cloudKey, localParsed, { forceFull: true });
        } else {
          setCloudSyncError(null);
          setSaveStatus('saved');
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof StaffApiError && err.status === 401) {
          await handleStaffAuthExpired();
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        console.error('Supabase cloud hydration error:', err);
        setCloudSyncError(msg);
        setSaveStatus('error');
      } finally {
        if (active) {
          initialCloudHydratedRef.current = true;
          setCloudPulling(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [cloudKey, isStaffMode, staffSession, applyHydratedDb, resetAccountDbMemory, pushDbToCloudNow, handleStaffAuthExpired]);

  // 2a. Lazy-load missing tables on tab change or when opening the Academic Year transition modal
  const ensureCloudTablesLoaded = useCallback(
    async (requiredTables: string[]) => {
      if (!cloudKey || !initialCloudHydratedRef.current || !dbRef.current) return;
      if (isPushingCloudRef.current || pendingCloudSnapshotRef.current) return;
      try {
        const curDb = dbRef.current;
        const { db: nextDb, fetchedTables } =
          isStaffMode && staffSession
            ? await fetchStaffMissingTables(staffSession, curDb, requiredTables)
            : await fetchMissingCloudTables(cloudKey, curDb, requiredTables);
        if (fetchedTables.length === 0 || !dbRef.current) return;
        const preservedActiveClassId =
          dbRef.current.activeClassId &&
          nextDb.classes.some((c) => c.id === dbRef.current!.activeClassId)
            ? dbRef.current.activeClassId
            : nextDb.activeClassId;
        applyHydratedDb({ ...nextDb, activeClassId: preservedActiveClassId }, cloudKey);
        const sessionMeta =
          isStaffMode && staffSession
            ? getStaffSessionMeta(cloudKey, nextDb.activeAcademicYearId)
            : getCloudSessionMeta(cloudKey, nextDb.activeAcademicYearId);
        const existingLocalMeta = readCloudCacheMeta(cloudKey, nextDb.activeAcademicYearId);
        writeCloudCacheMeta(cloudKey, nextDb.activeAcademicYearId, {
          cloudUpdatedAt:
            sessionMeta?.cloudUpdatedAt || existingLocalMeta?.cloudUpdatedAt || '',
          loadedTables: sessionMeta?.loadedTables || existingLocalMeta?.loadedTables || [],
          verifiedAt: Date.now(),
        });
      } catch (err) {
        if (err instanceof StaffApiError && err.status === 401) {
          await handleStaffAuthExpired();
          return;
        }
        console.error('Lazy cloud table load error:', err);
      }
    },
    [cloudKey, isStaffMode, staffSession, applyHydratedDb, handleStaffAuthExpired]
  );

  useEffect(() => {
    if (!cloudKey || !db?.activeAcademicYearId || !initialCloudHydratedRef.current) return;
    const req = TAB_REQUIRED_TABLES[activeTab] || [];
    if (req.length > 0) {
      void ensureCloudTablesLoaded(req);
    }
  }, [activeTab, cloudKey, db?.activeAcademicYearId, ensureCloudTablesLoaded]);

  useEffect(() => {
    if (yearModalOpen && cloudKey && !isStaffMode && initialCloudHydratedRef.current) {
      void ensureCloudTablesLoaded(['attendance_records', 'class_score_sheets']);
    }
  }, [yearModalOpen, cloudKey, isStaffMode, ensureCloudTablesLoaded]);

  // 2b. Lightweight tab-focus cloud check (replaces Realtime WebSocket to eliminate Realtime Egress)
  useEffect(() => {
    if (!cloudKey) {
      setCloudRealtimeStatus('disconnected');
      return;
    }
    setCloudRealtimeStatus('disconnected');
    let active = true;

    const checkCloudUpdateOnFocus = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      if (!initialCloudHydratedRef.current || !dbRef.current) return;
      if (
        isPushingCloudRef.current ||
        pendingCloudSnapshotRef.current ||
        pendingCloudTablesRef.current.size > 0
      ) {
        return;
      }
      if (Date.now() - lastHeaderCheckAtRef.current < 20_000) return;

      const curDb = dbRef.current;
      const pendingYearKey = getPendingSyncKey(cloudKey, curDb.activeAcademicYearId);
      const pendingLegacyKey = getPendingSyncKey(cloudKey);
      if (
        (pendingYearKey && localStorage.getItem(pendingYearKey)) ||
        (pendingLegacyKey && localStorage.getItem(pendingLegacyKey))
      ) {
        return;
      }

      lastHeaderCheckAtRef.current = Date.now();
      let startedPull = false;
      try {
        const header =
          isStaffMode && staffSession
            ? await fetchStaffCloudHeader()
            : await fetchCloudSyncHeader(cloudKey);
        if (!active || !header?.updatedAt) return;
        const localMeta = readCloudCacheMeta(cloudKey, curDb.activeAcademicYearId);
        if (
          localMeta?.cloudUpdatedAt === header.updatedAt &&
          (!header.activeAcademicYearId ||
            header.activeAcademicYearId === curDb.activeAcademicYearId)
        ) {
          return;
        }

        startedPull = true;
        setCloudPulling(true);
        const useFocusDelta = Boolean(
          localMeta?.cloudUpdatedAt &&
            Date.now() - localMeta.verifiedAt < 6 * 60 * 60 * 1000 &&
            (!header.activeAcademicYearId ||
              header.activeAcademicYearId === curDb.activeAcademicYearId) &&
            (!isStaffMode ||
              staffSession?.role === 'teacher' ||
              staffSession?.role === 'class_leader')
        );
        const remoteDb =
          useFocusDelta && localMeta
            ? isStaffMode && staffSession
              ? await fetchStaffDatabase(staffSession, curDb.activeAcademicYearId, {
                  tables: TAB_REQUIRED_TABLES[activeTabRef.current],
                  fallbackBaseDb: curDb,
                  sinceUpdatedAt: localMeta.cloudUpdatedAt,
                })
              : await fetchCloudDeltaUpdate(
                  cloudKey,
                  curDb,
                  localMeta.cloudUpdatedAt,
                  TAB_REQUIRED_TABLES[activeTabRef.current],
                  localMeta.loadedTables
                )
            : isStaffMode && staffSession
            ? await fetchStaffDatabase(staffSession, curDb.activeAcademicYearId, {
                tables: TAB_REQUIRED_TABLES[activeTabRef.current],
                fallbackBaseDb: curDb,
              })
            : await fetchCloudDatabase(cloudKey, curDb.activeAcademicYearId, {
                tables: TAB_REQUIRED_TABLES[activeTabRef.current],
                fallbackBaseDb: curDb,
              });
        if (!active || !remoteDb || !dbRef.current) return;
        const preservedActiveClassId =
          dbRef.current.activeClassId &&
          remoteDb.classes.some((c) => c.id === dbRef.current!.activeClassId)
            ? dbRef.current.activeClassId
            : remoteDb.activeClassId;
        const applied = applyHydratedDb(
          { ...remoteDb, activeClassId: preservedActiveClassId },
          cloudKey
        );
        const sessionMeta =
          isStaffMode && staffSession
            ? getStaffSessionMeta(cloudKey, applied.activeAcademicYearId)
            : getCloudSessionMeta(cloudKey, applied.activeAcademicYearId);
        if (sessionMeta?.cloudUpdatedAt) {
          writeCloudCacheMeta(cloudKey, applied.activeAcademicYearId, {
            cloudUpdatedAt: sessionMeta.cloudUpdatedAt,
            loadedTables: sessionMeta.loadedTables,
            verifiedAt: Date.now(),
          });
        }
        setCloudSyncError(null);
        setSaveStatus('saved');
        setLastRealtimeSyncAt(new Date().toISOString());
        setRealtimeToastMsg('🔄 បានទទួលទិន្នន័យថ្មីពី Supabase Cloud');
        window.setTimeout(() => setRealtimeToastMsg(''), 2400);
      } catch (err) {
        if (err instanceof StaffApiError && err.status === 401) {
          await handleStaffAuthExpired();
        }
        // Ignore transient background focus checks
      } finally {
        if (startedPull && active) {
          setCloudPulling(false);
        }
      }
    };

    document.addEventListener('visibilitychange', checkCloudUpdateOnFocus);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', checkCloudUpdateOnFocus);
    };
  }, [cloudKey, isStaffMode, staffSession, applyHydratedDb, handleStaffAuthExpired]);

  // 3. Auto-persist locally immediately & diff-sync real data changes to Supabase Database
  useEffect(() => {
    // CRITICAL: Never write or push if `db` belongs to a different account (prevents cross-session Guest/Student -> Admin overwrite)
    if (!db || !cloudKey || dbOwnerKey !== cloudKey || !initialCloudHydratedRef.current) return;

    setSavedActiveYearId(cloudKey, db.activeAcademicYearId);
    // Debounce localStorage serialization (single year-scoped copy) so rapid edits never freeze the UI or exhaust 5MB quota
    if (localSaveTimerRef.current) window.clearTimeout(localSaveTimerRef.current);
    const dbToPersist = db;
    localSaveTimerRef.current = window.setTimeout(() => {
      persistDbToLocalStorage(cloudKey, dbToPersist);
      localSaveTimerRef.current = null;
    }, 250);

    if (db === lastHydratedRef.current) {
      return;
    }

    // Guests and role-locked accounts are strictly read-only — never push writes or queue pending sync
    if (isStaffMode && staffSession?.role === 'guest') {
      return;
    }
    if (isStaffMode && staffSession) {
      const lockCheck = getRoleEditLockStatus(
        {
          role: staffSession.role,
          accountId: staffSession.accountId,
          displayName: staffSession.displayName,
          assignedClassIds: staffSession.assignedClassIds,
          impersonatingFromAdmin: false,
        },
        db.settings.editLocks,
        db.activeClassId
      );
      if (lockCheck.locked && staffSession.role !== 'class_leader') {
        return;
      }
    }

    const changedTables = getChangedDatabaseTables(lastCloudBasisRef.current, db);
    if (changedTables.length === 0) {
      lastCloudBasisRef.current = db;
      immediateFlushRef.current = false;
      return;
    }
    lastCloudBasisRef.current = db;
    changedTables.forEach((tbl) => pendingCloudTablesRef.current.add(tbl));
    setDirtyTablesCount(pendingCloudTablesRef.current.size);

    const pendingKey = getPendingSyncKey(cloudKey, db.activeAcademicYearId);
    if (pendingKey) {
      try {
        localStorage.setItem(pendingKey, String(Date.now()));
      } catch {
        // ignore
      }
    }
    writePendingTables(cloudKey, db.activeAcademicYearId, pendingCloudTablesRef.current);

    syncRevisionRef.current += 1;
    pendingCloudSnapshotRef.current = db;
    pendingCloudOwnerRef.current = cloudKey;

    const shouldFlushNow = immediateFlushRef.current;
    immediateFlushRef.current = false;

    if (shouldFlushNow) {
      setSaveStatus('saving');
      if (isPushingCloudRef.current) {
        queuedImmediatePushRef.current = true;
        return;
      }
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      void pushDbToCloudNow(cloudKey, db, { notifyOnSuccess: true });
      return;
    }

    // Inline / multi-step edit: keep safely in localStorage draft until user clicks Save
    if (!isPushingCloudRef.current) {
      setSaveStatus('dirty');
    }
  }, [db, dbOwnerKey, cloudKey, isStaffMode, staffSession, pushDbToCloudNow]);

  // Flush localStorage cache on leave/reload (no silent background push) and warn if unsaved drafts exist
  useEffect(() => {
    if (!cloudKey) return;
    const flushLocalDraft = () => {
      if (localSaveTimerRef.current && dbRef.current && dbOwnerKey === cloudKey) {
        window.clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
        persistDbToLocalStorage(cloudKey, dbRef.current);
      }
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      flushLocalDraft();
      if (pendingCloudTablesRef.current.size > 0 || isPushingCloudRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushLocalDraft();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', flushLocalDraft);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', flushLocalDraft);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [cloudKey, dbOwnerKey]);

  const handleManualCloudSync = async () => {
    if (!cloudKey || !db) return;
    await pushDbToCloudNow(cloudKey, db, { forceFull: !isStaffMode, notifyOnSuccess: true });
  };

  const handleSavePendingChanges = async () => {
    if (!cloudKey || !dbRef.current) return;
    if (localSaveTimerRef.current) {
      window.clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
      persistDbToLocalStorage(cloudKey, dbRef.current);
    }
    const tables = Array.from(pendingCloudTablesRef.current);
    const ok = await pushDbToCloudNow(cloudKey, dbRef.current, {
      onlyTables: tables.length > 0 ? tables : undefined,
      forceFull: tables.length === 0 && !isStaffMode,
      notifyOnSuccess: true,
    });
    if (ok) {
      setHasStaleBootDraft(false);
    }
  };

  const handleManualCloudPull = async () => {
    if (!cloudKey) return;
    setCloudPulling(true);
    try {
      const remoteDb =
        isStaffMode && staffSession
          ? await fetchStaffDatabase(staffSession, dbRef.current?.activeAcademicYearId)
          : await fetchCloudDatabase(cloudKey, dbRef.current?.activeAcademicYearId);
      if (remoteDb) {
        clearPendingSyncFlags(cloudKey, remoteDb.activeAcademicYearId);
        pendingCloudTablesRef.current.clear();
        pendingCloudSnapshotRef.current = null;
        pendingCloudOwnerRef.current = null;
        queuedImmediatePushRef.current = false;
        setDirtyTablesCount(0);
        setHasStaleBootDraft(false);
        applyHydratedDb(remoteDb, cloudKey);
        const sessionMeta =
          isStaffMode && staffSession
            ? getStaffSessionMeta(cloudKey, remoteDb.activeAcademicYearId)
            : getCloudSessionMeta(cloudKey, remoteDb.activeAcademicYearId);
        if (sessionMeta?.cloudUpdatedAt) {
          writeCloudCacheMeta(cloudKey, remoteDb.activeAcademicYearId, {
            cloudUpdatedAt: sessionMeta.cloudUpdatedAt,
            loadedTables: sessionMeta.loadedTables,
            verifiedAt: Date.now(),
          });
        }
        setCloudSyncError(null);
        setSaveStatus('saved');
        setLastRealtimeSyncAt(new Date().toISOString());
      }
    } catch (err) {
      if (err instanceof StaffApiError && err.status === 401) {
        await handleStaffAuthExpired();
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setCloudSyncError(msg);
      setSaveStatus('error');
    } finally {
      setCloudPulling(false);
    }
  };

  const handleDiscardDraftAndPull = async () => {
    if (!cloudKey) return;
    const yearId = dbRef.current?.activeAcademicYearId;
    clearPendingSyncFlags(cloudKey, yearId);
    clearQueuedCloudDeletesForUser(cloudKey);
    pendingCloudTablesRef.current.clear();
    pendingCloudSnapshotRef.current = null;
    pendingCloudOwnerRef.current = null;
    queuedImmediatePushRef.current = false;
    setDirtyTablesCount(0);
    setHasStaleBootDraft(false);
    setSaveStatus('saved');
    await handleManualCloudPull();
  };

  const currentTeacher = useMemo(() => {
    if (!db || session.role !== 'teacher') return undefined;
    return db.teachers.find((t) => t.id === session.accountId);
  }, [db, session.role, session.accountId]);

  useEffect(() => {
    if (session.role !== 'teacher' || !currentTeacher) return;
    const nextIds = currentTeacher.assignedClassIds || [];
    const sameLength = nextIds.length === session.assignedClassIds.length;
    const sameOrder = sameLength && nextIds.every((id, i) => id === session.assignedClassIds[i]);
    if (!sameOrder || session.displayName !== currentTeacher.fullName) {
      setSession((prev) =>
        prev.role === 'teacher' && prev.accountId === currentTeacher.id
          ? { ...prev, displayName: currentTeacher.fullName, assignedClassIds: nextIds }
          : prev
      );
    }
  }, [
    session.role,
    session.accountId,
    session.assignedClassIds,
    session.displayName,
    currentTeacher,
  ]);

  const studentCountByClassId = useMemo(() => {
    const map = new Map<string, number>();
    if (!db) return map;
    db.students.forEach((s) => {
      if (s.status === 'កំពុងសិក្សា') {
        map.set(s.classId, (map.get(s.classId) || 0) + 1);
      }
    });
    return map;
  }, [db?.students]);

  const homeroomClassIdForTeacher =
    session.role === 'teacher' ? currentTeacher?.homeroomClassId || '' : '';

  // Visible classrooms restricted strictly by role (uses live teacher record so newly added classes appear at once)
  const accessibleClasses = useMemo(() => {
    if (!db || db.classes.length === 0) return [];
    if (session.role === 'admin') {
      return db.classes;
    }
    const allowedIds =
      session.role === 'teacher'
        ? currentTeacher?.assignedClassIds ?? session.assignedClassIds
        : session.assignedClassIds;
    if (!allowedIds || allowedIds.length === 0) {
      return session.role === 'class_leader' ? db.classes.slice(0, 1) : db.classes;
    }
    const filtered = db.classes.filter((c) => allowedIds.includes(c.id));
    return filtered.length > 0 ? filtered : db.classes.slice(0, 1);
  }, [db, session, currentTeacher]);

  const activeClass: Classroom | undefined = useMemo(() => {
    if (!db || accessibleClasses.length === 0) return undefined;
    return (
      accessibleClasses.find((c) => c.id === db.activeClassId) ||
      accessibleClasses[0]
    );
  }, [db, accessibleClasses]);

  const isManager = session.role === 'admin' || session.role === 'teacher';

  const isPureAdmin = session.role === 'admin' && !session.impersonatingFromAdmin;

  // Role-specific Mobile Bottom Navigation (5 visible + Menu = 6 total) & Desktop Sidebar/Topbar
  // Order & visibility are globally controlled by Admin and synced via `db.settings.navMenu`
  const { mobileNavItems, desktopNavItems, hiddenNavItems, orderedAllNavItems } = useMemo(() => {
    const roleItems: NavMenuItemDef[] =
      session.role === 'class_leader' || session.role === 'student' || session.role === 'guest'
        ? [
            { id: 'dashboard', label: 'ទំព័រដើម', shortLabel: 'ដើម', icon: <Home className="h-4 w-4 shrink-0" /> },
            { id: 'attendance', label: 'វត្តមាន', shortLabel: 'វត្តមាន', icon: <CalendarCheck className="h-4 w-4 shrink-0" /> },
            { id: 'students', label: 'សិស្ស', shortLabel: 'សិស្ស', icon: <Users className="h-4 w-4 shrink-0" /> },
            { id: 'seating', label: 'ប្លង់តុ', shortLabel: 'ប្លង់តុ', icon: <Grid className="h-4 w-4 shrink-0" /> },
            { id: 'teaching', label: 'កាលវិភាគ', shortLabel: 'កាលវិភាគ', icon: <BookOpen className="h-4 w-4 shrink-0" /> },
            { id: 'gradebook', label: 'ពិន្ទុ', shortLabel: 'ពិន្ទុ', icon: <FileSpreadsheet className="h-4 w-4 shrink-0" /> },
            { id: 'reports', label: 'របាយការណ៍', shortLabel: 'របាយការណ៍', icon: <FileBarChart2 className="h-4 w-4 shrink-0" /> },
          ]
        : [
            { id: 'dashboard', label: 'ទំព័រដើម', shortLabel: 'ដើម', icon: <Home className="h-4 w-4 shrink-0" /> },
            { id: 'attendance', label: 'វត្តមាន', shortLabel: 'វត្តមាន', icon: <CalendarCheck className="h-4 w-4 shrink-0" /> },
            { id: 'students', label: 'សិស្ស', shortLabel: 'សិស្ស', icon: <Users className="h-4 w-4 shrink-0" /> },
            { id: 'gradebook', label: 'ពិន្ទុ', shortLabel: 'ពិន្ទុ', icon: <FileSpreadsheet className="h-4 w-4 shrink-0" /> },
            { id: 'reports', label: 'របាយការណ៍', shortLabel: 'របាយការណ៍', icon: <FileBarChart2 className="h-4 w-4 shrink-0" /> },
            { id: 'seating', label: 'ប្លង់តុ', shortLabel: 'ប្លង់តុ', icon: <Grid className="h-4 w-4 shrink-0" /> },
            { id: 'picker', label: 'ហៅឈ្មោះ', shortLabel: 'ហៅឈ្មោះ', icon: <Dices className="h-4 w-4 shrink-0" /> },
            { id: 'teaching', label: 'កាលវិភាគ', shortLabel: 'កាលវិភាគ', icon: <BookOpen className="h-4 w-4 shrink-0" /> },
            { id: 'settings', label: 'ការកំណត់', shortLabel: 'កំណត់', icon: <Settings className="h-4 w-4 shrink-0" /> },
          ];

    const { orderedAll, visibleItems, hiddenItems, bottomBarItems } =
      applyNavMenuOrderAndVisibility(roleItems, db?.settings.navMenu);

    return {
      mobileNavItems: bottomBarItems,
      desktopNavItems: visibleItems,
      hiddenNavItems: hiddenItems,
      orderedAllNavItems: orderedAll,
    };
  }, [session.role, db?.settings.navMenu]);

  const activeYearPack = useMemo(
    () =>
      db?.academicYears?.find((y) => y.id === db.activeAcademicYearId) ||
      db?.academicYears?.[0],
    [db?.academicYears, db?.activeAcademicYearId]
  );
  const isYearLocked = Boolean(activeYearPack?.locked);
  const roleEditLockStatus = useMemo(
    () => getRoleEditLockStatus(session, db?.settings.editLocks, db?.activeClassId),
    [session, db?.settings.editLocks, db?.activeClassId]
  );
  const isRoleEditLocked = roleEditLockStatus.locked;

  const guardEditableYear = useCallback(() => {
    if (roleEditLockStatus.locked) {
      const msg = roleEditLockStatus.reason;
      setYearGuardToast(msg);
      window.setTimeout(() => {
        setYearGuardToast((prev) => (prev === msg ? null : prev));
      }, 4000);
      return false;
    }
    if (!activeYearPack?.locked) return true;
    const msg = `ឆ្នាំសិក្សា ${activeYearPack.label} ត្រូវបានចាក់សោ Read-Only (មើល និង Print តែប៉ុណ្ណោះ) — Admin អាចដោះសោដើម្បីកែ!`;
    setYearGuardToast(msg);
    window.setTimeout(() => {
      setYearGuardToast((prev) => (prev === msg ? null : prev));
    }, 4000);
    return false;
  }, [activeYearPack, roleEditLockStatus]);

  const syncSessionAfterYearChange = useCallback((nextDb: AppDatabase) => {
    setSession((prev) => {
      if (prev.role === 'teacher') {
        const matched = nextDb.teachers.find((t) => t.id === prev.accountId);
        return {
          ...prev,
          assignedClassIds: matched ? matched.assignedClassIds : [],
        };
      }
      if (prev.role === 'class_leader') {
        const matchedAcc = nextDb.accessAccounts.find(
          (a) => a.id === prev.accountId || a.displayName === prev.displayName
        );
        if (matchedAcc) {
          return { ...prev, accountId: matchedAcc.id, assignedClassIds: [matchedAcc.classId] };
        }
        if (prev.impersonatedBy) {
          return {
            role: prev.impersonatedBy.role,
            accountId: prev.impersonatedBy.accountId,
            displayName: prev.impersonatedBy.displayName,
            assignedClassIds: prev.impersonatedBy.assignedClassIds,
            impersonatingFromAdmin: false,
          };
        }
        return { ...prev, assignedClassIds: [] };
      }
      return prev;
    });
  }, []);

  if (!db) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 rounded-2xl bg-white px-6 py-4 shadow-md">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          <span className="text-sm font-bold text-slate-700">
            កំពុងបើក Krou.Smart...
          </span>
        </div>
      </div>
    );
  }

  // ==================== SESSION & IMPERSONATION HANDLERS ====================
  const handleSelectSession = (nextSession: ActiveSession, targetClassId?: string) => {
    if (isStaffMode) return;
    setSession(nextSession);
    navigateToTab('dashboard');
    if (targetClassId) {
      setDb((prev) => (prev ? { ...prev, activeClassId: targetClassId } : prev));
    }
  };

  const handleSwitchAcademicYear = async (rawYearId: string) => {
    if (!db || isStaffMode) return;
    const targetYearId = normalizeAcademicYearId(rawYearId);
    if (targetYearId === db.activeAcademicYearId) {
      setYearModalOpen(false);
      return;
    }

    setYearSwitching(true);
    try {
      const currentSnapshot: AppDatabase = {
        ...db,
        academicYears: (db.academicYears || []).map((y) =>
          y.id === db.activeAcademicYearId ? { ...y, activeClassId: db.activeClassId } : y
        ),
      };

      if (cloudUser) {
        await pushDbToCloudNow(cloudUser.id, currentSnapshot);
      }

      const targetMeta =
        currentSnapshot.academicYears.find((y) => y.id === targetYearId) || {
          id: targetYearId,
          label: targetYearId,
          locked: false,
          createdAt: new Date().toISOString(),
        };

      let localTargetParsed: AppDatabase | null = null;
      if (cloudUser) {
        try {
          const rawLocalTarget = localStorage.getItem(getDbStorageKey(cloudUser.id, targetYearId));
          if (rawLocalTarget) {
            localTargetParsed = normalizeDatabase(JSON.parse(rawLocalTarget));
          }
        } catch {
          // ignore
        }
      }

      const pendingTargetKey = getPendingSyncKey(cloudUser?.id, targetYearId);
      const hasTargetPending = Boolean(pendingTargetKey && localStorage.getItem(pendingTargetKey));

      let cloudTarget: AppDatabase | null = null;
      if (cloudUser && !hasTargetPending) {
        try {
          cloudTarget = await fetchCloudDatabase(cloudUser.id, targetYearId, {
            tables: TAB_REQUIRED_TABLES[activeTabRef.current],
            fallbackBaseDb: localTargetParsed,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setCloudSyncError(msg);
          setYearGuardToast(`មិនអាចទាញទិន្នន័យឆ្នាំសិក្សា ${targetMeta.label} បានទេ៖ ${msg}`);
          window.setTimeout(() => setYearGuardToast(null), 5000);
          return;
        }
      }

      const baseTarget =
        hasTargetPending && localTargetParsed
          ? localTargetParsed
          : cloudTarget && cloudTarget.activeAcademicYearId === targetYearId
          ? cloudTarget
          : localTargetParsed || createEmptyDatabase(targetYearId, targetMeta.label);

      const mergedTarget = normalizeDatabase({
        ...baseTarget,
        activeAcademicYearId: targetYearId,
        academicYears: currentSnapshot.academicYears,
        settings: {
          ...currentSnapshot.settings,
          academicYear: targetMeta.label,
        },
        teachers: currentSnapshot.teachers,
        activeClassId:
          baseTarget.activeClassId || targetMeta.activeClassId || baseTarget.classes[0]?.id || '',
      });

      if (cloudUser) {
        await switchActiveCloudAcademicYear(cloudUser.id, targetYearId).catch(() => {});
      }

      const applied = applyHydratedDb(mergedTarget, cloudUser?.id);
      syncSessionAfterYearChange(applied);
      setYearModalOpen(false);
      setYearGuardToast(`បានប្ដូរទៅឆ្នាំសិក្សា ${targetMeta.label} រួចរាល់`);
      window.setTimeout(() => setYearGuardToast(null), 3200);
    } finally {
      setYearSwitching(false);
    }
  };

  const handleToggleYearLock = (yearId: string, nextLocked: boolean) => {
    if (session.role !== 'admin') return;
    const normalizedId = normalizeAcademicYearId(yearId);
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        academicYears: (prev.academicYears || []).map((y) =>
          y.id === normalizedId ? { ...y, locked: nextLocked } : y
        ),
      };
    });
    const label =
      db?.academicYears?.find((y) => y.id === normalizedId)?.label || normalizedId;
    setYearGuardToast(
      nextLocked
        ? `បានចាក់សោ Read-Only សម្រាប់ឆ្នាំសិក្សា ${label}`
        : `បានដោះសោឆ្នាំសិក្សា ${label} ដើម្បីកែសម្រួល`
    );
    window.setTimeout(() => setYearGuardToast(null), 3200);
  };

  const handleCreateNewYear = async (payload: {
    newYearId: string;
    newYearLabel: string;
    mode: NewYearCopyMode;
    lockSourceYear: boolean;
    grade11TrackChoice: 'science' | 'social';
  }) => {
    if (!db || session.role !== 'admin') return;
    setYearSwitching(true);
    try {
      const updatedSource: AppDatabase = {
        ...db,
        academicYears: (db.academicYears || []).map((y) =>
          y.id === db.activeAcademicYearId
            ? {
                ...y,
                locked: payload.lockSourceYear ? true : y.locked,
                activeClassId: db.activeClassId,
              }
            : y
        ),
      };

      if (cloudUser) {
        await pushDbToCloudNow(cloudUser.id, updatedSource);
      }

      const createdDb = buildNewAcademicYearDatabase({
        sourceDb: updatedSource,
        ...payload,
      });
      const applied = applyHydratedDb(createdDb, cloudUser?.id);

      if (cloudUser) {
        try {
          const pendingKey = getPendingSyncKey(cloudUser.id, applied.activeAcademicYearId);
          if (pendingKey) localStorage.setItem(pendingKey, '1');
        } catch {
          // ignore
        }
        await switchActiveCloudAcademicYear(cloudUser.id, applied.activeAcademicYearId).catch(() => {});
        await pushDbToCloudNow(cloudUser.id, applied, { forceFull: true });
      }

      syncSessionAfterYearChange(applied);
      setYearModalOpen(false);
      setYearGuardToast(`បានបង្កើតឆ្នាំសិក្សា ${payload.newYearLabel} រួចរាល់!`);
      window.setTimeout(() => setYearGuardToast(null), 3800);
    } finally {
      setYearSwitching(false);
    }
  };

  /**
   * Admin 1-Tap "Act as Teacher" — switches immediately into that Teacher's view without any login!
   */
  const handleActAsTeacher = (teacher: TeacherAccount) => {
    if (isStaffMode) return;
    const validSet = new Set(db.classes.map((c) => c.id));
    const normalized = normalizeTeacherAccount(teacher, validSet, db.activeAcademicYearId);
    const firstClassId = normalized.homeroomClassId || normalized.assignedClassIds[0];
    setSession({
      role: 'teacher',
      accountId: normalized.id,
      displayName: normalized.fullName,
      assignedClassIds: normalized.assignedClassIds,
      impersonatingFromAdmin: true,
      impersonatedBy: {
        role: 'admin',
        accountId: 'school_admin',
        displayName: db.settings.schoolName ? `Admin ${db.settings.schoolName}` : 'Admin សាលា',
        assignedClassIds: [],
        activeClassId: db?.activeClassId,
      },
    });
    if (firstClassId) {
      setDb((prev) => (prev ? { ...prev, activeClassId: firstClassId } : prev));
    }
    navigateToTab('dashboard');
  };

  /**
   * Admin or Homeroom Teacher 1-Tap "Act as Class President / Vice President" (without PIN!)
   */
  const handleActAsClassLeader = (acc: ClassAccessAccount) => {
    if (isStaffMode) return;
    const origin = session.impersonatedBy
      ? session.impersonatedBy
      : {
          role: session.role,
          accountId: session.accountId,
          displayName: session.displayName,
          assignedClassIds: session.assignedClassIds,
          activeClassId: db?.activeClassId,
        };
    setSession({
      role: 'class_leader',
      accountId: acc.id,
      displayName: acc.displayName,
      leaderPosition: acc.leaderPosition,
      assignedClassIds: [acc.classId],
      impersonatingFromAdmin: origin.role === 'admin',
      impersonatedBy: origin,
    });
    setDb((prev) => (prev ? { ...prev, activeClassId: acc.classId } : prev));
    navigateToTab('attendance');
  };

  const handleReturnFromImpersonation = () => {
    const origin = session.impersonatedBy;
    if (origin) {
      setSession({
        role: origin.role,
        accountId: origin.accountId,
        displayName: origin.displayName,
        assignedClassIds: origin.assignedClassIds,
        impersonatingFromAdmin: false,
      });
      if (origin.activeClassId) {
        setDb((prev) => (prev ? { ...prev, activeClassId: origin.activeClassId! } : prev));
      }
    } else {
      setSession({
        role: 'admin',
        accountId: 'school_admin',
        displayName: db.settings.schoolName ? `Admin ${db.settings.schoolName}` : 'Admin សាលា',
        assignedClassIds: [],
        impersonatingFromAdmin: false,
      });
    }
    navigateToTab('dashboard');
  };

  const handleOpenReport = (key: string) => {
    setInitialReportKey(key as ReportSectionKey);
    navigateToTab('reports');
  };

  // ==================== DATA MUTATION HANDLERS ====================
  const handleUpdateSettings = (settings: SchoolSettings) => {
    applyTypographyCssVariables(settings.typography);
    immediateFlushRef.current = true;
    setDb((prev) =>
      prev
        ? {
            ...prev,
            settings: {
              ...settings,
              navMenu: settings.navMenu ?? prev.settings.navMenu,
              editLocks: settings.editLocks ?? prev.settings.editLocks,
            },
            academicYears: (prev.academicYears || []).map((y) =>
              y.id === prev.activeAcademicYearId && settings.academicYear?.trim()
                ? { ...y, label: settings.academicYear.trim() }
                : y
            ),
          }
        : prev
    );
  };

  const handleUpdateNavMenu = (nextNavMenu: NavMenuConfig) => {
    if (!isPureAdmin) return;
    immediateFlushRef.current = true;
    setDb((prev) =>
      prev
        ? {
            ...prev,
            settings: {
              ...prev.settings,
              navMenu: nextNavMenu,
            },
          }
        : prev
    );
  };

  const handleUpdateEditLocks = (nextEditLocks: EditLocksConfig) => {
    if (!isPureAdmin) return;
    const normalized = normalizeEditLocksConfig(nextEditLocks);
    immediateFlushRef.current = true;
    setDb((prev) =>
      prev
        ? {
            ...prev,
            settings: {
              ...prev.settings,
              editLocks: normalized,
            },
          }
        : prev
    );
  };

  const handleToggleClassLeaderEditLock = async (classId: string, locked: boolean) => {
    if (!classId || !db) return;
    const curLocks = normalizeEditLocksConfig(db.settings.editLocks);

    if (isPureAdmin) {
      const nextMap = { ...curLocks.classLeadersLockedByClass };
      if (locked) {
        nextMap[classId] = true;
      } else {
        delete nextMap[classId];
      }
      handleUpdateEditLocks({ ...curLocks, classLeadersLockedByClass: nextMap });
      return;
    }

    if (session.role === 'teacher' && !curLocks.teachersLocked && !isYearLocked) {
      const teacher = db.teachers.find((t) => t.id === session.accountId);
      if (teacher?.homeroomClassId !== classId) {
        setYearGuardToast('គ្រូបង្រៀនអាចបិទ/បើកសិទ្ធិប្រធានថ្នាក់បានតែថ្នាក់ខ្លួនទទួលបន្ទុកប៉ុណ្ណោះ។');
        window.setTimeout(() => setYearGuardToast(null), 4000);
        return;
      }

      if (isStaffMode && staffSession) {
        try {
          setCloudSyncing(true);
          const res = await toggleStaffClassLeaderEditLock(classId, locked);
          const nextLocks = res.editLocks
            ? normalizeEditLocksConfig(res.editLocks)
            : (() => {
                const nextMap = { ...curLocks.classLeadersLockedByClass };
                if (locked) nextMap[classId] = true;
                else delete nextMap[classId];
                return { ...curLocks, classLeadersLockedByClass: nextMap };
              })();
          setDb((prev) => {
            if (!prev) return prev;
            const updated: AppDatabase = {
              ...prev,
              settings: { ...prev.settings, editLocks: nextLocks },
            };
            // Mark as already synced so teacher auto-push doesn't resend unchanged tables
            lastHydratedRef.current = updated;
            lastCloudBasisRef.current = updated;
            return updated;
          });
          if (res.cloudUpdatedAt && cloudKey) {
            const existingMeta = readCloudCacheMeta(cloudKey, db.activeAcademicYearId);
            writeCloudCacheMeta(cloudKey, db.activeAcademicYearId, {
              cloudUpdatedAt: res.cloudUpdatedAt,
              loadedTables: existingMeta?.loadedTables || [],
              verifiedAt: Date.now(),
            });
          }
          setYearGuardToast(
            locked
              ? 'បានបិទការកែប្រែរបស់ប្រធានថ្នាក់រួចរាល់!'
              : 'បានបើកការកែប្រែរបស់ប្រធានថ្នាក់វិញរួចរាល់!'
          );
          window.setTimeout(() => setYearGuardToast(null), 3200);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setYearGuardToast(msg);
          window.setTimeout(() => setYearGuardToast(null), 4000);
        } finally {
          setCloudSyncing(false);
        }
        return;
      }

      // Admin impersonating a teacher inside owner session
      const nextMap = { ...curLocks.classLeadersLockedByClass };
      if (locked) nextMap[classId] = true;
      else delete nextMap[classId];
      immediateFlushRef.current = true;
      setDb((prev) =>
        prev
          ? {
              ...prev,
              settings: {
                ...prev.settings,
                editLocks: { ...curLocks, classLeadersLockedByClass: nextMap },
              },
            }
          : prev
      );
    }
  };

  const applyTeacherClassRole = (
    prev: AppDatabase,
    teacherId: string,
    classId: string,
    role: 'homeroom' | 'teaching' | 'none'
  ): AppDatabase => {
    const validSet = new Set(prev.classes.map((c) => c.id));
    const activeYearId = prev.activeAcademicYearId;
    let updatedTeacherName = '';
    const nextTeachers = prev.teachers.map((rawT) => {
      const t = normalizeTeacherAccount(rawT, validSet, activeYearId);
      if (t.id !== teacherId) {
        // Only one homeroom teacher per class: release homeroom badge from previous homeroom teacher if reassigned
        if (role === 'homeroom' && t.homeroomClassId === classId) {
          const nextTeach = Array.from(new Set([...(t.teachingClassIds || []), classId]));
          return normalizeTeacherAccount(
            {
              ...t,
              homeroomClassId: '',
              teachingClassIds: nextTeach,
              assignedClassIds: nextTeach,
            },
            validSet,
            activeYearId,
            true
          );
        }
        return t;
      }

      updatedTeacherName = t.fullName;
      let nextHr = t.homeroomClassId || '';
      let nextTeach = [...(t.teachingClassIds || [])];

      if (role === 'homeroom') {
        if (nextHr && nextHr !== classId && !nextTeach.includes(nextHr)) {
          nextTeach = [nextHr, ...nextTeach];
        }
        nextHr = classId;
        nextTeach = nextTeach.filter((id) => id !== classId);
      } else if (role === 'teaching') {
        if (nextHr === classId) nextHr = '';
        if (!nextTeach.includes(classId)) nextTeach.push(classId);
      } else {
        if (t.assignedClassIds.length <= 1) return t;
        if (nextHr === classId) nextHr = '';
        nextTeach = nextTeach.filter((id) => id !== classId);
      }

      return normalizeTeacherAccount(
        {
          ...t,
          homeroomClassId: nextHr,
          teachingClassIds: nextTeach,
          assignedClassIds: [...(nextHr ? [nextHr] : []), ...nextTeach],
        },
        validSet,
        activeYearId,
        true
      );
    });

    const nextClasses = prev.classes.map((c) => {
      if (role === 'homeroom') {
        if (c.id === classId && updatedTeacherName) {
          return { ...c, homeroomTeacher: updatedTeacherName, homeroomTeacherId: teacherId };
        }
        if (
          c.id !== classId &&
          (c.homeroomTeacherId === teacherId ||
            (!c.homeroomTeacherId && updatedTeacherName && c.homeroomTeacher === updatedTeacherName))
        ) {
          return { ...c, homeroomTeacher: '', homeroomTeacherId: '' };
        }
        return c;
      }
      if (
        c.id === classId &&
        (c.homeroomTeacherId === teacherId ||
          (!c.homeroomTeacherId && updatedTeacherName && c.homeroomTeacher === updatedTeacherName))
      ) {
        return { ...c, homeroomTeacher: '', homeroomTeacherId: '' };
      }
      return c;
    });

    const targetTeacher = nextTeachers.find((t) => t.id === teacherId);
    const nextActiveClassId =
      role === 'none' &&
      prev.activeClassId === classId &&
      targetTeacher &&
      targetTeacher.assignedClassIds.length > 0
        ? targetTeacher.assignedClassIds[0]
        : prev.activeClassId;

    return {
      ...prev,
      teachers: nextTeachers,
      classes: nextClasses,
      activeClassId: nextActiveClassId,
    };
  };

  const handleSetTeacherClassRole = (
    teacherId: string,
    classId: string,
    role: 'homeroom' | 'teaching' | 'none'
  ) => {
    if (!guardEditableYear()) return;
    setDb((prev) => (prev ? applyTeacherClassRole(prev, teacherId, classId, role) : prev));
  };

  const handleSaveClassroom = (
    classroom: Classroom,
    setAsActive = false,
    teacherRole?: 'homeroom' | 'teaching'
  ) => {
    if (!guardEditableYear()) return;
    setDb((prev) => {
      if (!prev) return prev;
      const prevCls = prev.classes.find((c) => c.id === classroom.id);
      const exists = Boolean(prevCls);
      const nextClasses = exists
        ? prev.classes.map((c) => (c.id === classroom.id ? classroom : c))
        : [...prev.classes, classroom];
      let nextDb: AppDatabase = {
        ...prev,
        classes: nextClasses,
        activeClassId: setAsActive ? classroom.id : prev.activeClassId,
      };
      if (session.role === 'teacher' && teacherRole) {
        nextDb = applyTeacherClassRole(nextDb, session.accountId, classroom.id, teacherRole);
      } else if (prevCls?.homeroomTeacherId !== classroom.homeroomTeacherId) {
        const validSet = new Set(nextClasses.map((c) => c.id));
        const clearedTeachers = nextDb.teachers.map((t) => {
          if (t.homeroomClassId === classroom.id && t.id !== classroom.homeroomTeacherId) {
            return normalizeTeacherAccount(
              {
                ...t,
                homeroomClassId: '',
                assignedClassIds: [...(t.teachingClassIds || [])],
              },
              validSet,
              prev.activeAcademicYearId,
              true
            );
          }
          return t;
        });
        nextDb = { ...nextDb, teachers: clearedTeachers };
        if (classroom.homeroomTeacherId) {
          nextDb = applyTeacherClassRole(
            nextDb,
            classroom.homeroomTeacherId,
            classroom.id,
            'homeroom'
          );
        }
      }
      return nextDb;
    });
  };

  const handleDeleteClassroom = (classId: string) => {
    if (!guardEditableYear()) return;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      const removedStudents = cur.students.filter((s) => s.classId === classId).map((s) => s.id);
      const removedStudentSet = new Set(removedStudents);
      const removedAssignments = cur.assignments
        .filter((a) => a.classId === classId)
        .map((a) => a.id);
      const removedAssignmentSet = new Set(removedAssignments);
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        {
          table: 'assignment_submissions',
          ids: cur.submissions
            .filter(
              (sub) =>
                removedAssignmentSet.has(sub.assignmentId) || removedStudentSet.has(sub.studentId)
            )
            .map((sub) => sub.id),
        },
        {
          table: 'behavior_logs',
          ids: cur.behaviorLogs
            .filter((b) => b.classId === classId || removedStudentSet.has(b.studentId))
            .map((b) => b.id),
        },
        {
          table: 'student_prior_transcripts',
          ids: cur.priorTranscripts
            .filter((p) => removedStudentSet.has(p.studentId))
            .map((p) => p.id),
        },
        {
          table: 'class_daily_logs',
          ids: cur.classDailyLogs.filter((d) => d.classId === classId).map((d) => d.id),
        },
        {
          table: 'attendance_records',
          ids: cur.attendanceRecords.filter((r) => r.classId === classId).map((r) => r.id),
        },
        {
          table: 'teaching_logs',
          ids: cur.teachingLogs.filter((l) => l.classId === classId).map((l) => l.id),
        },
        { table: 'assignments', ids: removedAssignments },
        {
          table: 'class_score_sheets',
          ids: cur.scoreSheets.filter((s) => s.classId === classId).map((s) => s.id),
        },
        {
          table: 'class_access_accounts',
          ids: cur.accessAccounts.filter((a) => a.classId === classId).map((a) => a.id),
        },
        {
          table: 'homeroom_narrative_reports',
          ids: cur.homeroomReports.filter((h) => h.classId === classId).map((h) => h.id),
        },
        { table: 'students', ids: removedStudents },
        { table: 'classrooms', ids: [classId] },
      ]);
    }
    setDb((prev) => {
      if (!prev) return prev;
      const remaining = prev.classes.filter((c) => c.id !== classId);
      const validSet = new Set(remaining.map((c) => c.id));
      const nextTeachers = prev.teachers.map((t) =>
        normalizeTeacherAccount(
          {
            ...t,
            homeroomClassId: t.homeroomClassId === classId ? '' : t.homeroomClassId,
            teachingClassIds: (t.teachingClassIds || []).filter((id) => id !== classId),
            assignedClassIds: t.assignedClassIds.filter((id) => id !== classId),
          },
          validSet,
          prev.activeAcademicYearId,
          true
        )
      );
      const removedStudentSet = new Set(
        prev.students.filter((s) => s.classId === classId).map((s) => s.id)
      );
      const removedAssignmentSet = new Set(
        prev.assignments.filter((a) => a.classId === classId).map((a) => a.id)
      );
      return {
        ...prev,
        classes: remaining,
        teachers: nextTeachers,
        activeClassId:
          prev.activeClassId === classId ? remaining[0]?.id || '' : prev.activeClassId,
        students: prev.students.filter((s) => s.classId !== classId),
        teachingLogs: prev.teachingLogs.filter((l) => l.classId !== classId),
        attendanceRecords: prev.attendanceRecords.filter((r) => r.classId !== classId),
        assignments: prev.assignments.filter((a) => a.classId !== classId),
        submissions: prev.submissions.filter(
          (sub) =>
            !removedAssignmentSet.has(sub.assignmentId) && !removedStudentSet.has(sub.studentId)
        ),
        scoreSheets: prev.scoreSheets.filter((s) => s.classId !== classId),
        accessAccounts: prev.accessAccounts.filter((a) => a.classId !== classId),
        behaviorLogs: prev.behaviorLogs.filter(
          (b) => b.classId !== classId && !removedStudentSet.has(b.studentId)
        ),
        priorTranscripts: prev.priorTranscripts.filter((p) => !removedStudentSet.has(p.studentId)),
        classDailyLogs: prev.classDailyLogs.filter((d) => d.classId !== classId),
        homeroomReports: prev.homeroomReports.filter((h) => h.classId !== classId),
      };
    });
  };

  /**
   * Appoint or remove 1 of the 3 Class Leaders (ប្រធានថ្នាក់, អនុប្រធានទី១, អនុប្រធានទី២)
   */
  const handleAppointClassLeader = (
    classId: string,
    position: LeaderPosition,
    student: Student | null
  ) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    const cur = dbRef.current;
    if (!student && cloudKey && cur) {
      const removedAccIds = cur.accessAccounts
        .filter(
          (a) => a.classId === classId && a.role === 'class_leader' && a.leaderPosition === position
        )
        .map((a) => a.id);
      if (removedAccIds.length > 0) {
        enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
          { table: 'class_access_accounts', ids: removedAccIds },
        ]);
      }
    }
    setDb((prev) => {
      if (!prev) return prev;
      const cls = prev.classes.find((c) => c.id === classId);
      if (!cls) return prev;

      const existingAcc = prev.accessAccounts.find(
        (a) => a.classId === classId && a.role === 'class_leader' && a.leaderPosition === position
      );

      // Update student roles in this class cleanly
      const nextStudents = prev.students.map((s) => {
        if (s.classId !== classId) return s;
        if (student && s.id === student.id) {
          return { ...s, role: position };
        }
        if (s.role === position) {
          return { ...s, role: 'សិស្សធម្មតា' as const };
        }
        return s;
      });

      // Remove old slot account if unassigning
      const otherAccounts = prev.accessAccounts.filter(
        (a) => !(a.classId === classId && a.role === 'class_leader' && a.leaderPosition === position)
      );

      if (!student) {
        return { ...prev, students: nextStudents, accessAccounts: otherAccounts };
      }

      const newAcc: ClassAccessAccount = {
        id: existingAcc?.id || `ldr_${classId}_${Date.now()}`,
        classId,
        role: 'class_leader',
        leaderPosition: position,
        displayName: `${student.fullNameKh} (${position})`,
        studentId: student.id,
        phone: student.guardianPhone,
        accessCode: cls.classCode,
        pin: existingAcc?.pin || String(Math.floor(100000 + Math.random() * 900000)),
        active: true,
        createdAt: existingAcc?.createdAt || new Date().toISOString(),
      };

      return {
        ...prev,
        students: nextStudents,
        accessAccounts: [...otherAccounts, newAcc],
      };
    });
  };

  const handleSaveAccessAccount = (account: ClassAccessAccount) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      const conflictIds = cur.accessAccounts
        .filter(
          (a) =>
            a.id !== account.id &&
            a.classId === account.classId &&
            a.leaderPosition === account.leaderPosition
        )
        .map((a) => a.id);
      if (conflictIds.length > 0) {
        enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
          { table: 'class_access_accounts', ids: conflictIds },
        ]);
      }
    }
    setDb((prev) => {
      if (!prev) return prev;
      const withoutConflictingSlot = prev.accessAccounts.filter(
        (a) =>
          a.id === account.id ||
          !(
            a.classId === account.classId &&
            a.leaderPosition === account.leaderPosition
          )
      );
      const exists = withoutConflictingSlot.some((a) => a.id === account.id);
      return {
        ...prev,
        accessAccounts: exists
          ? withoutConflictingSlot.map((a) => (a.id === account.id ? account : a))
          : [...withoutConflictingSlot, account],
      };
    });
  };

  const handleSaveTeacherAccount = (teacher: TeacherAccount) => {
    if (isRoleEditLocked) {
      guardEditableYear();
      return;
    }
    immediateFlushRef.current = true;
    const prevPhoto = db?.teachers.find((t) => t.id === teacher.id)?.photoUrl?.trim() || '';
    const nextPhoto = (teacher.photoUrl || '').trim();
    if (session.role === 'admin' && prevPhoto && prevPhoto !== nextPhoto) {
      void deleteUploadedMediaUrls([prevPhoto]);
    }
    setDb((prev) => {
      if (!prev) return prev;
      const validSet = new Set(prev.classes.map((c) => c.id));
      const normalized = normalizeTeacherAccount(teacher, validSet, prev.activeAcademicYearId, true);
      const exists = prev.teachers.some((t) => t.id === normalized.id);
      const nextTeachers = exists
        ? prev.teachers.map((t) => (t.id === normalized.id ? normalized : t))
        : [...prev.teachers, normalized];
      // Sync homeroomTeacher name ONLY onto this teacher's designated homeroom class and clear stale links on other classes
      const nextClasses = prev.classes.map((c) => {
        if (normalized.homeroomClassId && c.id === normalized.homeroomClassId) {
          return { ...c, homeroomTeacher: normalized.fullName, homeroomTeacherId: normalized.id };
        }
        if (
          c.homeroomTeacherId === normalized.id ||
          (!c.homeroomTeacherId && c.homeroomTeacher === normalized.fullName)
        ) {
          return { ...c, homeroomTeacher: '', homeroomTeacherId: '' };
        }
        return c;
      });
      return { ...prev, teachers: nextTeachers, classes: nextClasses };
    });
    if (session.role === 'teacher' && session.accountId === teacher.id) {
      const validSet = new Set((db?.classes || []).map((c) => c.id));
      const normalized = normalizeTeacherAccount(teacher, validSet, db?.activeAcademicYearId, true);
      setSession((s) => ({
        ...s,
        displayName: normalized.fullName,
        assignedClassIds: normalized.assignedClassIds,
      }));
    }
  };

  const handleDeleteTeacherAccount = (teacherId: string) => {
    if (isRoleEditLocked) {
      guardEditableYear();
      return;
    }
    const cur = dbRef.current;
    if (cloudKey && cur) {
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        { table: 'school_teacher_accounts', ids: [teacherId] },
      ]);
    }
    const prevPhoto = db?.teachers.find((t) => t.id === teacherId)?.photoUrl?.trim() || '';
    if (session.role === 'admin' && prevPhoto) {
      void deleteUploadedMediaUrls([prevPhoto]);
    }
    setDb((prev) =>
      prev ? { ...prev, teachers: prev.teachers.filter((t) => t.id !== teacherId) } : prev
    );
  };

  const handleSaveStudent = (student: Student) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    const prevPhoto = db?.students.find((s) => s.id === student.id)?.photoUrl?.trim() || '';
    const nextPhoto = (student.photoUrl || '').trim();
    if (session.role === 'admin' && prevPhoto && prevPhoto !== nextPhoto) {
      void deleteUploadedMediaUrls([prevPhoto]);
    }
    setDb((prev) => {
      if (!prev) return prev;
      const exists = prev.students.some((s) => s.id === student.id);
      return {
        ...prev,
        students: exists
          ? prev.students.map((s) => (s.id === student.id ? student : s))
          : [...prev.students, student],
      };
    });
  };

  const handleBulkAddStudents = (newStudents: Student[]) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    setDb((prev) => (prev ? { ...prev, students: [...prev.students, ...newStudents] } : prev));
  };

  const handleBulkImportStudentsAndClasses = (
    newClasses: Classroom[],
    newStudents: Student[],
    updatedStudents: Student[] = []
  ) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    const newClassIds = newClasses.map((c) => c.id);
    const updatedClassIds = updatedStudents.map((s) => s.classId);
    const updatedById = new Map(updatedStudents.map((s) => [s.id, s]));

    setDb((prev) => {
      if (!prev) return prev;
      const existingClassIdSet = new Set(prev.classes.map((c) => c.id));
      const uniqueNewClasses = newClasses.filter((c) => !existingClassIdSet.has(c.id));
      const mergedClasses = [...prev.classes, ...uniqueNewClasses];
      const validClassSet = new Set(mergedClasses.map((c) => c.id));
      const mergedTeachers =
        session.role === 'teacher' && newClassIds.length > 0
          ? prev.teachers.map((t) => {
              if (t.id !== session.accountId) return t;
              const nextTeach = Array.from(
                new Set([...(t.teachingClassIds || []), ...newClassIds])
              ).filter((id) => id !== t.homeroomClassId);
              return normalizeTeacherAccount(
                {
                  ...t,
                  teachingClassIds: nextTeach,
                  assignedClassIds: [...(t.homeroomClassId ? [t.homeroomClassId] : []), ...nextTeach],
                },
                validClassSet,
                prev.activeAcademicYearId,
                true
              );
            })
          : prev.teachers;
      const mergedStudents = [
        ...prev.students.map((s) => updatedById.get(s.id) || s),
        ...newStudents,
      ];
      return {
        ...prev,
        classes: mergedClasses,
        teachers: mergedTeachers,
        students: mergedStudents,
        activeClassId: prev.activeClassId || uniqueNewClasses[0]?.id || '',
      };
    });
    if (session.role === 'teacher' && (newClassIds.length > 0 || updatedClassIds.length > 0)) {
      setSession((prev) => ({
        ...prev,
        assignedClassIds: Array.from(
          new Set([...prev.assignedClassIds, ...newClassIds, ...updatedClassIds])
        ),
      }));
    }
  };

  const handleDeleteStudent = (studentId: string) => {
    if (!guardEditableYear()) return;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        {
          table: 'assignment_submissions',
          ids: cur.submissions.filter((sub) => sub.studentId === studentId).map((sub) => sub.id),
        },
        {
          table: 'behavior_logs',
          ids: cur.behaviorLogs.filter((b) => b.studentId === studentId).map((b) => b.id),
        },
        {
          table: 'student_prior_transcripts',
          ids: cur.priorTranscripts.filter((p) => p.studentId === studentId).map((p) => p.id),
        },
        { table: 'students', ids: [studentId] },
      ]);
    }
    const prevPhoto = db?.students.find((s) => s.id === studentId)?.photoUrl?.trim() || '';
    if (session.role === 'admin' && prevPhoto) {
      void deleteUploadedMediaUrls([prevPhoto]);
    }
    setDb((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.filter((s) => s.id !== studentId),
            submissions: prev.submissions.filter((sub) => sub.studentId !== studentId),
            behaviorLogs: prev.behaviorLogs.filter((b) => b.studentId !== studentId),
            priorTranscripts: prev.priorTranscripts.filter((p) => p.studentId !== studentId),
          }
        : prev
    );
  };

  const handleSaveTeachingLog = (log: TeachingLog) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    setDb((prev) => {
      if (!prev) return prev;
      const exists = prev.teachingLogs.some((l) => l.id === log.id);
      return {
        ...prev,
        teachingLogs: exists
          ? prev.teachingLogs.map((l) => (l.id === log.id ? log : l))
          : [log, ...prev.teachingLogs],
      };
    });
  };

  const handleDeleteTeachingLog = (logId: string) => {
    if (!guardEditableYear()) return;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        { table: 'teaching_logs', ids: [logId] },
      ]);
    }
    setDb((prev) =>
      prev ? { ...prev, teachingLogs: prev.teachingLogs.filter((l) => l.id !== logId) } : prev
    );
  };

  const handleSaveAttendanceRecord = (record: AttendanceRecord) => {
    if (isYearLocked && activeYearPack) {
      const msg = `ឆ្នាំសិក្សា ${activeYearPack.label} ត្រូវបានចាក់សោ Read-Only (មើល និង Print តែប៉ុណ្ណោះ) — Admin អាចដោះសោដើម្បីកែ!`;
      setYearGuardToast(msg);
      window.setTimeout(() => {
        setYearGuardToast((prev) => (prev === msg ? null : prev));
      }, 4000);
      return;
    }
    // Class leaders ALWAYS have permission to record TODAY's attendance even when Edit Lock is enabled
    // (Edit Lock only blocks seating chart, timetable, and other edits for class leaders).
    if (session.role === 'teacher' && isRoleEditLocked) {
      guardEditableYear();
      return;
    }
    if (session.role === 'class_leader') {
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (record.date !== todayIso) {
        setYearGuardToast('ប្រធានថ្នាក់អាចបញ្ចូល ឬកែវត្តមានបានតែថ្ងៃនេះប៉ុណ្ណោះ។');
        window.setTimeout(() => setYearGuardToast(null), 3200);
        return;
      }
    }
    setDb((prev) => {
      if (!prev) return prev;
      immediateFlushRef.current = true;
      const exists = prev.attendanceRecords.some((r) => r.id === record.id);
      return {
        ...prev,
        attendanceRecords: exists
          ? prev.attendanceRecords.map((r) => (r.id === record.id ? record : r))
          : [record, ...prev.attendanceRecords],
      };
    });
  };

  const handleDeleteAttendanceRecord = (recordId: string) => {
    if (!guardEditableYear()) return;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        { table: 'attendance_records', ids: [recordId] },
      ]);
    }
    setDb((prev) =>
      prev
        ? { ...prev, attendanceRecords: prev.attendanceRecords.filter((r) => r.id !== recordId) }
        : prev
    );
  };

  const handleSaveClassDailyLog = (log: ClassDailyLog) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    setDb((prev) => (prev ? { ...prev, classDailyLogs: [log, ...prev.classDailyLogs] } : prev));
  };

  const handleDeleteClassDailyLog = (logId: string) => {
    if (!guardEditableYear()) return;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        { table: 'class_daily_logs', ids: [logId] },
      ]);
    }
    setDb((prev) =>
      prev ? { ...prev, classDailyLogs: prev.classDailyLogs.filter((l) => l.id !== logId) } : prev
    );
  };

  const handleSaveBehaviorLog = (log: BehaviorLog) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    setDb((prev) => (prev ? { ...prev, behaviorLogs: [log, ...prev.behaviorLogs] } : prev));
  };

  const handleDeleteBehaviorLog = (logId: string) => {
    if (!guardEditableYear()) return;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        { table: 'behavior_logs', ids: [logId] },
      ]);
    }
    setDb((prev) =>
      prev ? { ...prev, behaviorLogs: prev.behaviorLogs.filter((b) => b.id !== logId) } : prev
    );
  };

  const handleSavePriorTranscript = (transcript: PriorYearTranscript) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    setDb((prev) =>
      prev ? { ...prev, priorTranscripts: [...prev.priorTranscripts, transcript] } : prev
    );
  };

  const handleDeletePriorTranscript = (id: string) => {
    if (!guardEditableYear()) return;
    const cur = dbRef.current;
    if (cloudKey && cur) {
      enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
        { table: 'student_prior_transcripts', ids: [id] },
      ]);
    }
    setDb((prev) =>
      prev ? { ...prev, priorTranscripts: prev.priorTranscripts.filter((p) => p.id !== id) } : prev
    );
  };

  const handleSaveHomeroomReport = (report: HomeroomNarrativeReport) => {
    if (!guardEditableYear()) return;
    immediateFlushRef.current = true;
    setDb((prev) => {
      if (!prev) return prev;
      const exists = prev.homeroomReports.some((r) => r.id === report.id);
      return {
        ...prev,
        homeroomReports: exists
          ? prev.homeroomReports.map((r) => (r.id === report.id ? report : r))
          : [...prev.homeroomReports, report],
      };
    });
  };

  const applyTrackAlignmentsToClasses = (
    classes: Classroom[],
    alignments: Map<string, { suggestedTrack: 'science' | 'social'; suggestedPresetId: string }>
  ): Classroom[] => {
    if (alignments.size === 0) return classes;
    return classes.map((cls) => {
      const align = alignments.get(cls.id);
      if (!align) return cls;
      const preset = SUBJECT_PRESETS.find((p) => p.id === align.suggestedPresetId);
      return {
        ...cls,
        track: align.suggestedTrack,
        ...(preset ? { englishDeduction: preset.englishDeduction } : {}),
        subjects: applyPresetMaxScoresToSubjects(cls.subjects, align.suggestedPresetId),
      };
    });
  };

  const handleImportPeriodScores = (
    periodId: string,
    importedScores: Record<string, Record<string, number | null>>,
    importedComments: Record<string, string>,
    importedExamMeta: Record<string, StudentExamMeta>,
    fileName: string,
    targetClassId?: string,
    trackAlign?: { suggestedTrack: 'science' | 'social'; suggestedPresetId: string }
  ) => {
    if (!guardEditableYear()) return;
    const resolvedClassId = targetClassId || activeClass?.id;
    if (!resolvedClassId) return;
    setDb((prev) => {
      if (!prev) return prev;
      const sheetId = `${resolvedClassId}_${periodId}`;
      const existing = prev.scoreSheets.find((s) => s.id === sheetId);
      const mergedScores: Record<string, Record<string, number | null>> = {
        ...(existing?.scores || {}),
      };
      Object.entries(importedScores).forEach(([stuId, subScores]) => {
        mergedScores[stuId] = { ...(mergedScores[stuId] || {}), ...subScores };
      });

      const updatedSheet: ClassScoreSheet = {
        id: sheetId,
        classId: resolvedClassId,
        periodId,
        scores: mergedScores,
        comments: { ...(existing?.comments || {}), ...importedComments },
        examMeta: { ...(existing?.examMeta || {}), ...importedExamMeta },
        periodConfig: existing?.periodConfig,
        importedFileName: fileName,
        importedAt: new Date().toISOString(),
        importedByName: session.displayName,
      };

      const nextSheets = existing
        ? prev.scoreSheets.map((s) => (s.id === sheetId ? updatedSheet : s))
        : [...prev.scoreSheets, updatedSheet];

      const alignMap = new Map<string, { suggestedTrack: 'science' | 'social'; suggestedPresetId: string }>();
      if (trackAlign) alignMap.set(resolvedClassId, trackAlign);

      immediateFlushRef.current = true;
      return {
        ...prev,
        classes: applyTrackAlignmentsToClasses(prev.classes, alignMap),
        scoreSheets: nextSheets,
      };
    });
  };

  /** Admin imports ONE master Excel covering multiple/all Grades 7-12 classes for a month -> saves to Database */
  const handleImportMultiClassPeriodScores = (
    periodId: string,
    classPayloads: Array<{
      classId: string;
      scores: Record<string, Record<string, number | null>>;
      comments: Record<string, string>;
      examMeta: Record<string, StudentExamMeta>;
      trackAlign?: { suggestedTrack: 'science' | 'social'; suggestedPresetId: string };
    }>,
    fileName: string
  ) => {
    if (!guardEditableYear()) return;
    const nowIso = new Date().toISOString();
    setDb((prev) => {
      if (!prev) return prev;
      const sheetMap = new Map(prev.scoreSheets.map((s) => [s.id, s]));
      const alignMap = new Map<
        string,
        { suggestedTrack: 'science' | 'social'; suggestedPresetId: string }
      >();

      classPayloads.forEach((payload) => {
        if (payload.trackAlign) alignMap.set(payload.classId, payload.trackAlign);
        const sheetId = `${payload.classId}_${periodId}`;
        const existing = sheetMap.get(sheetId);
        const mergedScores: Record<string, Record<string, number | null>> = {
          ...(existing?.scores || {}),
        };
        Object.entries(payload.scores).forEach(([stuId, subScores]) => {
          mergedScores[stuId] = { ...(mergedScores[stuId] || {}), ...subScores };
        });

        sheetMap.set(sheetId, {
          id: sheetId,
          classId: payload.classId,
          periodId,
          scores: mergedScores,
          comments: { ...(existing?.comments || {}), ...payload.comments },
          examMeta: { ...(existing?.examMeta || {}), ...payload.examMeta },
          periodConfig: existing?.periodConfig,
          importedFileName: fileName,
          importedAt: nowIso,
          importedByName: session.displayName,
        });
      });

      immediateFlushRef.current = true;
      return {
        ...prev,
        classes: applyTrackAlignmentsToClasses(prev.classes, alignMap),
        scoreSheets: Array.from(sheetMap.values()),
      };
    });
  };

  /** Homeroom Teacher pulls the latest saved scores & class data from Supabase Database */
  const handlePullLatestFromDatabase = async (): Promise<{
    ok: boolean;
    sheetsCount: number;
    source: string;
  }> => {
    try {
      if (!cloudKey) {
        return { ok: false, sheetsCount: 0, source: 'Supabase Cloud' };
      }

      const curDb = dbRef.current;
      const targetClassId = curDb?.activeClassId;
      if (curDb && targetClassId) {
        const scoped =
          isStaffMode && staffSession
            ? await fetchStaffScopedClass(
                staffSession,
                curDb.activeAcademicYearId,
                targetClassId,
                curDb
              )
            : await fetchScopedClassUpdate(
                cloudKey,
                curDb.activeAcademicYearId,
                targetClassId,
                curDb
              );
        if (!scoped) {
          return { ok: false, sheetsCount: 0, source: 'Supabase Cloud' };
        }
        applyHydratedDb(scoped.db, cloudKey);
        setCloudSyncError(null);
        setSaveStatus('saved');
        return { ok: true, sheetsCount: scoped.sheetsCount, source: 'Supabase Cloud' };
      }

      const cloudData =
        isStaffMode && staffSession
          ? await fetchStaffDatabase(staffSession, curDb?.activeAcademicYearId, {
              tables: ['class_score_sheets'],
              fallbackBaseDb: curDb,
            })
          : await fetchCloudDatabase(cloudKey, curDb?.activeAcademicYearId, {
              tables: ['class_score_sheets'],
              fallbackBaseDb: curDb,
            });
      if (!cloudData) {
        return { ok: false, sheetsCount: 0, source: 'Supabase Cloud' };
      }

      const latestDb = normalizeDatabase(cloudData);
      const mergedSheetMap = new Map((curDb?.scoreSheets || []).map((s) => [s.id, s]));
      latestDb.scoreSheets.forEach((srv) => {
        mergedSheetMap.set(srv.id, srv);
      });

      const nextDb: AppDatabase = curDb
        ? {
            ...curDb,
            classes: latestDb.classes,
            students: latestDb.students,
            scoreSheets: Array.from(mergedSheetMap.values()),
          }
        : latestDb;

      applyHydratedDb(nextDb, cloudKey);
      setCloudSyncError(null);
      setSaveStatus('saved');

      const classSheetsCount = activeClass
        ? latestDb.scoreSheets.filter((s) => s.classId === activeClass.id).length
        : latestDb.scoreSheets.length;
      return { ok: true, sheetsCount: classSheetsCount, source: 'Supabase Cloud' };
    } catch {
      return { ok: false, sheetsCount: 0, source: 'Database' };
    }
  };

  const handleUpdatePeriodConfig = (
    periodId: string,
    config: PeriodGradingConfig,
    targetClassId?: string
  ) => {
    if (!guardEditableYear()) return;
    const resolvedClassId = targetClassId || activeClass?.id;
    if (!resolvedClassId) return;
    setDb((prev) => {
      if (!prev) return prev;
      const sheetId = `${resolvedClassId}_${periodId}`;
      const existing = prev.scoreSheets.find((s) => s.id === sheetId);
      const baseSheet: ClassScoreSheet = existing || {
        id: sheetId,
        classId: resolvedClassId,
        periodId,
        scores: {},
        comments: {},
      };
      const updatedSheet: ClassScoreSheet = { ...baseSheet, periodConfig: config };
      const nextSheets = existing
        ? prev.scoreSheets.map((s) => (s.id === sheetId ? updatedSheet : s))
        : [...prev.scoreSheets, updatedSheet];
      return { ...prev, scoreSheets: nextSheets };
    });
  };

  const handleUpdateStudentComment = (periodId: string, studentId: string, comment: string) => {
    if (!guardEditableYear()) return;
    if (!activeClass) return;
    setDb((prev) => {
      if (!prev) return prev;
      const sheetId = `${activeClass.id}_${periodId}`;
      const existing = prev.scoreSheets.find((s) => s.id === sheetId);
      const baseSheet: ClassScoreSheet = existing || {
        id: sheetId,
        classId: activeClass.id,
        periodId,
        scores: {},
        comments: {},
      };
      const updatedSheet: ClassScoreSheet = {
        ...baseSheet,
        comments: { ...baseSheet.comments, [studentId]: comment },
      };
      const nextSheets = existing
        ? prev.scoreSheets.map((s) => (s.id === sheetId ? updatedSheet : s))
        : [...prev.scoreSheets, updatedSheet];
      return { ...prev, scoreSheets: nextSheets };
    });
  };

  const handleBulkUpdateStudentPins = (
    updates: Array<{ studentId: string; loginPin: string }>
  ) => {
    if (!guardEditableYear()) return;
    if (updates.length === 0) return;
    immediateFlushRef.current = true;
    const pinMap = new Map(updates.map((u) => [u.studentId, u.loginPin]));
    setDb((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.map((s) =>
              pinMap.has(s.id) ? { ...s, loginPin: pinMap.get(s.id) || '' } : s
            ),
          }
        : prev
    );
  };

  const roleBadgeInfo =
    session.role === 'admin'
      ? { label: 'Admin', cls: 'bg-purple-100 text-purple-900 border-purple-300', icon: <Crown className="h-3.5 w-3.5" /> }
      : session.role === 'class_leader'
      ? { label: session.leaderPosition || 'ប្រធាន/អនុ', cls: 'bg-amber-100 text-amber-900 border-amber-300', icon: <UserCheck className="h-3.5 w-3.5" /> }
      : session.role === 'student'
      ? { label: 'សិស្ស', cls: 'bg-emerald-100 text-emerald-900 border-emerald-300', icon: <GraduationCap className="h-3.5 w-3.5" /> }
      : session.role === 'guest'
      ? { label: 'ភ្ញៀវ', cls: 'bg-sky-100 text-sky-900 border-sky-300', icon: <ShieldCheck className="h-3.5 w-3.5" /> }
      : { label: 'គ្រូបង្រៀន', cls: 'bg-indigo-100 text-indigo-900 border-indigo-300', icon: <ShieldCheck className="h-3.5 w-3.5" /> };

  const handleUpdateOwnStudent = async (updated: Student): Promise<boolean> => {
    if (!guardEditableYear()) return false;
    const curDb = dbRef.current || db;
    if (!curDb) return false;
    const nextDb: AppDatabase = {
      ...curDb,
      students: curDb.students.map((s) => (s.id === updated.id ? updated : s)),
    };
    lastCloudBasisRef.current = nextDb;
    setDb(nextDb);
    if (!cloudKey) return true;
    pendingCloudTablesRef.current.add('students');
    setDirtyTablesCount(pendingCloudTablesRef.current.size);
    try {
      const pendingKey = getPendingSyncKey(cloudKey, nextDb.activeAcademicYearId);
      if (pendingKey) localStorage.setItem(pendingKey, String(Date.now()));
    } catch {
      // ignore
    }
    writePendingTables(cloudKey, nextDb.activeAcademicYearId, pendingCloudTablesRef.current);
    return await pushDbToCloudNow(cloudKey, nextDb, {
      onlyTables: ['students'],
      notifyOnSuccess: true,
    });
  };

  const isSingleClassRole =
    session.role === 'class_leader' || session.role === 'student' || session.role === 'guest';

  const classPickerOptions = accessibleClasses.map((c) => {
    const isHr = session.role === 'teacher' && c.id === homeroomClassIdForTeacher;
    const isTeach = session.role === 'teacher' && c.id !== homeroomClassIdForTeacher;
    const stuCount = studentCountByClassId.get(c.id) || 0;
    return {
      value: c.id,
      label: isHr
        ? `⭐ ${c.name} (បន្ទុកថ្នាក់)`
        : isTeach
        ? `📘 ${c.name} (បង្រៀន)`
        : `${c.name} (${c.classCode})`,
      subLabel: isHr
        ? `${c.classCode} • សិស្ស ${stuCount} នាក់ • លិខិតរដ្ឋបាល & គ្រប់មុខងារ`
        : isTeach
        ? `${c.classCode} • សិស្ស ${stuCount} នាក់ • វត្តមាន សិស្ស មេរៀន`
        : `សិស្ស ${stuCount} នាក់ • ${c.gradeLevel}`,
      group:
        session.role === 'teacher'
          ? isHr
            ? '⭐ ថ្នាក់ទទួលបន្ទុក (ចេញលិខិតរដ្ឋបាល)'
            : '📘 ថ្នាក់បង្រៀនបន្ថែម'
          : undefined,
    };
  });

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* ==================== DESKTOP LEFT SIDEBAR (CLEAN COMPACT) ==================== */}
      {navLayout === 'sidebar' && (
        <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen lg:w-56 xl:w-60 flex-col border-r border-slate-200/90 bg-white no-print shrink-0">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-900 to-blue-700 text-amber-300 shadow-2xs shrink-0">
                <GraduationCap className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-extrabold tracking-tight text-indigo-950 truncate leading-tight">
                  Krou.Smart
                </h1>
                <p className="text-[10px] text-slate-400 truncate leading-tight mt-0.5">
                  {db.settings.schoolName || 'ប្រព័ន្ធគ្រប់គ្រងថ្នាក់'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                title="បើកម៉ឺនុយ App Grid ពេញអេក្រង់"
                aria-label="បើកម៉ឺនុយ App Grid"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700 transition shrink-0"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setNavLayout('topbar')}
                title="ប្តូរទៅរបារផ្តេក (ដូច Chrome Bookmark Bar)"
                aria-label="ប្តូរទៅរបារផ្តេក"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700 transition shrink-0"
              >
                <PanelTop className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Compact Class Selector (Locked to selected class for Class Leader, Student & Guest) */}
          <div className="border-b border-slate-100 px-3 py-2.5">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-slate-400">ថ្នាក់រៀន</span>
              {!isSingleClassRole && (
                <span className="text-[10px] font-bold text-slate-400">{accessibleClasses.length}</span>
              )}
            </div>
            {isSingleClassRole && activeClass ? (
              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-800">
                <span className="truncate">{activeClass.name} ({activeClass.classCode})</span>
                <Lock className="h-3 w-3 text-slate-400 shrink-0" />
              </div>
            ) : activeClass && accessibleClasses.length > 0 ? (
              <AppSelect
                value={activeClass.id}
                onChange={(val) => setDb({ ...db, activeClassId: val })}
                title="ជ្រើសថ្នាក់រៀន"
                options={classPickerOptions}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-bold text-slate-800 hover:border-slate-300 transition"
              />
            ) : (
              <button
                type="button"
                onClick={() => navigateToTab('settings')}
                className="w-full rounded-lg border border-dashed border-indigo-300 bg-indigo-50/40 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 text-left"
              >
                + បង្កើតថ្នាក់ដំបូង
              </button>
            )}
          </div>

          {/* Spacious, Uncluttered Navigation List */}
          <nav className="flex-1 space-y-0.5 px-2.5 py-2.5 overflow-y-auto">
            {desktopNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  className={`group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12.5px] transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 font-extrabold ring-1 ring-inset ring-indigo-200/70'
                      : 'text-slate-600 font-semibold hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${
                        active ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Quiet Minimal Footer */}
          <div className="border-t border-slate-100 px-2.5 py-2 space-y-1">
            {isSupabaseConfigured && isManager && !isStaffMode && (
              <button
                type="button"
                onClick={() => setCloudModalOpen(true)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 transition"
                title="ស្ថានភាព Cloud Sync"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      !cloudUser
                        ? 'bg-amber-400'
                        : cloudPulling
                        ? 'bg-sky-500 animate-pulse'
                        : saveStatus === 'error' || cloudSyncError
                        ? 'bg-rose-500'
                        : saveStatus === 'saving' || cloudSyncing
                        ? 'bg-amber-500 animate-pulse'
                        : dirtyTablesCount > 0 || saveStatus === 'dirty'
                        ? 'bg-indigo-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <span className="truncate">
                    {cloudUser ? cloudUser.email : 'ភ្ជាប់ Supabase Cloud'}
                  </span>
                </span>
                <Cloud className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
            )}
            {(saveStatus === 'error' || cloudSyncError) && (
              <button
                type="button"
                onClick={() => {
                  if (pendingCloudTablesRef.current.size > 0) {
                    void handleSavePendingChanges();
                  } else if (isStaffMode) {
                    void handleManualCloudSync();
                  } else {
                    setCloudModalOpen(true);
                  }
                }}
                className="flex w-full items-center gap-1.5 rounded-lg bg-rose-50 px-2 py-1 text-[10.5px] font-bold text-rose-600 hover:bg-rose-100"
              >
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {pendingCloudTablesRef.current.size > 0 || isStaffMode
                    ? 'រក្សាទុកម្ដងទៀត'
                    : 'បរាជ័យ Sync (ចុចមើល)'}
                </span>
              </button>
            )}
            {hasCloudSession && (
              <button
                type="button"
                onClick={() => void performSignOut()}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span>ចាកចេញ</span>
              </button>
            )}
          </div>
        </aside>
      )}

      {/* ==================== FULL-SCREEN APP GRID NAVIGATION MENU ==================== */}
      <FullScreenNavMenu
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        schoolName={db.settings.schoolName || 'ប្រព័ន្ធគ្រប់គ្រងបន្ទុកថ្នាក់'}
        academicYearLabel={activeYearPack?.label || db.settings.academicYear}
        isYearLocked={isYearLocked}
        isStaffMode={isStaffMode}
        roleDisplayName={session.displayName}
        roleLabel={roleBadgeInfo.label}
        roleBadgeClass={roleBadgeInfo.cls}
        roleIcon={roleBadgeInfo.icon}
        activeTab={activeTab}
        visibleItems={desktopNavItems}
        hiddenItems={hiddenNavItems}
        orderedAllItems={orderedAllNavItems}
        isPureAdmin={isPureAdmin}
        navMenuConfig={db.settings.navMenu}
        hasCloudSession={hasCloudSession}
        accountLabel={accountLabel}
        onSelectTab={navigateToTab}
        onUpdateNavMenu={handleUpdateNavMenu}
        onOpenYearModal={() => setYearModalOpen(true)}
        onOpenRoleModal={() => setRoleModalOpen(true)}
        onSignOut={() => void performSignOut()}
      />

      {/* ==================== MAIN AREA ==================== */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Unified Sticky Top Stack: Admin/Teacher Impersonation Banner + Mobile Top Bar */}
        <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md ks-safe-top-mobile no-print">
          {(session.impersonatingFromAdmin || session.impersonatedBy) && (
            <div
              className={`flex items-center justify-between gap-2 px-3.5 py-2 text-white shadow-sm ${
                session.role === 'class_leader' ? 'bg-amber-700' : 'bg-purple-800'
              }`}
            >
              <div className="flex items-center gap-2 text-xs min-w-0">
                {session.role === 'class_leader' ? (
                  <UserCheck className="h-4 w-4 text-amber-200 shrink-0" />
                ) : (
                  <Crown className="h-4 w-4 text-amber-300 shrink-0" />
                )}
                <span className="truncate">
                  {session.impersonatedBy?.role === 'teacher' ? 'គ្រូកំពុងដើរតួជា៖' : 'Admin កំពុងដើរតួជា៖'}{' '}
                  <strong>{session.displayName}</strong>
                  {session.leaderPosition ? ` (${session.leaderPosition})` : ''}
                  {activeClass ? ` • ${activeClass.name}` : ''}
                </span>
              </div>
              <button
                onClick={handleReturnFromImpersonation}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-300 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 shrink-0 active:scale-95"
              >
                <ArrowLeft className="h-3.5 w-3.5" />{' '}
                {session.impersonatedBy?.role === 'teacher' ? 'ត្រឡប់គ្រូ' : 'ត្រឡប់ Admin'}
              </button>
            </div>
          )}

          {isRoleEditLocked && (
            <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-900 shadow-xs">
              <Lock className="h-4 w-4 text-rose-600 shrink-0" />
              <span className="truncate font-bold">{roleEditLockStatus.reason}</span>
            </div>
          )}

          {isYearLocked && activeYearPack && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950 shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="h-4 w-4 text-amber-600 shrink-0" />
                <span className="truncate font-bold">
                  ឆ្នាំសិក្សា {activeYearPack.label} ត្រូវបានចាក់សោ Read-Only (អាចមើល, Print និង Export បាន)
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {session.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => handleToggleYearLock(activeYearPack.id, false)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-amber-700"
                  >
                    <Unlock className="h-3 w-3" /> ដោះសោដើម្បីកែ
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setYearModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-amber-900 hover:bg-amber-100"
                >
                  ប្ដូរឆ្នាំ
                </button>
              </div>
            </div>
          )}

          {/* Desktop Top Workspace Bar + Optional Chrome-Style Horizontal Bookmark Bar */}
          <div className="hidden lg:block">
            <header className="flex items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-5 py-2 backdrop-blur-md">
              <div className="flex items-center gap-2.5 min-w-0">
                {navLayout === 'topbar' ? (
                  <>
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-900 to-blue-700 text-amber-300 shadow-2xs shrink-0">
                      <GraduationCap className="h-4 w-4" />
                    </div>
                    <span className="text-sm font-extrabold tracking-tight text-indigo-950 shrink-0">
                      Krou.Smart
                    </span>
                    {db.settings.schoolName && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="text-xs font-semibold text-slate-500 truncate max-w-[200px]">
                          {db.settings.schoolName}
                        </span>
                      </>
                    )}
                    <span className="text-slate-300">|</span>
                    <span className="text-[11px] font-medium text-slate-400 shrink-0">
                      {db.classes.length} ថ្នាក់ •{' '}
                      {db.students.filter((s) => s.status === 'កំពុងសិក្សា').length} សិស្ស
                    </span>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-indigo-950 font-extrabold text-sm min-w-0">
                      <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4 text-indigo-600">
                        {desktopNavItems.find((i) => i.id === activeTab)?.icon}
                      </span>
                      <span className="truncate">
                        {desktopNavItems.find((i) => i.id === activeTab)?.label || 'Krou.Smart'}
                      </span>
                    </div>
                    <span className="text-slate-300">|</span>
                    <span className="text-xs font-semibold text-slate-500 truncate">
                      {db.classes.length} ថ្នាក់ •{' '}
                      {db.students.filter((s) => s.status === 'កំពុងសិក្សា').length} សិស្ស
                    </span>
                    {activeClass && (
                      <span className="rounded-lg bg-indigo-50 border border-indigo-200/80 px-2 py-0.5 text-[11px] font-bold text-indigo-700 shrink-0">
                        {activeClass.name}
                      </span>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isStaffMode}
                  onClick={() => {
                    if (!isStaffMode) setYearModalOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    isStaffMode ? 'cursor-default' : 'hover:brightness-95'
                  } ${
                    isYearLocked
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  {isYearLocked ? (
                    <Lock className="h-3.5 w-3.5 text-amber-600" />
                  ) : (
                    <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  )}
                  <span>{activeYearPack?.label || db.settings.academicYear}</span>
                </button>
                {cloudPulling ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>កំពុងអាប់ដេត...</span>
                  </span>
                ) : saveStatus === 'saving' || cloudSyncing ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>កំពុងរក្សាទុក...</span>
                  </span>
                ) : saveStatus === 'error' || cloudSyncError ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (dirtyTablesCount > 0 || pendingCloudTablesRef.current.size > 0) {
                        void handleSavePendingChanges();
                      } else if (!isStaffMode) {
                        setCloudModalOpen(true);
                      } else {
                        void handleManualCloudPull();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>បរាជ័យ • សាកល្បង</span>
                  </button>
                ) : dirtyTablesCount > 0 || saveStatus === 'dirty' ? (
                  <button
                    type="button"
                    onClick={() => void handleSavePendingChanges()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-700 bg-indigo-600 px-3 py-1 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700 active:scale-[0.98] transition"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>រក្សាទុក ({dirtyTablesCount || 1})</span>
                  </button>
                ) : isSupabaseConfigured && isManager && !isStaffMode ? (
                  <button
                    type="button"
                    onClick={() => setCloudModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Cloud រួច</span>
                  </button>
                ) : null}
                {isStaffMode && (
                  <button
                    type="button"
                    disabled={cloudPulling}
                    onClick={() => void handleManualCloudPull()}
                    title="ទាញទិន្នន័យចុងក្រោយពី Cloud"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${cloudPulling ? 'animate-spin' : ''}`} />
                    <span>ទាញថ្មី</span>
                  </button>
                )}
                {isStaffMode ? (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold max-w-[200px] ${roleBadgeInfo.cls}`}
                  >
                    <span className="shrink-0">{roleBadgeInfo.icon}</span>
                    <span className="truncate">{session.displayName}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRoleModalOpen(true)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition hover:brightness-95 max-w-[220px] ${roleBadgeInfo.cls}`}
                  >
                    <span className="shrink-0">{roleBadgeInfo.icon}</span>
                    <span className="truncate">{session.displayName}</span>
                    <span className="underline ml-0.5 text-[10px] shrink-0">ប្ដូរ</span>
                  </button>
                )}
                {navLayout === 'topbar' && hasCloudSession && (
                  <button
                    type="button"
                    onClick={() => void performSignOut()}
                    title="ចាកចេញ (Sign Out)"
                    aria-label="ចាកចេញ"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition shrink-0"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                )}
              </div>
            </header>

            {/* Chrome Bookmark-Bar-Style Horizontal Navigation */}
            {navLayout === 'topbar' && (
              <nav
                aria-label="របារម៉ឺនុយផ្តេក"
                className="flex h-10 items-center gap-2 border-b border-slate-200 bg-slate-100/95 px-4 backdrop-blur-md"
              >
                <div className="shrink-0 w-[165px]">
                  {isSingleClassRole && activeClass ? (
                    <div className="flex items-center justify-between gap-1.5 rounded-full border border-slate-200/90 bg-white px-2.5 py-1 text-[11.5px] font-extrabold text-slate-800 shadow-2xs">
                      <span className="truncate">{activeClass.name}</span>
                      <Lock className="h-3 w-3 text-slate-400 shrink-0" />
                    </div>
                  ) : activeClass && accessibleClasses.length > 0 ? (
                    <AppSelect
                      value={activeClass.id}
                      onChange={(val) => setDb({ ...db, activeClassId: val })}
                      title="ជ្រើសថ្នាក់រៀន"
                      options={classPickerOptions}
                      className="w-full rounded-full border border-slate-200/90 bg-white px-2.5 py-1 text-[11.5px] font-bold text-slate-800 shadow-2xs hover:border-slate-300"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigateToTab('settings')}
                      className="w-full rounded-full border border-dashed border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 text-left truncate"
                    >
                      + បង្កើតថ្នាក់ដំបូង
                    </button>
                  )}
                </div>

                <span className="h-4 w-px bg-slate-300/80 shrink-0" aria-hidden="true" />

                <div className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar min-w-0 py-0.5">
                  {desktopNavItems.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateToTab(item.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs whitespace-nowrap shrink-0 transition ${
                          active
                            ? 'bg-white text-indigo-700 font-extrabold shadow-xs ring-1 ring-slate-200/90'
                            : 'text-slate-600 font-semibold hover:bg-slate-200/70 hover:text-slate-900'
                        }`}
                      >
                        <span
                          className={`shrink-0 [&>svg]:h-3.5 [&>svg]:w-3.5 ${
                            active ? 'text-indigo-600' : 'text-slate-500'
                          }`}
                        >
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <span className="h-4 w-px bg-slate-300/80 shrink-0" aria-hidden="true" />

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  title="បើកម៉ឺនុយ App Grid ពេញអេក្រង់"
                  aria-label="បើកម៉ឺនុយ App Grid"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-slate-500 hover:bg-white hover:text-indigo-700 hover:shadow-2xs transition shrink-0"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>ម៉ឺនុយ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNavLayout('sidebar')}
                  title="ប្តូរទៅ Sidebar បញ្ឈរ"
                  aria-label="ប្តូរទៅ Sidebar បញ្ឈរ"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-slate-500 hover:bg-white hover:text-indigo-700 hover:shadow-2xs transition shrink-0"
                >
                  <PanelLeft className="h-3.5 w-3.5" />
                  <span>Sidebar</span>
                </button>
              </nav>
            )}
          </div>

          {/* Mobile Top App Bar (clean, no top-left hamburger near phone notification zone) */}
          <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur-md lg:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-900 to-blue-700 text-amber-300 shadow-2xs shrink-0">
                <GraduationCap className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-indigo-950 tracking-tight truncate">Krou.Smart</span>
                  <span className={`rounded-md border px-1.5 text-[9px] font-extrabold shrink-0 ${roleBadgeInfo.cls}`}>
                    {roleBadgeInfo.label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    disabled={isStaffMode}
                    onClick={() => {
                      if (!isStaffMode) setYearModalOpen(true);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-extrabold shrink-0 ${
                      isYearLocked
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-800'
                    }`}
                  >
                    {isYearLocked && <Lock className="h-2.5 w-2.5" />}
                    <span>{activeYearPack?.label || db.settings.academicYear}</span>
                  </button>
                  <p className="text-[10px] text-slate-500 truncate">
                    {db.settings.schoolName || 'ប្រព័ន្ធគ្រប់គ្រងបន្ទុកថ្នាក់'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 min-w-0">
              {activeClass && accessibleClasses.length > 0 ? (
                <AppSelect
                  value={activeClass.id}
                  onChange={(val) => setDb({ ...db, activeClassId: val })}
                  title="ជ្រើសថ្នាក់រៀន"
                  options={accessibleClasses.map((c) => {
                    const isHr = session.role === 'teacher' && c.id === homeroomClassIdForTeacher;
                    const isTeach = session.role === 'teacher' && c.id !== homeroomClassIdForTeacher;
                    const stuCount = studentCountByClassId.get(c.id) || 0;
                    return {
                      value: c.id,
                      label: isHr ? `⭐ ${c.name}` : isTeach ? `📘 ${c.name}` : c.name,
                      subLabel: isHr
                        ? `${c.classCode} • សិស្ស ${stuCount} នាក់ • ថ្នាក់ទទួលបន្ទុក`
                        : isTeach
                        ? `${c.classCode} • សិស្ស ${stuCount} នាក់ • ថ្នាក់បង្រៀនបន្ថែម`
                        : `${c.classCode} • សិស្ស ${stuCount} នាក់`,
                      group:
                        session.role === 'teacher'
                          ? isHr
                            ? '⭐ ថ្នាក់ទទួលបន្ទុក (ចេញលិខិតរដ្ឋបាល)'
                            : '📘 ថ្នាក់បង្រៀនបន្ថែម'
                          : undefined,
                    };
                  })}
                  className="max-w-[132px] min-h-[40px] rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-extrabold text-indigo-950"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => navigateToTab('settings')}
                  className="max-w-[132px] min-h-[40px] truncate rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-extrabold text-indigo-800"
                >
                  + បង្កើតថ្នាក់
                </button>
              )}
              {isStaffMode && (
                <button
                  type="button"
                  disabled={cloudPulling}
                  onClick={() => void handleManualCloudPull()}
                  title="ទាញទិន្នន័យចុងក្រោយពី Cloud"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${cloudPulling ? 'animate-spin' : ''}`} />
                  <span>ទាញថ្មី</span>
                </button>
              )}
              {isStaffMode ? (
                <button
                  type="button"
                  onClick={() => void performSignOut()}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 shrink-0"
                  title="ចាកចេញ (Sign Out)"
                  aria-label="ចាកចេញ"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              ) : (
                <button
                  onClick={() => setRoleModalOpen(true)}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border shrink-0 ${roleBadgeInfo.cls}`}
                  title="ប្ដូរគណនី / តួនាទី"
                >
                  {roleBadgeInfo.icon}
                </button>
              )}
            </div>
          </header>

          {/* Stale Boot Draft Recovery Banner (both mobile & desktop) */}
          {hasStaleBootDraft && dirtyTablesCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                <span className="font-bold truncate">
                  មានការកែមិនទាន់រក្សាទុកពីមុន ({dirtyTablesCount} ផ្នែក)
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  disabled={saveStatus === 'saving' || cloudSyncing}
                  onClick={() => void handleSavePendingChanges()}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-3 w-3" /> រក្សាទុកឡើង Cloud
                </button>
                <button
                  type="button"
                  disabled={cloudPulling || saveStatus === 'saving' || cloudSyncing}
                  onClick={() => void handleDiscardDraftAndPull()}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${cloudPulling ? 'animate-spin' : ''}`} /> បោះបង់ & ទាញថ្មី
                </button>
              </div>
            </div>
          )}

          {/* Mobile Status / Unsaved Draft Strip (inside sticky top-0 z-30 — never collides with bottom bar) */}
          {!hasStaleBootDraft && cloudPulling && (
            <div className="flex items-center gap-1.5 border-b border-sky-200 bg-sky-50 px-3.5 py-1.5 text-[11px] font-bold text-sky-800 lg:hidden">
              <RefreshCw className="h-3 w-3 animate-spin shrink-0" />
              <span className="truncate">កំពុងអាប់ដេតទិន្នន័យពី Cloud...</span>
            </div>
          )}
          {!hasStaleBootDraft && !cloudPulling && (saveStatus === 'saving' || cloudSyncing) && (
            <div className="flex items-center gap-1.5 border-b border-amber-200 bg-amber-50 px-3.5 py-1.5 text-[11px] font-bold text-amber-900 lg:hidden">
              <Loader2 className="h-3 w-3 animate-spin shrink-0" />
              <span className="truncate">កំពុងរក្សាទុកចូល Database...</span>
            </div>
          )}
          {!hasStaleBootDraft &&
            !cloudPulling &&
            dirtyTablesCount > 0 &&
            saveStatus !== 'saving' &&
            !cloudSyncing && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs text-indigo-950 lg:hidden">
                <span className="font-bold truncate min-w-0">
                  មិនទាន់រក្សាទុក ({dirtyTablesCount} ផ្នែក)
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleSavePendingChanges()}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-extrabold text-white active:scale-95"
                  >
                    <Save className="h-3 w-3" /> រក្សាទុក
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDiscardDraftAndPull()}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-800 active:scale-95"
                  >
                    បោះបង់
                  </button>
                </div>
              </div>
            )}
        </div>

        <main className="flex-1 p-3.5 sm:p-5 lg:px-8 lg:py-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-[1520px] w-full mx-auto">
          {cloudSyncError && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 shadow-xs no-print">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-extrabold">
                    មិនទាន់រក្សាទុកចូល Database Supabase បានទេ៖ {cloudSyncError}
                  </p>
                  <p className="text-[11px] text-rose-700">
                    សូមពិនិត្យការកំណត់ Database ក្នុង Supabase ឬចុច «ពិនិត្យ & បញ្ជូនម្ដងទៀត»។
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (pendingCloudTablesRef.current.size > 0) {
                    void handleSavePendingChanges();
                  } else if (isStaffMode) {
                    void handleManualCloudSync();
                  } else {
                    setCloudModalOpen(true);
                  }
                }}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-extrabold text-white shrink-0"
              >
                {pendingCloudTablesRef.current.size > 0 || isStaffMode
                  ? 'រក្សាទុកម្ដងទៀត'
                  : 'ពិនិត្យ & បញ្ជូនម្ដងទៀត'}
              </button>
            </div>
          )}
          {!activeClass && activeTab !== 'settings' && !(session.role === 'admin' && activeTab === 'students') ? (
            <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm text-center space-y-4 my-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <FolderPlus className="h-7 w-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-moul text-base sm:text-lg text-slate-900">
                  ចាប់ផ្ដើមជាមួយទិន្នន័យពិតរបស់អ្នក
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  ប្រព័ន្ធស្អាត (មិនមានទិន្នន័យគំរូទេ)។{' '}
                  {isManager
                    ? 'សូមចូលទៅ «កំណត់ (Setting)» ដើម្បីបំពេញព័ត៌មានសាលា បង្កើតថ្នាក់រៀនដំបូង បន្ថែមគណនីគ្រូ និងបញ្ចូលបញ្ជីសិស្សពិត ឬស្ដារពីឯកសារបម្រុងទុក។'
                    : 'មិនទាន់មានថ្នាក់រៀនក្នុងប្រព័ន្ធនៅឡើយទេ។ សូមសួរ Admin ឬ គ្រូបន្ទុកថ្នាក់បង្កើតថ្នាក់រៀនជាមុនសិន។'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {isManager ? (
                  <>
                    <button
                      type="button"
                      onClick={() => navigateToTab('settings')}
                      className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-xs sm:text-sm font-extrabold text-white shadow-sm hover:bg-indigo-700 active:scale-[0.99] transition"
                    >
                      <Settings className="h-4 w-4" />
                      បើក Setting ដើម្បីបង្កើតថ្នាក់ & សាលា
                    </button>
                    {session.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => navigateToTab('students')}
                        className="inline-flex items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-xs sm:text-sm font-extrabold text-indigo-800 hover:bg-indigo-100 transition"
                      >
                        <Users className="h-4 w-4" />
                        បើកទំព័រសិស្ស / Import Excel រួម
                      </button>
                    )}
                    {isSupabaseConfigured && (
                      <button
                        type="button"
                        onClick={() => setCloudModalOpen(true)}
                        className="inline-flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm font-bold text-emerald-800 hover:bg-emerald-100 transition"
                      >
                        <Cloud className="h-4 w-4" />
                        ភ្ជាប់ / ទាញពី Supabase Cloud
                      </button>
                    )}
                  </>
                ) : isStaffMode ? (
                  <button
                    type="button"
                    onClick={() => void performSignOut()}
                    className="inline-flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-xs sm:text-sm font-extrabold text-rose-700"
                  >
                    <LogOut className="h-4 w-4" />
                    ចាកចេញ (Sign Out)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRoleModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-xs sm:text-sm font-extrabold text-white shadow-sm"
                  >
                    ប្ដូរគណនី / តួនាទី
                  </button>
                )}
              </div>
            </div>
          ) : (
            <Suspense fallback={<LazyViewFallback />}>
              {activeTab === 'dashboard' && activeClass && (
                <DashboardView
                  db={db}
                  activeClass={activeClass}
                  session={session}
                  onNavigate={navigateToTab}
                  onSelectClass={(id) => setDb((prev) => (prev ? { ...prev, activeClassId: id } : prev))}
                  onOpenReport={handleOpenReport}
                  onOpenTimetable={(subTab) =>
                    handleOpenTimetable(activeClass.id, undefined, subTab || 'timetable')
                  }
                  onActAsTeacher={handleActAsTeacher}
                  onActAsClassLeader={handleActAsClassLeader}
                />
              )}

              {activeTab === 'attendance' && activeClass && (
                <AttendanceView
                  db={db}
                  activeClass={activeClass}
                  session={session}
                  editLocked={isYearLocked || (session.role === 'teacher' && isRoleEditLocked)}
                  initialTarget={attendanceTarget}
                  onOpenTimetable={() => handleOpenTimetable(activeClass.id)}
                  onOpenSeatingChart={() => navigateToTab('seating')}
                  onSaveAttendanceRecord={handleSaveAttendanceRecord}
                  onDeleteAttendanceRecord={handleDeleteAttendanceRecord}
                  onSaveClassDailyLog={handleSaveClassDailyLog}
                  onDeleteClassDailyLog={handleDeleteClassDailyLog}
                />
              )}

              {activeTab === 'students' && (activeClass || session.role === 'admin') && (
                <StudentsView
                  db={db}
                  activeClass={activeClass}
                  session={session}
                  saveStatus={saveStatus}
                  cloudSyncError={cloudSyncError}
                  onUpdateOwnStudent={session.role === 'student' ? handleUpdateOwnStudent : undefined}
                  editLocked={isYearLocked || isRoleEditLocked}
                  editLockedReason={
                    isRoleEditLocked
                      ? roleEditLockStatus.reason
                      : isYearLocked && activeYearPack
                      ? `ឆ្នាំសិក្សា ${activeYearPack.label} ត្រូវបានចាក់សោ Read-Only`
                      : ''
                  }
                  onOpenSeatingChart={() => navigateToTab('seating')}
                  onSaveStudent={handleSaveStudent}
                  onBulkAddStudents={handleBulkAddStudents}
                  onBulkImportStudentsAndClasses={handleBulkImportStudentsAndClasses}
                  onDeleteStudent={handleDeleteStudent}
                  onUpdateClassroom={(cls) => handleSaveClassroom(cls, false)}
                  onSaveBehaviorLog={handleSaveBehaviorLog}
                  onDeleteBehaviorLog={handleDeleteBehaviorLog}
                  onBulkUpdateStudentPins={handleBulkUpdateStudentPins}
                />
              )}

              {activeTab === 'seating' && activeClass && (
                <SeatingChartView
                  db={db}
                  activeClass={activeClass}
                  session={session}
                  onSelectClass={(id) => setDb((prev) => (prev ? { ...prev, activeClassId: id } : prev))}
                  onUpdateClassroom={(cls) => handleSaveClassroom(cls, false)}
                />
              )}

              {activeTab === 'picker' && activeClass && isManager && (
                <StudentPickerView
                  db={db}
                  activeClass={activeClass}
                  session={session}
                  isStaffMode={isStaffMode}
                  adminUserId={cloudUser?.id}
                  onSelectClass={(id) => setDb((prev) => (prev ? { ...prev, activeClassId: id } : prev))}
                  onOpenSeatingChart={() => navigateToTab('seating')}
                />
              )}

              {activeTab === 'teaching' && activeClass && (
                <TeachingAndAttendanceView
                  db={db}
                  activeClass={activeClass}
                  session={session}
                  initialViewRequest={timetableRequest}
                  onSelectClass={(id) => setDb((prev) => (prev ? { ...prev, activeClassId: id } : prev))}
                  onOpenSubjectSettings={(clsId) => handleOpenSubjectSettings(clsId)}
                  onSaveTeachingLog={handleSaveTeachingLog}
                  onDeleteTeachingLog={handleDeleteTeachingLog}
                  onUpdateClassroom={(cls) => handleSaveClassroom(cls, false)}
                  onTakeAttendanceForSlot={handleTakeAttendanceFromTimetable}
                />
              )}

              {activeTab === 'gradebook' && activeClass && (
                <RoleRoute
                  currentRole={session.role}
                  allowedRoles={['admin', 'teacher', 'class_leader', 'student', 'guest']}
                  onFallback={() => navigateToTab('dashboard')}
                >
                  <GradebookAndReportsView
                    db={db}
                    activeClass={activeClass}
                    session={session}
                    onImportPeriodScores={handleImportPeriodScores}
                    onImportMultiClassPeriodScores={handleImportMultiClassPeriodScores}
                    onPullLatestFromDatabase={handlePullLatestFromDatabase}
                    onUpdatePeriodConfig={handleUpdatePeriodConfig}
                    onUpdateStudentComment={handleUpdateStudentComment}
                    onOpenReport={isManager ? handleOpenReport : undefined}
                  />
                </RoleRoute>
              )}

              {activeTab === 'reports' && activeClass && (
                <RoleRoute
                  currentRole={session.role}
                  allowedRoles={['admin', 'teacher', 'class_leader', 'student', 'guest']}
                  onFallback={() => navigateToTab('dashboard')}
                >
                  <ReportsHubView
                    key={`${activeClass.id}_${initialReportKey}`}
                    db={db}
                    activeClass={activeClass}
                    session={session}
                    initialReport={initialReportKey}
                    onSelectClass={(id) => setDb((prev) => (prev ? { ...prev, activeClassId: id } : prev))}
                    onOpenSettings={() => navigateToTab('settings')}
                    onSavePriorTranscript={handleSavePriorTranscript}
                    onDeletePriorTranscript={handleDeletePriorTranscript}
                    onSaveHomeroomReport={handleSaveHomeroomReport}
                  />
                </RoleRoute>
              )}

              {activeTab === 'settings' && (
                <RoleRoute
                  currentRole={session.role}
                  allowedRoles={['admin', 'teacher']}
                  onFallback={() => navigateToTab('dashboard')}
                >
                  <SettingsView
                    db={db}
                    activeClass={activeClass}
                    session={session}
                    cloudUserEmail={cloudUser?.email}
                    onUpdateSettings={handleUpdateSettings}
                    onSaveClassroom={handleSaveClassroom}
                    onBulkImportStudentsAndClasses={handleBulkImportStudentsAndClasses}
                    onDeleteClassroom={handleDeleteClassroom}
                    onSelectActiveClass={(id) => setDb((prev) => (prev ? { ...prev, activeClassId: id } : prev))}
                    onAppointClassLeader={handleAppointClassLeader}
                    onSaveAccessAccount={handleSaveAccessAccount}
                    onSaveTeacherAccount={handleSaveTeacherAccount}
                    onDeleteTeacherAccount={handleDeleteTeacherAccount}
                    onSetTeacherClassRole={handleSetTeacherClassRole}
                    onActAsTeacher={handleActAsTeacher}
                    onActAsClassLeader={handleActAsClassLeader}
                    onOpenRoleModal={() => {
                      if (!isStaffMode) setRoleModalOpen(true);
                    }}
                    onOpenCloudModal={() => {
                      if (!isStaffMode) setCloudModalOpen(true);
                    }}
                    onOpenYearModal={() => {
                      if (!isStaffMode) setYearModalOpen(true);
                    }}
                    isYearLocked={isYearLocked}
                    editLocks={normalizeEditLocksConfig(db.settings.editLocks)}
                    isTeacherEditLocked={Boolean(db.settings.editLocks?.teachersLocked)}
                    onUpdateEditLocks={handleUpdateEditLocks}
                    onToggleClassLeaderEditLock={handleToggleClassLeaderEditLock}
                    onOpenReports={() => navigateToTab('reports')}
                    onOpenTimetable={handleOpenTimetable}
                    initialSubTabRequest={settingsSubTabRequest}
                    onImportFullBackup={(backup) => setDb(normalizeDatabase(backup))}
                    onClearAllData={() => {
                      const cur = dbRef.current || db;
                      if (cloudKey && cur) {
                        enqueueCloudDeletes(cloudKey, cur.activeAcademicYearId, [
                          { table: 'assignment_submissions', ids: cur.submissions.map((x) => x.id) },
                          { table: 'behavior_logs', ids: cur.behaviorLogs.map((x) => x.id) },
                          {
                            table: 'student_prior_transcripts',
                            ids: cur.priorTranscripts.map((x) => x.id),
                          },
                          { table: 'class_daily_logs', ids: cur.classDailyLogs.map((x) => x.id) },
                          {
                            table: 'attendance_records',
                            ids: cur.attendanceRecords.map((x) => x.id),
                          },
                          { table: 'teaching_logs', ids: cur.teachingLogs.map((x) => x.id) },
                          { table: 'assignments', ids: cur.assignments.map((x) => x.id) },
                          { table: 'class_score_sheets', ids: cur.scoreSheets.map((x) => x.id) },
                          {
                            table: 'class_access_accounts',
                            ids: cur.accessAccounts.map((x) => x.id),
                          },
                          {
                            table: 'homeroom_narrative_reports',
                            ids: cur.homeroomReports.map((x) => x.id),
                          },
                          { table: 'students', ids: cur.students.map((x) => x.id) },
                          { table: 'classrooms', ids: cur.classes.map((x) => x.id) },
                        ]);
                      }
                      const emptyDb = normalizeDatabase({
                        ...createEmptyDatabase(
                          db.activeAcademicYearId,
                          activeYearPack?.label || db.settings.academicYear
                        ),
                        academicYears: db.academicYears,
                        settings: {
                          ...db.settings,
                          academicYear: activeYearPack?.label || db.settings.academicYear,
                        },
                        teachers: db.teachers.map((t) =>
                          normalizeTeacherAccount(
                            { ...t, homeroomClassId: '', teachingClassIds: [], assignedClassIds: [] },
                            new Set(),
                            db.activeAcademicYearId
                          )
                        ),
                      });
                      setDb(emptyDb);
                      setSession({
                        role: 'admin',
                        accountId: 'school_admin',
                        displayName: emptyDb.settings.schoolName
                          ? `Admin ${emptyDb.settings.schoolName}`
                          : 'Admin សាលា',
                        assignedClassIds: [],
                        impersonatingFromAdmin: false,
                      });
                    }}
                  />
                </RoleRoute>
              )}
            </Suspense>
          )}
        </main>

        {/* ==================== MOBILE FIXED BOTTOM NAVIGATION BAR (5 TABS + MENU = 6 TOTAL) ==================== */}
        <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden no-print safe-bottom shadow-[0_-4px_20px_rgba(15,23,42,0.06)]">
          <div
            className="grid mx-auto max-w-lg"
            style={{ gridTemplateColumns: `repeat(${mobileNavItems.length + 1}, minmax(0, 1fr))` }}
          >
            {mobileNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 py-2 px-0.5 transition active:scale-95 min-w-0 ${
                    active ? 'text-indigo-700' : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 h-0.5 w-8 rounded-full bg-indigo-600" />
                  )}
                  <div className="relative [&>svg]:h-5 [&>svg]:w-5">
                    {item.icon}
                  </div>
                  <span className={`text-[9.5px] sm:text-[10px] leading-tight whitespace-nowrap truncate max-w-full px-0.5 ${active ? 'font-extrabold' : 'font-semibold'}`}>
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="បើកម៉ឺនុយពេញអេក្រង់"
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2 px-0.5 transition active:scale-95 min-w-0 ${
                mobileMenuOpen || !mobileNavItems.some((i) => i.id === activeTab)
                  ? 'text-indigo-700'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {!mobileNavItems.some((i) => i.id === activeTab) && (
                <span className="absolute top-0 h-0.5 w-8 rounded-full bg-indigo-600" />
              )}
              <div className="relative">
                <LayoutGrid className="h-5 w-5" />
              </div>
              <span className="text-[9.5px] sm:text-[10px] leading-tight whitespace-nowrap truncate max-w-full px-0.5 font-bold">
                ម៉ឺនុយ
              </span>
            </button>
          </div>
        </nav>
      </div>

      {/* 3-Role Switcher / Login Portal Modal (Admin Supabase Auth session only) */}
      {roleModalOpen && !isStaffMode && (
        <RoleLoginPortal
          db={db}
          currentSession={session}
          cloudUserEmail={cloudUser?.email}
          isModal
          onClose={() => setRoleModalOpen(false)}
          onSelectSession={handleSelectSession}
          onActAsTeacher={handleActAsTeacher}
          onActAsClassLeader={handleActAsClassLeader}
          onOpenCloudModal={() => setCloudModalOpen(true)}
        />
      )}

      {saveDoneToast && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white shadow-xl no-print">
          <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
          <span className="min-w-0 leading-snug">{saveDoneToast}</span>
        </div>
      )}

      {realtimeToastMsg && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-emerald-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl no-print">
          <Cloud className="h-4 w-4 text-emerald-300 shrink-0" />
          <span className="min-w-0 leading-snug">{realtimeToastMsg}</span>
        </div>
      )}

      {yearGuardToast && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-amber-950 px-4 py-2.5 text-xs font-bold text-amber-100 shadow-xl no-print">
          <Lock className="h-4 w-4 text-amber-300 shrink-0" />
          <span className="min-w-0 leading-snug">{yearGuardToast}</span>
        </div>
      )}

      {yearModalOpen && (
        <Suspense fallback={null}>
          <AcademicYearModal
            open={yearModalOpen}
            db={db}
            isAdmin={session.role === 'admin'}
            switching={yearSwitching}
            onClose={() => setYearModalOpen(false)}
            onSwitchYear={handleSwitchAcademicYear}
            onToggleYearLock={handleToggleYearLock}
            onCreateNewYear={handleCreateNewYear}
          />
        </Suspense>
      )}

      {/* Supabase Cloud Sync Modal (Admin Supabase Auth session only) */}
      {!isStaffMode && cloudModalOpen && (
        <Suspense fallback={null}>
          <SupabaseCloudModal
            open={cloudModalOpen}
            onClose={() => setCloudModalOpen(false)}
            user={cloudUser}
            cloudSyncing={cloudSyncing || cloudPulling}
            cloudSyncError={cloudSyncError}
            realtimeStatus={cloudRealtimeStatus}
            lastRealtimeSyncAt={lastRealtimeSyncAt}
            onManualSyncNow={handleManualCloudSync}
            onManualPullNow={handleManualCloudPull}
            onSignedOut={performSignOut}
          />
        </Suspense>
      )}
    </div>
  );
};
