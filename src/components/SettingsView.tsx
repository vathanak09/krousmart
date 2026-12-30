import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  KeyRound,
  Link2,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  Type,
  Unlock,
  Upload,
  UserCheck,
  UserCog,
  Users,
  X,
  Download,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  AppTypographySettings,
  ClassAccessAccount,
  Classroom,
  EditLocksConfig,
  FontTargetRole,
  GradingScaleType,
  HighSchoolTrack,
  LeaderPosition,
  SchoolSettings,
  Student,
  SubjectConfig,
  TeacherAccount,
} from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  applyPresetMaxScoresToSubjects,
  GRADE_LEVELS_7_TO_12,
  LEADER_POSITIONS,
  resolveUpperSecondaryPresetId,
  SUBJECT_PRESETS,
  TRACK_LABEL_MAP,
} from '../utils/constants';
import { normalizeDatabase } from '../utils/seedData';
import {
  DEFAULT_APP_TYPOGRAPHY,
  ensureKhmerFontsLoaded,
  KHMER_GOOGLE_FONTS,
  normalizeAppTypography,
} from '../utils/khmerFonts';
import { deleteUploadedMediaUrls, processAndUploadImage } from '../utils/imageHelper';
import {
  AnalyzedStudentImport,
  analyzeSchoolStudentExcelImport,
  downloadStudentExcelTemplate,
} from '../utils/excelHelper';
import { Calendar } from 'lucide-react';
import { normalizeLoginPin } from '../utils/authMatch';
import {
  normalizeDoubleSessionWeekdays,
  WEEKDAY_OPTIONS_KH,
} from '../utils/editLocks';
import { StudentImportConflictModal } from './StudentImportConflictModal';
import { AvatarCropModal } from './ui/AvatarCropModal';
import { PhotoViewerModal } from './ui/PhotoViewerModal';
import { AppSelect } from './ui/SystemControls';

interface SettingsViewProps {
  db: AppDatabase;
  activeClass?: Classroom;
  session: ActiveSession;
  cloudUserEmail?: string | null;
  onUpdateSettings: (settings: SchoolSettings) => void;
  onSaveClassroom: (
    classroom: Classroom,
    setAsActive?: boolean,
    teacherRole?: 'homeroom' | 'teaching'
  ) => void;
  onBulkImportStudentsAndClasses?: (
    newClasses: Classroom[],
    newStudents: Student[],
    updatedStudents?: Student[]
  ) => void;
  onDeleteClassroom: (classId: string) => void;
  onSelectActiveClass: (classId: string) => void;
  onAppointClassLeader: (
    classId: string,
    position: LeaderPosition,
    student: Student | null,
    customPin?: string
  ) => void;
  onSaveAccessAccount: (account: ClassAccessAccount) => void;
  onSaveTeacherAccount: (teacher: TeacherAccount) => void;
  onDeleteTeacherAccount: (teacherId: string) => void;
  onSetTeacherClassRole: (
    teacherId: string,
    classId: string,
    role: 'homeroom' | 'teaching' | 'none'
  ) => void;
  onActAsTeacher: (teacher: TeacherAccount) => void;
  onActAsClassLeader?: (leader: ClassAccessAccount) => void;
  onOpenRoleModal: () => void;
  onOpenCloudModal?: () => void;
  onOpenYearModal?: () => void;
  isYearLocked?: boolean;
  editLocks?: EditLocksConfig;
  isTeacherEditLocked?: boolean;
  onUpdateEditLocks?: (next: EditLocksConfig) => void;
  onToggleClassLeaderEditLock?: (classId: string, locked: boolean) => Promise<void> | void;
  onOpenReports?: () => void;
  onOpenTimetable?: (classId?: string, teacherId?: string) => void;
  initialSubTabRequest?: SettingsSubTabRequest | null;
  onImportFullBackup: (backup: AppDatabase) => void;
  onClearAllData: () => void;
}

export type SettingSubTab =
  | 'my_classes'
  | 'account'
  | 'leaders'
  | 'teachers'
  | 'classes'
  | 'subjects'
  | 'fonts'
  | 'permissions'
  | 'school';

export interface SettingsSubTabRequest {
  tab: SettingSubTab;
  classId?: string;
  key: number;
}

function generateSixDigitPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  db,
  activeClass,
  session,
  cloudUserEmail,
  onUpdateSettings,
  onSaveClassroom,
  onBulkImportStudentsAndClasses,
  onDeleteClassroom,
  onSelectActiveClass,
  onAppointClassLeader,
  onSaveAccessAccount,
  onSaveTeacherAccount,
  onDeleteTeacherAccount,
  onSetTeacherClassRole,
  onActAsTeacher,
  onActAsClassLeader,
  onOpenRoleModal,
  onOpenCloudModal,
  onOpenYearModal,
  isYearLocked = false,
  editLocks,
  isTeacherEditLocked = false,
  onUpdateEditLocks,
  onToggleClassLeaderEditLock,
  onOpenReports,
  onOpenTimetable,
  initialSubTabRequest,
  onImportFullBackup,
  onClearAllData,
}) => {
  const isAdmin = session.role === 'admin';
  const currentTeacher = useMemo(
    () => (session.role === 'teacher' ? db.teachers.find((t) => t.id === session.accountId) : undefined),
    [db.teachers, session.role, session.accountId]
  );

  const [subTab, setSubTab] = useState<SettingSubTab>(
    initialSubTabRequest?.tab || (isAdmin ? 'teachers' : 'my_classes')
  );
  const [photoViewer, setPhotoViewer] = useState<{ src: string; title: string; subtitle?: string } | null>(null);
  useEffect(() => {
    if (!initialSubTabRequest) return;
    setSubTab(initialSubTabRequest.tab);
    if (initialSubTabRequest.classId) {
      setAbbrClassId(initialSubTabRequest.classId);
    }
  }, [initialSubTabRequest?.key, initialSubTabRequest?.tab, initialSubTabRequest?.classId]);

  useEffect(() => {
    if (isAdmin && (subTab === 'my_classes' || subTab === 'account')) {
      setSubTab('teachers');
    } else if (
      !isAdmin &&
      (subTab === 'teachers' || subTab === 'classes' || subTab === 'school' || subTab === 'permissions')
    ) {
      setSubTab('my_classes');
    }
  }, [isAdmin, subTab]);

  const [abbrClassId, setAbbrClassId] = useState<string>(
    initialSubTabRequest?.classId || activeClass?.id || db.classes[0]?.id || ''
  );
  useEffect(() => {
    if (!abbrClassId && (activeClass?.id || db.classes[0]?.id)) {
      setAbbrClassId(activeClass?.id || db.classes[0]?.id || '');
    }
  }, [activeClass?.id, db.classes, abbrClassId]);

  const abbrTargetClass = useMemo(
    () => db.classes.find((c) => c.id === abbrClassId) || activeClass || db.classes[0],
    [db.classes, abbrClassId, activeClass]
  );

  const [abbrDrafts, setAbbrDrafts] = useState<Record<string, string>>({});
  const [clearYearModalOpen, setClearYearModalOpen] = useState(false);
  const [clearYearConfirmText, setClearYearConfirmText] = useState('');
  const [nonExamName, setNonExamName] = useState('');
  const [nonExamShort, setNonExamShort] = useState('');

  const NON_EXAM_SUBJECT_PRESETS: Array<{ name: string; shortName: string }> = [
    { name: 'កីឡា / អប់រំកាយ', shortName: 'កីឡា' },
    { name: 'បណ្ណាល័យ', shortName: 'បណ្ណា' },
    { name: 'ការងារពលកម្ម / សម្អាត', shortName: 'ពលកម្ម' },
    { name: 'គោរពទង់ជាតិ / ប្រជុំថ្នាក់', shortName: 'ប្រជុំថ្នាក់' },
    { name: 'សកម្មភាពក្រៅម៉ោង', shortName: 'សកម្មភាព' },
    { name: 'សីលធម៌ / អនាម័យ', shortName: 'អនាម័យ' },
  ];

  useEffect(() => {
    if (!abbrTargetClass) {
      setAbbrDrafts({});
      return;
    }
    const next: Record<string, string> = {};
    abbrTargetClass.subjects.forEach((s) => {
      next[s.id] = s.shortName;
    });
    setAbbrDrafts(next);
  }, [abbrTargetClass?.id, abbrTargetClass?.subjects]);

  const [settingsForm, setSettingsForm] = useState<SchoolSettings>(db.settings);
  const [galleryTarget, setGalleryTarget] = useState<{
    device: 'pc' | 'mobile';
    role: FontTargetRole;
  }>({ device: 'pc', role: 'normal' });
  const currentTypography: AppTypographySettings = useMemo(
    () => normalizeAppTypography(db.settings.typography),
    [db.settings.typography]
  );

  useEffect(() => {
    if (subTab === 'fonts') {
      ensureKhmerFontsLoaded([], true);
    }
  }, [subTab]);

  const updateTypographyField = (
    device: 'pc' | 'mobile',
    role: FontTargetRole,
    patch: { fontFamily?: string; fontSizePx?: number }
  ) => {
    const base = normalizeAppTypography(db.settings.typography);
    const nextTypo: AppTypographySettings = {
      ...base,
      [device]: {
        ...base[device],
        [role]: {
          ...base[device][role],
          ...patch,
        },
      },
    };
    const nextSettings: SchoolSettings = { ...db.settings, typography: nextTypo };
    setSettingsForm(nextSettings);
    onUpdateSettings(nextSettings);
  };

  const resetTypographyDefaults = () => {
    const nextSettings: SchoolSettings = {
      ...db.settings,
      typography: DEFAULT_APP_TYPOGRAPHY,
    };
    setSettingsForm(nextSettings);
    onUpdateSettings(nextSettings);
    triggerToast('បានស្ដារពុម្ពអក្សរ និងទំហំលំនាំដើមរួចរាល់!');
  };
  const [teacherProfileForm, setTeacherProfileForm] = useState<TeacherAccount | null>(
    currentTeacher ? { ...currentTeacher } : null
  );
  useEffect(() => {
    setSettingsForm(db.settings);
  }, [db.settings]);
  useEffect(() => {
    setTeacherProfileForm(currentTeacher ? { ...currentTeacher } : null);
  }, [currentTeacher]);

  const [showProfilePin, setShowProfilePin] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingClass, setEditingClass] = useState<Classroom | null>(null);
  const [newClassRoleForTeacher, setNewClassRoleForTeacher] = useState<'homeroom' | 'teaching'>('teaching');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('hssp_g12_sci');
  const [showLinkExistingModal, setShowLinkExistingModal] = useState(false);

  const [editingTeacher, setEditingTeacher] = useState<TeacherAccount | null>(null);
  const [teacherPhotoUploading, setTeacherPhotoUploading] = useState(false);
  const [teacherCropPending, setTeacherCropPending] = useState<{
    file: File;
    title: string;
    scope: 'modal' | 'self';
    onUrl: (url: string) => void;
  } | null>(null);
  const teacherModalUploadsRef = useRef<Set<string>>(new Set());
  const teacherSelfUploadsRef = useRef<Set<string>>(new Set());

  const discardTeacherTempUploads = (scope: 'modal' | 'self', keepUrl?: string) => {
    const bucket = scope === 'modal' ? teacherModalUploadsRef.current : teacherSelfUploadsRef.current;
    const keep = (keepUrl || '').trim();
    const toDelete = Array.from(bucket).filter((u) => u && u !== keep);
    bucket.clear();
    if (toDelete.length > 0) {
      void deleteUploadedMediaUrls(toDelete);
    }
  };

  const closeEditingTeacherModal = () => {
    discardTeacherTempUploads('modal');
    setEditingTeacher(null);
  };
  const [pendingStudentImport, setPendingStudentImport] = useState<AnalyzedStudentImport | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const bulkStudentImportRef = useRef<HTMLInputElement>(null);

  const handleSchoolBulkStudentImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await analyzeSchoolStudentExcelImport(
        file,
        db.classes,
        db.students,
        db.settings
      );
      if (result.totalParsedRows === 0) {
        triggerToast('រកមិនឃើញទិន្នន័យសិស្សនៅក្នុងឯកសារ Excel នេះទេ។');
        return;
      }
      if (result.conflicts.length > 0) {
        setPendingStudentImport(result);
        return;
      }
      if (result.newStudents.length === 0) {
        triggerToast(
          result.skippedNoClassCount > 0
            ? 'សូមបំពេញជួរឈរ "ថ្នាក់ទី(បច្ចុប្បន្ន)" ដូចជា 7A, 10C ដើម្បីបង្កើតថ្នាក់ស្វ័យប្រវត្តិ!'
            : 'មិនមានសិស្សថ្មីត្រូវបន្ថែមទេ។'
        );
        return;
      }
      if (onBulkImportStudentsAndClasses) {
        onBulkImportStudentsAndClasses(result.newClassesToCreate, result.newStudents, []);
      } else {
        result.newClassesToCreate.forEach((cls) => onSaveClassroom(cls, false));
      }
      const breakdown = result.classSummary
        .map((c) => `${c.className} (${c.count}${c.created ? ' ★ថ្មី' : ''})`)
        .join(', ');
      triggerToast(
        `នាំចូលសិស្ស ${result.newStudents.length} នាក់ (${result.newClassesToCreate.length} ថ្នាក់ថ្មី)៖ ${breakdown}`
      );
    } catch (err) {
      console.error('School bulk student import failed:', err);
      triggerToast('មានបញ្ហាក្នុងការអាន Excel សូមពិនិត្យគំរូ 28 Fields');
    }
  };

  const extractClipboardImageFile = (e: React.ClipboardEvent): File | null => {
    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) return file;
        }
      }
    }
    const files = e.clipboardData?.files;
    if (files) {
      for (let i = 0; i < files.length; i++) {
        if (files[i].type.startsWith('image/')) return files[i];
      }
    }
    return null;
  };

  const applyTeacherPhotoFile = (
    file: File,
    onUrl: (url: string) => void,
    title?: string,
    scope: 'modal' | 'self' = 'modal'
  ) => {
    setTeacherCropPending({
      file,
      title: title || 'កាត់រូបភាពគ្រូបង្រៀន',
      scope,
      onUrl,
    });
  };

  const renderTeacherPhotoEditor = (
    photoUrl: string | undefined,
    fullName: string,
    onUrl: (url: string) => void,
    inputId: string,
    scope: 'modal' | 'self' = 'modal'
  ) => (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="relative h-16 w-16 shrink-0 rounded-2xl overflow-hidden border border-slate-200 bg-white flex items-center justify-center shadow-2xs">
        {photoUrl ? (
          <button
            type="button"
            onClick={() =>
              setPhotoViewer({
                src: photoUrl,
                title: fullName || 'រូបភាពគ្រូបង្រៀន',
                subtitle: 'គ្រូបង្រៀន',
              })
            }
            title="ចុចដើម្បីមើលរូបភាពធំ"
            className="h-full w-full cursor-zoom-in"
          >
            <img
              src={photoUrl}
              alt={fullName || 'រូបភាពគ្រូបង្រៀន'}
              className="h-full w-full object-cover"
            />
          </button>
        ) : (
          <div className="flex flex-col items-center justify-center text-slate-400">
            <Camera className="h-5 w-5" />
            <span className="text-[9px] font-bold mt-0.5">រូបគ្រូ</span>
          </div>
        )}
        {teacherPhotoUploading && (
          <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center text-[10px] font-bold text-white">
            កំពុងផ្ទុក...
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <label
            htmlFor={inputId}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-2xs hover:bg-indigo-700"
          >
            <Upload className="h-3.5 w-3.5" /> ជ្រើសរូបពីឧបករណ៍
          </label>
          <input
            id={inputId}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) applyTeacherPhotoFile(f, onUrl, fullName || 'កាត់រូបភាពគ្រូបង្រៀន', scope);
            }}
          />
          {photoUrl && (
            <button
              type="button"
              onClick={() => {
                const bucket = scope === 'modal' ? teacherModalUploadsRef.current : teacherSelfUploadsRef.current;
                const cur = (photoUrl || '').trim();
                if (cur && bucket.has(cur)) {
                  bucket.delete(cur);
                  void deleteUploadedMediaUrls([cur]);
                }
                onUrl('');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" /> លុបរូប
            </button>
          )}
        </div>
        <div
          tabIndex={0}
          onPaste={(e) => {
            const img = extractClipboardImageFile(e);
            if (img) {
              e.preventDefault();
              e.stopPropagation();
              applyTeacherPhotoFile(img, onUrl, fullName || 'កាត់រូបភាពគ្រូបង្រៀន', scope);
            }
          }}
          className="rounded-xl border border-dashed border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          ឬចុច <kbd className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold">Ctrl + V</kbd> ដើម្បីបិទភ្ជាប់រូបភាពគ្រូបង្រៀនដោយផ្ទាល់
        </div>
      </div>
    </div>
  );

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2400);
  };

  const handleSaveSubjectAbbreviations = (applyAllClasses: boolean) => {
    if (!abbrTargetClass) return;
    const updatedSubjects = abbrTargetClass.subjects.map((sub) => ({
      ...sub,
      shortName: (abbrDrafts[sub.id] ?? sub.shortName).trim() || sub.name,
    }));

    if (!applyAllClasses) {
      onSaveClassroom({ ...abbrTargetClass, subjects: updatedSubjects }, false);
      triggerToast(`បានរក្សាទុកអក្សរកាត់មុខវិជ្ជាសម្រាប់ថ្នាក់ ${abbrTargetClass.name}!`);
      return;
    }

    const byId = new Map(updatedSubjects.map((s) => [s.id, s.shortName]));
    const byName = new Map(updatedSubjects.map((s) => [s.name.trim(), s.shortName]));
    db.classes.forEach((cls) => {
      if (cls.id === abbrTargetClass.id) {
        onSaveClassroom({ ...cls, subjects: updatedSubjects }, false);
        return;
      }
      const mapped = cls.subjects.map((s) => {
        const nextShort = byId.get(s.id) || byName.get(s.name.trim());
        return nextShort ? { ...s, shortName: nextShort } : s;
      });
      onSaveClassroom({ ...cls, subjects: mapped }, false);
    });
    triggerToast('បានអនុវត្តអក្សរកាត់មុខវិជ្ជាទៅគ្រប់ថ្នាក់រៀនរួចរាល់!');
  };

  const handleAddNonExamSubject = (
    rawName: string,
    rawShort: string,
    applyAllClasses: boolean
  ) => {
    const cleanName = rawName.trim();
    if (!cleanName) return;
    const cleanShort = (rawShort.trim() || cleanName).slice(0, 24);
    const makeSlugId = () =>
      `sub_sched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const targetClasses = applyAllClasses
      ? db.classes
      : abbrTargetClass
      ? [abbrTargetClass]
      : [];
    if (targetClasses.length === 0) return;

    let addedCount = 0;
    const baseId = makeSlugId();
    targetClasses.forEach((cls) => {
      const exists = cls.subjects.some(
        (s) => s.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (exists) return;
      const newSub: SubjectConfig = {
        id: baseId,
        name: cleanName,
        shortName: cleanShort,
        maxScore: 0,
        isScheduleOnly: true,
      };
      onSaveClassroom({ ...cls, subjects: [...cls.subjects, newSub] }, false);
      addedCount += 1;
    });

    if (addedCount === 0) {
      triggerToast(`មុខវិជ្ជា "${cleanName}" មានរួចហើយ!`);
      return;
    }
    setNonExamName('');
    setNonExamShort('');
    triggerToast(
      applyAllClasses
        ? `បានបន្ថែមមុខវិជ្ជាមិនប្រឡង "${cleanName}" ទៅ ${addedCount} ថ្នាក់រួចរាល់!`
        : `បានបន្ថែមមុខវិជ្ជាមិនប្រឡង "${cleanName}" សម្រាប់កាលវិភាគថ្នាក់ ${abbrTargetClass?.name || ''}!`
    );
  };

  const handleDeleteNonExamSubject = (sub: SubjectConfig) => {
    if (!abbrTargetClass) return;
    if (!sub.isScheduleOnly && sub.maxScore > 0) return;
    if (!window.confirm(`លុបមុខវិជ្ជាមិនប្រឡង "${sub.name}" ចេញពីថ្នាក់ ${abbrTargetClass.name} មែនទេ?`)) {
      return;
    }
    onSaveClassroom(
      {
        ...abbrTargetClass,
        subjects: abbrTargetClass.subjects.filter((s) => s.id !== sub.id),
      },
      false
    );
    triggerToast(`បានលុប "${sub.name}" ចេញពីថ្នាក់ ${abbrTargetClass.name}`);
  };

  // Teacher's homeroom vs additional teaching classes
  const teacherHomeroomClass = useMemo(() => {
    if (!currentTeacher?.homeroomClassId) return undefined;
    return db.classes.find((c) => c.id === currentTeacher.homeroomClassId);
  }, [currentTeacher, db.classes]);

  const teacherTeachingClasses = useMemo(() => {
    if (!currentTeacher) return [];
    const tIds = currentTeacher.teachingClassIds || [];
    return db.classes.filter((c) => tIds.includes(c.id) && c.id !== currentTeacher.homeroomClassId);
  }, [currentTeacher, db.classes]);

  const classStudents = useMemo(
    () =>
      activeClass
        ? db.students.filter((s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា')
        : [],
    [db.students, activeClass]
  );

  const getLeaderForPosition = (pos: LeaderPosition) =>
    activeClass
      ? db.accessAccounts.find(
          (a) => a.classId === activeClass.id && a.role === 'class_leader' && a.leaderPosition === pos
        )
      : undefined;

  const copyLeaderInvite = (acc: ClassAccessAccount) => {
    if (!activeClass) return;
    const text = `📲 គណនី ${acc.leaderPosition} — Krou.Smart\nសាលា៖ ${db.settings.schoolName}\nថ្នាក់៖ ${activeClass.name}\nឈ្មោះ៖ ${acc.displayName}\n🔑 លេខកូដថ្នាក់៖ ${acc.accessCode}\n🔐 លេខកូដ PIN៖ ${acc.pin}\n(សិទ្ធិ៖ ចុះវត្តមានសិស្ស និងកត់កំណត់ត្រាមេរៀន)`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(acc.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const copyTeacherInvite = (tch: TeacherAccount) => {
    const hrName = db.classes.find((c) => c.id === tch.homeroomClassId)?.name || 'មិនទាន់កំណត់';
    const teachNames = db.classes
      .filter((c) => (tch.teachingClassIds || []).includes(c.id))
      .map((c) => c.name)
      .join(', ');
    const text = `📲 គណនីគ្រូបង្រៀន — Krou.Smart\nសាលា៖ ${db.settings.schoolName}\nគ្រូ៖ ${tch.fullName}\n⭐ ថ្នាក់ទទួលបន្ទុក៖ ${hrName}\n📘 ថ្នាក់បង្រៀនបន្ថែម៖ ${teachNames || '—'}\n🔑 កូដចូលប្រើ៖ ${tch.accessCode}\n🔐 លេខកូដ PIN៖ ${tch.pin}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(tch.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  // ==================== TEACHER ACCOUNT CRUD (ADMIN) ====================
  const openNewTeacher = () => {
    setEditingTeacher({
      id: `tch_${Date.now()}`,
      fullName: '',
      phone: '',
      email: '',
      photoUrl: '',
      accessCode: '',
      pin: '',
      hasAppAccount: false,
      homeroomClassId: '',
      teachingClassIds: [],
      teachingSubjects: '',
      scheduleCode: '',
      extraHours: 0,
      assignedClassIds: [],
      active: true,
      createdAt: new Date().toISOString(),
    });
  };

  const handleSaveTeacherSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher || !editingTeacher.fullName.trim()) return;
    const hasAcc = editingTeacher.hasAppAccount === true;
    const hrId = editingTeacher.homeroomClassId || '';
    const teachIds = (editingTeacher.teachingClassIds || []).filter((id) => id !== hrId);
    const unionIds = [...(hrId ? [hrId] : []), ...teachIds];

    onSaveTeacherAccount({
      ...editingTeacher,
      fullName: editingTeacher.fullName.trim(),
      hasAppAccount: hasAcc,
      accessCode: hasAcc
        ? editingTeacher.accessCode.trim() ||
          `TCH-${Math.random().toString(36).slice(2, 5).toUpperCase()}`
        : '',
      pin: hasAcc ? normalizeLoginPin(editingTeacher.pin) || generateSixDigitPin() : '',
      scheduleCode: (editingTeacher.scheduleCode || '').trim().toUpperCase(),
      extraHours: Math.max(0, Number(editingTeacher.extraHours) || 0),
      homeroomClassId: hrId,
      teachingClassIds: teachIds,
      assignedClassIds: unionIds,
    });
    discardTeacherTempUploads('modal', editingTeacher.photoUrl);
    setEditingTeacher(null);
    triggerToast(
      hasAcc ? 'បានរក្សាទុកព័ត៌មាន និងគណនីគ្រូរួចរាល់!' : 'បានរក្សាទុកព័ត៌មានគ្រូបង្រៀនរួចរាល់!'
    );
  };

  const toggleTeachingClassInAdminModal = (classId: string) => {
    if (!editingTeacher || editingTeacher.homeroomClassId === classId) return;
    const cur = editingTeacher.teachingClassIds || [];
    const nextTeaching = cur.includes(classId) ? cur.filter((id) => id !== classId) : [...cur, classId];
    const union = [
      ...(editingTeacher.homeroomClassId ? [editingTeacher.homeroomClassId] : []),
      ...nextTeaching,
    ];
    setEditingTeacher({
      ...editingTeacher,
      teachingClassIds: nextTeaching,
      assignedClassIds: union,
    });
  };

  // ==================== CLASSROOM CRUD (ADMIN & TEACHER) ====================
  const startCreateNewClass = (defaultRole: 'homeroom' | 'teaching' = 'teaching') => {
    const preset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g12_sci') || SUBJECT_PRESETS[0];
    setSelectedPresetId(preset.id);
    setNewClassRoleForTeacher(defaultRole);
    setEditingClass({
      id: `cls_${Date.now()}`,
      name: '',
      gradeLevel: preset.defaultGradeLevel,
      track: preset.track,
      englishDeduction: preset.englishDeduction,
      classCode: `CLS-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      academicYear: db.settings.academicYear || '២០២៦-២០២៧',
      roomNumber: '',
      homeroomTeacher:
        session.role === 'teacher' && defaultRole === 'homeroom'
          ? currentTeacher?.fullName || session.displayName
          : db.settings.teacherName || '',
      homeroomTeacherId:
        session.role === 'teacher' && defaultRole === 'homeroom' ? session.accountId : undefined,
      createdByTeacherId: session.role === 'teacher' ? session.accountId : undefined,
      gradingScale: preset.gradingScale,
      attendanceMode: 'both',
      subjects: preset.subjects.map((s) => ({ ...s })),
      lockedPeriodIds: [],
      timetable: [],
      seatingCols: 5,
      seatingRows: 10,
      seatingMap: {},
      scheduleSummary: 'ចន្ទ - សៅរ៍',
      notes: '',
    });
  };

  const applyPresetToEditing = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = SUBJECT_PRESETS.find((p) => p.id === presetId);
    if (!preset || !editingClass) return;
    setEditingClass({
      ...editingClass,
      track: preset.track,
      gradeLevel: preset.defaultGradeLevel,
      englishDeduction: preset.englishDeduction,
      gradingScale: preset.gradingScale,
      subjects: preset.subjects.map((s) => ({ ...s })),
    });
  };

  const handleAddSubject = () => {
    if (!editingClass) return;
    const newSub: SubjectConfig = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: '',
      shortName: '',
      maxScore: 50,
    };
    setEditingClass({ ...editingClass, subjects: [...editingClass.subjects, newSub] });
  };

  const handleSaveClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !editingClass.name.trim()) return;
    const cleanedSubjects = editingClass.subjects
      .filter((s) => s.name.trim())
      .map((s) => ({
        ...s,
        name: s.name.trim(),
        shortName: (s.shortName || s.name).trim().slice(0, 12),
        maxScore: Math.max(0, Number(s.maxScore) || 0),
      }));
    if (cleanedSubjects.length === 0 || !cleanedSubjects.some((s) => s.maxScore > 0)) return;

    const isNew = !db.classes.some((c) => c.id === editingClass.id);
    const normalizeClassKey = (raw: string) =>
      raw
        .trim()
        .replace(/[\s\u200B-\u200D\uFEFF]+/g, '')
        .toUpperCase();
    const targetNameKey = normalizeClassKey(editingClass.name);
    if (isNew && targetNameKey) {
      const existingSameName = db.classes.find(
        (c) => normalizeClassKey(c.name) === targetNameKey
      );
      if (existingSameName) {
        if (session.role === 'teacher' && currentTeacher) {
          onSetTeacherClassRole(currentTeacher.id, existingSameName.id, newClassRoleForTeacher);
        }
        onSelectActiveClass(existingSameName.id);
        setEditingClass(null);
        triggerToast(
          `ថ្នាក់ ${existingSameName.name} (${existingSameName.classCode}) មានស្រាប់ (${renderClassStatsCount(
            existingSameName.id
          )} នាក់) — បានជ្រើសភ្ជាប់ជូនរួចរាល់!`
        );
        return;
      }
    }

    const resolvedTeacherRole = session.role === 'teacher' ? newClassRoleForTeacher : undefined;
    const resolvedHomeroomTeacher =
      session.role === 'teacher' && resolvedTeacherRole === 'homeroom' && currentTeacher
        ? currentTeacher.fullName
        : editingClass.homeroomTeacher;

    onSaveClassroom(
      {
        ...editingClass,
        name: editingClass.name.trim(),
        classCode: editingClass.classCode.trim().toUpperCase(),
        homeroomTeacher: resolvedHomeroomTeacher,
        homeroomTeacherId:
          session.role === 'teacher' && resolvedTeacherRole === 'homeroom'
            ? session.accountId
            : editingClass.homeroomTeacherId,
        subjects: cleanedSubjects,
      },
      isNew,
      resolvedTeacherRole
    );
    setEditingClass(null);
    triggerToast(isNew ? 'បានបង្កើតថ្នាក់រៀនថ្មីដោយជោគជ័យ!' : 'បានកែប្រែព័ត៌មានថ្នាក់រៀន!');
  };

  const handleSaveTeacherProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherProfileForm || !teacherProfileForm.fullName.trim()) return;
    onSaveTeacherAccount({
      ...teacherProfileForm,
      fullName: teacherProfileForm.fullName.trim(),
      hasAppAccount: true,
      accessCode: teacherProfileForm.accessCode.trim() || 'TCH-01',
      pin: normalizeLoginPin(teacherProfileForm.pin) || generateSixDigitPin(),
    });
    discardTeacherTempUploads('self', teacherProfileForm.photoUrl);
    triggerToast('បានរក្សាទុកព័ត៌មានគណនីរបស់អ្នក!');
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(settingsForm);
    triggerToast('បានរក្សាទុកព័ត៌មានសាលារៀន!');
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KrouSmart_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = normalizeDatabase(JSON.parse(await file.text()));
      const looksSanitized =
        parsed.teachers.length > 0 &&
        parsed.teachers.every(
          (t) => !(t.photoUrl || '').trim() && !(t.homeroomClassId || '').trim()
        ) &&
        parsed.teachers.reduce((sum, t) => sum + (t.assignedClassIds?.length || 0), 0) <= 1;
      if (
        looksSanitized &&
        !window.confirm(
          'ឯកសារបម្រុងទុកនេះមានរូបភាព និងបន្ទុកថ្នាក់គ្រូទទេទាំងអស់ (អាចត្រូវបាន Export ពីគណនីកម្រិតមើល)។ តើបងពិតជាចង់ស្ដារទិន្នន័យនេះមែនទេ?'
        )
      ) {
        return;
      }
      onImportFullBackup(parsed);
      triggerToast('បានស្ដារទិន្នន័យបម្រុងទុកដោយជោគជ័យ!');
    } catch {
      alert('ឯកសារបម្រុងទុកមិនត្រឹមត្រូវទេ។');
    } finally {
      e.target.value = '';
    }
  };

  const canUnlinkTeacherClass = (currentTeacher?.assignedClassIds.length || 0) > 1;

  const renderClassStatsCount = (classId: string) =>
    db.students.filter((s) => s.classId === classId && s.status === 'កំពុងសិក្សា').length;

  const { duplicateGroupSummary, emptyDuplicateClasses } = useMemo(() => {
    const normalizeClassKey = (raw: string) =>
      raw
        .trim()
        .replace(/[\s\u200B-\u200D\uFEFF]+/g, '')
        .toUpperCase();
    const groups = new Map<string, Classroom[]>();
    db.classes.forEach((cls) => {
      const key = normalizeClassKey(cls.name) || cls.id;
      const arr = groups.get(key) || [];
      arr.push(cls);
      groups.set(key, arr);
    });

    const summary: Array<{ name: string; totalCount: number; emptyCount: number }> = [];
    const emptyDuplicates: Classroom[] = [];

    groups.forEach((list) => {
      if (list.length <= 1) return;
      const ranked = [...list].sort((a, b) => {
        const stuDiff =
          db.students.filter((s) => s.classId === b.id).length -
          db.students.filter((s) => s.classId === a.id).length;
        if (stuDiff !== 0) return stuDiff;
        const scoreDiff =
          db.scoreSheets.filter((s) => s.classId === b.id).length -
          db.scoreSheets.filter((s) => s.classId === a.id).length;
        return scoreDiff;
      });
      const primary = ranked[0];
      const emptyOnes = ranked.slice(1).filter(
        (c) =>
          c.id !== primary.id &&
          !db.students.some((s) => s.classId === c.id) &&
          !db.scoreSheets.some((s) => s.classId === c.id) &&
          !db.attendanceRecords.some((a) => a.classId === c.id) &&
          !db.teachingLogs.some((l) => l.classId === c.id) &&
          !db.accessAccounts.some((a) => a.classId === c.id)
      );
      summary.push({
        name: primary.name,
        totalCount: list.length,
        emptyCount: emptyOnes.length,
      });
      emptyDuplicates.push(...emptyOnes);
    });

    return { duplicateGroupSummary: summary, emptyDuplicateClasses: emptyDuplicates };
  }, [
    db.classes,
    db.students,
    db.scoreSheets,
    db.attendanceRecords,
    db.teachingLogs,
    db.accessAccounts,
  ]);

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="ks-toast flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl no-print">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span className="min-w-0 leading-snug">{toastMsg}</span>
        </div>
      )}

      {/* ==================== SETTING HERO HEADER ==================== */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-2xl shrink-0 shadow-xs ${
              isAdmin ? 'bg-purple-700 text-amber-200' : 'bg-indigo-600 text-white'
            }`}
          >
            <Settings className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="text-base font-extrabold text-slate-900">
                ការកំណត់ (Setting) • គណនី និងថ្នាក់រៀន
              </h1>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                  isAdmin ? 'bg-purple-100 text-purple-900' : 'bg-indigo-100 text-indigo-900'
                }`}
              >
                {isAdmin ? 'Admin សាលា' : 'គ្រូបង្រៀន'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {session.displayName}
              {currentTeacher
                ? ` • បន្ទុកថ្នាក់ ${teacherHomeroomClass ? teacherHomeroomClass.name : 'មិនទាន់មាន'} • បង្រៀន ${teacherTeachingClasses.length} ថ្នាក់`
                : ` • ${db.classes.length} ថ្នាក់រៀន (ទី ៧–១២)`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSupabaseConfigured && onOpenCloudModal && (
            <button
              type="button"
              onClick={onOpenCloudModal}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                cloudUserEmail
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-800'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>{cloudUserEmail ? 'Cloud ភ្ជាប់ហើយ' : 'ភ្ជាប់ Cloud'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenRoleModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-100"
          >
            <UserCog className="h-3.5 w-3.5 text-indigo-600" />
            ប្ដូរគណនី / តួនាទី
          </button>
        </div>
      </div>

      {/* ==================== SETTING SUB-TABS ==================== */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 max-w-full">
        {!isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setSubTab('my_classes')}
              className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                subTab === 'my_classes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              ថ្នាក់របស់ខ្ញុំ ({(currentTeacher?.assignedClassIds || []).length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('account')}
              className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                subTab === 'account'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              គណនី & PIN របស់ខ្ញុំ
            </button>
          </>
        )}

        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setSubTab('teachers')}
              className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                subTab === 'teachers'
                  ? 'bg-purple-700 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              <Crown className="h-4 w-4" />
              គ្រូបង្រៀនក្នុងសាលា ({db.teachers.length})
            </button>

            <button
              type="button"
              onClick={() => setSubTab('classes')}
              className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                subTab === 'classes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              <Users className="h-4 w-4" />
              ថ្នាក់ទី ៧–១២ ({db.classes.length})
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setSubTab('subjects')}
          className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
            subTab === 'subjects'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          អក្សរកាត់ & មុខវិជ្ជាបន្ថែម
        </button>

        <button
          type="button"
          onClick={() => setSubTab('fonts')}
          className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
            subTab === 'fonts'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          <Type className="h-4 w-4" />
          ពុម្ពអក្សរ & ទំហំ (PC/Mobile)
        </button>

        <button
          type="button"
          onClick={() => setSubTab('leaders')}
          className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
            subTab === 'leaders'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          <UserCheck className="h-4 w-4" />
          ប្រធាន/អនុ ({activeClass?.name || 'មិនទាន់មានថ្នាក់'})
        </button>

        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setSubTab('permissions')}
              className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                subTab === 'permissions'
                  ? 'bg-rose-700 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              <Lock className="h-4 w-4" />
              សិទ្ធិកែប្រែ
            </button>
            <button
              type="button"
              onClick={() => setSubTab('school')}
              className={`flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                subTab === 'school'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              <Building2 className="h-4 w-4" />
              សាលា & បម្រុងទុក
            </button>
          </>
        )}
      </div>

      {/* ==================== TEACHER TAB 1: MY HOMEROOM (1) + TEACHING CLASSES (3-4+) ==================== */}
      {subTab === 'my_classes' && !isAdmin && currentTeacher && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-blue-800 p-4 sm:p-5 text-white shadow-md space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm sm:text-base font-extrabold">
                  គ្រប់គ្រងថ្នាក់ទទួលបន្ទុក (១ ថ្នាក់) និងថ្នាក់បង្រៀនបន្ថែម ({teacherTeachingClasses.length} ថ្នាក់)
                </h2>
                <p className="text-xs text-indigo-100 leading-relaxed">
                  • <strong>⭐ ថ្នាក់ទទួលបន្ទុក</strong>៖ ប្រើសម្រាប់គ្រប់មុខងារ <strong>រួមទាំងចេញលិខិតរដ្ឋបាល និងឯកសារផ្លូវការ</strong> (សៀវភៅតាមដាន, សិក្ខាគារិក, របាយការណ៍ឆ្នាំ)។
                  <br />• <strong>📘 ថ្នាក់ដែលបង្រៀន</strong>៖ មានមុខងារប្រចាំថ្នាក់ដូចគ្នាទាំងអស់ (វត្តមាន, សិស្ស, មេរៀន, ពិន្ទុ, ប្រធាន/អនុ) លើកលែងលិខិតរដ្ឋបាលដែលផ្ដោតលើថ្នាក់ទទួលបន្ទុកប៉ុណ្ណោះ។
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => startCreateNewClass(teacherHomeroomClass ? 'teaching' : 'homeroom')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-indigo-950 shadow-sm hover:bg-amber-300"
                >
                  <FolderPlus className="h-4 w-4" /> បង្កើតថ្នាក់ថ្មី
                </button>
                <button
                  type="button"
                  onClick={() => setShowLinkExistingModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/25 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/25"
                >
                  <Link2 className="h-4 w-4" /> ភ្ជាប់ថ្នាក់ក្នុងសាលា
                </button>
              </div>
            </div>
          </div>

          {/* 1. Designated Homeroom Class */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
              <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
              ថ្នាក់ទទួលបន្ទុករបស់ខ្ញុំ (១ ថ្នាក់ — ចេញលិខិតរដ្ឋបាល)
            </h3>
            {teacherHomeroomClass ? (
              <div
                className={`rounded-2xl border-2 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  activeClass?.id === teacherHomeroomClass.id
                    ? 'border-amber-400 bg-amber-50/60'
                    : 'border-amber-200 bg-white'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                      ⭐ ថ្នាក់ទទួលបន្ទុក
                    </span>
                    <h4 className="text-base font-extrabold text-slate-900">
                      {teacherHomeroomClass.name}
                    </h4>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {teacherHomeroomClass.classCode}
                    </span>
                    {activeClass?.id === teacherHomeroomClass.id && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        កំពុងបើកមើល
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    {TRACK_LABEL_MAP[teacherHomeroomClass.track]} • សិស្ស{' '}
                    <strong>{renderClassStatsCount(teacherHomeroomClass.id)}</strong> នាក់
                    {teacherHomeroomClass.roomNumber ? ` • ${teacherHomeroomClass.roomNumber}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {activeClass?.id !== teacherHomeroomClass.id && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectActiveClass(teacherHomeroomClass.id);
                        triggerToast(`បានប្ដូរទៅ ${teacherHomeroomClass.name}`);
                      }}
                      className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white"
                    >
                      ចូលគ្រប់គ្រង
                    </button>
                  )}
                  {onOpenReports && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectActiveClass(teacherHomeroomClass.id);
                        onOpenReports();
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-white"
                    >
                      <FileText className="h-3.5 w-3.5" /> ចេញលិខិតរដ្ឋបាល →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setNewClassRoleForTeacher('homeroom');
                      setEditingClass({
                        ...teacherHomeroomClass,
                        subjects: teacherHomeroomClass.subjects.map((s) => ({ ...s })),
                      });
                    }}
                    className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600"
                    title="កែព័ត៌មានថ្នាក់"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  {canUnlinkTeacherClass && (
                    <button
                      type="button"
                      onClick={() =>
                        onSetTeacherClassRole(currentTeacher.id, teacherHomeroomClass.id, 'teaching')
                      }
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-600"
                      title="ប្ដូរទៅជាថ្នាក់បង្រៀនបន្ថែម"
                    >
                      ដាក់ជាថ្នាក់បង្រៀន
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-amber-950">
                  <p className="font-extrabold">មិនទាន់បានកំណត់ «ថ្នាក់ទទួលបន្ទុក» នៅឡើយទេ</p>
                  <p className="text-amber-800 mt-0.5">
                    សូមជ្រើសថ្នាក់ខាងក្រោមចុច «⭐ តាំងជាបន្ទុកថ្នាក់» ឬបង្កើតថ្នាក់ថ្មី ដើម្បីអាចចេញលិខិតរដ្ឋបាល និងឯកសារផ្លូវការ។
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startCreateNewClass('homeroom')}
                  className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-white shrink-0"
                >
                  + បង្កើតថ្នាក់ទទួលបន្ទុក
                </button>
              </div>
            )}
          </div>

          {/* 2. Additional Teaching Classes (3-4+ classes) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                <BookOpen className="h-4 w-4 text-indigo-600" />
                ថ្នាក់ដែលខ្ញុំបង្រៀនបន្ថែម ({teacherTeachingClasses.length} ថ្នាក់)
              </h3>
              <button
                type="button"
                onClick={() => setShowLinkExistingModal(true)}
                className="text-xs font-bold text-indigo-600 hover:underline"
              >
                + បន្ថែមថ្នាក់បង្រៀន
              </button>
            </div>

            {teacherTeachingClasses.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center space-y-2">
                <p className="text-xs text-slate-600">
                  មិនទាន់មានថ្នាក់បង្រៀនបន្ថែមនៅឡើយទេ។ អ្នកអាចភ្ជាប់ថ្នាក់ ៣–៤ ទៀតដែលអ្នកបង្រៀន (ឬបង្កើតថ្នាក់ថ្មី) ដើម្បីស្រង់វត្តមាន តាមដានសិស្ស និងកត់មេរៀន។
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowLinkExistingModal(true)}
                    className="rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-bold text-indigo-800"
                  >
                    + ជ្រើសពីថ្នាក់ក្នុងសាលា
                  </button>
                  <button
                    type="button"
                    onClick={() => startCreateNewClass('teaching')}
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    + បង្កើតថ្នាក់បង្រៀនថ្មី
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {teacherTeachingClasses.map((cls) => {
                  const isActive = cls.id === activeClass?.id;
                  const canDeleteClass = cls.createdByTeacherId === currentTeacher.id;
                  return (
                    <div
                      key={cls.id}
                      className={`rounded-2xl border p-4 shadow-xs space-y-3 ${
                        isActive ? 'border-indigo-400 bg-indigo-50/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-900">
                              📘 ថ្នាក់បង្រៀន
                            </span>
                            <h4 className="text-sm font-extrabold text-slate-900">{cls.name}</h4>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {cls.classCode}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            {TRACK_LABEL_MAP[cls.track]} • សិស្ស <strong>{renderClassStatsCount(cls.id)}</strong> នាក់
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            គ្រូបន្ទុកថ្នាក់៖ {cls.homeroomTeacher || '—'}
                          </p>
                        </div>

                        {isActive && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0">
                            កំពុងមើល
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectActiveClass(cls.id);
                              triggerToast(`បានប្ដូរទៅ ${cls.name}`);
                            }}
                            className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            ចូលគ្រប់គ្រង
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onSetTeacherClassRole(currentTeacher.id, cls.id, 'homeroom');
                            triggerToast(`បានតាំង ${cls.name} ជាថ្នាក់ទទួលបន្ទុក!`);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-900"
                        >
                          <Star className="h-3 w-3 text-amber-600" /> តាំងជាបន្ទុកថ្នាក់
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewClassRoleForTeacher('teaching');
                            setEditingClass({ ...cls, subjects: cls.subjects.map((s) => ({ ...s })) });
                          }}
                          className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600"
                          title="កែប្រែថ្នាក់"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {canUnlinkTeacherClass && (
                          <button
                            type="button"
                            onClick={() => {
                              onSetTeacherClassRole(currentTeacher.id, cls.id, 'none');
                              triggerToast(`បានដក ${cls.name} ចេញពីបញ្ជីបង្រៀន`);
                            }}
                            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600"
                          >
                            ដកចេញ
                          </button>
                        )}
                        {canDeleteClass && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`លុបថ្នាក់ "${cls.name}" ដែលអ្នកបានបង្កើតចេញពីប្រព័ន្ធមែនទេ?`)) {
                                onDeleteClassroom(cls.id);
                              }
                            }}
                            className="rounded-xl border border-rose-200 bg-rose-50 p-1.5 text-rose-600"
                            title="លុបថ្នាក់"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TEACHER TAB 2: MY ACCOUNT & PIN ==================== */}
      {subTab === 'account' && !isAdmin && teacherProfileForm && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form
            onSubmit={handleSaveTeacherProfile}
            onPaste={(e) => {
              const img = extractClipboardImageFile(e);
              if (img) {
                e.preventDefault();
                applyTeacherPhotoFile(
                  img,
                  (url) => {
                    const bucket = teacherSelfUploadsRef.current;
                    if (/^https?:\/\//i.test(url)) bucket.add(url);
                    setTeacherProfileForm((prev) => {
                      if (!prev) return prev;
                      const prevTemp = (prev.photoUrl || '').trim();
                      if (prevTemp && prevTemp !== url && bucket.has(prevTemp)) {
                        bucket.delete(prevTemp);
                        void deleteUploadedMediaUrls([prevTemp]);
                      }
                      return { ...prev, photoUrl: url };
                    });
                  },
                  teacherProfileForm.fullName || 'កាត់រូបភាពគ្រូបង្រៀន',
                  'self'
                );
              }
            }}
            className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-600" />
                <h2 className="text-sm font-extrabold text-slate-900">ព័ត៌មានគណនីគ្រូបង្រៀនរបស់ខ្ញុំ</h2>
              </div>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                សកម្ម
              </span>
            </div>

            {renderTeacherPhotoEditor(
              teacherProfileForm.photoUrl,
              teacherProfileForm.fullName,
              (url) => {
                const bucket = teacherSelfUploadsRef.current;
                if (/^https?:\/\//i.test(url)) bucket.add(url);
                setTeacherProfileForm((prev) => {
                  if (!prev) return prev;
                  const prevTemp = (prev.photoUrl || '').trim();
                  if (prevTemp && prevTemp !== url && bucket.has(prevTemp)) {
                    bucket.delete(prevTemp);
                    void deleteUploadedMediaUrls([prevTemp]);
                  }
                  return { ...prev, photoUrl: url };
                });
              },
              'teacher-self-photo-upload',
              'self'
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ឈ្មោះគ្រូបង្រៀន *</label>
                <input
                  type="text"
                  required
                  value={teacherProfileForm.fullName}
                  onChange={(e) =>
                    setTeacherProfileForm({ ...teacherProfileForm, fullName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">មុខវិជ្ជាបង្រៀន / ឯកទេស</label>
                <input
                  type="text"
                  value={teacherProfileForm.teachingSubjects || ''}
                  onChange={(e) =>
                    setTeacherProfileForm({
                      ...teacherProfileForm,
                      teachingSubjects: e.target.value,
                    })
                  }
                  placeholder="ឧ. គណិតវិទ្យា, រូបវិទ្យា"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">លេខទូរស័ព្ទ</label>
                <input
                  type="tel"
                  value={teacherProfileForm.phone}
                  onChange={(e) =>
                    setTeacherProfileForm({ ...teacherProfileForm, phone: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">អ៊ីមែល (បើមាន)</label>
                <input
                  type="email"
                  value={teacherProfileForm.email || ''}
                  onChange={(e) =>
                    setTeacherProfileForm({ ...teacherProfileForm, email: e.target.value })
                  }
                  placeholder="teacher@school.edu.kh"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ឈ្មោះអ្នកប្រើ / កូដ (User Name / Code)
                </label>
                <input
                  type="text"
                  value={teacherProfileForm.accessCode}
                  onChange={(e) =>
                    setTeacherProfileForm({
                      ...teacherProfileForm,
                      accessCode: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ពាក្យសម្ងាត់ / PIN (Password / PIN)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type={showProfilePin ? 'text' : 'password'}
                    maxLength={32}
                    value={teacherProfileForm.pin}
                    onChange={(e) =>
                      setTeacherProfileForm({ ...teacherProfileForm, pin: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold tracking-wider"
                  />
                  <button
                    type="button"
                    onClick={() => setShowProfilePin((v) => !v)}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 shrink-0"
                    title="មើល/លាក់ PIN"
                  >
                    {showProfilePin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTeacherProfileForm({
                        ...teacherProfileForm,
                        pin: generateSixDigitPin(),
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 shrink-0"
                    title="បង្កើត PIN ថ្មី"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => copyTeacherInvite(teacherProfileForm)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-bold text-sky-800"
              >
                <Copy className="h-4 w-4" />
                {copiedId === teacherProfileForm.id ? 'បានចម្លង!' : 'ចម្លងព័ត៌មាន Login'}
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm"
              >
                <Save className="h-4 w-4" /> រក្សាទុកព័ត៌មានគណនី
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">សង្ខេបតួនាទី & សិទ្ធិ</h3>
            <div className="rounded-xl bg-amber-50 border border-amber-100 p-3 text-xs space-y-1">
              <p className="font-extrabold text-amber-950">⭐ ថ្នាក់ទទួលបន្ទុក</p>
              <p className="text-amber-900 font-bold">
                {teacherHomeroomClass ? teacherHomeroomClass.name : 'មិនទាន់កំណត់'}
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-xs space-y-1">
              <p className="font-extrabold text-indigo-950">
                📘 ថ្នាក់បង្រៀន ({teacherTeachingClasses.length} ថ្នាក់)
              </p>
              <p className="text-indigo-900">
                {teacherTeachingClasses.length > 0
                  ? teacherTeachingClasses.map((c) => c.name).join(', ')
                  : 'មិនទាន់មាន'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenRoleModal}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-extrabold text-slate-800"
            >
              <UserCog className="h-4 w-4" /> ប្ដូរគណនី / ចាកចេញ
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB: APPOINT 3 CLASS LEADERS (Teacher & Admin) ==================== */}
      {subTab === 'leaders' && !activeClass && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
          <Users className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-sm font-bold text-slate-700">
            មិនទាន់មានថ្នាក់រៀនសម្រាប់ចាត់តាំងប្រធាន / អនុប្រធានថ្នាក់ទេ
          </p>
          <p className="text-xs text-slate-500">
            សូមបង្កើតថ្នាក់រៀន និងបញ្ចូលបញ្ជីសិស្សជាមុនសិន។
          </p>
          <button
            type="button"
            onClick={() => startCreateNewClass(isAdmin ? 'homeroom' : 'teaching')}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm"
          >
            <FolderPlus className="h-4 w-4" /> បង្កើតថ្នាក់រៀនថ្មី
          </button>
        </div>
      )}

      {subTab === 'leaders' && activeClass && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 p-4 text-white shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold">
                ចាត់តាំងប្រធាន និងអនុប្រធានថ្នាក់ — {activeClass.name} (ចំនួន ៣ នាក់)
              </h2>
              <p className="text-xs text-amber-100 mt-0.5 leading-relaxed">
                គ្រូបង្រៀនអាចជ្រើសសិស្ស ៣ នាក់ ដើម្បីទទួលគណនីចុះវត្តមាន និងកត់មេរៀនប្រចាំថ្ងៃ។ កូដថ្នាក់៖{' '}
                <strong className="text-white underline">{activeClass.classCode}</strong>
              </p>
            </div>
            {db.classes.length > 1 && (
              <div className="w-full sm:w-52 shrink-0">
                <AppSelect
                  value={activeClass.id}
                  onChange={onSelectActiveClass}
                  title="ជ្រើសថ្នាក់រៀន"
                  options={(isAdmin
                    ? db.classes
                    : db.classes.filter((c) => (currentTeacher?.assignedClassIds || []).includes(c.id))
                  ).map((c) => ({
                    value: c.id,
                    label: c.name,
                    subLabel: c.classCode,
                  }))}
                  className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-900"
                />
              </div>
            )}
          </div>

          {/* Per-class Leader Edit Lock Toggle (Admin or Homeroom Teacher when teachers are unlocked) */}
          {(() => {
            const isClassLocked = Boolean(editLocks?.classLeadersLockedByClass?.[activeClass.id]);
            const canTeacherToggle =
              !isAdmin &&
              !isTeacherEditLocked &&
              !isYearLocked &&
              currentTeacher?.homeroomClassId === activeClass.id;
            const canToggle = Boolean(onToggleClassLeaderEditLock && (isAdmin || canTeacherToggle));
            return (
              <div
                className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  isClassLocked
                    ? 'border-rose-200 bg-rose-50/80'
                    : 'border-emerald-200 bg-emerald-50/60'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`mt-0.5 rounded-xl p-2 shrink-0 ${
                      isClassLocked ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {isClassLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                      សិទ្ធិកែប្រែរបស់ប្រធាន/អនុប្រធានថ្នាក់ ({activeClass.name})
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      {isClassLocked
                        ? 'បានបិទការកែផ្សេងៗ — ប្រធានថ្នាក់នៅតែអាចកត់វត្តមានថ្ងៃនេះ និងមើលបាន ប៉ុន្តែមិនអាចកែប្លង់តុ កាលវិភាគ ឬកំណត់ហេតុបានទេ។'
                        : 'កំពុងបើក — ប្រធាន/អនុប្រធានថ្នាក់អាចកត់វត្តមាន កត់ត្រាប្រចាំថ្ងៃ និងកែប្លង់តុ/កាលវិភាគបាន។'}
                      {!isAdmin && isTeacherEditLocked && (
                        <span className="block font-bold text-rose-700 mt-0.5">
                          (Admin បានបិទការកែប្រែរបស់គ្រូបង្រៀន — មិនអាចប្ដូរកុងតាក់នេះបានទេ)
                        </span>
                      )}
                      {!isAdmin && !isTeacherEditLocked && currentTeacher?.homeroomClassId !== activeClass.id && (
                        <span className="block font-semibold text-amber-800 mt-0.5">
                          (មានតែគ្រូបន្ទុកថ្នាក់ {activeClass.name} ឬ Admin ប៉ុណ្ណោះដែលអាចបិទ/បើកបាន)
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canToggle}
                  onClick={() => {
                    if (!canToggle || !onToggleClassLeaderEditLock) return;
                    void onToggleClassLeaderEditLock(activeClass.id, !isClassLocked);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold whitespace-nowrap transition shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                    isClassLocked
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                      : 'bg-rose-600 text-white hover:bg-rose-700 shadow-xs'
                  }`}
                >
                  {isClassLocked ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" /> បើកការកែប្រែ
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" /> បិទការកែប្រែ
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {LEADER_POSITIONS.map((pos, idx) => {
              const currentAcc = getLeaderForPosition(pos);
              return (
                <div
                  key={pos}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-950">
                        ទី {idx + 1} • {pos}
                      </span>
                      {currentAcc && (
                        <button
                          type="button"
                          onClick={() =>
                            onSaveAccessAccount({ ...currentAcc, active: !currentAcc.active })
                          }
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            currentAcc.active
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {currentAcc.active ? 'សកម្ម' : 'បានផ្អាក'}
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        ជ្រើសរើសសិស្សក្នុងថ្នាក់ ({classStudents.length} នាក់)
                      </label>
                      <AppSelect
                        value={currentAcc?.studentId || ''}
                        onChange={(val) => {
                          const stu = classStudents.find((s) => s.id === val) || null;
                          onAppointClassLeader(activeClass.id, pos, stu);
                        }}
                        title={`ចាត់តាំង ${pos}`}
                        placeholder="— មិនទាន់ចាត់តាំង —"
                        searchable
                        allowClear
                        options={[
                          { value: '', label: '— មិនទាន់ចាត់តាំង —' },
                          ...classStudents.map((s) => ({
                            value: s.id,
                            label: `${s.studentCode} • ${s.fullNameKh}`,
                          })),
                        ]}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                      />
                    </div>

                    {currentAcc && (
                      <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3 text-xs space-y-1">
                        <p className="font-extrabold text-indigo-950">{currentAcc.displayName}</p>
                        <p className="text-slate-600">
                          កូដថ្នាក់៖ <strong className="font-mono text-indigo-800">{currentAcc.accessCode}</strong>
                        </p>
                        <p className="text-slate-600">
                          PIN ៦ ខ្ទង់៖{' '}
                          <strong className="font-mono text-slate-900 tracking-widest">
                            {currentAcc.pin}
                          </strong>
                        </p>
                      </div>
                    )}
                  </div>

                  {currentAcc && (
                    <div className="space-y-1.5 pt-1">
                      {onActAsClassLeader && (
                        <button
                          type="button"
                          onClick={() => onActAsClassLeader(currentAcc)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-amber-600 active:scale-[0.98] transition"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          ដើរតួជា {pos} →
                        </button>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyLeaderInvite(currentAcc)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs font-bold text-sky-800"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copiedId === currentAcc.id ? 'បានចម្លង!' : 'ផ្ញើ Telegram'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveAccessAccount({ ...currentAcc, pin: generateSixDigitPin() })
                          }
                          className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600"
                          title="ប្ដូរ PIN ថ្មី"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAppointClassLeader(activeClass.id, pos, null)}
                          className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-600"
                          title="ដកតួនាទី"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== ADMIN TAB: SCHOOL TEACHERS DIRECTORY + OPTIONAL APP ACCOUNTS ==================== */}
      {subTab === 'teachers' && isAdmin && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gradient-to-br from-purple-900 to-indigo-900 p-4 text-white shadow-md">
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold">
                បញ្ជីគ្រូបង្រៀនក្នុងសាលា ({db.teachers.length} រូប) • បន្ទុកថ្នាក់ & កាលវិភាគ
              </h2>
              <p className="text-xs text-purple-100 mt-0.5">
                រក្សាទុកព័ត៌មានគ្រូទទួលបន្ទុកថ្នាក់ និងម៉ោងបង្រៀនជាព័ត៌មានសាលា (មិនចាំបាច់មានគណនីចូល App ក៏បាន ឬបើកកូដ/PIN តាមតម្រូវការ)
              </p>
            </div>
            <button
              type="button"
              onClick={openNewTeacher}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-indigo-950 shrink-0"
            >
              <Plus className="h-4 w-4" /> បន្ថែមគ្រូបង្រៀន
            </button>
          </div>

          {db.teachers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
              <Users className="h-8 w-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                មិនទាន់មានបញ្ជីគ្រូបង្រៀននៅឡើយទេ
              </p>
              <p className="text-xs text-slate-500">
                ចុច «បន្ថែមគ្រូបង្រៀន» ដើម្បីបញ្ចូលឈ្មោះគ្រូ ថ្នាក់ទទួលបន្ទុក មុខវិជ្ជា និងម៉ោងកាលវិភាគ (ដោយមិនចាំបាច់បង្កើតគណនី App ក៏បាន)។
              </p>
              <button
                type="button"
                onClick={openNewTeacher}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2 text-xs font-extrabold text-white"
              >
                <Plus className="h-4 w-4" /> បន្ថែមគ្រូបង្រៀនដំបូង
              </button>
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {db.teachers.map((tch) => {
              const hrCls =
                db.classes.find((c) => c.id === tch.homeroomClassId) ||
                db.classes.find((c) => c.homeroomTeacherId === tch.id);
              const teachList = db.classes.filter(
                (c) => (tch.teachingClassIds || []).includes(c.id) && c.id !== hrCls?.id
              );
              const hasAccount =
                tch.hasAppAccount !== false && Boolean(tch.accessCode.trim() && tch.pin.trim());
              const scheduledHoursCount = db.classes.reduce((sum, cls) => {
                const count = (cls.timetable || []).filter(
                  (slot) =>
                    slot.teacherId === tch.id ||
                    (tch.fullName && slot.teacherName?.trim() === tch.fullName.trim())
                ).length;
                return sum + count;
              }, 0);
              return (
                <div
                  key={tch.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {tch.photoUrl ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPhotoViewer({
                              src: tch.photoUrl!,
                              title: tch.fullName,
                              subtitle: tch.teachingSubjects || 'គ្រូបង្រៀន',
                            });
                          }}
                          title="ចុចដើម្បីមើលរូបភាពធំ"
                          className="h-11 w-11 rounded-2xl overflow-hidden border border-slate-200 shrink-0 hover:ring-2 hover:ring-indigo-400 transition cursor-zoom-in"
                        >
                          <img
                            src={tch.photoUrl}
                            alt={tch.fullName}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="h-11 w-11 rounded-2xl bg-indigo-100 text-indigo-800 flex items-center justify-center text-sm font-extrabold shrink-0">
                          {(tch.fullName || 'គ').trim().charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ShieldCheck
                            className={`h-4 w-4 shrink-0 ${
                              hasAccount ? 'text-indigo-600' : 'text-slate-400'
                            }`}
                          />
                          <h3 className="text-sm font-extrabold text-slate-900 truncate">{tch.fullName}</h3>
                          {tch.scheduleCode && (
                            <span className="rounded-md bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-700">
                              {tch.scheduleCode}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 break-words">
                          {tch.teachingSubjects ? `${tch.teachingSubjects} • ` : ''}
                          ទូរស័ព្ទ៖ {tch.phone || '—'}
                          {hasAccount ? (
                            <>
                              {' '}
                              • កូដ <strong className="font-mono">{tch.accessCode}</strong> • PIN{' '}
                              <strong className="font-mono">{tch.pin}</strong>
                            </>
                          ) : null}
                        </p>
                        {(scheduledHoursCount > 0 || (tch.extraHours || 0) > 0) && (
                          <p className="text-[11px] font-bold text-indigo-700 mt-0.5">
                            ម៉ោងបង្រៀន {scheduledHoursCount} • ម៉ោងថែម {tch.extraHours || 0}
                          </p>
                        )}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                        hasAccount
                          ? tch.active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                          : 'bg-sky-50 text-sky-700 border border-sky-200'
                      }`}
                    >
                      {hasAccount ? (tch.active ? 'មានគណនី App' : 'ផ្អាក') : 'ព័ត៌មានគ្រូ'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {hrCls && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 border border-amber-200 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-950">
                        ⭐ បន្ទុកថ្នាក់៖ {hrCls.name}
                      </span>
                    )}
                    {teachList.map((c) => (
                      <span
                        key={c.id}
                        className="rounded-lg bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-900"
                      >
                        📘 {c.name}
                      </span>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {onOpenTimetable && (
                      <button
                        type="button"
                        onClick={() => onOpenTimetable(hrCls?.id, tch.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100"
                      >
                        <CalendarDays className="h-3.5 w-3.5" /> កាលវិភាគ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onActAsTeacher(tch)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-700 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-purple-800"
                    >
                      <Crown className="h-3.5 w-3.5" /> ចូលជាគ្រូនេះ (មិនបាច់កូដ)
                    </button>
                    {hasAccount && (
                      <button
                        type="button"
                        onClick={() => copyTeacherInvite(tch)}
                        className="rounded-xl bg-sky-50 border border-sky-200 p-2 text-sky-800"
                        title="ចម្លងផ្ញើ Telegram"
                      >
                        {copiedId === tch.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTeacher({
                          ...tch,
                          hasAppAccount:
                            tch.hasAppAccount ?? Boolean(tch.accessCode?.trim() && tch.pin?.trim()),
                        })
                      }
                      className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600"
                      title="កែប្រែ"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`លុបព័ត៌មានគ្រូ "${tch.fullName}" មែនទេ?`)) {
                          onDeleteTeacherAccount(tch.id);
                        }
                      }}
                      className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-600"
                      title="លុប"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* ==================== ADMIN TAB: CLASSROOMS (GRADES 7-12) ==================== */}
      {subTab === 'classes' && isAdmin && (
        <div className="space-y-4">
          <input
            ref={bulkStudentImportRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleSchoolBulkStudentImport}
            className="hidden"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              បញ្ជីថ្នាក់រៀន {db.settings.schoolName ? `${db.settings.schoolName} ` : ''}(ថ្នាក់ទី ៧–១២)
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => downloadStudentExcelTemplate('សាលា')}
                className="inline-flex items-center gap-1 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> គំរូសិស្ស 28
              </button>
              <button
                type="button"
                onClick={() => bulkStudentImportRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-800"
              >
                <Upload className="h-3.5 w-3.5" /> បន្ថែមសិស្សសរុប (បែងថ្នាក់ស្វ័យប្រវត្តិ)
              </button>
              <button
                type="button"
                onClick={() => startCreateNewClass('homeroom')}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm"
              >
                <FolderPlus className="h-4 w-4" /> បង្កើតថ្នាក់ថ្មី
              </button>
            </div>
          </div>

          {duplicateGroupSummary.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0 text-xs text-amber-950 space-y-0.5">
                <p className="font-extrabold">
                  ⚠️ រកឃើញថ្នាក់រៀនមានឈ្មោះស្ទួនក្នុងប្រព័ន្ធ (មូលហេតុដែលឃើញសិស្ស 0 នាក់ពេលខ្លះ)៖{' '}
                  {duplicateGroupSummary
                    .map((g) => `${g.name} (${g.totalCount} ថ្នាក់${g.emptyCount > 0 ? ` • ទទេ ${g.emptyCount}` : ''})`)
                    .join(', ')}
                </p>
                <p className="text-[11px] text-amber-800">
                  ថ្នាក់ដែលមានសិស្ស 0 នាក់កើតឡើងពីការបង្កើតថ្នាក់ដដែលម្ដងទៀត — អ្នកអាចលុបថ្នាក់ទទេដែលស្ទួនចេញដោយសុវត្ថិភាព (រក្សាទុកថ្នាក់ដែលមានសិស្ស)។
                </p>
              </div>
              {emptyDuplicateClasses.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        `លុបថ្នាក់ទទេដែលស្ទួនចំនួន ${emptyDuplicateClasses.length} ថ្នាក់ (${emptyDuplicateClasses
                          .map((c) => `${c.name} [${c.classCode}]`)
                          .join(', ')}) ចេញមែនទេ? ថ្នាក់ដែលមានសិស្សនឹងត្រូវរក្សាទុកទាំងស្រុង។`
                      )
                    ) {
                      emptyDuplicateClasses.forEach((c) => onDeleteClassroom(c.id));
                      triggerToast(`បានសម្អាតថ្នាក់ទទេស្ទួន ${emptyDuplicateClasses.length} ថ្នាក់រួចរាល់!`);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-amber-700 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  សម្អាតថ្នាក់ទទេស្ទួន ({emptyDuplicateClasses.length})
                </button>
              )}
            </div>
          )}

          {db.classes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
              <FolderPlus className="h-8 w-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                មិនទាន់មានថ្នាក់រៀននៅឡើយទេ
              </p>
              <p className="text-xs text-slate-500">
                បង្កើតថ្នាក់រៀនពិតប្រាកដដំបូងរបស់អ្នក (ថ្នាក់ទី ៧–១២) ឬបញ្ចូលបញ្ជីសិស្សសរុប Excel ដើម្បីបែង និងបង្កើតថ្នាក់ដោយស្វ័យប្រវត្តិ។
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => startCreateNewClass('homeroom')}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm"
                >
                  <FolderPlus className="h-4 w-4" /> បង្កើតថ្នាក់ដំបូង
                </button>
                <button
                  type="button"
                  onClick={() => bulkStudentImportRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-extrabold text-emerald-800 shadow-xs"
                >
                  <Upload className="h-4 w-4" /> បន្ថែមសិស្សសរុប Excel (បង្កើតថ្នាក់ស្វ័យប្រវត្តិ)
                </button>
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {db.classes.map((cls) => {
              const isActive = cls.id === db.activeClassId;
              const stuCount = renderClassStatsCount(cls.id);
              const ldrCount = db.accessAccounts.filter((a) => a.classId === cls.id && a.active).length;
              const teachingTeachers = db.teachers.filter((t) =>
                (t.teachingClassIds || []).includes(cls.id)
              );
              return (
                <div
                  key={cls.id}
                  className={`rounded-2xl border p-4 shadow-xs ${
                    isActive ? 'border-indigo-400 bg-indigo-50/40' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-base font-extrabold text-slate-900">{cls.name}</h3>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          {cls.classCode}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {cls.gradeLevel} • {TRACK_LABEL_MAP[cls.track]} • សិស្ស <strong>{stuCount}</strong> នាក់ • ប្រធាន/អនុ {ldrCount}/៣
                      </p>
                      <p className="text-[11px] text-indigo-700 font-semibold mt-0.5 truncate">
                        គ្រូបន្ទុក៖ {cls.homeroomTeacher || 'មិនទាន់កំណត់'}
                        {teachingTeachers.length > 0 ? ` • គ្រូបង្រៀនបន្ថែម ${teachingTeachers.length} រូប` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSelectActiveClass(cls.id)}
                          className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          ជ្រើស
                        </button>
                      )}
                      {onOpenTimetable && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectActiveClass(cls.id);
                            onOpenTimetable(cls.id);
                          }}
                          className="rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-extrabold text-indigo-800"
                          title="កាលវិភាគថ្នាក់រៀន"
                        >
                          កាលវិភាគ
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEditingClass({ ...cls, subjects: cls.subjects.map((s) => ({ ...s })) })
                        }
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`លុប "${cls.name}" មែនទេ?`)) {
                              onDeleteClassroom(cls.id);
                            }
                          }}
                          className="rounded-xl border border-rose-200 bg-white p-2 text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* ==================== TAB: SUBJECT ABBREVIATIONS FOR PRINT HEADERS & NON-EXAM SCHEDULE SUBJECTS ==================== */}
      {subTab === 'subjects' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl bg-gradient-to-br from-emerald-800 to-teal-800 p-4 text-white shadow-md">
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold">
                កំណត់អក្សរកាត់ (Header Col តារាងព្រីន) & មុខវិជ្ជាបន្ថែមមិនប្រឡង
              </h2>
              <p className="text-xs text-emerald-100 mt-0.5">
                អក្សរកាត់ត្រូវបានដាក់នៅលើក្បាលជួរឈរ (Header Column) នៃតារាងពិន្ទុព្រីន, របាយការណ៍ និងកាលវិភាគសិស្ស។ Admin ក៏អាចបង្កើតមុខវិជ្ជាមិនប្រឡង (កីឡា, បណ្ណាល័យ...) សម្រាប់ដាក់ក្នុងកាលវិភាគសិស្សផងដែរ។
              </p>
            </div>
            {db.classes.length > 0 && abbrTargetClass && (
              <div className="w-full sm:w-56 min-w-0 shrink-0">
                <AppSelect
                  value={abbrTargetClass.id}
                  onChange={(val) => setAbbrClassId(val)}
                  title="ជ្រើសថ្នាក់រៀន"
                  options={db.classes.map((c) => ({
                    value: c.id,
                    label: c.name,
                    subLabel: `${c.gradeLevel} • ${TRACK_LABEL_MAP[c.track]}`,
                  }))}
                  className="w-full rounded-xl border border-emerald-400/50 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                />
              </div>
            )}
          </div>

          {!abbrTargetClass ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
              <BookOpen className="h-8 w-8 mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">មិនទាន់មានថ្នាក់រៀននៅឡើយទេ</p>
              <p className="text-xs text-slate-500">
                សូមបង្កើតថ្នាក់រៀនជាមុនសិន ដើម្បីកំណត់អក្សរកាត់ និងមុខវិជ្ជាបន្ថែម។
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {isAdmin && (
                <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/70 via-white to-emerald-50/50 p-4 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs sm:text-sm font-extrabold text-teal-950 flex items-center gap-1.5">
                        <Plus className="h-4 w-4 text-teal-600 shrink-0" />
                        បង្កើតមុខវិជ្ជាបន្ថែម (មិនប្រឡង — សម្រាប់កាលវិភាគសិស្ស)
                      </h3>
                      <p className="text-[11px] text-teal-800 mt-0.5">
                        មុខវិជ្ជាប្រភេទនេះប្រើសម្រាប់បញ្ចូលក្នុងកាលវិភាគសិស្ស និងស្រង់វត្តមានប៉ុណ្ណោះ (ពិន្ទុ ០ — មិនគិតក្នុងមេគុណ ឬតារាងពិន្ទុប្រឡងទេ)។
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500 mr-1">បន្ថែមរហ័ស៖</span>
                    {NON_EXAM_SUBJECT_PRESETS.map((preset) => {
                      const alreadyInClass = abbrTargetClass.subjects.some(
                        (s) => s.name.trim().toLowerCase() === preset.name.toLowerCase()
                      );
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() =>
                            handleAddNonExamSubject(preset.name, preset.shortName, false)
                          }
                          disabled={alreadyInClass}
                          className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                            alreadyInClass
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 opacity-75 cursor-default'
                              : 'border-teal-200 bg-white text-teal-900 hover:bg-teal-100/70'
                          }`}
                        >
                          {alreadyInClass ? `✓ ${preset.shortName}` : `+ ${preset.name}`}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end pt-1">
                    <div className="sm:col-span-5 min-w-0">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        ឈ្មោះមុខវិជ្ជា / សកម្មភាពមិនប្រឡង *
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={nonExamName}
                        onChange={(e) => setNonExamName(e.target.value)}
                        placeholder="ឧ. កីឡា, បណ្ណាល័យ, អប់រំកាយ..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3 min-w-0">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        អក្សរកាត់ (កាលវិភាគ)
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={nonExamShort}
                        onChange={(e) => setNonExamShort(e.target.value)}
                        placeholder="ឧ. កីឡា / បណ្ណា"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-teal-900 focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-4 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!nonExamName.trim()}
                        onClick={() => handleAddNonExamSubject(nonExamName, nonExamShort, false)}
                        className="flex-1 rounded-xl bg-teal-600 px-3 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-teal-700 disabled:opacity-45"
                      >
                        + ថ្នាក់ {abbrTargetClass.name}
                      </button>
                      {db.classes.length > 1 && (
                        <button
                          type="button"
                          disabled={!nonExamName.trim()}
                          onClick={() => handleAddNonExamSubject(nonExamName, nonExamShort, true)}
                          className="rounded-xl border border-teal-300 bg-teal-50 px-3 py-2 text-xs font-extrabold text-teal-900 hover:bg-teal-100 disabled:opacity-45"
                        >
                          + គ្រប់ថ្នាក់
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                <div className="grid grid-cols-12 gap-2 border-b border-slate-100 pb-2 text-[11px] font-extrabold text-slate-500">
                  <div className="col-span-6 sm:col-span-6">ឈ្មោះមុខវិជ្ជាពេញ</div>
                  <div className="col-span-4 sm:col-span-4">អក្សរកាត់ (Header Col / កាលវិភាគ)</div>
                  <div className="col-span-2 sm:col-span-2 text-center">ពិន្ទុ / ប្រភេទ</div>
                </div>

                <div className="space-y-2">
                  {abbrTargetClass.subjects.map((sub, idx) => {
                    const isNonExam = Boolean(sub.isScheduleOnly || sub.maxScore <= 0);
                    return (
                      <div
                        key={sub.id}
                        className={`grid grid-cols-12 gap-2 items-center rounded-xl border px-2.5 py-2 ${
                          isNonExam
                            ? 'border-teal-200 bg-teal-50/50'
                            : 'border-slate-100 bg-slate-50/70'
                        }`}
                      >
                        <div className="col-span-6 sm:col-span-6 min-w-0 flex items-center gap-1.5">
                          <p className="text-xs font-bold text-slate-800 truncate">
                            {idx + 1}. {sub.name}
                          </p>
                          {sub.isScheduleOnly && (
                            <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[9.5px] font-extrabold text-teal-800 shrink-0">
                              មិនប្រឡង
                            </span>
                          )}
                        </div>
                        <div className="col-span-4 sm:col-span-4 min-w-0">
                          <input
                            type="text"
                            maxLength={24}
                            value={abbrDrafts[sub.id] ?? sub.shortName}
                            onChange={(e) =>
                              setAbbrDrafts((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            placeholder="ឧ. KH / ខ្មែរ"
                            className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-emerald-950 focus:border-emerald-500 focus:outline-none"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-2 flex items-center justify-center gap-1">
                          <span className="inline-block rounded-md bg-white border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-600">
                            {sub.isScheduleOnly ? 'កាលវិភាគ' : sub.maxScore}
                          </span>
                          {isAdmin && sub.isScheduleOnly && (
                            <button
                              type="button"
                              onClick={() => handleDeleteNonExamSubject(sub)}
                              className="rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                              title="លុបមុខវិជ្ជាមិនប្រឡង"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleSaveSubjectAbbreviations(false)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
                  >
                    <Save className="h-4 w-4" /> រក្សាទុកអក្សរកាត់ (ថ្នាក់ {abbrTargetClass.name})
                  </button>
                  {db.classes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleSaveSubjectAbbreviations(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-4 w-4" /> អនុវត្តទៅគ្រប់ថ្នាក់ ({db.classes.length})
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB: KHMER GOOGLE FONTS & SIZES (PC & MOBILE SEPARATELY) ==================== */}
      {subTab === 'fonts' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl bg-gradient-to-br from-sky-900 via-indigo-900 to-slate-900 p-4 sm:p-5 text-white shadow-md">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <Type className="h-5 w-5 text-amber-300 shrink-0" />
                កំណត់ពុម្ពអក្សរ និងទំហំ (PC និង Mobile ដាច់ដោយឡែក)
              </h2>
              <p className="text-xs text-sky-100 mt-0.5">
                ជ្រើសពុម្ពអក្សរខ្មែរទាំង ២៧ ពី Google Fonts និងទំហំ (px) ដាច់ដោយឡែកសម្រាប់ H1, H2 និង Normal ទាំងលើកុំព្យូទ័រ (PC) និងទូរស័ព្ទ (Mobile)។
              </p>
            </div>
            <button
              type="button"
              onClick={resetTypographyDefaults}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/15 border border-white/25 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-white/25 shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" /> ស្ដារលំនាំដើម
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {(
              [
                {
                  device: 'pc' as const,
                  title: 'កំណត់សម្រាប់ PC / កុំព្យូទ័រ (>= 1024px)',
                  badgeCls: 'bg-indigo-100 text-indigo-800 border-indigo-200',
                  icon: <Monitor className="h-4 w-4 text-indigo-600" />,
                },
                {
                  device: 'mobile' as const,
                  title: 'កំណត់សម្រាប់ Mobile / ទូរស័ព្ទ (< 1024px)',
                  badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                  icon: <Smartphone className="h-4 w-4 text-emerald-600" />,
                },
              ] as const
            ).map(({ device, title, badgeCls, icon }) => {
              const cfg = currentTypography[device];
              const roles: Array<{
                role: FontTargetRole;
                label: string;
                minPx: number;
                maxPx: number;
              }> = [
                { role: 'h1', label: 'H1 — ក្បាលទំព័រធំ (Heading 1)', minPx: 14, maxPx: 38 },
                { role: 'h2', label: 'H2 — ក្បាលផ្នែករង (Heading 2)', minPx: 11, maxPx: 28 },
                { role: 'normal', label: 'Normal — អក្សរធម្មតា (Body / តារាង)', minPx: 10, maxPx: 20 },
              ];
              return (
                <div
                  key={device}
                  className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      {icon}
                      <h3 className="text-sm font-extrabold text-slate-900 truncate">{title}</h3>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold shrink-0 ${badgeCls}`}>
                      {device === 'pc' ? 'Desktop' : 'Mobile'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {roles.map(({ role, label, minPx, maxPx }) => {
                      const val = cfg[role];
                      return (
                        <div
                          key={role}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-slate-800">{label}</span>
                            <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono font-extrabold text-indigo-700">
                              {val.fontSizePx}px
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                            <div className="sm:col-span-7 min-w-0">
                              <AppSelect
                                value={val.fontFamily}
                                onChange={(fam) => {
                                  updateTypographyField(device, role, { fontFamily: fam });
                                  triggerToast(`បានប្ដូរ ${device.toUpperCase()} ${role.toUpperCase()} → ${fam}`);
                                }}
                                title={`${title} — ${label}`}
                                searchable
                                options={KHMER_GOOGLE_FONTS.map((f) => ({
                                  value: f.family,
                                  label: f.family,
                                  subLabel: f.labelKm,
                                  group: f.category,
                                }))}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                              />
                            </div>
                            <div className="sm:col-span-5 flex items-center gap-2 min-w-0">
                              <input
                                type="range"
                                min={minPx}
                                max={maxPx}
                                value={val.fontSizePx}
                                onChange={(e) =>
                                  updateTypographyField(device, role, {
                                    fontSizePx: Number(e.target.value),
                                  })
                                }
                                className="flex-1 accent-indigo-600"
                              />
                              <input
                                type="number"
                                min={minPx}
                                max={maxPx}
                                value={val.fontSizePx}
                                onChange={(e) =>
                                  updateTypographyField(device, role, {
                                    fontSizePx: Number(e.target.value) || minPx,
                                  })
                                }
                                className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-xs font-bold"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Preview Card */}
                  <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 to-white p-3.5 space-y-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                      មើលគំរូផ្ទាល់ ({device === 'pc' ? 'PC' : 'Mobile'})
                    </p>
                    <h1
                      data-typo-preview="true"
                      style={{
                        fontFamily: `"${cfg.h1.fontFamily}", serif`,
                        fontSize: `${cfg.h1.fontSizePx}px`,
                        lineHeight: 1.75,
                      }}
                      className="text-slate-900"
                    >
                      សាលាវិទ្យាល័យ ហ៊ុនសែន សំពៅពូន (H1)
                    </h1>
                    <h2
                      data-typo-preview="true"
                      style={{
                        fontFamily: `"${cfg.h2.fontFamily}", sans-serif`,
                        fontSize: `${cfg.h2.fontSizePx}px`,
                        fontWeight: 700,
                        lineHeight: 1.6,
                      }}
                      className="text-indigo-900"
                    >
                      បញ្ជីឈ្មោះសិស្ស និងកាលវិភាគបង្រៀនប្រចាំសប្ដាហ៍ (H2)
                    </h2>
                    <p
                      data-typo-preview="true"
                      style={{
                        fontFamily: `"${cfg.normal.fontFamily}", sans-serif`,
                        fontSize: `${cfg.normal.fontSizePx}px`,
                        lineHeight: 1.65,
                      }}
                      className="text-slate-700"
                    >
                      អក្សរធម្មតា (Normal)៖ ក ខ គ ឃ ង ០១២៣៤៥៦៧៨៩ — សិស្សានុសិស្សថ្នាក់ទី ១០C មានវត្តមានសរុប ៤០ នាក់។
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* All 27 Khmer Google Fonts Live Browser */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  បញ្ជីពុម្ពអក្សរខ្មែរទាំងអស់ពី Google Fonts ({KHMER_GOOGLE_FONTS.length} Fonts)
                </h3>
                <p className="text-xs text-slate-500">
                  ជ្រើសគោលដៅខាងស្ដាំ រួចចុចលើពុម្ពអក្សរណាមួយខាងក្រោមដើម្បីអនុវត្តភ្លាមៗ៖
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { device: 'pc', role: 'h1', label: 'PC H1' },
                    { device: 'pc', role: 'h2', label: 'PC H2' },
                    { device: 'pc', role: 'normal', label: 'PC Normal' },
                    { device: 'mobile', role: 'h1', label: 'Mobile H1' },
                    { device: 'mobile', role: 'h2', label: 'Mobile H2' },
                    { device: 'mobile', role: 'normal', label: 'Mobile Normal' },
                  ] as const
                ).map((item) => {
                  const active =
                    galleryTarget.device === item.device && galleryTarget.role === item.role;
                  return (
                    <button
                      key={`${item.device}_${item.role}`}
                      type="button"
                      onClick={() => setGalleryTarget({ device: item.device, role: item.role })}
                      className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                        active
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {KHMER_GOOGLE_FONTS.map((font) => {
                const selectedFam =
                  currentTypography[galleryTarget.device][galleryTarget.role].fontFamily;
                const isSelected = selectedFam === font.family;
                return (
                  <button
                    key={font.family}
                    type="button"
                    onClick={() => {
                      updateTypographyField(galleryTarget.device, galleryTarget.role, {
                        fontFamily: font.family,
                      });
                      triggerToast(
                        `បានកំណត់ ${galleryTarget.device.toUpperCase()} ${galleryTarget.role.toUpperCase()} ជា ${font.family}`
                      );
                    }}
                    className={`rounded-xl border p-3 text-left transition space-y-1.5 ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-200'
                        : 'border-slate-200 bg-slate-50/50 hover:border-indigo-300 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {font.family}
                      </span>
                      <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 shrink-0">
                        {font.category}
                      </span>
                    </div>
                    <p
                      data-typo-preview="true"
                      style={{ fontFamily: `"${font.family}", sans-serif` }}
                      className="text-base text-slate-800 truncate"
                    >
                      ព្រះរាជាណាចក្រកម្ពុជា ២០២៦
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">{font.labelKm}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADMIN TAB: SCHOOL SETTINGS & BACKUP ==================== */}
      {/* ==================== TAB: EDIT LOCK PERMISSIONS (ADMIN ONLY) ==================== */}
      {subTab === 'permissions' && isAdmin && (() => {
        const curLocks: EditLocksConfig = editLocks || {
          teachersLocked: false,
          studentsLocked: false,
          classLeadersLockedByClass: {},
        };
        const lockedLeadersCount = db.classes.filter((c) =>
          Boolean(curLocks.classLeadersLockedByClass?.[c.id])
        ).length;

        const updateLocks = (next: EditLocksConfig) => {
          onUpdateEditLocks?.(next);
          triggerToast('បានរក្សាទុកការកំណត់សិទ្ធិកែប្រែ!');
        };

        const setAllLeadersLocked = (locked: boolean) => {
          const nextMap: Record<string, boolean> = {};
          if (locked) {
            db.classes.forEach((c) => {
              nextMap[c.id] = true;
            });
          }
          updateLocks({ ...curLocks, classLeadersLockedByClass: nextMap });
        };

        return (
          <div className="space-y-4">
            <div className="rounded-2xl bg-gradient-to-br from-rose-700 via-rose-800 to-slate-900 p-4 sm:p-5 text-white shadow-md space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                <Lock className="h-3 w-3" /> Admin • Sync ឆ្លងគ្រប់ឧបករណ៍
              </div>
              <h2 className="text-sm sm:text-base font-extrabold">
                គ្រប់គ្រងសិទ្ធិបិទ/បើកការកែប្រែ (Read-Only Controls)
              </h2>
              <p className="text-xs text-rose-100 leading-relaxed">
                ពេលបិទការកែប្រែ អ្នកប្រើនៅតែអាច <strong>មើល និង Print</strong> បានធម្មតា ប៉ុន្តែ{' '}
                <strong>មិនអាច Save/Edit/Delete</strong> បានទាំងនៅលើ App និងនៅលើ Server API។
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div
                className={`rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3 ${
                  curLocks.teachersLocked
                    ? 'border-rose-200 bg-rose-50/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`rounded-xl p-2.5 shrink-0 ${
                      curLocks.teachersLocked
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-indigo-100 text-indigo-700'
                    }`}
                  >
                    {curLocks.teachersLocked ? (
                      <Lock className="h-5 w-5" />
                    ) : (
                      <Unlock className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      គ្រូបង្រៀនទាំងអស់ ({db.teachers.length})
                    </h3>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      {curLocks.teachersLocked
                        ? 'បានបិទការកែប្រែ — គ្រូអាចមើល/Print ប៉ុណ្ណោះ (រួមទាំងមិនអាចបិទ/បើកសិទ្ធិប្រធានថ្នាក់បានទេ)'
                        : 'កំពុងបើក — គ្រូបង្រៀនអាចកែវត្តមាន មេរៀន សិស្ស និងគ្រូបន្ទុកអាចបិទ/បើកប្រធានថ្នាក់ខ្លួនបាន'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateLocks({ ...curLocks, teachersLocked: !curLocks.teachersLocked })
                  }
                  className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                    curLocks.teachersLocked
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-rose-600 text-white hover:bg-rose-700'
                  }`}
                >
                  {curLocks.teachersLocked ? (
                    <>
                      <Unlock className="h-4 w-4" /> បើកការកែប្រែគ្រូបង្រៀន
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" /> បិទការកែប្រែគ្រូបង្រៀន
                    </>
                  )}
                </button>
              </div>

              <div
                className={`rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3 ${
                  curLocks.studentsLocked
                    ? 'border-rose-200 bg-rose-50/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`rounded-xl p-2.5 shrink-0 ${
                      curLocks.studentsLocked
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {curLocks.studentsLocked ? (
                      <Lock className="h-5 w-5" />
                    ) : (
                      <Unlock className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      សិស្សទាំងអស់ (រួម)
                    </h3>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      {curLocks.studentsLocked
                        ? 'បានបិទការកែប្រែ — សិស្សអាចមើលព័ត៌មានផ្ទាល់ខ្លួន និងលទ្ធផល ប៉ុន្តែមិនអាចកែប្រែបានទេ'
                        : 'កំពុងបើក — សិស្សអាចចូលបំពេញ/កែព័ត៌មានផ្ទាល់ខ្លួន និងរូបថតបាន'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateLocks({ ...curLocks, studentsLocked: !curLocks.studentsLocked })
                  }
                  className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                    curLocks.studentsLocked
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-rose-600 text-white hover:bg-rose-700'
                  }`}
                >
                  {curLocks.studentsLocked ? (
                    <>
                      <Unlock className="h-4 w-4" /> បើកការកែប្រែសិស្ស
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" /> បិទការកែប្រែសិស្ស (រួម)
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Admin-only Attendance Mode Toggle: Full Day vs Hourly/Period */}
            <div
              className={`rounded-2xl border p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                curLocks.hourlyAttendanceEnabled
                  ? 'border-indigo-200 bg-indigo-50/70'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`rounded-xl p-2.5 shrink-0 ${
                    curLocks.hourlyAttendanceEnabled
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    របៀបស្រង់វត្តមាន៖ គិតតាមម៉ោង / វេន (Admin កំណត់)
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                    {curLocks.hourlyAttendanceEnabled
                      ? 'កំពុងបើក — គ្រូ និងប្រធានថ្នាក់អាចជ្រើសស្រង់វត្តមានតាមវេន (ព្រឹក/រសៀល) ឬតាមម៉ោងទី ១–៨ បាន។'
                      : 'លំនាំដើម (គិត ១ ថ្ងៃ) — គ្រូ និងប្រធានថ្នាក់ស្រង់វត្តមានតែ ១ ដងក្នុង ១ ថ្ងៃ (ពេញមួយថ្ងៃ)។'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateLocks({
                    ...curLocks,
                    hourlyAttendanceEnabled: !curLocks.hourlyAttendanceEnabled,
                  })
                }
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold whitespace-nowrap shrink-0 transition ${
                  curLocks.hourlyAttendanceEnabled
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700'
                }`}
              >
                {curLocks.hourlyAttendanceEnabled ? 'បិទ (ប្រើតែ ១ ថ្ងៃ)' : 'បើកគិតតាមម៉ោង'}
              </button>
            </div>

            {/* Admin-only Double-Session Weekdays Setting (default: Tuesday & Friday) */}
            {(() => {
              const selectedDoubleDays = normalizeDoubleSessionWeekdays(
                curLocks.doubleSessionWeekdays
              );
              const selectedLabels = WEEKDAY_OPTIONS_KH.filter((d) =>
                selectedDoubleDays.includes(d.day)
              )
                .map((d) => d.short)
                .join(', ');
              const toggleDoubleDay = (day: number) => {
                const exists = selectedDoubleDays.includes(day);
                const nextDays = exists
                  ? selectedDoubleDays.filter((d) => d !== day)
                  : [...selectedDoubleDays, day].sort((a, b) => a - b);
                updateLocks({
                  ...curLocks,
                  doubleSessionWeekdays: nextDays,
                });
              };
              return (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4 shadow-xs space-y-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="rounded-xl p-2.5 shrink-0 bg-sky-100 text-sky-700">
                      <CalendarDays className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        ថ្ងៃរៀន ២ ពេល (ព្រឹក & រសៀល)
                      </h3>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        {selectedDoubleDays.length > 0
                          ? `កំពុងកំណត់៖ ${selectedLabels} — ថ្ងៃទាំងនេះនឹងបង្ហាញជម្រើសស្រង់វត្តមាន ២ ពេល (ព្រឹក និង រសៀល)។`
                          : 'មិនទាន់បានជ្រើសរើសថ្ងៃរៀន ២ ពេលទេ (ស្រង់តែ ១ ពេល/ថ្ងៃ គ្រប់ថ្ងៃ)។'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAY_OPTIONS_KH.map((wd) => {
                      const active = selectedDoubleDays.includes(wd.day);
                      return (
                        <button
                          key={wd.day}
                          type="button"
                          onClick={() => toggleDoubleDay(wd.day)}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                            active
                              ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-sky-300 hover:bg-sky-50'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          {wd.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    ប្រធាន / អនុប្រធានថ្នាក់ (តាមថ្នាក់)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    បានបិទ {lockedLeadersCount} / {db.classes.length} ថ្នាក់ (បិទតែការកែព័ត៌មានផ្សេងៗ & ប្លង់តុ — ប្រធានថ្នាក់នៅតែកត់វត្តមានថ្ងៃនេះបានជានិច្ច) • គ្រូបន្ទុកថ្នាក់ក៏អាចបិទ/បើកបាននៅផ្ទាំង «ប្រធាន/អនុ»
                  </p>
                </div>
                {db.classes.length > 0 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setAllLeadersLocked(true)}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-extrabold text-rose-700 hover:bg-rose-100 whitespace-nowrap"
                    >
                      បិទទាំងអស់
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllLeadersLocked(false)}
                      className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                    >
                      បើកទាំងអស់
                    </button>
                  </div>
                )}
              </div>

              {db.classes.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  មិនទាន់មានថ្នាក់រៀនទេ។
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {db.classes.map((cls) => {
                    const clsLocked = Boolean(curLocks.classLeadersLockedByClass?.[cls.id]);
                    return (
                      <div
                        key={cls.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition min-w-0 ${
                          clsLocked
                            ? 'border-rose-200 bg-rose-50/70'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {cls.name}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {cls.homeroomTeacher || 'មិនទាន់មានគ្រូបន្ទុក'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const nextMap = { ...curLocks.classLeadersLockedByClass };
                            if (clsLocked) {
                              delete nextMap[cls.id];
                            } else {
                              nextMap[cls.id] = true;
                            }
                            updateLocks({ ...curLocks, classLeadersLockedByClass: nextMap });
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10.5px] font-extrabold whitespace-nowrap shrink-0 transition ${
                            clsLocked
                              ? 'bg-rose-600 text-white hover:bg-rose-700'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {clsLocked ? (
                            <>
                              <Lock className="h-3 w-3" /> បានបិទ
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3 w-3" /> បើក
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {subTab === 'school' && isAdmin && (
        <div className="space-y-4">
          {onOpenYearModal && (
            <div
              className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border p-4 shadow-xs ${
                isYearLocked
                  ? 'border-amber-200 bg-amber-50/70'
                  : 'border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-sky-50'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`rounded-xl p-2.5 shrink-0 ${
                    isYearLocked
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-indigo-600 text-white'
                  }`}
                >
                  {isYearLocked ? (
                    <Lock className="h-5 w-5" />
                  ) : (
                    <Calendar className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      កញ្ចប់ឆ្នាំសិក្សា (Academic Year Pack)
                    </h2>
                    <span className="rounded-lg bg-indigo-100 px-2 py-0.5 text-[11px] font-extrabold text-indigo-900">
                      {db.settings.academicYear}
                    </span>
                    {isYearLocked && (
                      <span className="rounded-lg bg-amber-200 px-2 py-0.5 text-[11px] font-extrabold text-amber-950">
                        Read-Only
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    ព័ត៌មានសាលា ពុម្ពអក្សរ និងបញ្ជីគ្រូត្រូវបានរក្សាទុករួមគ្រប់ឆ្នាំ។ ថ្នាក់រៀន សិស្ស វត្តមាន និងពិន្ទុត្រូវបានវេចខ្ចប់ដាច់តាមឆ្នាំ ({db.classes.length} ថ្នាក់ • {db.students.length} សិស្ស • មាន {(db.academicYears || []).length} ឆ្នាំសិក្សា)។
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenYearModal}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700 shrink-0"
              >
                <Calendar className="h-4 w-4" />
                ប្ដូរ / បង្កើតឆ្នាំសិក្សាថ្មី
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <form
              onSubmit={handleSaveSettings}
              className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5"
            >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Building2 className="h-5 w-5 text-indigo-600" />
              <h2 className="text-sm font-extrabold text-slate-900">
                ព័ត៌មានផ្លូវការសាលារៀន{settingsForm.schoolName ? ` (${settingsForm.schoolName})` : ''}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-bold text-slate-700 mb-1">មន្ទីរអប់រំ</label>
                <input
                  type="text"
                  value={settingsForm.departmentName}
                  onChange={(e) => setSettingsForm({ ...settingsForm, departmentName: e.target.value })}
                  placeholder="ឧ. មន្ទីរអប់រំ យុវជន និងកីឡា..."
                  className="w-full max-w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-bold text-slate-700 mb-1">ការិយាល័យអប់រំ / ក្បាលស្ថាប័នទី២</label>
                <input
                  type="text"
                  value={settingsForm.departmentLine2 || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, departmentLine2: e.target.value })}
                  placeholder="ឧ. ការិយាល័យអប់រំ យុវជន និងកីឡាស្រុក..."
                  className="w-full max-w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-bold text-slate-700 mb-1">ឈ្មោះសាលា</label>
                <input
                  type="text"
                  value={settingsForm.schoolName}
                  onChange={(e) => setSettingsForm({ ...settingsForm, schoolName: e.target.value })}
                  placeholder="ឧ. វិទ្យាល័យ..."
                  className="w-full max-w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ឈ្មោះនាយកសាលា</label>
                <input
                  type="text"
                  value={settingsForm.principalName}
                  onChange={(e) => setSettingsForm({ ...settingsForm, principalName: e.target.value })}
                  placeholder="បញ្ចូលឈ្មោះនាយកសាលា..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ទីតាំង (ក្រុង/ខេត្ត)</label>
                <input
                  type="text"
                  value={settingsForm.provinceOrCity}
                  onChange={(e) => setSettingsForm({ ...settingsForm, provinceOrCity: e.target.value })}
                  placeholder="ឧ. ក្រុង... ខេត្ត..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ឆ្នាំសិក្សា</label>
                <input
                  type="text"
                  value={settingsForm.academicYear}
                  onChange={(e) => setSettingsForm({ ...settingsForm, academicYear: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"
              >
                <Save className="h-4 w-4" /> រក្សាទុកព័ត៌មានសាលា
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-extrabold text-slate-900">បម្រុងទុកទិន្នន័យសាលា</h2>
            <button
              type="button"
              onClick={handleExportBackup}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-50 border border-indigo-200 px-4 py-2.5 text-xs font-bold text-indigo-800"
            >
              <Download className="h-4 w-4" /> ទាញយកបម្រុងទុក (.json)
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              onChange={handleImportBackupFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"
            >
              <Upload className="h-4 w-4" /> ស្ដារពីឯកសារបម្រុងទុក
            </button>
            <button
              type="button"
              onClick={() => {
                setClearYearConfirmText('');
                setClearYearModalOpen(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" /> លុបទិន្នន័យឆ្នាំនេះ (ចាប់ផ្ដើមថ្មី)
            </button>
          </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONFIRM CLEAR ACADEMIC YEAR DATA ==================== */}
      {clearYearModalOpen && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setClearYearModalOpen(false);
          }}
        >
          <div className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-rose-100 pb-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-rose-700">
                  បញ្ជាក់ការលុបទិន្នន័យឆ្នាំសិក្សា
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  សកម្មភាពនេះនឹងលុបថ្នាក់ សិស្ស ពិន្ទុ និងវត្តមានទាំងអស់ក្នុងឆ្នាំ{' '}
                  <strong>{db.activeAcademicYearId}</strong> ចេញពីប្រព័ន្ធ (មិនអាចយកមកវិញបានទេ បើគ្មាន Backup)។
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClearYearModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                សូមវាយអក្សរ <code className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-700 font-mono">{db.activeAcademicYearId}</code> ដើម្បីបញ្ជាក់៖
              </label>
              <input
                type="text"
                value={clearYearConfirmText}
                onChange={(e) => setClearYearConfirmText(e.target.value)}
                placeholder={db.activeAcademicYearId}
                className="w-full rounded-xl border border-rose-300 bg-rose-50/30 px-3 py-2.5 text-xs font-mono font-bold text-slate-900 focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => setClearYearModalOpen(false)}
                className="w-full sm:flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"
              >
                បោះបង់
              </button>
              <button
                type="button"
                disabled={clearYearConfirmText.trim() !== db.activeAcademicYearId}
                onClick={() => {
                  if (clearYearConfirmText.trim() !== db.activeAcademicYearId) return;
                  setClearYearModalOpen(false);
                  setClearYearConfirmText('');
                  onClearAllData();
                  triggerToast('បានសម្អាតទិន្នន័យរួចរាល់!');
                }}
                className="w-full sm:flex-1 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-40 disabled:cursor-not-allowed"
              >
                បញ្ជាក់លុបទិន្នន័យ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: LINK EXISTING SCHOOL CLASSES FOR TEACHER ==================== */}
      {showLinkExistingModal && !isAdmin && currentTeacher && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowLinkExistingModal(false);
          }}
        >
          <div className="ks-modal-card max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 bg-indigo-950 text-white shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-amber-300 shrink-0" />
                  <span className="truncate">ជ្រើសថ្នាក់មានស្រាប់ក្នុងសាលា</span>
                </h3>
                <p className="text-[11px] text-indigo-200 truncate">
                  កំណត់ ១ ថ្នាក់ទទួលបន្ទុក និងបន្ថែម ៣–៤ ថ្នាក់ដែលអ្នកបង្រៀន
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLinkExistingModal(false)}
                className="rounded-lg bg-white/15 p-1.5 text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 p-4 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y space-y-2.5 pb-4">
              {[...db.classes]
                .sort((a, b) => renderClassStatsCount(b.id) - renderClassStatsCount(a.id))
                .map((cls) => {
                const isHomeroom = currentTeacher.homeroomClassId === cls.id;
                const isTeaching = (currentTeacher.teachingClassIds || []).includes(cls.id);
                const stuCount = renderClassStatsCount(cls.id);
                return (
                  <div
                    key={cls.id}
                    className={`rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                      isHomeroom
                        ? 'border-amber-300 bg-amber-50/70'
                        : isTeaching
                        ? 'border-indigo-300 bg-indigo-50/50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs font-extrabold text-slate-900 truncate">
                          {cls.name} ({cls.classCode})
                        </p>
                        {stuCount === 0 && (
                          <span className="rounded-md bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            ទទេ (0 នាក់)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        សិស្ស {stuCount} នាក់ • គ្រូបន្ទុក៖ {cls.homeroomTeacher || 'មិនទាន់កំណត់'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const nextRole = isHomeroom ? 'teaching' : 'homeroom';
                          onSetTeacherClassRole(currentTeacher.id, cls.id, nextRole);
                          triggerToast(
                            nextRole === 'homeroom'
                              ? `បានកំណត់ ${cls.name} ជាថ្នាក់ទទួលបន្ទុក!`
                              : `បានប្ដូរ ${cls.name} ទៅជាថ្នាក់បង្រៀន`
                          );
                        }}
                        className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold border transition active:scale-95 ${
                          isHomeroom
                            ? 'bg-amber-500 border-amber-500 text-white'
                            : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                        }`}
                      >
                        {isHomeroom ? '⭐ កំពុងកាន់បន្ទុក ✓' : '⭐ តាំងបន្ទុក'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isTeaching && !canUnlinkTeacherClass) {
                            triggerToast(
                              'ត្រូវមានយ៉ាងហោចណាស់ ១ ថ្នាក់ — សូមចុចជ្រើសថ្នាក់ផ្សេងមុននឹងដកចេញ!'
                            );
                            return;
                          }
                          const nextRole = isTeaching ? 'none' : 'teaching';
                          onSetTeacherClassRole(currentTeacher.id, cls.id, nextRole);
                          triggerToast(
                            nextRole === 'teaching'
                              ? `បានបន្ថែម ${cls.name} ជាថ្នាក់បង្រៀន!`
                              : `បានដក ${cls.name} ចេញពីបញ្ជីបង្រៀន`
                          );
                        }}
                        className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold border transition active:scale-95 ${
                          isTeaching
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {isTeaching ? '📘 កំពុងបង្រៀន ✓' : '+ បន្ថែមបង្រៀន'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="shrink-0 border-t border-slate-100 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 truncate">
                កំពុងជ្រើស៖ {currentTeacher.assignedClassIds.length} ថ្នាក់
              </span>
              <button
                type="button"
                onClick={() => setShowLinkExistingModal(false)}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700 shrink-0"
              >
                រួចរាល់ (បិទ)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADD/EDIT TEACHER INFO & OPTIONAL ACCOUNT (ADMIN) ==================== */}
      {editingTeacher && isAdmin && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditingTeacherModal();
          }}
        >
          <form
            onSubmit={handleSaveTeacherSubmit}
            onPaste={(e) => {
              const img = extractClipboardImageFile(e);
              if (img) {
                e.preventDefault();
                applyTeacherPhotoFile(
                  img,
                  (url) => {
                    const bucket = teacherModalUploadsRef.current;
                    if (/^https?:\/\//i.test(url)) bucket.add(url);
                    setEditingTeacher((prev) => {
                      if (!prev) return prev;
                      const prevTemp = (prev.photoUrl || '').trim();
                      if (prevTemp && prevTemp !== url && bucket.has(prevTemp)) {
                        bucket.delete(prevTemp);
                        void deleteUploadedMediaUrls([prevTemp]);
                      }
                      return { ...prev, photoUrl: url };
                    });
                  },
                  editingTeacher.fullName || 'កាត់រូបភាពគ្រូបង្រៀន',
                  'modal'
                );
              }
            }}
            className="ks-modal-sheet max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 min-w-0">
                <KeyRound className="h-4 w-4 text-purple-600 shrink-0" />
                <span className="truncate">ព័ត៌មានគ្រូបង្រៀន (បន្ទុកថ្នាក់ & កាលវិភាគ)</span>
              </h3>
              <button type="button" onClick={closeEditingTeacherModal}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            {renderTeacherPhotoEditor(
              editingTeacher.photoUrl,
              editingTeacher.fullName,
              (url) => {
                const bucket = teacherModalUploadsRef.current;
                if (/^https?:\/\//i.test(url)) bucket.add(url);
                setEditingTeacher((prev) => {
                  if (!prev) return prev;
                  const prevTemp = (prev.photoUrl || '').trim();
                  if (prevTemp && prevTemp !== url && bucket.has(prevTemp)) {
                    bucket.delete(prevTemp);
                    void deleteUploadedMediaUrls([prevTemp]);
                  }
                  return { ...prev, photoUrl: url };
                });
              },
              'admin-teacher-photo-upload',
              'modal'
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ឈ្មោះគ្រូបង្រៀន *</label>
                <input
                  type="text"
                  required
                  value={editingTeacher.fullName}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, fullName: e.target.value })}
                  placeholder="ឧ. សំរិត វឌ្ឍនៈ"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">មុខវិជ្ជាបង្រៀន</label>
                <input
                  type="text"
                  value={editingTeacher.teachingSubjects || ''}
                  onChange={(e) =>
                    setEditingTeacher({ ...editingTeacher, teachingSubjects: e.target.value })
                  }
                  placeholder="ឧ. ភាសាអង់គ្លេស, គណិតវិទ្យា"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-1">
                <label className="block text-xs font-bold text-slate-700 mb-1">លេខទូរស័ព្ទ</label>
                <input
                  type="tel"
                  value={editingTeacher.phone}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, phone: e.target.value })}
                  placeholder="012..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">កូដកាលវិភាគ</label>
                <input
                  type="text"
                  value={editingTeacher.scheduleCode || ''}
                  onChange={(e) =>
                    setEditingTeacher({
                      ...editingTeacher,
                      scheduleCode: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="ឧ. E10ABCD"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ម៉ោងថែម</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={editingTeacher.extraHours ?? 0}
                  onChange={(e) =>
                    setEditingTeacher({
                      ...editingTeacher,
                      extraHours: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-center"
                />
              </div>
            </div>

            {/* Optional App Login Account Switch */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-800">
                    បង្កើតគណនីចូល App (ស្រេចចិត្ត)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {editingTeacher.hasAppAccount
                      ? 'បើក៖ គ្រូអាចចូលប្រើកម្មវិធីដោយប្រើកូដ & PIN ៦ ខ្ទង់'
                      : 'បិទ៖ រក្សាទុកជាព័ត៌មានគ្រូក្នុងសាលាប៉ុណ្ណោះ (មិនចាំបាច់មានគណនី App)'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextEnabled = !(editingTeacher.hasAppAccount === true);
                    setEditingTeacher({
                      ...editingTeacher,
                      hasAppAccount: nextEnabled,
                      accessCode: nextEnabled
                        ? editingTeacher.accessCode ||
                          `TCH-${Math.random().toString(36).slice(2, 5).toUpperCase()}`
                        : '',
                      pin: nextEnabled ? editingTeacher.pin || generateSixDigitPin() : '',
                    });
                  }}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold shrink-0 transition ${
                    editingTeacher.hasAppAccount
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-300 text-slate-700'
                  }`}
                >
                  {editingTeacher.hasAppAccount ? 'កំពុងបើក' : 'បើកគណនី'}
                </button>
              </div>

              {editingTeacher.hasAppAccount && (
                <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      ឈ្មោះអ្នកប្រើ / កូដ (Username)
                    </label>
                    <input
                      type="text"
                      value={editingTeacher.accessCode}
                      onChange={(e) =>
                        setEditingTeacher({
                          ...editingTeacher,
                          accessCode: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      ពាក្យសម្ងាត់ / PIN
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={editingTeacher.pin}
                      onChange={(e) => setEditingTeacher({ ...editingTeacher, pin: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono font-bold tracking-wider"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-amber-800 mb-1">
                ⭐ ថ្នាក់ទទួលបន្ទុក (១ ថ្នាក់ — ចេញលិខិតរដ្ឋបាល)
              </label>
              <AppSelect
                value={editingTeacher.homeroomClassId || ''}
                onChange={(val) => {
                  const nextTeaching = (editingTeacher.teachingClassIds || []).filter(
                    (id) => id !== val
                  );
                  setEditingTeacher({
                    ...editingTeacher,
                    homeroomClassId: val,
                    teachingClassIds: nextTeaching,
                    assignedClassIds: [...(val ? [val] : []), ...nextTeaching],
                  });
                }}
                title="ជ្រើសថ្នាក់ទទួលបន្ទុក"
                options={[
                  { value: '', label: '— គ្មាន (បង្រៀនមុខវិជ្ជាប៉ុណ្ណោះ) —' },
                  ...db.classes.map((c) => ({
                    value: c.id,
                    label: `${c.name} (${c.classCode})`,
                  })),
                ]}
                className="w-full rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs font-bold text-amber-950"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-indigo-800 mb-1.5">
                📘 ថ្នាក់ដែលបង្រៀនបន្ថែម (៣–៤+ ថ្នាក់ទៀត)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {db.classes.map((cls) => {
                  const isHr = editingTeacher.homeroomClassId === cls.id;
                  const checked = !isHr && (editingTeacher.teachingClassIds || []).includes(cls.id);
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      disabled={isHr}
                      onClick={() => toggleTeachingClassInAdminModal(cls.id)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-bold truncate ${
                        isHr
                          ? 'border-amber-300 bg-amber-50 text-amber-800 opacity-75'
                          : checked
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {isHr ? '⭐ ' : checked ? '✓ ' : ''}
                      {cls.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-purple-700 py-3 text-sm font-extrabold text-white shadow-md"
            >
              រក្សាទុកព័ត៌មានគ្រូបង្រៀន
            </button>
          </form>
        </div>
      )}

      {/* ==================== MODAL: ADD/EDIT CLASSROOM (ADMIN & TEACHER) ==================== */}
      {editingClass && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingClass(null);
          }}
        >
          <form
            onSubmit={handleSaveClassSubmit}
            className="ks-modal-sheet max-w-2xl rounded-t-3xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                រៀបចំថ្នាក់រៀន (ថ្នាក់ទី ៧–១២)
              </h3>
              <button type="button" onClick={() => setEditingClass(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            {session.role === 'teacher' && (
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3 space-y-2">
                <label className="block text-xs font-extrabold text-indigo-950">
                  តួនាទីរបស់អ្នកនៅក្នុងថ្នាក់នេះ៖
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewClassRoleForTeacher('homeroom')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      newClassRoleForTeacher === 'homeroom'
                        ? 'border-amber-500 bg-amber-100 text-amber-950'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    ⭐ ថ្នាក់ទទួលបន្ទុក (ចេញលិខិតរដ្ឋបាលបាន)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewClassRoleForTeacher('teaching')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      newClassRoleForTeacher === 'teaching'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    📘 ថ្នាក់បង្រៀនបន្ថែម (៣–៤ ថ្នាក់ទៀត)
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ជ្រើសគំរូមុខវិជ្ជាស្តង់ដារ MoEYS (៧–១២)
              </label>
              <AppSelect
                value={selectedPresetId}
                onChange={(val) => applyPresetToEditing(val)}
                title="ជ្រើសគំរូមុខវិជ្ជា (៧–១២)"
                options={SUBJECT_PRESETS.map((p) => ({
                  value: p.id,
                  label: p.label,
                  subLabel: p.description,
                }))}
                className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-950"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  ឈ្មោះថ្នាក់ (ឧ. 7A, 10C) *
                </label>
                <input
                  type="text"
                  required
                  value={editingClass.name}
                  onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                  placeholder="ឧ. 7A, 10C, 11A, 12A"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">កម្រិតថ្នាក់</label>
                <AppSelect
                  value={editingClass.gradeLevel}
                  onChange={(val) => {
                    const isNewCls = !db.classes.some((c) => c.id === editingClass.id);
                    const isUpper = val === 'ថ្នាក់ទី ១១' || val === 'ថ្នាក់ទី ១២';
                    if (isUpper) {
                      const nextTrack: 'science' | 'social' =
                        editingClass.track === 'social' ? 'social' : 'science';
                      const presetId = resolveUpperSecondaryPresetId(val, nextTrack);
                      const preset = SUBJECT_PRESETS.find((p) => p.id === presetId);
                      setSelectedPresetId(presetId);
                      setEditingClass({
                        ...editingClass,
                        gradeLevel: val,
                        track: nextTrack,
                        ...(preset
                          ? {
                              englishDeduction: preset.englishDeduction,
                              gradingScale: isNewCls ? preset.gradingScale : editingClass.gradingScale,
                              subjects: isNewCls
                                ? preset.subjects.map((s) => ({ ...s }))
                                : applyPresetMaxScoresToSubjects(editingClass.subjects, presetId),
                            }
                          : {}),
                      });
                    } else if (val === 'ថ្នាក់ទី ១០') {
                      const preset = SUBJECT_PRESETS.find((p) => p.id === 'hssp_g10');
                      setSelectedPresetId('hssp_g10');
                      setEditingClass({
                        ...editingClass,
                        gradeLevel: val,
                        track: 'general_10',
                        ...(preset
                          ? {
                              englishDeduction: preset.englishDeduction,
                              gradingScale: isNewCls ? preset.gradingScale : editingClass.gradingScale,
                              subjects: isNewCls
                                ? preset.subjects.map((s) => ({ ...s }))
                                : applyPresetMaxScoresToSubjects(editingClass.subjects, 'hssp_g10'),
                            }
                          : {}),
                      });
                    } else {
                      const lowerId =
                        val === 'ថ្នាក់ទី ៩'
                          ? 'lower_g9'
                          : val === 'ថ្នាក់ទី ៨'
                          ? 'lower_g8'
                          : 'lower_g7';
                      const preset = SUBJECT_PRESETS.find((p) => p.id === lowerId);
                      setSelectedPresetId(lowerId);
                      setEditingClass({
                        ...editingClass,
                        gradeLevel: val,
                        track: 'lower_sec',
                        ...(preset
                          ? {
                              englishDeduction: preset.englishDeduction,
                              gradingScale: isNewCls ? preset.gradingScale : editingClass.gradingScale,
                              subjects: isNewCls
                                ? preset.subjects.map((s) => ({ ...s }))
                                : applyPresetMaxScoresToSubjects(editingClass.subjects, lowerId),
                            }
                          : {}),
                      });
                    }
                  }}
                  title="កម្រិតថ្នាក់"
                  options={GRADE_LEVELS_7_TO_12.map((g) => ({ value: g, label: g }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">ផ្នែក</label>
                <AppSelect
                  value={editingClass.track}
                  onChange={(val) => {
                    const nextTrack = val as HighSchoolTrack;
                    const isNewCls = !db.classes.some((c) => c.id === editingClass.id);
                    if (
                      (nextTrack === 'science' || nextTrack === 'social') &&
                      (editingClass.gradeLevel === 'ថ្នាក់ទី ១១' ||
                        editingClass.gradeLevel === 'ថ្នាក់ទី ១២')
                    ) {
                      const presetId = resolveUpperSecondaryPresetId(
                        editingClass.gradeLevel,
                        nextTrack
                      );
                      const preset = SUBJECT_PRESETS.find((p) => p.id === presetId);
                      setSelectedPresetId(presetId);
                      setEditingClass({
                        ...editingClass,
                        track: nextTrack,
                        ...(preset
                          ? {
                              englishDeduction: preset.englishDeduction,
                              gradingScale: isNewCls ? preset.gradingScale : editingClass.gradingScale,
                              subjects: isNewCls
                                ? preset.subjects.map((s) => ({ ...s }))
                                : applyPresetMaxScoresToSubjects(editingClass.subjects, presetId),
                            }
                          : {}),
                      });
                    } else {
                      setEditingClass({ ...editingClass, track: nextTrack });
                    }
                  }}
                  title="ផ្នែកសិក្សា"
                  options={
                    editingClass.gradeLevel === 'ថ្នាក់ទី ១១' ||
                    editingClass.gradeLevel === 'ថ្នាក់ទី ១២'
                      ? [
                          { value: 'science', label: 'វិទ្យាសាស្ត្រពិត' },
                          { value: 'social', label: 'វិទ្យាសាស្ត្រសង្គម' },
                          { value: 'custom', label: 'ផ្សេងៗ' },
                        ]
                      : [
                          { value: 'lower_sec', label: 'ថ្នាក់ទី ៧–៩' },
                          { value: 'general_10', label: 'ថ្នាក់ទី ១០ ទូទៅ' },
                          { value: 'science', label: 'វិទ្យាសាស្ត្រពិត' },
                          { value: 'social', label: 'វិទ្យាសាស្ត្រសង្គម' },
                          { value: 'custom', label: 'ផ្សេងៗ' },
                        ]
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">កូដថ្នាក់</label>
                <input
                  type="text"
                  value={editingClass.classCode}
                  onChange={(e) =>
                    setEditingClass({ ...editingClass, classCode: e.target.value.toUpperCase() })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">គ្រូបន្ទុកថ្នាក់</label>
                {db.teachers.length > 0 ? (
                  <div className="space-y-1.5">
                    <AppSelect
                      value={editingClass.homeroomTeacherId || ''}
                      onChange={(val) => {
                        const picked = db.teachers.find((t) => t.id === val);
                        setEditingClass({
                          ...editingClass,
                          homeroomTeacherId: val || undefined,
                          homeroomTeacher: picked ? picked.fullName : editingClass.homeroomTeacher,
                        });
                      }}
                      title="ជ្រើសគ្រូបន្ទុកថ្នាក់"
                      options={[
                        { value: '', label: '— បញ្ចូលឈ្មោះផ្ទាល់ —' },
                        ...db.teachers.map((t) => ({
                          value: t.id,
                          label: t.fullName,
                          subLabel: t.teachingSubjects || undefined,
                        })),
                      ]}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                    />
                    {!editingClass.homeroomTeacherId && (
                      <input
                        type="text"
                        value={editingClass.homeroomTeacher}
                        onChange={(e) =>
                          setEditingClass({ ...editingClass, homeroomTeacher: e.target.value })
                        }
                        placeholder="ឈ្មោះគ្រូបន្ទុក..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                      />
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={editingClass.homeroomTeacher}
                    onChange={(e) =>
                      setEditingClass({ ...editingClass, homeroomTeacher: e.target.value })
                    }
                    placeholder="ឈ្មោះគ្រូបន្ទុក..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                )}
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">មាត្រដ្ឋានពិន្ទុ</label>
                <AppSelect
                  value={editingClass.gradingScale}
                  onChange={(val) =>
                    setEditingClass({
                      ...editingClass,
                      gradingScale: val as GradingScaleType,
                    })
                  }
                  title="មាត្រដ្ឋានពិន្ទុ"
                  options={[
                    { value: 'scale_50', label: '៥០ ពិន្ទុ (MoEYS)' },
                    { value: 'scale_100', label: '១០០ ពិន្ទុ' },
                    { value: 'scale_10', label: '១០ ពិន្ទុ' },
                  ]}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="space-y-2">
              {(() => {
                const isUpperTrack =
                  (editingClass.gradeLevel.includes('១១') || editingClass.gradeLevel.includes('១២')) &&
                  (editingClass.track === 'science' || editingClass.track === 'social');
                if (!isUpperTrack) return null;
                const khMax = editingClass.subjects.find((s) => s.id === 'sub_kh')?.maxScore;
                const expectedKhMax = editingClass.track === 'social' ? 125 : 75;
                if (khMax === expectedKhMax) return null;
                const targetPresetId = resolveUpperSecondaryPresetId(
                  editingClass.gradeLevel,
                  editingClass.track as 'science' | 'social'
                );
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                    <span>
                      ពិន្ទុពេញបច្ចុប្បន្ន (ខ្មែរ {khMax ?? 0}) មិនត្រូវគ្នានឹងផ្នែក{' '}
                      <strong>{TRACK_LABEL_MAP[editingClass.track]}</strong> (ខ្មែរ {expectedKhMax}) ទេ។
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingClass({
                          ...editingClass,
                          subjects: applyPresetMaxScoresToSubjects(
                            editingClass.subjects,
                            targetPresetId
                          ),
                        })
                      }
                      className="rounded-lg bg-amber-500 px-2.5 py-1 font-extrabold text-white hover:bg-amber-600"
                    >
                      កែពិន្ទុពេញតាមផ្នែកឥឡូវ
                    </button>
                  </div>
                );
              })()}
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800">
                  មុខវិជ្ជា ({editingClass.subjects.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" /> បន្ថែមមុខវិជ្ជា
                </button>
              </div>
              <div className="grid grid-cols-12 gap-1.5 px-1 text-[10px] font-extrabold text-slate-500">
                <span className="col-span-5">ឈ្មោះមុខវិជ្ជាពេញ</span>
                <span className="col-span-3">អក្សរកាត់</span>
                <span className="col-span-3 text-center">ពិន្ទុពេញ</span>
                <span className="col-span-1" />
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {editingClass.subjects.map((sub, i) => (
                  <div key={sub.id} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={sub.name}
                      onChange={(e) => {
                        const next = [...editingClass.subjects];
                        next[i] = { ...sub, name: e.target.value };
                        setEditingClass({ ...editingClass, subjects: next });
                      }}
                      placeholder="ឈ្មោះមុខវិជ្ជា..."
                      className="col-span-5 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={sub.shortName}
                      onChange={(e) => {
                        const next = [...editingClass.subjects];
                        next[i] = { ...sub, shortName: e.target.value };
                        setEditingClass({ ...editingClass, subjects: next });
                      }}
                      placeholder="អក្សរកាត់..."
                      className="col-span-3 rounded-lg border border-emerald-200 bg-emerald-50/40 px-2 py-1.5 text-xs font-bold text-emerald-950"
                    />
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={sub.maxScore}
                      onChange={(e) => {
                        const next = [...editingClass.subjects];
                        next[i] = { ...sub, maxScore: Number(e.target.value) };
                        setEditingClass({ ...editingClass, subjects: next });
                      }}
                      className="col-span-3 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-bold text-center"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditingClass({
                          ...editingClass,
                          subjects: editingClass.subjects.filter((s) => s.id !== sub.id),
                        })
                      }
                      className="col-span-1 text-rose-500 flex justify-center"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-extrabold text-white shadow-md"
            >
              រក្សាទុកថ្នាក់រៀន
            </button>
          </form>
        </div>
      )}

      <StudentImportConflictModal
        open={Boolean(pendingStudentImport)}
        analysis={pendingStudentImport}
        onClose={() => setPendingStudentImport(null)}
        onConfirmApply={({ newClassesToCreate, studentsToAdd, studentsToUpdate, summaryText }) => {
          if (onBulkImportStudentsAndClasses) {
            onBulkImportStudentsAndClasses(newClassesToCreate, studentsToAdd, studentsToUpdate);
          } else {
            newClassesToCreate.forEach((cls) => onSaveClassroom(cls, false));
          }
          setPendingStudentImport(null);
          triggerToast(summaryText);
        }}
      />

      <PhotoViewerModal
        open={Boolean(photoViewer)}
        src={photoViewer?.src || ''}
        title={photoViewer?.title}
        subtitle={photoViewer?.subtitle}
        onClose={() => setPhotoViewer(null)}
      />

      <AvatarCropModal
        open={Boolean(teacherCropPending)}
        source={teacherCropPending?.file || null}
        title={teacherCropPending?.title}
        saving={teacherPhotoUploading}
        onCancel={() => {
          if (!teacherPhotoUploading) setTeacherCropPending(null);
        }}
        onConfirm={async (croppedThumbDataUrl) => {
          if (!teacherCropPending) return;
          setTeacherPhotoUploading(true);
          try {
            const url = await processAndUploadImage(teacherCropPending.file, {
              customThumbDataUrl: croppedThumbDataUrl,
            });
            teacherCropPending.onUrl(url);
            setTeacherCropPending(null);
            triggerToast('បានផ្ទុករូបភាពគ្រូបង្រៀនរួចរាល់!');
          } catch (err) {
            console.error('Teacher photo upload error:', err);
            triggerToast('មិនអាចផ្ទុករូបភាពបានទេ សូមសាកល្បងម្ដងទៀត');
          } finally {
            setTeacherPhotoUploading(false);
          }
        }}
      />
    </div>
  );
};
