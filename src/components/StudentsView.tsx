import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Grid,
  LayoutGrid,
  List,
  MapPin,
  MessageSquarePlus,
  Phone,
  Printer,
  Search,
  Shuffle,
  StickyNote,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  BehaviorLog,
  Classroom,
  ConductGrade,
  Student,
  StudentEnrollmentType,
  StudentGender,
  StudentNote,
  StudentNoteTagKey,
  StudentRole,
  StudentSocialStatus,
  StudentStatus,
} from '../types';
import {
  BEHAVIOR_TYPE_MAP,
  calculateAgeFromDob,
  composeKhmerLocation,
  CONDUCT_GRADE_OPTIONS,
  ENROLLMENT_TYPE_OPTIONS,
  formatIsoDobToDmy,
  getStudentPrimaryContactPhone,
  OCCUPATION_OPTIONS,
  resolveStudentAvatarUrl,
  sanitizeStoredPhotoUrl,
  SCORE_PERIODS,
  SOCIAL_STATUS_OPTIONS,
} from '../utils/constants';
import {
  AnalyzedStudentImport,
  analyzeSchoolStudentExcelImport,
  downloadStudentExcelTemplate,
  exportStudentsToExcel,
} from '../utils/excelHelper';
import { StudentImportConflictModal } from './StudentImportConflictModal';
import { SaveStudentNoteInput, StudentNotesModal } from './StudentNotesModal';
import {
  getNoteDisplayLabel,
  getNoteSummaryByStudent,
  getNoteTagMeta,
  STUDENT_NOTE_TAGS,
} from '../utils/studentNotes';
import { calculatePeriodResults } from '../utils/grading';
import { deleteUploadedMediaUrls, processAndUploadImage } from '../utils/imageHelper';
import { OfficialSchoolHeader } from './OfficialSchoolHeader';
import { StudentAccessCardsPanel } from './StudentAccessCardsPanel';
import { StudentPortalView } from './StudentPortalView';
import { AvatarCropModal } from './ui/AvatarCropModal';
import { CambodiaAddressSelector } from './ui/CambodiaAddressSelector';
import { PhotoViewerModal } from './ui/PhotoViewerModal';
import { AppCombobox, AppDatePicker, AppSelect } from './ui/SystemControls';
import {
  compareSortValues,
  getNextSortState,
  SortHeaderButton,
  SortState,
} from './ui/TableSortHeader';

type StudentSortKey =
  | 'order'
  | 'class'
  | 'code'
  | 'name'
  | 'gender'
  | 'dob'
  | 'address'
  | 'origin'
  | 'phone'
  | 'role'
  | 'status';

interface StudentsViewProps {
  db: AppDatabase;
  activeClass?: Classroom;
  session: ActiveSession;
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  cloudSyncError?: string | null;
  onUpdateOwnStudent?: (updated: Student) => Promise<boolean> | void;
  editLocked?: boolean;
  editLockedReason?: string;
  onOpenSeatingChart?: () => void;
  onSaveStudent: (student: Student) => void;
  onBulkAddStudents: (students: Student[]) => void;
  onBulkImportStudentsAndClasses?: (
    newClasses: Classroom[],
    newStudents: Student[],
    updatedStudents?: Student[]
  ) => void;
  onDeleteStudent: (studentId: string) => void;
  onUpdateClassroom: (classroom: Classroom) => void;
  onSaveBehaviorLog: (log: BehaviorLog) => void;
  onDeleteBehaviorLog: (logId: string) => void;
  onBulkUpdateStudentPins?: (updates: Array<{ studentId: string; loginPin: string }>) => void;
  studentNotes?: StudentNote[];
  onSaveStudentNote?: (input: SaveStudentNoteInput) => Promise<boolean>;
  onDeleteStudentNote?: (note: StudentNote) => Promise<boolean>;
  notesMissingTable?: boolean;
  notesReadOnly?: boolean;
}

const ROLES: StudentRole[] = [
  'សិស្សធម្មតា',
  'ប្រធានថ្នាក់',
  'អនុប្រធានទី១',
  'អនុប្រធានទី២',
  'ប្រធានក្រុម',
  'ហិរញ្ញិកថ្នាក់',
];

export const StudentsView: React.FC<StudentsViewProps> = ({
  db,
  activeClass,
  session,
  saveStatus = 'saved',
  cloudSyncError = null,
  onUpdateOwnStudent,
  editLocked = false,
  editLockedReason = '',
  onOpenSeatingChart,
  onSaveStudent,
  onBulkAddStudents,
  onBulkImportStudentsAndClasses,
  onDeleteStudent,
  onUpdateClassroom,
  onSaveBehaviorLog,
  onDeleteBehaviorLog,
  onBulkUpdateStudentPins,
  studentNotes = [],
  onSaveStudentNote,
  onDeleteStudentNote,
  notesMissingTable = false,
  notesReadOnly = false,
}) => {
  const isAdmin = session.role === 'admin';
  const isTeacher = session.role === 'teacher';
  const isHomeroom = isAdmin || isTeacher;
  const isStudent = session.role === 'student';
  const isGuest = session.role === 'guest';
  const isLeaderRole = session.role === 'class_leader';
  const canEditSeating = isHomeroom || isLeaderRole;
  const isPresident = isLeaderRole || isStudent || isGuest;
  const teacherHomeroomId = isTeacher
    ? db.teachers.find((t) => t.id === session.accountId)?.homeroomClassId || ''
    : '';

  const [subTab, setSubTab] = useState<'directory' | 'seating' | 'cards' | 'my_profile'>(
    isStudent ? 'my_profile' : 'directory'
  );
  const [displayMode, setDisplayMode] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'table' : 'cards'
  );
  const [selectedScopeClassId, setSelectedScopeClassId] = useState<string>('');
  const [pendingImport, setPendingImport] = useState<AnalyzedStudentImport | null>(null);
  const [importFeedback, setImportFeedback] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | StudentGender>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StudentStatus>('កំពុងសិក្សា');
  const [studentSort, setStudentSort] = useState<SortState<StudentSortKey>>({
    key: 'order',
    dir: 'asc',
  });

  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [showGuardianFields, setShowGuardianFields] = useState<boolean>(false);
  const [viewingStudent, setViewingStudent] = useState<Student | null>(null);
  const [showProfileGuardian, setShowProfileGuardian] = useState<boolean>(false);
  const [noteTagFilter, setNoteTagFilter] = useState<'all' | 'has_note' | 'no_note' | StudentNoteTagKey>('all');
  const [notesModalStudent, setNotesModalStudent] = useState<Student | null>(null);

  const noteSummaryMap = useMemo(
    () => (isHomeroom ? getNoteSummaryByStudent(studentNotes) : new Map()),
    [isHomeroom, studentNotes]
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropPending, setCropPending] = useState<{ source: File | string; title: string } | null>(null);
  const sessionPhotoUploadsRef = useRef<Set<string>>(new Set());
  const [photoViewer, setPhotoViewer] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

  const discardSessionStudentUploads = (keepUrl?: string) => {
    const keep = (keepUrl || '').trim();
    const toDelete = Array.from(sessionPhotoUploadsRef.current).filter((u) => u && u !== keep);
    sessionPhotoUploadsRef.current.clear();
    if (toDelete.length > 0) {
      void deleteUploadedMediaUrls(toDelete);
    }
  };

  const closeStudentEditModal = () => {
    stopCamera();
    discardSessionStudentUploads();
    setEditingStudent(null);
  };

  // Behavior log inline form inside viewingStudent modal
  const [behForm, setBehForm] = useState<{
    type: BehaviorLog['type'];
    title: string;
    description: string;
  }>({ type: 'praise', title: '', description: '' });

  // Camera capture state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const excelInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Seating chart selection
  const [selectedSeatKey, setSelectedSeatKey] = useState<string | null>(null);

  const classMap = useMemo(
    () => new Map(db.classes.map((c) => [c.id, c])),
    [db.classes]
  );

  const currentTeacher = useMemo(
    () => (isTeacher ? db.teachers.find((t) => t.id === session.accountId) : undefined),
    [isTeacher, db.teachers, session.accountId]
  );

  const allowedClasses = useMemo(() => {
    if (isAdmin) return db.classes;
    if (isPresident) {
      const targetId = session.assignedClassIds[0] || activeClass?.id;
      return db.classes.filter((c) => c.id === targetId);
    }
    const allowedIds = new Set<string>([
      ...session.assignedClassIds,
      ...(currentTeacher?.homeroomClassId ? [currentTeacher.homeroomClassId] : []),
      ...(currentTeacher?.teachingClassIds || []),
      ...(currentTeacher?.assignedClassIds || []),
    ]);
    const list = db.classes.filter(
      (c) => allowedIds.has(c.id) || c.homeroomTeacherId === session.accountId
    );
    if (list.length === 0 && activeClass) return [activeClass];
    const hrId = currentTeacher?.homeroomClassId;
    if (!hrId) return list;
    return [...list].sort((a, b) => (a.id === hrId ? -1 : b.id === hrId ? 1 : 0));
  }, [isAdmin, isPresident, db.classes, currentTeacher, session, activeClass]);

  const defaultScopeClassId = useMemo(() => {
    if (isPresident) return allowedClasses[0]?.id || activeClass?.id || '';
    if (
      isTeacher &&
      currentTeacher?.homeroomClassId &&
      allowedClasses.some((c) => c.id === currentTeacher.homeroomClassId)
    ) {
      return currentTeacher.homeroomClassId;
    }
    if (activeClass?.id && allowedClasses.some((c) => c.id === activeClass.id)) {
      return activeClass.id;
    }
    return allowedClasses[0]?.id || 'all';
  }, [isPresident, isTeacher, currentTeacher?.homeroomClassId, allowedClasses, activeClass?.id]);

  const prevAccountScopeRef = useRef(`${session.role}:${session.accountId}:${db.activeAcademicYearId}`);
  const prevActiveClassIdRef = useRef(activeClass?.id || '');

  useEffect(() => {
    const scopeKey = `${session.role}:${session.accountId}:${db.activeAcademicYearId}`;
    if (prevAccountScopeRef.current !== scopeKey) {
      prevAccountScopeRef.current = scopeKey;
      prevActiveClassIdRef.current = activeClass?.id || '';
      setSelectedScopeClassId('');
      return;
    }
    const nextActiveId = activeClass?.id || '';
    if (nextActiveId && prevActiveClassIdRef.current !== nextActiveId) {
      prevActiveClassIdRef.current = nextActiveId;
      setSelectedScopeClassId(nextActiveId);
    }
  }, [session.role, session.accountId, db.activeAcademicYearId, activeClass?.id]);

  const effectiveScopeClassId = useMemo(() => {
    if (isPresident) return allowedClasses[0]?.id || activeClass?.id || '';
    if (selectedScopeClassId === 'all') return 'all';
    if (selectedScopeClassId && allowedClasses.some((c) => c.id === selectedScopeClassId)) {
      return selectedScopeClassId;
    }
    return defaultScopeClassId;
  }, [isPresident, allowedClasses, activeClass?.id, selectedScopeClassId, defaultScopeClassId]);

  const scopedClassIdsSet = useMemo(
    () => new Set(allowedClasses.map((c) => c.id)),
    [allowedClasses]
  );

  const scopedAllStudents = useMemo(
    () => db.students.filter((s) => scopedClassIdsSet.has(s.classId)),
    [db.students, scopedClassIdsSet]
  );

  const classStudents = useMemo(() => {
    if (effectiveScopeClassId === 'all') return scopedAllStudents;
    return scopedAllStudents.filter((s) => s.classId === effectiveScopeClassId);
  }, [scopedAllStudents, effectiveScopeClassId]);

  const seatingClass = useMemo(() => {
    if (effectiveScopeClassId !== 'all') {
      return classMap.get(effectiveScopeClassId) || activeClass || allowedClasses[0];
    }
    return activeClass || allowedClasses[0];
  }, [effectiveScopeClassId, classMap, activeClass, allowedClasses]);

  const seatingStudents = useMemo(
    () => (seatingClass ? db.students.filter((s) => s.classId === seatingClass.id) : []),
    [db.students, seatingClass]
  );

  const handleStudentSort = (key: StudentSortKey) => {
    setStudentSort((prev) => getNextSortState(prev, key, 'asc'));
  };

  const studentOrderMap = useMemo(
    () => new Map(classStudents.map((s, index) => [s.id, index])),
    [classStudents]
  );

  const filteredStudents = useMemo(() => {
    const matched = classStudents.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (genderFilter !== 'all' && s.gender !== genderFilter) return false;
      if (isHomeroom && noteTagFilter !== 'all') {
        const sum = noteSummaryMap.get(s.id);
        if (noteTagFilter === 'has_note' && !sum) return false;
        if (noteTagFilter === 'no_note' && sum) return false;
        if (
          noteTagFilter !== 'has_note' &&
          noteTagFilter !== 'no_note' &&
          sum?.latest.tagKey !== noteTagFilter
        ) {
          return false;
        }
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const clsName = (classMap.get(s.classId)?.name || '').toLowerCase();
      return (
        s.fullNameKh.toLowerCase().includes(q) ||
        s.fullNameEn.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        clsName.includes(q) ||
        (s.bemisCode || '').toLowerCase().includes(q) ||
        (!isPresident &&
          getStudentPrimaryContactPhone(s).toLowerCase().includes(q))
      );
    });

    if (studentSort.key === 'order' && studentSort.dir === 'asc') {
      return matched;
    }

    const roleOrderMap = new Map<string, number>(ROLES.map((r, i) => [r, i]));
    const getSortValue = (stu: Student, key: StudentSortKey): string | number | null => {
      switch (key) {
        case 'order':
          return studentOrderMap.get(stu.id) ?? 0;
        case 'class':
          return classMap.get(stu.classId)?.name || '';
        case 'code':
          return stu.studentCode || '';
        case 'name':
          return stu.fullNameKh || stu.fullNameEn || '';
        case 'gender':
          return stu.gender || '';
        case 'dob':
          return stu.dob || '';
        case 'address':
          return composeKhmerLocation(
            stu.addrVillage,
            stu.addrCommune,
            stu.addrDistrict,
            stu.address,
            stu.addrProvince
          );
        case 'origin':
          return `${stu.previousGrade || ''} ${stu.previousSchool || ''}`.trim();
        case 'phone':
          return getStudentPrimaryContactPhone(stu);
        case 'role':
          return roleOrderMap.get(stu.role) ?? 99;
        case 'status':
          return stu.status || '';
      }
    };

    const useNumericString =
      studentSort.key === 'code' || studentSort.key === 'class' || studentSort.key === 'phone';

    return [...matched].sort((a, b) =>
      compareSortValues(
        getSortValue(a, studentSort.key),
        getSortValue(b, studentSort.key),
        studentSort.dir,
        {
          numericString: useNumericString,
          tieBreaker: () =>
            compareSortValues(a.fullNameKh, b.fullNameKh, 'asc', {
              tieBreaker: () => (studentOrderMap.get(a.id) ?? 0) - (studentOrderMap.get(b.id) ?? 0),
            }),
        }
      )
    );
  }, [
    classStudents,
    statusFilter,
    genderFilter,
    searchQuery,
    isPresident,
    isHomeroom,
    noteTagFilter,
    noteSummaryMap,
    classMap,
    studentSort,
    studentOrderMap,
  ]);

  const startViewStudent = (stu: Student) => {
    setViewingStudent(stu);
    setShowProfileGuardian(Boolean(stu.hasGuardian || stu.guardianName));
  };

  const startEditStudent = (stu: Student) => {
    setEditingStudent({
      ...stu,
      pobProvince: stu.pobProvince || '',
      pobVillage: stu.pobVillage || '',
      pobCommune: stu.pobCommune || '',
      pobDistrict: stu.pobDistrict || '',
      addrProvince: stu.addrProvince || '',
      addrVillage: stu.addrVillage || '',
      addrCommune: stu.addrCommune || '',
      addrDistrict: stu.addrDistrict || '',
      studentPhone: stu.studentPhone || '',
      fatherPhone: stu.fatherPhone || '',
      motherPhone: stu.motherPhone || '',
      guardianName: stu.guardianName || '',
      guardianGender: stu.guardianGender || 'ស្រី',
      guardianJob: stu.guardianJob || '',
      previousGrade: stu.previousGrade || '',
      otherNotes: stu.otherNotes || '',
    });
    setShowGuardianFields(Boolean(stu.hasGuardian || stu.guardianName));
  };

  const openCreateStudent = () => {
    const defaultCls =
      (effectiveScopeClassId !== 'all' ? classMap.get(effectiveScopeClassId) : undefined) ||
      activeClass ||
      allowedClasses[0];
    if (!defaultCls) {
      setImportFeedback('សូមបង្កើតថ្នាក់រៀន ឬនាំចូល Excel សិស្សសរុបជាមុនសិន មុនពេលបន្ថែមសិស្សដោយដៃ។');
      return;
    }
    const nextNum = classStudents.length + 1;
    const prefix = defaultCls.classCode.replace(/^KS-/, '') || 'ST';
    const code = `${prefix}-${String(nextNum).padStart(3, '0')}`;
    setShowGuardianFields(false);
    setEditingStudent({
      id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      classId: defaultCls.id,
      studentCode: code,
      bemisCode: '',
      fullNameKh: '',
      fullNameEn: '',
      gender: 'ស្រី',
      dob: '',
      pob: '',
      pobProvince: '',
      pobDistrict: '',
      pobCommune: '',
      pobVillage: '',
      address: '',
      addrProvince: '',
      addrDistrict: '',
      addrCommune: '',
      addrVillage: '',
      studentPhone: '',
      nationality: 'ខ្មែរ',
      ethnicity: 'ខ្មែរ',
      photoUrl: '',
      role: 'សិស្សធម្មតា',
      fatherName: '',
      fatherJob: '',
      fatherPhone: '',
      motherName: '',
      motherJob: '',
      motherPhone: '',
      hasGuardian: false,
      guardianName: '',
      guardianGender: 'ស្រី',
      guardianJob: '',
      guardianPhone: '',
      telegram: '',
      socialStatus: 'ធម្មតា',
      enrollmentType: 'ឡើងថ្នាក់',
      previousGrade: '',
      previousSchool: db.settings.schoolName || '',
      otherNotes: '',
      statusDate: '',
      statusReason: '',
      conductGrade: 'ល្អណាស់',
      healthNotes: '',
      behaviorNotes: '',
      status: 'កំពុងសិក្សា',
    });
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: 480, height: 480 },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 100);
    } catch {
      alert('មិនអាចបើកកាមេរ៉ាបានទេ សូមជ្រើសរើសរូបភាពពីឯកសារជំនួសវិញ។');
    }
  };

  const captureCameraFrame = () => {
    if (!videoRef.current || !editingStudent) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const rawUrl = canvas.toDataURL('image/jpeg', 0.92);
      setCropPending({
        source: rawUrl,
        title: editingStudent.fullNameKh || 'កាត់រូបភាពសិស្ស',
      });
    }
    stopCamera();
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingStudent) return;
    setCropPending({
      source: file,
      title: editingStudent.fullNameKh || 'កាត់រូបភាពសិស្ស',
    });
  };

  const handleSaveStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent || !editingStudent.fullNameKh.trim()) return;
    const finalPhoto = sanitizeStoredPhotoUrl(editingStudent.photoUrl);

    const composedPob = composeKhmerLocation(
      editingStudent.pobVillage,
      editingStudent.pobCommune,
      editingStudent.pobDistrict,
      editingStudent.pob,
      editingStudent.pobProvince
    );
    const composedAddress = composeKhmerLocation(
      editingStudent.addrVillage,
      editingStudent.addrCommune,
      editingStudent.addrDistrict,
      editingStudent.address,
      editingStudent.addrProvince
    );

    onSaveStudent({
      ...editingStudent,
      fullNameKh: editingStudent.fullNameKh.trim(),
      fullNameEn: editingStudent.fullNameEn.trim().toUpperCase(),
      pob: composedPob,
      address: composedAddress,
      hasGuardian: showGuardianFields,
      photoUrl: finalPhoto,
    });
    discardSessionStudentUploads(finalPhoto);
    stopCamera();
    setEditingStudent(null);
  };

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const fallbackClassId =
        isAdmin || effectiveScopeClassId === 'all' ? undefined : effectiveScopeClassId;
      const result = await analyzeSchoolStudentExcelImport(
        file,
        db.classes,
        db.students,
        db.settings,
        { fallbackClassId }
      );
      if (result.totalParsedRows === 0) {
        setImportFeedback('រកមិនឃើញទិន្នន័យសិស្សនៅក្នុងឯកសារ Excel នេះទេ។');
        return;
      }
      if (result.conflicts.length > 0) {
        setPendingImport(result);
        return;
      }
      if (result.newStudents.length === 0) {
        setImportFeedback(
          result.skippedNoClassCount > 0
            ? 'សូមបំពេញជួរឈរ "ថ្នាក់ទី(បច្ចុប្បន្ន)" ដូចជា 7A, 10C នៅក្នុង Excel ដើម្បីឲ្យប្រព័ន្ធបែងថ្នាក់ និងបង្កើតថ្នាក់ស្វ័យប្រវត្តិ!'
            : 'មិនមានសិស្សថ្មីត្រូវបន្ថែមទេ។'
        );
        return;
      }
      if (onBulkImportStudentsAndClasses) {
        onBulkImportStudentsAndClasses(result.newClassesToCreate, result.newStudents, []);
      } else {
        onBulkAddStudents(result.newStudents);
      }
      const summaryText = result.classSummary
        .map(
          (item) =>
            `${item.className}: ${item.count} នាក់${item.created ? ' (ថ្នាក់ថ្មី)' : ''}`
        )
        .join(' • ');
      setImportFeedback(
        `បាននាំចូលសិស្សថ្មី ${result.newStudents.length} នាក់${
          result.newClassesToCreate.length > 0
            ? ` និងបង្កើតថ្នាក់ថ្មី ${result.newClassesToCreate.length} ថ្នាក់ស្វ័យប្រវត្តិ`
            : ''
        } (${summaryText})`
      );
    } catch {
      setImportFeedback('មានបញ្ហាក្នុងការអានឯកសារ Excel សូមពិនិត្យទម្រង់គំរូ 28 ជួរ។');
    }
  };

  const handleAddBehaviorLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingStudent || !behForm.title.trim()) return;
    onSaveBehaviorLog({
      id: `beh_${Date.now()}`,
      classId: viewingStudent.classId,
      studentId: viewingStudent.id,
      date: new Date().toISOString().slice(0, 10),
      type: behForm.type,
      title: behForm.title.trim(),
      description: behForm.description.trim(),
      recordedBy: session.displayName,
    });
    setBehForm({ type: 'praise', title: '', description: '' });
  };

  // Seating chart helpers: 4 columns (ជួរឈរ), 2 students per desk (L/R), 6 to 9 rows
  const DESK_COLS = 4;
  const getSafeSeatingRows = (cls?: Classroom): number => {
    const raw = Math.floor(Number(cls?.seatingRows) || 6);
    return Math.max(6, Math.min(9, raw));
  };
  const getSeatOccupantId = (map: Record<string, string>, r: number, c: number, side: 'L' | 'R'): string => {
    const key = `${r}-${c}-${side}`;
    if (map[key]) return map[key];
    // Backwards compatibility with legacy single-seat `${r}-${c}` keys
    if (side === 'L' && map[`${r}-${c}`]) return map[`${r}-${c}`];
    return '';
  };
  const setSeatMapValue = (map: Record<string, string>, key: string, studentId: string) => {
    // Also clear matching legacy `${r}-${c}` when writing `${r}-${c}-L`
    const legacyMatch = key.match(/^(\d+-\d+)-L$/);
    if (legacyMatch && legacyMatch[1] in map) {
      delete map[legacyMatch[1]];
    }
    if (studentId) map[key] = studentId;
    else delete map[key];
  };

  const updateSeatingRowCount = (nextRows: number) => {
    if (!canEditSeating || !seatingClass) return;
    const clamped = Math.max(6, Math.min(9, Math.floor(nextRows)));
    onUpdateClassroom({
      ...seatingClass,
      seatingCols: DESK_COLS,
      seatingRows: clamped,
    });
    setSelectedSeatKey(null);
  };

  const clearAllSeats = () => {
    if (!canEditSeating || !seatingClass) return;
    if (!window.confirm(`លុបប្លង់តុថ្នាក់ ${seatingClass.name} ទាំងអស់មែនទេ?`)) return;
    onUpdateClassroom({
      ...seatingClass,
      seatingCols: DESK_COLS,
      seatingRows: getSafeSeatingRows(seatingClass),
      seatingMap: {},
    });
    setSelectedSeatKey(null);
  };

  const autoArrangeSeats = () => {
    if (!canEditSeating || !seatingClass) return;
    const active = seatingStudents.filter((s) => s.status === 'កំពុងសិក្សា');
    const rows = Math.max(6, Math.min(9, Math.ceil(active.length / (DESK_COLS * 2))));
    const map: Record<string, string> = {};
    active.forEach((stu, idx) => {
      const deskIdx = Math.floor(idx / 2);
      const side: 'L' | 'R' = idx % 2 === 0 ? 'L' : 'R';
      const r = Math.floor(deskIdx / DESK_COLS);
      if (r >= 9) return;
      const c = deskIdx % DESK_COLS;
      map[`${r}-${c}-${side}`] = stu.id;
    });
    onUpdateClassroom({
      ...seatingClass,
      seatingCols: DESK_COLS,
      seatingRows: rows,
      seatingMap: map,
    });
    setSelectedSeatKey(null);
  };

  const handleSeatClick = (seatKey: string) => {
    if (!canEditSeating || !seatingClass) return;
    if (!selectedSeatKey) {
      setSelectedSeatKey(seatKey);
      return;
    }
    if (selectedSeatKey === seatKey) {
      setSelectedSeatKey(null);
      return;
    }
    const nextMap = { ...(seatingClass.seatingMap || {}) };
    const resolveKeyVal = (k: string) => {
      if (nextMap[k]) return nextMap[k];
      const legacy = k.match(/^(\d+-\d+)-L$/);
      if (legacy && nextMap[legacy[1]]) return nextMap[legacy[1]];
      return '';
    };
    const firstStu = resolveKeyVal(selectedSeatKey);
    const secondStu = resolveKeyVal(seatKey);
    setSeatMapValue(nextMap, selectedSeatKey, secondStu);
    setSeatMapValue(nextMap, seatKey, firstStu);
    onUpdateClassroom({
      ...seatingClass,
      seatingCols: DESK_COLS,
      seatingRows: getSafeSeatingRows(seatingClass),
      seatingMap: nextMap,
    });
    setSelectedSeatKey(null);
  };

  const assignStudentToSelectedSeat = (studentId: string) => {
    if (!canEditSeating || !selectedSeatKey || !seatingClass) return;
    const nextMap = { ...(seatingClass.seatingMap || {}) };
    if (studentId) {
      Object.keys(nextMap).forEach((k) => {
        if (nextMap[k] === studentId) delete nextMap[k];
      });
    }
    setSeatMapValue(nextMap, selectedSeatKey, studentId);
    onUpdateClassroom({
      ...seatingClass,
      seatingCols: DESK_COLS,
      seatingRows: getSafeSeatingRows(seatingClass),
      seatingMap: nextMap,
    });
    setSelectedSeatKey(null);
  };

  const studentById = useMemo(
    () => new Map(seatingStudents.map((s) => [s.id, s])),
    [seatingStudents]
  );

  const viewingInsights = useMemo(() => {
    if (!viewingStudent) return null;
    const studentClass = classMap.get(viewingStudent.classId);
    const sameClassStudents = db.students.filter((s) => s.classId === viewingStudent.classId);
    const attRecords = db.attendanceRecords.filter((r) => r.classId === viewingStudent.classId);
    const attCounts = { present: 0, permission: 0, absent: 0, late: 0 };
    attRecords.forEach((r) => {
      const st = r.entries[viewingStudent.id]?.status || 'present';
      attCounts[st] += 1;
    });

    const periodScores =
      isLeaderRole || isStudent || !studentClass
        ? []
        : (SCORE_PERIODS.map((p) => {
            const sheet = db.scoreSheets.find(
              (s) => s.classId === studentClass.id && s.periodId === p.id
            );
            if (!sheet) return null;
            const calc = calculatePeriodResults(studentClass, sameClassStudents, sheet);
            const row = calc.results.find((r) => r.student.id === viewingStudent.id);
            if (!row || !row.hasAnyScore) return null;
            return { period: p, row, scaleMax: calc.stats.scaleMax };
          }).filter(Boolean) as Array<{
            period: (typeof SCORE_PERIODS)[number];
            row: ReturnType<typeof calculatePeriodResults>['results'][number];
            scaleMax: number;
          }>);

    const behaviorLogs = db.behaviorLogs
      .filter((b) => b.studentId === viewingStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));

    return { attCounts, periodScores, behaviorLogs };
  }, [viewingStudent, db, classMap, isLeaderRole, isStudent]);

  const activeCount = classStudents.filter((s) => s.status === 'កំពុងសិក្សា').length;
  const activeFemaleCount = classStudents.filter(
    (s) => s.status === 'កំពុងសិក្សា' && s.gender === 'ស្រី'
  ).length;

  const currentScopeLabel =
    effectiveScopeClassId === 'all'
      ? isAdmin
        ? 'គ្រប់ថ្នាក់ក្នុងសាលា'
        : 'គ្រប់ថ្នាក់របស់ខ្ញុំ'
      : classMap.get(effectiveScopeClassId)?.name || activeClass?.name || 'ថ្នាក់រៀន';

  return (
    <div className="space-y-4">
      {importFeedback && (
        <div className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900 shadow-xs no-print">
          <div className="flex items-start gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="break-words">{importFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportFeedback('')}
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Header & Action Row */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between no-print">
        <div>
          <h1 className="font-moul text-base sm:text-lg text-slate-900">
            បញ្ជីសិស្ស និងប្លង់តុ ({currentScopeLabel})
          </h1>
          <p className="text-xs text-slate-500">
            កំពុងសិក្សា <strong className="text-slate-800">{activeCount} នាក់</strong> (ស្រី{' '}
            <strong className="text-pink-600">{activeFemaleCount}</strong>) • ផ្ទេរ/ឈប់{' '}
            <strong>{classStudents.length - activeCount}</strong>
            {effectiveScopeClassId === 'all' && allowedClasses.length > 0 && (
              <> • សរុប {allowedClasses.length} ថ្នាក់</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-2xl border border-slate-200 bg-white p-1">
            {isStudent && onUpdateOwnStudent && (
              <button
                onClick={() => setSubTab('my_profile')}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  subTab === 'my_profile' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" /> ព័ត៌មានផ្ទាល់ខ្លួន
              </button>
            )}
            <button
              onClick={() => setSubTab('directory')}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                subTab === 'directory' ? 'bg-indigo-600 text-white' : 'text-slate-600'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> បញ្ជីសិស្ស
            </button>
            <button
              onClick={() => {
                if (onOpenSeatingChart) onOpenSeatingChart();
                else setSubTab('seating');
              }}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                subTab === 'seating' ? 'bg-indigo-600 text-white' : 'text-slate-600'
              }`}
            >
              <Grid className="h-3.5 w-3.5" /> {onOpenSeatingChart ? 'ប្លង់តុ (2D/3D) →' : 'ប្លង់តុ'}
            </button>
            {onBulkUpdateStudentPins &&
              (isAdmin || (isTeacher && Boolean(teacherHomeroomId))) && (
                <button
                  onClick={() => setSubTab('cards')}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    subTab === 'cards' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" /> កូដ & កាតសិស្ស
                </button>
              )}
          </div>

          {isHomeroom && subTab === 'directory' && (
            <>
              <button
                onClick={openCreateStudent}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm active:scale-95 transition hover:bg-indigo-700"
              >
                <UserPlus className="h-4 w-4" /> បន្ថែមសិស្ស
              </button>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelImport}
                className="hidden"
              />
              <button
                onClick={() => excelInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 transition"
                title="បញ្ចូលសិស្សរួមពី Excel (បែងថ្នាក់ & ផ្ទៀងផ្ទាត់អត្តលេខស្ទួន)"
              >
                <Upload className="h-3.5 w-3.5" />{' '}
                {isAdmin ? 'Import សិស្សរួម (Excel)' : 'បន្ថែមសិស្ស Excel'}
              </button>
              <button
                onClick={() => downloadStudentExcelTemplate(currentScopeLabel)}
                className="inline-flex items-center gap-1 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 transition"
                title="ទាញយកគំរូ Excel 28 Fields"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> គំរូ 28
              </button>
              <button
                onClick={() => exportStudentsToExcel(filteredStudents, db.classes, currentScopeLabel)}
                className="inline-flex items-center gap-1 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition"
                title="នាំចេញបញ្ជីសិស្ស Excel"
              >
                <Download className="h-3.5 w-3.5" /> Export
              </button>
            </>
          )}
        </div>
      </div>

      {/* Role-Based Class Filter Pills (Default = Teacher Homeroom / Active Class; Never All by default) */}
      {!isPresident && allowedClasses.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 no-print">
          {allowedClasses.map((cls) => {
            const cnt = scopedAllStudents.filter((s) => s.classId === cls.id).length;
            const active = effectiveScopeClassId === cls.id;
            const isHrClass = isTeacher && currentTeacher?.homeroomClassId === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedScopeClassId(cls.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50'
                }`}
              >
                {isHrClass ? `⭐ ${cls.name}` : cls.name} <span className="opacity-75">({cnt})</span>
              </button>
            );
          })}
          {allowedClasses.length > 1 && (
            <button
              type="button"
              onClick={() => setSelectedScopeClassId('all')}
              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold whitespace-nowrap transition shrink-0 ${
                effectiveScopeClassId === 'all'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isAdmin ? 'គ្រប់ថ្នាក់ទាំងអស់' : 'គ្រប់ថ្នាក់របស់ខ្ញុំ'} ({scopedAllStudents.length})
            </button>
          )}
        </div>
      )}

      {/* ==================== STUDENT OWN PROFILE EDITOR SUB-TAB ==================== */}
      {subTab === 'my_profile' && isStudent && onUpdateOwnStudent && (
        <StudentPortalView
          db={db}
          studentId={session.accountId}
          saveStatus={saveStatus}
          cloudSyncError={cloudSyncError}
          onUpdateOwnStudent={onUpdateOwnStudent}
          onSignOut={async () => {}}
          embeddedProfileOnly
          editLocked={editLocked}
          editLockedReason={editLockedReason}
        />
      )}

      {/* ==================== DIRECTORY SUB-TAB ==================== */}
      {subTab === 'directory' && (
        <div className="space-y-3">
          {/* Mobile Search + Filter Bar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs space-y-2.5 no-print">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ស្វែងរកឈ្មោះ អត្តលេខ BEMIS..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs font-medium focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDisplayMode('cards')}
                  title="បង្ហាញជាកាត"
                  className={`rounded-lg p-1.5 ${
                    displayMode === 'cards' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('table')}
                  title="បង្ហាញជាតារាង"
                  className={`rounded-lg p-1.5 ${
                    displayMode === 'table' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
              {(['កំពុងសិក្សា', 'all', 'ផ្ទេរចេញ', 'ឈប់រៀន'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-indigo-900 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {st === 'all' ? 'ទាំងអស់' : st}
                </button>
              ))}
              <span className="text-slate-300">|</span>
              {(['all', 'ស្រី', 'ប្រុស'] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setGenderFilter(g)}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
                    genderFilter === g
                      ? 'bg-pink-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {g === 'all' ? 'គ្រប់ភេទ' : g}
                </button>
              ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 w-full sm:w-auto min-w-0">
                {isHomeroom && (
                  <AppSelect
                    value={noteTagFilter}
                    onChange={(v) =>
                      setNoteTagFilter(v as 'all' | 'has_note' | 'no_note' | StudentNoteTagKey)
                    }
                    title="តម្រងតាម Tag វាយតម្លៃ"
                    options={[
                      { value: 'all', label: 'Tag៖ ទាំងអស់' },
                      { value: 'has_note', label: 'មាន Note / Tag' },
                      { value: 'no_note', label: 'មិនទាន់មាន Note' },
                      ...STUDENT_NOTE_TAGS.map((t) => ({
                        value: t.key,
                        label: `Tag៖ ${t.label}`,
                      })),
                    ]}
                    className="w-full sm:w-auto max-w-full min-w-0 rounded-xl border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 no-print"
                  />
                )}
                <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
                <AppSelect
                  value={studentSort.key}
                  onChange={(v) => setStudentSort({ key: v as StudentSortKey, dir: 'asc' })}
                  title="តម្រៀបបញ្ជីសិស្ស"
                  options={[
                    { value: 'order', label: 'តម្រៀប៖ លំនាំដើម (ល.រ)' },
                    { value: 'name', label: 'តម្រៀប៖ គោត្តនាម និងនាម' },
                    { value: 'code', label: 'តម្រៀប៖ អត្តលេខ' },
                    { value: 'gender', label: 'តម្រៀប៖ ភេទ' },
                    { value: 'class', label: 'តម្រៀប៖ ថ្នាក់ទី' },
                    ...(isGuest
                      ? [{ value: 'address', label: 'តម្រៀប៖ ទីលំនៅបច្ចុប្បន្ន' }]
                      : [{ value: 'dob', label: 'តម្រៀប៖ ថ្ងៃកំណើត' }]),
                    ...(!isPresident
                      ? [
                          { value: 'origin', label: 'តម្រៀប៖ មកពីថ្នាក់/សាលា' },
                          { value: 'phone', label: 'តម្រៀប៖ ទូរស័ព្ទ' },
                        ]
                      : []),
                    { value: 'role', label: 'តម្រៀប៖ តួនាទី' },
                    { value: 'status', label: 'តម្រៀប៖ ស្ថានភាព' },
                  ]}
                  className="flex-1 min-w-0 sm:flex-none sm:w-auto max-w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700"
                />
                <button
                  type="button"
                  onClick={() =>
                    setStudentSort((prev) => ({
                      ...prev,
                      dir: prev.dir === 'asc' ? 'desc' : 'asc',
                    }))
                  }
                  title="ប្ដូរទិសដៅតម្រៀប (តូច→ធំ / ធំ→តូច)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-indigo-50 whitespace-nowrap shrink-0"
                >
                  {studentSort.dir === 'asc' ? '↑ តូច→ធំ' : '↓ ធំ→តូច'}
                </button>
                </div>
              </div>
            </div>
          </div>

          {/* Empty State / Cards / PC Table */}
          {filteredStudents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2.5">
              <p className="text-sm font-bold text-slate-700">
                {classStudents.length === 0
                  ? `មិនទាន់មានសិស្សនៅក្នុង ${currentScopeLabel} ទេ`
                  : 'រកមិនឃើញសិស្សដែលត្រូវនឹងការស្វែងរកទេ'}
              </p>
              <p className="text-xs text-slate-500">
                {classStudents.length === 0 && isHomeroom
                  ? 'ចុច «បន្ថែមសិស្ស» ឬ Import Excel ដើម្បីបញ្ចូលសិស្ស និងបង្កើតថ្នាក់ស្វ័យប្រវត្តិ។'
                  : 'សូមសាកល្បងផ្លាស់ប្ដូរពាក្យស្វែងរក ឬតម្រងខាងលើ។'}
              </p>
            </div>
          ) : displayMode === 'cards' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredStudents.map((stu, idx) => {
                const age = calculateAgeFromDob(stu.dob);
                const stuClassName = classMap.get(stu.classId)?.name || '—';
                return (
                  <div
                    key={stu.id}
                    className={`rounded-2xl border bg-white p-3.5 shadow-xs space-y-3 ${
                      stu.status !== 'កំពុងសិក្សា'
                        ? 'border-rose-200 bg-rose-50/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPhotoViewer({
                            src: resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender, idx),
                            title: stu.fullNameKh,
                            subtitle: `ថ្នាក់ ${stuClassName} • អត្តលេខ ${stu.studentCode || '—'}`,
                          });
                        }}
                        title="ចុចដើម្បីមើលរូបភាពធំ"
                        className="h-14 w-14 rounded-2xl overflow-hidden border border-slate-100 shadow-xs shrink-0 hover:ring-2 hover:ring-indigo-400 transition cursor-zoom-in"
                      >
                        <img
                          src={resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender, idx)}
                          alt={stu.fullNameKh}
                          className="h-full w-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-800 shrink-0">
                              {stuClassName}
                            </span>
                            <span className="text-[10px] font-bold text-slate-400 truncate">
                              #{idx + 1} • {stu.studentCode}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                              stu.status === 'កំពុងសិក្សា'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {stu.status}
                          </span>
                        </div>
                        <h3 className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                          {stu.fullNameKh}
                        </h3>
                        <p className="text-[11px] text-slate-500 truncate">
                          {stu.gender} {age ? `• ${age} ឆ្នាំ` : ''} • {stu.role}
                        </p>
                        {!isPresident && stu.socialStatus && stu.socialStatus !== 'ធម្មតា' && (
                          <span className="mt-1 inline-block rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            {stu.socialStatus}
                          </span>
                        )}
                        {isHomeroom && (() => {
                          const nSum = noteSummaryMap.get(stu.id);
                          if (!nSum) return null;
                          const nMeta = getNoteTagMeta(nSum.latest.tagKey);
                          const nLabel = getNoteDisplayLabel(nSum.latest);
                          return (
                            <button
                              type="button"
                              onClick={() => setNotesModalStudent(stu)}
                              className={`no-print mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold max-w-full hover:opacity-90 ${nMeta.badgeClass}`}
                              title="ចុចដើម្បីមើល/កត់ Note វាយតម្លៃ"
                            >
                              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${nMeta.dotClass}`} />
                              <span className="truncate max-w-[120px]">{nLabel}</span>
                              <span className="opacity-70 shrink-0">({nSum.count})</span>
                            </button>
                          );
                        })()}
                        {isGuest &&
                          composeKhmerLocation(
                            stu.addrVillage,
                            stu.addrCommune,
                            stu.addrDistrict,
                            stu.address,
                            stu.addrProvince
                          ) && (
                            <p className="mt-1 flex items-center gap-1 text-[10.5px] text-slate-600 truncate">
                              <MapPin className="h-3 w-3 text-emerald-500 shrink-0" />
                              <span className="truncate">
                                {composeKhmerLocation(
                                  stu.addrVillage,
                                  stu.addrCommune,
                                  stu.addrDistrict,
                                  stu.address,
                                  stu.addrProvince
                                )}
                              </span>
                            </p>
                          )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2.5">
                      <button
                        onClick={() => startViewStudent(stu)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
                      >
                        <Eye className="h-3.5 w-3.5" /> ប្រវត្តិរូប
                      </button>

                      {!isPresident && getStudentPrimaryContactPhone(stu) && (
                        <a
                          href={`tel:${getStudentPrimaryContactPhone(stu).replace(/\s+/g, '')}`}
                          className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-700"
                          title={getStudentPrimaryContactPhone(stu)}
                        >
                          <Phone className="h-3.5 w-3.5" /> ហៅ
                        </a>
                      )}

                      {isHomeroom && (
                        <>
                          <button
                            type="button"
                            onClick={() => setNotesModalStudent(stu)}
                            className="no-print relative rounded-xl border border-amber-200 bg-amber-50 p-2 text-amber-700 hover:bg-amber-100"
                            title="Note & Tag វាយតម្លៃ"
                          >
                            <StickyNote className="h-3.5 w-3.5" />
                            {(noteSummaryMap.get(stu.id)?.count || 0) > 0 && (
                              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[9px] font-bold text-white">
                                {noteSummaryMap.get(stu.id)?.count}
                              </span>
                            )}
                          </button>
                          <button
                            onClick={() => startEditStudent(stu)}
                            className="rounded-xl border border-indigo-200 bg-indigo-50 p-2 text-indigo-700"
                            title="កែប្រែ"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (window.confirm(`លុបសិស្ស "${stu.fullNameKh}" មែនទេ?`)) {
                                onDeleteStudent(stu.id);
                              }
                            }}
                            className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-600"
                            title="លុប"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Table View (PC Ergonomic Sticky Header Table) */
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="overflow-auto max-h-[68vh]">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="p-2.5 text-center w-14">
                        <SortHeaderButton
                          sortKey="order"
                          sortState={studentSort}
                          onSort={handleStudentSort}
                          label="ល.រ"
                        />
                      </th>
                      <th className="p-2.5 text-center w-22">
                        <SortHeaderButton
                          sortKey="class"
                          sortState={studentSort}
                          onSort={handleStudentSort}
                          label="ថ្នាក់ទី"
                        />
                      </th>
                      <th className="p-2.5 text-left">
                        <SortHeaderButton
                          sortKey="code"
                          sortState={studentSort}
                          onSort={handleStudentSort}
                          label="អត្តលេខ"
                          align="left"
                        />
                      </th>
                      <th className="p-2.5 text-left min-w-[190px]">
                        <SortHeaderButton
                          sortKey="name"
                          sortState={studentSort}
                          onSort={handleStudentSort}
                          label="គោត្តនាម និងនាម"
                          align="left"
                        />
                      </th>
                      <th className="p-2.5 text-center w-20">
                        <SortHeaderButton
                          sortKey="gender"
                          sortState={studentSort}
                          onSort={handleStudentSort}
                          label="ភេទ"
                        />
                      </th>
                      {!isGuest && (
                        <th className="p-2.5 text-left whitespace-nowrap">
                          <SortHeaderButton
                            sortKey="dob"
                            sortState={studentSort}
                            onSort={handleStudentSort}
                            label="ថ្ងៃកំណើត"
                            align="left"
                          />
                        </th>
                      )}
                      {isGuest && (
                        <th className="p-2.5 text-left min-w-[200px]">
                          <SortHeaderButton
                            sortKey="address"
                            sortState={studentSort}
                            onSort={handleStudentSort}
                            label="ទីលំនៅបច្ចុប្បន្ន"
                            align="left"
                          />
                        </th>
                      )}
                      {!isPresident && (
                        <th className="p-2.5 text-left min-w-[160px]">
                          <SortHeaderButton
                            sortKey="origin"
                            sortState={studentSort}
                            onSort={handleStudentSort}
                            label="មកពីថ្នាក់ / សាលា"
                            align="left"
                          />
                        </th>
                      )}
                      {!isPresident && (
                        <th className="p-2.5 text-left whitespace-nowrap">
                          <SortHeaderButton
                            sortKey="phone"
                            sortState={studentSort}
                            onSort={handleStudentSort}
                            label="ទូរស័ព្ទទំនាក់ទំនង"
                            align="left"
                          />
                        </th>
                      )}
                      <th className="p-2.5 text-left">
                        <SortHeaderButton
                          sortKey="role"
                          sortState={studentSort}
                          onSort={handleStudentSort}
                          label="តួនាទី"
                          align="left"
                        />
                      </th>
                      <th className="p-2.5 text-center w-36">
                        <SortHeaderButton
                          sortKey="status"
                          sortState={studentSort}
                          onSort={handleStudentSort}
                          label="សកម្មភាព"
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((stu, idx) => {
                      const clsName = classMap.get(stu.classId)?.name || '—';
                      return (
                        <tr
                          key={stu.id}
                          className={`hover:bg-indigo-50/40 transition ${
                            stu.status !== 'កំពុងសិក្សា' ? 'bg-rose-50/30' : ''
                          }`}
                        >
                          <td className="p-2.5 text-center text-slate-500 font-semibold">
                            {idx + 1}
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="inline-block rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-extrabold text-indigo-800 whitespace-nowrap">
                              {clsName}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {stu.studentCode}
                          </td>
                          <td className="p-2.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPhotoViewer({
                                    src: resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender, idx),
                                    title: stu.fullNameKh,
                                    subtitle: `ថ្នាក់ ${clsName} • អត្តលេខ ${stu.studentCode || '—'}`,
                                  });
                                }}
                                title="ចុចដើម្បីមើលរូបភាពធំ"
                                className="h-7 w-7 rounded-lg overflow-hidden border border-slate-200 shrink-0 hover:ring-2 hover:ring-indigo-400 transition cursor-zoom-in"
                              >
                                <img
                                  src={resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender, idx)}
                                  alt={stu.fullNameKh}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <p className="font-extrabold text-slate-900 truncate">
                                    {stu.fullNameKh}
                                  </p>
                                  {isHomeroom && (() => {
                                    const nSum = noteSummaryMap.get(stu.id);
                                    if (!nSum) return null;
                                    const nMeta = getNoteTagMeta(nSum.latest.tagKey);
                                    const nLabel = getNoteDisplayLabel(nSum.latest);
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => setNotesModalStudent(stu)}
                                        className={`no-print inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold max-w-[130px] hover:opacity-90 ${nMeta.badgeClass}`}
                                      >
                                        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${nMeta.dotClass}`} />
                                        <span className="truncate">{nLabel}</span>
                                        <span className="opacity-70 shrink-0">({nSum.count})</span>
                                      </button>
                                    );
                                  })()}
                                </div>
                                {stu.status !== 'កំពុងសិក្សា' && (
                                  <span className="text-[10px] font-bold text-rose-600">
                                    {stu.status}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="p-2.5 text-center">
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                                stu.gender === 'ស្រី'
                                  ? 'bg-pink-50 text-pink-700'
                                  : 'bg-sky-50 text-sky-700'
                              }`}
                            >
                              {stu.gender}
                            </span>
                          </td>
                          {!isGuest && (
                            <td className="p-2.5 whitespace-nowrap">
                              {formatIsoDobToDmy(stu.dob) || '—'}
                            </td>
                          )}
                          {isGuest && (
                            <td className="p-2.5 text-slate-600 max-w-[240px] truncate">
                              {composeKhmerLocation(
                                stu.addrVillage,
                                stu.addrCommune,
                                stu.addrDistrict,
                                stu.address,
                                stu.addrProvince
                              ) || '—'}
                            </td>
                          )}
                          {!isPresident && (
                            <td className="p-2.5 text-slate-600 max-w-[200px] truncate">
                              {stu.previousGrade ? `${stu.previousGrade} ` : ''}
                              {stu.previousSchool ? `(${stu.previousSchool})` : stu.previousGrade ? '' : '—'}
                            </td>
                          )}
                          {!isPresident && (
                            <td className="p-2.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                              {getStudentPrimaryContactPhone(stu) || '—'}
                            </td>
                          )}
                          <td className="p-2.5 whitespace-nowrap text-slate-600">{stu.role}</td>
                          <td className="p-2.5 text-center">
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={() => startViewStudent(stu)}
                                className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-200"
                              >
                                មើល
                              </button>
                              {isHomeroom && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setNotesModalStudent(stu)}
                                    className="no-print rounded-lg bg-amber-50 px-2 py-1 font-bold text-amber-700 hover:bg-amber-100"
                                    title="Note & Tag វាយតម្លៃ"
                                  >
                                    <StickyNote className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startEditStudent(stu)}
                                    className="rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700 hover:bg-indigo-100"
                                  >
                                    កែ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (window.confirm(`លុបសិស្ស "${stu.fullNameKh}" មែនទេ?`)) {
                                        onDeleteStudent(stu.id);
                                      }
                                    }}
                                    className="rounded-lg bg-rose-50 px-2 py-1 font-bold text-rose-600 hover:bg-rose-100"
                                    title="លុប"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== STUDENT ACCESS CARDS SUB-TAB ==================== */}
      {subTab === 'cards' &&
        onBulkUpdateStudentPins &&
        (() => {
          const cardsClass = isAdmin
            ? seatingClass || allowedClasses[0]
            : db.classes.find((c) => c.id === teacherHomeroomId);
          if (!cardsClass) {
            return (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-bold text-slate-600">
                មិនទាន់មានថ្នាក់ទទួលបន្ទុកសម្រាប់បង្កើតកាតសិស្សទេ។
              </div>
            );
          }
          return (
            <StudentAccessCardsPanel
              settings={db.settings}
              classroom={cardsClass}
              students={db.students}
              onBulkUpdatePins={onBulkUpdateStudentPins}
            />
          );
        })()}

      {/* ==================== SEATING CHART SUB-TAB ==================== */}
      {subTab === 'seating' && !seatingClass && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-bold text-slate-600">
          មិនទាន់មានថ្នាក់រៀនសម្រាប់រៀបប្លង់តុនៅឡើយទេ។
        </div>
      )}
      {subTab === 'seating' && seatingClass && (() => {
        const seatingRows = getSafeSeatingRows(seatingClass);
        const rawMap = seatingClass.seatingMap || {};
        const assignedIds = new Set<string>();
        for (let r = 0; r < seatingRows; r++) {
          for (let c = 0; c < DESK_COLS; c++) {
            const l = getSeatOccupantId(rawMap, r, c, 'L');
            const rr = getSeatOccupantId(rawMap, r, c, 'R');
            if (l) assignedIds.add(l);
            if (rr) assignedIds.add(rr);
          }
        }
        const activeSeatingStudents = seatingStudents.filter((s) => s.status === 'កំពុងសិក្សា');
        const unassignedCount = activeSeatingStudents.filter((s) => !assignedIds.has(s.id)).length;
        const totalCapacity = DESK_COLS * seatingRows * 2;
        const selectedSeatValue = selectedSeatKey
          ? rawMap[selectedSeatKey] ||
            (selectedSeatKey.match(/^(\d+-\d+)-L$/)
              ? rawMap[selectedSeatKey.replace(/-L$/, '')] || ''
              : '')
          : '';

        return (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4 print-area">
          <div className="print-only hidden">
            <OfficialSchoolHeader
              settings={db.settings}
              title={`ប្លង់តុអង្គុយសិស្ស ${seatingClass.name}`}
              subtitle={`បន្ទប់ ${seatingClass.roomNumber} • ៤ ជួរឈរ × ${seatingRows} ជួរដេក (១ តុ ២ នាក់) • ឆ្នាំសិក្សា ${seatingClass.academicYear}`}
            />
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between no-print">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-extrabold text-slate-800">
                {canEditSeating
                  ? `ប្លង់តុថ្នាក់ ${seatingClass.name}៖ ចុចលើកន្លែងអង្គុយ ២ ដើម្បីប្ដូរគ្នា ឬជ្រើសឈ្មោះសិស្សដាក់តុ`
                  : `ប្លង់តុអង្គុយក្នុងថ្នាក់ ${seatingClass.name}`}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-indigo-800">
                  ៤ ជួរ • ១ តុ ២ នាក់ • {seatingRows} ជួរដេក ({totalCapacity} កន្លែង)
                </span>
                <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-800">
                  បានរៀប {assignedIds.size}/{activeSeatingStudents.length} នាក់
                </span>
                {unassignedCount > 0 && (
                  <span className="rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800">
                    នៅសល់ {unassignedCount} នាក់
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEditSeating && (
                <>
                  <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                    <span className="px-1.5 text-[10.5px] font-bold text-slate-500">Rows:</span>
                    {[6, 7, 8, 9].map((rowOpt) => (
                      <button
                        key={rowOpt}
                        type="button"
                        onClick={() => updateSeatingRowCount(rowOpt)}
                        className={`rounded-lg px-2 py-1 text-[11px] font-extrabold transition ${
                          seatingRows === rowOpt
                            ? 'bg-indigo-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        {rowOpt}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={autoArrangeSeats}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Shuffle className="h-3.5 w-3.5" /> រៀបស្វ័យប្រវត្តិ
                  </button>
                  <button
                    type="button"
                    onClick={clearAllSeats}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> សម្អាត
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-indigo-900 py-2 text-center text-xs font-bold text-white">
            ក្ដារខៀន និងតុគ្រូ (មុខថ្នាក់)
          </div>

          {selectedSeatKey && canEditSeating && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-xs no-print">
              <span className="font-bold text-amber-900">ជ្រើសសិស្សដាក់កន្លែងនេះ៖</span>
              <AppSelect
                value={selectedSeatValue}
                onChange={(val) => assignStudentToSelectedSeat(val)}
                title="ជ្រើសសិស្សដាក់តុ"
                placeholder="— ទុកទំនេរ —"
                searchable
                allowClear
                options={[
                  { value: '', label: '— ទុកទំនេរ —' },
                  ...activeSeatingStudents.map((s) => ({
                    value: s.id,
                    label: s.fullNameKh,
                    subLabel: assignedIds.has(s.id) ? `${s.studentCode} • មានតុរួច` : s.studentCode,
                  })),
                ]}
                className="flex-1 min-w-[180px] rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-bold"
              />
              <button
                type="button"
                onClick={() => setSelectedSeatKey(null)}
                className="rounded-lg bg-white px-2.5 py-1.5 font-bold text-slate-600 border border-amber-200"
              >
                បិទ
              </button>
            </div>
          )}

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[680px] space-y-2">
              {/* 4 Column Headers */}
              <div className="grid grid-cols-4 gap-3 text-center">
                {[0, 1, 2, 3].map((colIdx) => (
                  <div
                    key={colIdx}
                    className="rounded-lg bg-slate-100 border border-slate-200 py-1 text-[11px] font-extrabold text-slate-700"
                  >
                    ជួរទី {colIdx + 1}
                  </div>
                ))}
              </div>

              {/* Rows 1..seatingRows (6–9), each row has 4 paired desks (2 students per desk) */}
              {Array.from({ length: seatingRows }).map((_, r) => (
                <div key={r} className="grid grid-cols-4 gap-3">
                  {Array.from({ length: DESK_COLS }).map((__, c) => {
                    const leftKey = `${r}-${c}-L`;
                    const rightKey = `${r}-${c}-R`;
                    const leftStu = (() => {
                      const id = getSeatOccupantId(rawMap, r, c, 'L');
                      return id ? studentById.get(id) : null;
                    })();
                    const rightStu = (() => {
                      const id = getSeatOccupantId(rawMap, r, c, 'R');
                      return id ? studentById.get(id) : null;
                    })();
                    const renderSeatHalf = (
                      seatKey: string,
                      stu: Student | null | undefined,
                      label: string
                    ) => {
                      const isSel = selectedSeatKey === seatKey;
                      return (
                        <button
                          key={seatKey}
                          type="button"
                          disabled={!canEditSeating}
                          onClick={() => handleSeatClick(seatKey)}
                          className={`flex flex-col items-center justify-center p-1.5 text-center min-h-[66px] min-w-0 transition ${
                            !canEditSeating ? 'cursor-default' : 'cursor-pointer hover:bg-indigo-50/70'
                          } ${
                            isSel
                              ? 'bg-amber-100 ring-2 ring-inset ring-amber-500'
                              : stu
                              ? 'bg-white'
                              : 'bg-slate-50/60'
                          }`}
                        >
                          {stu ? (
                            <>
                              <img
                                src={resolveStudentAvatarUrl(
                                  stu.photoUrl,
                                  stu.fullNameKh,
                                  stu.gender,
                                  r * 10 + c
                                )}
                                alt={stu.fullNameKh}
                                className="h-7 w-7 rounded-md object-cover mb-0.5 shrink-0"
                              />
                              <p className="text-[10.5px] font-bold text-slate-900 leading-tight line-clamp-1 w-full">
                                {stu.fullNameKh}
                              </p>
                            </>
                          ) : (
                            <span className="text-[9.5px] font-semibold text-slate-400">
                              {label}
                            </span>
                          )}
                        </button>
                      );
                    };

                    return (
                      <div
                        key={`${r}-${c}`}
                        className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-2xs"
                      >
                        <div className="border-b border-slate-200 bg-slate-50 px-2 py-0.5 text-center text-[9.5px] font-bold text-slate-500">
                          តុ {r + 1}
                        </div>
                        <div className="grid grid-cols-2 divide-x divide-slate-200">
                          {renderSeatHalf(leftKey, leftStu, 'ឆ្វេង')}
                          {renderSeatHalf(rightKey, rightStu, 'ស្ដាំ')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
        );
      })()}

      {/* ==================== MODAL: STUDENT DETAIL & BEHAVIOR LOG ==================== */}
      {viewingStudent && viewingInsights && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingStudent(null);
          }}
        >
          <div className="ks-modal-sheet max-w-xl rounded-t-3xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setPhotoViewer({
                      src: resolveStudentAvatarUrl(viewingStudent.photoUrl, viewingStudent.fullNameKh, viewingStudent.gender),
                      title: viewingStudent.fullNameKh,
                      subtitle: `ថ្នាក់ ${classMap.get(viewingStudent.classId)?.name || ''} • អត្តលេខ ${viewingStudent.studentCode || '—'}`,
                    })
                  }
                  title="ចុចដើម្បីមើលរូបភាពធំ"
                  className="h-16 w-16 rounded-2xl overflow-hidden border border-slate-200 shrink-0 hover:ring-2 hover:ring-indigo-400 transition cursor-zoom-in"
                >
                  <img
                    src={resolveStudentAvatarUrl(viewingStudent.photoUrl, viewingStudent.fullNameKh, viewingStudent.gender)}
                    alt={viewingStudent.fullNameKh}
                    className="h-full w-full object-cover"
                  />
                </button>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {viewingStudent.fullNameKh}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {viewingStudent.fullNameEn} • {viewingStudent.studentCode}
                    {viewingStudent.bemisCode ? ` • BEMIS: ${viewingStudent.bemisCode}` : ''}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      {viewingStudent.role}
                    </span>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      អាកប្បកិរិយា៖ {viewingStudent.conductGrade || 'ល្អណាស់'}
                    </span>
                    {!isPresident && viewingStudent.socialStatus && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        {viewingStudent.socialStatus}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setViewingStudent(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Attendance Quick Summary */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-emerald-50 p-2">
                <p className="text-[10px] text-emerald-700 font-bold">មករៀន</p>
                <p className="text-base font-extrabold text-emerald-800">{viewingInsights.attCounts.present}</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-2">
                <p className="text-[10px] text-amber-700 font-bold">ច្បាប់ (P)</p>
                <p className="text-base font-extrabold text-amber-800">{viewingInsights.attCounts.permission}</p>
              </div>
              <div className="rounded-xl bg-rose-50 p-2">
                <p className="text-[10px] text-rose-700 font-bold">អត់ច្បាប់ (A)</p>
                <p className="text-base font-extrabold text-rose-800">{viewingInsights.attCounts.absent}</p>
              </div>
              <div className="rounded-xl bg-indigo-50 p-2">
                <p className="text-[10px] text-indigo-700 font-bold">យឺត (L)</p>
                <p className="text-base font-extrabold text-indigo-800">{viewingInsights.attCounts.late}</p>
              </div>
            </div>

            {/* Address block visible to Guest & restricted viewers (explicitly requested by admin) */}
            {isPresident && (
              <div className="rounded-2xl bg-slate-50 p-3.5 text-xs space-y-1.5 text-slate-700">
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
              </div>
            )}

            {/* Private Info (Hidden from Class President / Student / Guest) */}
            {!isPresident && (
              <div className="rounded-2xl bg-slate-50 p-3.5 text-xs space-y-2 text-slate-700">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <p>
                    <strong>ថ្ងៃខែឆ្នាំកំណើត៖</strong> {formatIsoDobToDmy(viewingStudent.dob) || '—'}{' '}
                    {calculateAgeFromDob(viewingStudent.dob) ? (
                      <span className="font-bold text-indigo-700">
                        ({calculateAgeFromDob(viewingStudent.dob)} ឆ្នាំ)
                      </span>
                    ) : null}
                  </p>
                  <p>
                    <strong>ទូរស័ព្ទសិស្ស៖</strong>{' '}
                    {viewingStudent.studentPhone ? (
                      <a
                        href={`tel:${viewingStudent.studentPhone.replace(/\s+/g, '')}`}
                        className="font-bold text-indigo-700 underline"
                      >
                        {viewingStudent.studentPhone}
                      </a>
                    ) : (
                      '—'
                    )}
                  </p>
                </div>

                <p>
                  <strong>ថ្នាក់ទី(បច្ចុប្បន្ន)៖</strong>{' '}
                  {classMap.get(viewingStudent.classId)?.name || activeClass?.name || '—'}
                  {viewingStudent.previousGrade ? ` • មកពីថ្នាក់៖ ${viewingStudent.previousGrade}` : ''}
                  {viewingStudent.previousSchool ? ` • មកពីសាលា៖ ${viewingStudent.previousSchool}` : ''}
                  {viewingStudent.enrollmentType ? ` (${viewingStudent.enrollmentType})` : ''}
                </p>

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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-200/70">
                  <div>
                    <p>
                      <strong>ឪពុក៖</strong> {viewingStudent.fatherName || '—'} (
                      {viewingStudent.fatherJob || '—'})
                    </p>
                    {viewingStudent.fatherPhone && (
                      <p className="text-[11px]">
                        ទូរស័ព្ទ៖{' '}
                        <a
                          href={`tel:${viewingStudent.fatherPhone.replace(/\s+/g, '')}`}
                          className="font-bold text-indigo-700 underline"
                        >
                          {viewingStudent.fatherPhone}
                        </a>
                      </p>
                    )}
                  </div>
                  <div>
                    <p>
                      <strong>ម្ដាយ៖</strong> {viewingStudent.motherName || '—'} (
                      {viewingStudent.motherJob || '—'})
                    </p>
                    {viewingStudent.motherPhone && (
                      <p className="text-[11px]">
                        ទូរស័ព្ទ៖{' '}
                        <a
                          href={`tel:${viewingStudent.motherPhone.replace(/\s+/g, '')}`}
                          className="font-bold text-indigo-700 underline"
                        >
                          {viewingStudent.motherPhone}
                        </a>
                      </p>
                    )}
                  </div>
                </div>

                {/* Guardian Info Section with Show / Hide Toggle */}
                <div className="pt-1.5 border-t border-slate-200/70">
                  <button
                    type="button"
                    onClick={() => setShowProfileGuardian((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-50"
                  >
                    {showProfileGuardian ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    ព័ត៌មានអាណាព្យាបាល ({showProfileGuardian ? 'លាក់' : 'បង្ហាញ'})
                  </button>

                  {showProfileGuardian && (
                    <div className="mt-2 rounded-xl border border-indigo-100 bg-white p-2.5 space-y-1 text-[11px]">
                      <p>
                        <strong>អាណាព្យាបាល៖</strong> {viewingStudent.guardianName || '—'} •{' '}
                        <strong>ភេទ៖</strong> {viewingStudent.guardianGender || '—'} •{' '}
                        <strong>មុខរបរ៖</strong> {viewingStudent.guardianJob || '—'}
                      </p>
                      <p>
                        <strong>លេខទូរស័ព្ទ៖</strong>{' '}
                        {viewingStudent.guardianPhone ? (
                          <a
                            href={`tel:${viewingStudent.guardianPhone.replace(/\s+/g, '')}`}
                            className="font-bold text-indigo-700 underline"
                          >
                            {viewingStudent.guardianPhone}
                          </a>
                        ) : (
                          '—'
                        )}
                      </p>
                    </div>
                  )}
                </div>

                {viewingStudent.otherNotes && (
                  <p className="pt-1 border-t border-slate-200/70">
                    <strong>ផ្សេងៗ៖</strong> {viewingStudent.otherNotes}
                  </p>
                )}

                {viewingStudent.status !== 'កំពុងសិក្សា' && (
                  <p className="text-rose-700 font-semibold">
                    ស្ថានភាព៖ {viewingStudent.status} ({viewingStudent.statusDate}) —{' '}
                    {viewingStudent.statusReason}
                  </p>
                )}
              </div>
            )}

            {/* Academic History Summary (Hidden from Class President & Student) */}
            {!isLeaderRole && !isStudent && viewingInsights.periodScores.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-slate-800">លទ្ធផលសិក្សាឆ្នាំនេះ</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {viewingInsights.periodScores.map(({ period, row }) => (
                    <div
                      key={period.id}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <p className="text-[10px] font-bold text-slate-500">{period.shortLabel}</p>
                      <p className="font-extrabold text-indigo-900">
                        {row.average.toFixed(2)} • លេខ {row.rank} ({row.grade.letter})
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Student Notes & Quick Assessment Tags (Admin & Teacher only) */}
            {isHomeroom && (() => {
              const vSum = noteSummaryMap.get(viewingStudent.id);
              const vMeta = vSum ? getNoteTagMeta(vSum.latest.tagKey) : null;
              return (
                <div className="no-print space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5 min-w-0">
                      <StickyNote className="h-4 w-4 text-amber-600 shrink-0" />
                      <span className="truncate">Note & ការវាយតម្លៃសិស្ស</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => setNotesModalStudent(viewingStudent)}
                      className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 shrink-0"
                    >
                      កត់ Note / មើលទាំងអស់ ({vSum?.count || 0})
                    </button>
                  </div>
                  {vSum && vMeta ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${vMeta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${vMeta.dotClass}`} />
                          <span>{getNoteDisplayLabel(vSum.latest)}</span>
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">
                          ដោយ {vSum.latest.authorName || 'គ្រូបង្រៀន'}
                        </span>
                      </div>
                      {vSum.latest.content && (
                        <p className="text-xs text-slate-700 line-clamp-2 break-words">
                          {vSum.latest.content}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      មិនទាន់មាន Note វាយតម្លៃសម្រាប់សិស្សនេះទេ។
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Behavior & Discipline Log */}
            {!isPresident && (
              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <h4 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <MessageSquarePlus className="h-4 w-4 text-indigo-600" />
                  កំណត់ត្រាវិន័យ អាកប្បកិរិយា និងការប្រឹក្សា
                </h4>

                <form onSubmit={handleAddBehaviorLog} className="space-y-2 rounded-2xl bg-slate-50 p-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <AppSelect
                      value={behForm.type}
                      onChange={(val) =>
                        setBehForm({ ...behForm, type: val as BehaviorLog['type'] })
                      }
                      title="ប្រភេទកំណត់ត្រាវិន័យ"
                      options={[
                        { value: 'praise', label: 'សរសើរ / គំរូល្អ' },
                        { value: 'warning', label: 'ដាស់តឿន / វិន័យ' },
                        { value: 'parent_meeting', label: 'ជួបអាណាព្យាបាល' },
                        { value: 'counseling', label: 'ប្រឹក្សា / បំប៉ន' },
                      ]}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
                    />
                    <input
                      type="text"
                      required
                      value={behForm.title}
                      onChange={(e) => setBehForm({ ...behForm, title: e.target.value })}
                      placeholder="ចំណងជើងកំណត់ត្រា..."
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={behForm.description}
                      onChange={(e) => setBehForm({ ...behForm, description: e.target.value })}
                      placeholder="បរិយាយលម្អិត..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      បន្ថែម
                    </button>
                  </div>
                </form>

                {viewingInsights.behaviorLogs.length === 0 ? (
                  <p className="text-[11px] text-slate-400">មិនទាន់មានកំណត់ត្រាវិន័យនៅឡើយទេ។</p>
                ) : (
                  <div className="space-y-1.5">
                    {viewingInsights.behaviorLogs.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-white p-2.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                                BEHAVIOR_TYPE_MAP[b.type].badge
                              }`}
                            >
                              {BEHAVIOR_TYPE_MAP[b.type].label}
                            </span>
                            <span className="text-[10px] text-slate-400">{b.date}</span>
                          </div>
                          <p className="font-bold text-slate-800 mt-1">{b.title}</p>
                          {b.description && <p className="text-slate-600 text-[11px]">{b.description}</p>}
                        </div>
                        {isHomeroom && (
                          <button
                            onClick={() => onDeleteBehaviorLog(b.id)}
                            className="text-rose-400 hover:text-rose-600 p-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADD / EDIT STUDENT ==================== */}
      {editingStudent && isHomeroom && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeStudentEditModal();
            }
          }}
        >
          <form
            id="ks-student-edit-form"
            onSubmit={handleSaveStudentSubmit}
            className="ks-modal-card max-w-2xl rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl flex flex-col"
          >
            {/* Pinned Header */}
            <div className="shrink-0 flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 truncate">
                  ព័ត៌មានសិស្សវិទ្យាល័យ ({classMap.get(editingStudent.classId)?.name || currentScopeLabel})
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  បំពេញព័ត៌មានសិស្ស ប្រភព ទីកន្លែងកំណើត អាសយដ្ឋាន និងឪពុកម្ដាយ
                </p>
              </div>
              <button
                type="button"
                onClick={closeStudentEditModal}
                className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4">
              {/* Photo Upload / Camera */}
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <button
                  type="button"
                  onClick={() =>
                    setPhotoViewer({
                      src: resolveStudentAvatarUrl(
                        editingStudent.photoUrl,
                        editingStudent.fullNameKh || 'ស',
                        editingStudent.gender
                      ),
                      title: editingStudent.fullNameKh || 'រូបភាពសិស្ស',
                      subtitle: `អត្តលេខ ${editingStudent.studentCode || '—'}`,
                    })
                  }
                  title="ចុចដើម្បីមើលរូបភាពធំ"
                  className="h-14 w-14 rounded-2xl overflow-hidden border border-slate-200 shrink-0 hover:ring-2 hover:ring-indigo-400 transition cursor-zoom-in"
                >
                  <img
                    src={resolveStudentAvatarUrl(
                      editingStudent.photoUrl,
                      editingStudent.fullNameKh || 'ស',
                      editingStudent.gender
                    )}
                    alt="preview"
                    className="h-full w-full object-cover"
                  />
                </button>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
                  >
                    <Upload className="h-3.5 w-3.5" /> ជ្រើសរូបថត
                  </button>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-700"
                  >
                    <Camera className="h-3.5 w-3.5" /> ថតរូបផ្ទាល់
                  </button>
                  {editingStudent.photoUrl && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => {
                        const cur = (editingStudent.photoUrl || '').trim();
                        if (cur && sessionPhotoUploadsRef.current.has(cur)) {
                          sessionPhotoUploadsRef.current.delete(cur);
                          void deleteUploadedMediaUrls([cur]);
                        }
                        setEditingStudent((prev) => (prev ? { ...prev, photoUrl: '' } : prev));
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> លុបរូប
                    </button>
                  )}
                </div>
              </div>

              {cameraOpen && (
                <div className="rounded-2xl bg-slate-900 p-3 text-center space-y-2">
                  <video ref={videoRef} autoPlay playsInline className="mx-auto max-h-56 rounded-xl" />
                  <div className="flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={captureCameraFrame}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                    >
                      ថតយករូប
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="rounded-xl bg-slate-700 px-4 py-2 text-xs font-bold text-white"
                    >
                      បោះបង់
                    </button>
                  </div>
                </div>
              )}

              {/* 1. Core Identity: អត្តលេខ, គោត្តនាម និងនាម, ភេទ */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">អត្តលេខ *</label>
                  <input
                    type="text"
                    required
                    value={editingStudent.studentCode}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, studentCode: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div className="sm:col-span-2 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    គោត្តនាម និងនាម *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingStudent.fullNameKh}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, fullNameKh: e.target.value })
                    }
                    placeholder="ឧ. សុខ ចាន់ធីតា"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">ភេទ *</label>
                  <AppSelect
                    value={editingStudent.gender}
                    onChange={(val) =>
                      setEditingStudent({
                        ...editingStudent,
                        gender: val as StudentGender,
                      })
                    }
                    title="ជ្រើសភេទសិស្ស"
                    options={[
                      { value: 'ស្រី', label: 'ស្រី' },
                      { value: 'ប្រុស', label: 'ប្រុស' },
                    ]}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              {/* 2. DOB (ជ្រើស ឬវាយ dd/mm/yyyy), Auto Age, លេខទូរស័ព្ទសិស្ស */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-5 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    ថ្ងៃខែឆ្នាំកំណើត (ជ្រើស ឬវាយ dd/mm/yyyy)
                  </label>
                  <AppDatePicker
                    allowTextInput
                    value={editingStudent.dob}
                    onChange={(iso) => setEditingStudent({ ...editingStudent, dob: iso })}
                    title="ជ្រើសថ្ងៃខែឆ្នាំកំណើត"
                    placeholder="dd/mm/yyyy (ឧ. 14/05/2009)"
                  />
                </div>

                <div className="sm:col-span-3 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    អាយុ (Auto)
                  </label>
                  <div className="flex h-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 text-xs font-extrabold text-indigo-900">
                    {calculateAgeFromDob(editingStudent.dob) !== null
                      ? `${calculateAgeFromDob(editingStudent.dob)} ឆ្នាំ`
                      : '—'}
                  </div>
                </div>

                <div className="sm:col-span-4 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    លេខទូរស័ព្ទសិស្ស
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={editingStudent.studentPhone || ''}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, studentPhone: e.target.value })
                    }
                    placeholder="0xx xxx xxx"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* 3. ថ្នាក់ទី(បច្ចុប្បន្ន), មកពីថ្នាក់, មកពីសាលា, ប្រភព */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl bg-indigo-50/50 border border-indigo-100 p-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                    ថ្នាក់ទី(បច្ចុប្បន្ន) *
                  </label>
                  <AppSelect
                    value={editingStudent.classId}
                    onChange={(val) =>
                      setEditingStudent({
                        ...editingStudent,
                        classId: val,
                      })
                    }
                    title="ថ្នាក់ទី(បច្ចុប្បន្ន)"
                    options={db.classes.map((c) => ({
                      value: c.id,
                      label: c.name,
                      subLabel: c.gradeLevel,
                    }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1">មកពីថ្នាក់</label>
                  <input
                    type="text"
                    value={editingStudent.previousGrade || ''}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, previousGrade: e.target.value })
                    }
                    placeholder="ឧ. ១១A ឬ ថ្នាក់ទី ៦"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1">មកពីសាលា</label>
                  <input
                    type="text"
                    value={editingStudent.previousSchool || ''}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, previousSchool: e.target.value })
                    }
                    placeholder={db.settings.schoolName}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1">ប្រភព (ឡើង/ផ្ទេរ)</label>
                  <AppSelect
                    value={editingStudent.enrollmentType || 'ឡើងថ្នាក់'}
                    onChange={(val) =>
                      setEditingStudent({
                        ...editingStudent,
                        enrollmentType: val as StudentEnrollmentType,
                      })
                    }
                    title="ប្រភពសិស្ស"
                    options={ENROLLMENT_TYPE_OPTIONS.map((t) => ({ value: t, label: t }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              {/* 4. ទីកន្លែងកំណើត (ខេត្ត -> ស្រុក/ក្រុង/ខណ្ឌ -> ឃុំ/សង្កាត់ -> ភូមិ) */}
              <CambodiaAddressSelector
                title="ទីកន្លែងកំណើត (ខេត្ត → ស្រុក/ក្រុង → ឃុំ/សង្កាត់ → ភូមិ)"
                variant="indigo"
                value={{
                  province: editingStudent.pobProvince || '',
                  district: editingStudent.pobDistrict || '',
                  commune: editingStudent.pobCommune || '',
                  village: editingStudent.pobVillage || '',
                }}
                onChange={(loc) =>
                  setEditingStudent({
                    ...editingStudent,
                    pobProvince: loc.province,
                    pobDistrict: loc.district,
                    pobCommune: loc.commune,
                    pobVillage: loc.village,
                  })
                }
              />

              {/* 5. ទីលំនៅបច្ចុប្បន្ន (ខេត្ត -> ស្រុក/ក្រុង/ខណ្ឌ -> ឃុំ/សង្កាត់ -> ភូមិ) */}
              <CambodiaAddressSelector
                title="ទីលំនៅបច្ចុប្បន្ន (ខេត្ត → ស្រុក/ក្រុង → ឃុំ/សង្កាត់ → ភូមិ)"
                variant="emerald"
                value={{
                  province: editingStudent.addrProvince || '',
                  district: editingStudent.addrDistrict || '',
                  commune: editingStudent.addrCommune || '',
                  village: editingStudent.addrVillage || '',
                }}
                onChange={(loc) =>
                  setEditingStudent({
                    ...editingStudent,
                    addrProvince: loc.province,
                    addrDistrict: loc.district,
                    addrCommune: loc.commune,
                    addrVillage: loc.village,
                  })
                }
                rightAction={
                  <button
                    type="button"
                    onClick={() =>
                      setEditingStudent({
                        ...editingStudent,
                        addrProvince: editingStudent.pobProvince || '',
                        addrDistrict: editingStudent.pobDistrict || '',
                        addrCommune: editingStudent.pobCommune || '',
                        addrVillage: editingStudent.pobVillage || '',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-50"
                  >
                    <Copy className="h-3 w-3" /> ដូចទីកន្លែងកំណើត
                  </button>
                }
              />

              {/* 6. ព័ត៌មានឪពុក និងម្ដាយ (ឈ្មោះ, មុខរបរ Dropdown/វាយ, លេខទូរស័ព្ទ) */}
              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3">
                <p className="text-[11px] font-extrabold text-slate-800">ព័ត៌មានឪពុក និងម្ដាយ</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      ឈ្មោះឪពុក
                    </label>
                    <input
                      type="text"
                      value={editingStudent.fatherName}
                      onChange={(e) =>
                        setEditingStudent({ ...editingStudent, fatherName: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      មុខរបរឪពុក
                    </label>
                    <AppCombobox
                      value={editingStudent.fatherJob}
                      onChange={(val) => setEditingStudent({ ...editingStudent, fatherJob: val })}
                      presets={OCCUPATION_OPTIONS}
                      title="ជ្រើស ឬវាយមុខរបរឪពុក"
                      placeholder="ជ្រើស ឬវាយមុខរបរ..."
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      លេខទូរស័ព្ទឪពុក
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={editingStudent.fatherPhone || ''}
                      onChange={(e) =>
                        setEditingStudent({ ...editingStudent, fatherPhone: e.target.value })
                      }
                      placeholder="0xx xxx xxx"
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1.5 border-t border-slate-100">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      ឈ្មោះម្ដាយ
                    </label>
                    <input
                      type="text"
                      value={editingStudent.motherName}
                      onChange={(e) =>
                        setEditingStudent({ ...editingStudent, motherName: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      មុខរបរម្ដាយ
                    </label>
                    <AppCombobox
                      value={editingStudent.motherJob}
                      onChange={(val) => setEditingStudent({ ...editingStudent, motherJob: val })}
                      presets={OCCUPATION_OPTIONS}
                      title="ជ្រើស ឬវាយមុខរបរម្ដាយ"
                      placeholder="ជ្រើស ឬវាយមុខរបរ..."
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      លេខទូរស័ព្ទម្ដាយ
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={editingStudent.motherPhone || ''}
                      onChange={(e) =>
                        setEditingStudent({ ...editingStudent, motherPhone: e.target.value })
                      }
                      placeholder="0xx xxx xxx"
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* 7. អាណាព្យាបាល — ដាក់ជាជម្រើស លាក់/បង្ហាញ */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/45 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-amber-950">អាណាព្យាបាល</p>
                    <p className="text-[10px] text-amber-800">
                      ជម្រើសលាក់ / បង្ហាញ (សម្រាប់សិស្សស្នាក់នៅជាមួយអាណាព្យាបាល)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGuardianFields((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition shrink-0 ${
                      showGuardianFields
                        ? 'border-amber-400 bg-amber-500 text-white'
                        : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-50'
                    }`}
                  >
                    {showGuardianFields ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> លាក់
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" /> បង្ហាញ
                      </>
                    )}
                  </button>
                </div>

                {showGuardianFields && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1 border-t border-amber-200/70">
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        ឈ្មោះអាណាព្យាបាល
                      </label>
                      <input
                        type="text"
                        value={editingStudent.guardianName || ''}
                        onChange={(e) =>
                          setEditingStudent({ ...editingStudent, guardianName: e.target.value })
                        }
                        placeholder="ឈ្មោះអាណាព្យាបាល..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">ភេទ</label>
                      <AppSelect
                        value={editingStudent.guardianGender || 'ស្រី'}
                        onChange={(val) =>
                          setEditingStudent({
                            ...editingStudent,
                            guardianGender: val as StudentGender,
                          })
                        }
                        title="ភេទអាណាព្យាបាល"
                        options={[
                          { value: 'ស្រី', label: 'ស្រី' },
                          { value: 'ប្រុស', label: 'ប្រុស' },
                        ]}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">មុខរបរ</label>
                      <AppCombobox
                        value={editingStudent.guardianJob || ''}
                        onChange={(val) =>
                          setEditingStudent({ ...editingStudent, guardianJob: val })
                        }
                        presets={OCCUPATION_OPTIONS}
                        title="ជ្រើស ឬវាយមុខរបរអាណាព្យាបាល"
                        placeholder="ជ្រើស ឬវាយមុខរបរ..."
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        លេខទូរស័ព្ទ
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={editingStudent.guardianPhone}
                        onChange={(e) =>
                          setEditingStudent({ ...editingStudent, guardianPhone: e.target.value })
                        }
                        placeholder="0xx xxx xxx"
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 8. ផ្សេងៗ + Class Role / MoEYS Status */}
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">ផ្សេងៗ</label>
                  <textarea
                    rows={2}
                    value={editingStudent.otherNotes || ''}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, otherNotes: e.target.value })
                    }
                    placeholder="កំណត់សម្គាល់បន្ថែមផ្សេងៗ..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-100">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      តួនាទីក្នុងថ្នាក់
                    </label>
                    <AppSelect
                      value={editingStudent.role}
                      onChange={(val) =>
                        setEditingStudent({ ...editingStudent, role: val as StudentRole })
                      }
                      title="តួនាទីក្នុងថ្នាក់"
                      options={ROLES.map((r) => ({ value: r, label: r }))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      អាកប្បកិរិយា
                    </label>
                    <AppSelect
                      value={editingStudent.conductGrade || 'ល្អណាស់'}
                      onChange={(val) =>
                        setEditingStudent({
                          ...editingStudent,
                          conductGrade: val as ConductGrade,
                        })
                      }
                      title="វាយតម្លៃអាកប្បកិរិយា"
                      options={CONDUCT_GRADE_OPTIONS.map((c) => ({ value: c, label: c }))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      ស្ថានភាពសង្គម
                    </label>
                    <AppSelect
                      value={editingStudent.socialStatus || 'ធម្មតា'}
                      onChange={(val) =>
                        setEditingStudent({
                          ...editingStudent,
                          socialStatus: val as StudentSocialStatus,
                        })
                      }
                      title="ស្ថានភាពសង្គម"
                      options={SOCIAL_STATUS_OPTIONS.map((s) => ({ value: s, label: s }))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      ស្ថានភាពសិក្សា
                    </label>
                    <AppSelect
                      value={editingStudent.status}
                      onChange={(val) =>
                        setEditingStudent({
                          ...editingStudent,
                          status: val as StudentStatus,
                        })
                      }
                      title="ស្ថានភាពសិក្សា"
                      options={[
                        { value: 'កំពុងសិក្សា', label: 'កំពុងសិក្សា' },
                        { value: 'ផ្ទេរចេញ', label: 'ផ្ទេរចេញ' },
                        { value: 'ឈប់រៀន', label: 'ឈប់រៀន / បោះបង់' },
                      ]}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
                    />
                  </div>
                </div>

                {editingStudent.status !== 'កំពុងសិក្សា' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl bg-rose-50 p-2.5 border border-rose-200">
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-rose-700 mb-0.5">
                        ថ្ងៃផ្ទេរ/ឈប់
                      </label>
                      <AppDatePicker
                        value={editingStudent.statusDate || ''}
                        onChange={(iso) =>
                          setEditingStudent({ ...editingStudent, statusDate: iso })
                        }
                        title="ថ្ងៃផ្ទេរចេញ / ឈប់រៀន"
                        allowClear
                        className="w-full rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2 min-w-0">
                      <label className="block text-[10px] font-bold text-rose-700 mb-0.5">
                        មូលហេតុផ្ទេរចេញ / បោះបង់ការសិក្សា
                      </label>
                      <input
                        type="text"
                        value={editingStudent.statusReason || ''}
                        onChange={(e) =>
                          setEditingStudent({ ...editingStudent, statusReason: e.target.value })
                        }
                        className="w-full rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-400 mb-0.5">
                      អត្តលេខ BEMIS (បន្ថែម)
                    </label>
                    <input
                      type="text"
                      value={editingStudent.bemisCode || ''}
                      onChange={(e) =>
                        setEditingStudent({ ...editingStudent, bemisCode: e.target.value })
                      }
                      placeholder="KH-..."
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-400 mb-0.5">
                      ឈ្មោះអក្សរឡាតាំង (បន្ថែម)
                    </label>
                    <input
                      type="text"
                      value={editingStudent.fullNameEn}
                      onChange={(e) =>
                        setEditingStudent({ ...editingStudent, fullNameEn: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs uppercase"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Pinned Footer */}
            <div className="shrink-0 flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 rounded-b-3xl">
              <button
                type="button"
                onClick={closeStudentEditModal}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                form="ks-student-edit-form"
                className="flex-1 sm:flex-none rounded-xl bg-indigo-600 px-6 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-md hover:bg-indigo-700"
              >
                រក្សាទុកព័ត៌មានសិស្ស
              </button>
            </div>
          </form>
        </div>
      )}

      <StudentImportConflictModal
        open={Boolean(pendingImport)}
        analysis={pendingImport}
        onClose={() => setPendingImport(null)}
        onConfirmApply={({ newClassesToCreate, studentsToAdd, studentsToUpdate, summaryText }) => {
          if (onBulkImportStudentsAndClasses) {
            onBulkImportStudentsAndClasses(newClassesToCreate, studentsToAdd, studentsToUpdate);
          } else {
            onBulkAddStudents(studentsToAdd);
          }
          setPendingImport(null);
          setImportFeedback(summaryText);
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
        open={Boolean(cropPending)}
        source={cropPending?.source || null}
        title={cropPending?.title}
        saving={uploadingPhoto}
        onCancel={() => {
          if (!uploadingPhoto) setCropPending(null);
        }}
        onConfirm={async (croppedThumbDataUrl) => {
          if (!cropPending) return;
          setUploadingPhoto(true);
          try {
            const uploadedUrl = await processAndUploadImage(cropPending.source, {
              customThumbDataUrl: croppedThumbDataUrl,
            });
            if (/^https?:\/\//i.test(uploadedUrl)) {
              sessionPhotoUploadsRef.current.add(uploadedUrl);
            }
            setEditingStudent((prev) => {
              if (!prev) return prev;
              const prevTemp = (prev.photoUrl || '').trim();
              if (prevTemp && prevTemp !== uploadedUrl && sessionPhotoUploadsRef.current.has(prevTemp)) {
                sessionPhotoUploadsRef.current.delete(prevTemp);
                void deleteUploadedMediaUrls([prevTemp]);
              }
              return { ...prev, photoUrl: uploadedUrl };
            });
            setCropPending(null);
          } finally {
            setUploadingPhoto(false);
          }
        }}
      />

      {isHomeroom && notesModalStudent && onSaveStudentNote && onDeleteStudentNote && (
        <StudentNotesModal
          open={Boolean(notesModalStudent)}
          onClose={() => setNotesModalStudent(null)}
          student={notesModalStudent}
          classroom={classMap.get(notesModalStudent.classId) || activeClass || db.classes[0]}
          session={session}
          notes={studentNotes}
          defaultSource="students"
          onSaveNote={onSaveStudentNote}
          onDeleteNote={onDeleteStudentNote}
          readOnly={notesReadOnly}
          missingTable={notesMissingTable}
        />
      )}
    </div>
  );
};
