import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  LogOut,
  Save,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { AppDatabase, Student, StudentGender } from '../types';
import {
  calculateAgeFromDob,
  composeKhmerLocation,
  DAYS_OF_WEEK_KH,
  OCCUPATION_OPTIONS,
  resolveStudentAvatarUrl,
  resolveTimetableRowForSlot,
  TIMETABLE_PERIOD_ROWS,
} from '../utils/constants';
import { deleteUploadedMediaUrls, processAndUploadImage } from '../utils/imageHelper';
import { AvatarCropModal } from './ui/AvatarCropModal';
import { CambodiaAddressSelector } from './ui/CambodiaAddressSelector';
import { PhotoViewerModal } from './ui/PhotoViewerModal';
import { AppCombobox, AppDatePicker, AppSelect } from './ui/SystemControls';

interface StudentPortalViewProps {
  db: AppDatabase;
  studentId: string;
  saveStatus: 'idle' | 'saving' | 'saved' | 'dirty' | 'error';
  cloudSyncError: string | null;
  onUpdateOwnStudent: (updated: Student) => Promise<boolean> | void;
  onSignOut: () => Promise<void>;
  /** Renders only the full self-service profile editor card inside StudentsView */
  embeddedProfileOnly?: boolean;
  /** True when Admin has locked student self-edits (or academic year is locked) */
  editLocked?: boolean;
  editLockedReason?: string;
}

type PortalTab = 'profile' | 'results' | 'timetable';

function missingInputCls(val: string | undefined): string {
  return !(val || '').trim()
    ? 'border-amber-400 bg-amber-50/45 focus:border-amber-500'
    : 'border-slate-200 bg-white focus:border-emerald-500';
}

export const StudentPortalView: React.FC<StudentPortalViewProps> = ({
  db,
  studentId,
  saveStatus,
  cloudSyncError,
  onUpdateOwnStudent,
  onSignOut,
  embeddedProfileOnly = false,
  editLocked = false,
  editLockedReason = '',
}) => {
  const [tab, setTab] = useState<PortalTab>('profile');
  const student = useMemo(
    () => db.students.find((s) => s.id === studentId) || db.students[0],
    [db.students, studentId]
  );
  const classroom = useMemo(
    () => db.classes.find((c) => c.id === student?.classId) || db.classes[0],
    [db.classes, student?.classId]
  );
  const results = useMemo(() => db.studentResults || [], [db.studentResults]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const activeResult = useMemo(() => {
    if (results.length === 0) return null;
    if (selectedPeriodId) {
      return results.find((r) => r.periodId === selectedPeriodId) || results[results.length - 1];
    }
    return results[results.length - 1];
  }, [results, selectedPeriodId]);

  const [form, setForm] = useState<Student | null>(student || null);
  const [showGuardianFields, setShowGuardianFields] = useState<boolean>(() =>
    Boolean(
      student?.hasGuardian ||
        student?.guardianName ||
        student?.guardianPhone ||
        student?.guardianJob
    )
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropPending, setCropPending] = useState<File | string | null>(null);
  const sessionPhotoUploadsRef = useRef<Set<string>>(new Set());
  const [cameraOpen, setCameraOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [saveFailedNotice, setSaveFailedNotice] = useState('');
  const [photoViewer, setPhotoViewer] = useState<{ src: string; title: string; subtitle?: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (student) {
      setForm(student);
      if (student.hasGuardian || student.guardianName || student.guardianPhone) {
        setShowGuardianFields(true);
      }
    }
  }, [student?.id]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  const missingFieldLabels = useMemo(() => {
    if (!form) return [];
    const checks: Array<[string, string | undefined]> = [
      ['ថ្ងៃខែឆ្នាំកំណើត', form.dob],
      ['លេខទូរស័ព្ទសិស្ស', form.studentPhone],
      ['ខេត្ត/រាជធានីកំណើត', form.pobProvince],
      ['ស្រុក/ក្រុង/ខណ្ឌកំណើត', form.pobDistrict],
      ['ឃុំ/សង្កាត់កំណើត', form.pobCommune],
      ['ភូមិកំណើត', form.pobVillage],
      ['ខេត្ត/រាជធានីបច្ចុប្បន្ន', form.addrProvince],
      ['ស្រុក/ក្រុង/ខណ្ឌបច្ចុប្បន្ន', form.addrDistrict],
      ['ឃុំ/សង្កាត់បច្ចុប្បន្ន', form.addrCommune],
      ['ភូមិបច្ចុប្បន្ន', form.addrVillage],
      ['ឈ្មោះឪពុក', form.fatherName],
      ['មុខរបរឪពុក', form.fatherJob],
      ['លេខទូរស័ព្ទឪពុក', form.fatherPhone],
      ['ឈ្មោះម្ដាយ', form.motherName],
      ['មុខរបរម្ដាយ', form.motherJob],
      ['លេខទូរស័ព្ទម្ដាយ', form.motherPhone],
    ];
    return checks.filter(([, v]) => !(v || '').trim()).map(([label]) => label);
  }, [form]);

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

  if (!student || !classroom || !form) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="rounded-3xl bg-white p-6 shadow-md border border-slate-200 text-center space-y-3 max-w-sm">
          <p className="text-sm font-extrabold text-slate-800">មិនទាន់មានទិន្នន័យសិស្សទេ</p>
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

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      // ignore if camera denied
    }
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    setCropPending(dataUrl);
  };

  const handlePhotoFile = (file: File) => {
    setCropPending(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items || [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) {
          e.preventDefault();
          handlePhotoFile(f);
          break;
        }
      }
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editLocked || savingProfile) return;
    const pobComposed = composeKhmerLocation(
      form.pobVillage,
      form.pobCommune,
      form.pobDistrict,
      form.pob,
      form.pobProvince
    );
    const addrComposed = composeKhmerLocation(
      form.addrVillage,
      form.addrCommune,
      form.addrDistrict,
      form.address,
      form.addrProvince
    );

    const finalPhoto = (form.photoUrl || '').trim();
    const unusedTemp = Array.from(sessionPhotoUploadsRef.current).filter(
      (u) => u && u !== finalPhoto
    );
    sessionPhotoUploadsRef.current.clear();
    if (unusedTemp.length > 0) {
      void deleteUploadedMediaUrls(unusedTemp);
    }

    const updated: Student = {
      ...student,
      fullNameEn: form.fullNameEn,
      dob: form.dob,
      nationality: form.nationality || 'ខ្មែរ',
      ethnicity: form.ethnicity || 'ខ្មែរ',
      previousGrade: form.previousGrade || '',
      previousSchool: form.previousSchool || '',
      photoUrl: form.photoUrl,
      studentPhone: form.studentPhone,
      telegram: form.telegram,
      pobProvince: form.pobProvince || '',
      pobDistrict: form.pobDistrict || '',
      pobCommune: form.pobCommune || '',
      pobVillage: form.pobVillage || '',
      pob: pobComposed || form.pob || '',
      addrProvince: form.addrProvince || '',
      addrDistrict: form.addrDistrict || '',
      addrCommune: form.addrCommune || '',
      addrVillage: form.addrVillage || '',
      address: addrComposed || form.address || '',
      fatherName: form.fatherName,
      fatherJob: form.fatherJob,
      fatherPhone: form.fatherPhone,
      motherName: form.motherName,
      motherJob: form.motherJob,
      motherPhone: form.motherPhone,
      hasGuardian: Boolean(
        showGuardianFields || form.guardianName || form.guardianPhone || form.guardianJob
      ),
      guardianName: form.guardianName || '',
      guardianGender: form.guardianGender || 'ស្រី',
      guardianJob: form.guardianJob || '',
      guardianPhone: form.guardianPhone || '',
      healthNotes: form.healthNotes || '',
      // Keep loginPin untouched — students cannot change their own PIN
      loginPin: student.loginPin,
    };
    setSavedNotice('');
    setSaveFailedNotice('');
    setSavingProfile(true);
    try {
      const ok = await onUpdateOwnStudent(updated);
      if (ok === false) {
        setSaveFailedNotice('មិនទាន់អាចរក្សាទុកចូល Cloud បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត រួចចុចរក្សាទុកម្ដងទៀត។');
      } else {
        setSavedNotice('បានរក្សាទុកព័ត៌មានចូល Cloud រួចរាល់!');
        window.setTimeout(() => setSavedNotice(''), 3500);
      }
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className={embeddedProfileOnly ? 'space-y-4' : 'min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/30 to-indigo-50/40 pb-20 lg:pb-10'}>
      {/* Top Sticky Header (hidden when embedded in unified App Shell) */}
      {!embeddedProfileOnly && (
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md ks-safe-top-mobile no-print">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() =>
                setPhotoViewer({
                  src: resolveStudentAvatarUrl(student.photoUrl, student.fullNameKh, student.gender, 0),
                  title: student.fullNameKh,
                  subtitle: `ថ្នាក់ ${classroom.name} • អត្តលេខ ${student.studentCode || '—'}`,
                })
              }
              title="ចុចដើម្បីមើលរូបភាពធំ"
              className="rounded-xl overflow-hidden border border-emerald-200 hover:ring-2 hover:ring-emerald-400 transition shrink-0 cursor-zoom-in"
            >
              <img
                src={resolveStudentAvatarUrl(student.photoUrl, student.fullNameKh, student.gender, 0)}
                alt={student.fullNameKh}
                className="h-10 w-10 object-cover"
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-extrabold text-slate-900 truncate">{student.fullNameKh}</p>
                <span className="rounded-md bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-800 shrink-0">
                  សិស្ស • {classroom.name}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {db.settings.schoolName || 'Krou.Smart'} • អត្តលេខ៖ {student.studentCode || '—'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[10.5px] sm:text-[11px] font-bold ${
                saveStatus === 'error' || cloudSyncError
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : saveStatus === 'saving' || savingProfile
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : saveStatus === 'dirty'
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {saveStatus === 'saving' || savingProfile ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : saveStatus === 'error' || cloudSyncError ? (
                <AlertTriangle className="h-3 w-3" />
              ) : (
                <CheckCircle2 className="h-3 w-3" />
              )}
              <span className="hidden xs:inline sm:inline">
                {saveStatus === 'saving' || savingProfile
                  ? 'កំពុងរក្សាទុក...'
                  : saveStatus === 'error' || cloudSyncError
                  ? 'បរាជ័យ'
                  : saveStatus === 'dirty'
                  ? 'មិនទាន់រក្សាទុក'
                  : 'រួចរាល់'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ចាកចេញ</span>
            </button>
          </div>
        </div>
      </header>
      )}

      <div className={embeddedProfileOnly ? 'space-y-4' : 'max-w-4xl mx-auto p-3.5 sm:p-5 space-y-4'}>
        {!embeddedProfileOnly && cloudSyncError && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900">
            មិនទាន់រក្សាទុកបានទេ៖ {cloudSyncError}
          </div>
        )}
        {!embeddedProfileOnly && savedNotice && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Navigation Pills (hidden when embedded in unified App Shell) */}
        {!embeddedProfileOnly && (
        <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white p-1.5 border border-slate-200 shadow-2xs no-print">
          {(
            [
              { id: 'profile', label: 'ព័ត៌មានផ្ទាល់ខ្លួន', icon: User },
              { id: 'results', label: 'លទ្ធផលសិក្សា', icon: Award },
              { id: 'timetable', label: 'កាលវិភាគថ្នាក់', icon: CalendarDays },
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
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
        )}

        {/* ==================== TAB 1: OWN PROFILE (Matches Admin Student Modal) ==================== */}
        {(embeddedProfileOnly || tab === 'profile') && (
          <form
            onSubmit={handleSaveProfile}
            onPaste={handlePaste}
            className="rounded-3xl bg-white shadow-xs border border-slate-200 overflow-hidden"
          >
            {editLocked && (
              <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
                <Lock className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{editLockedReason || 'Admin បានបិទការកែប្រែព័ត៌មានសិស្សបណ្ដោះអាសន្ន (មើលបានប៉ុណ្ណោះ)។'}</span>
              </div>
            )}
            {/* Header matching Admin Student Modal */}
            <div className="border-b border-slate-100 px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  ព័ត៌មានសិស្សវិទ្យាល័យ ({classroom.name})
                </h2>
                <p className="text-[11px] text-slate-500">
                  សូមពិនិត្យ និងបំពេញព័ត៌មានណាដែលមិនទាន់មាន (ទីកន្លែងកំណើត អាសយដ្ឋាន និងឪពុកម្ដាយ)
                </p>
              </div>
              {missingFieldLabels.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-900 shrink-0">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  ខ្វះ {missingFieldLabels.length} ប្រអប់
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800 shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  បំពេញគ្រប់គ្រាន់
                </span>
              )}
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {missingFieldLabels.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-950">
                  <p className="font-extrabold">សូមបំពេញព័ត៌មានដែលមិនទាន់មាន (ប្រអប់ស៊ុមពណ៌លឿង)៖</p>
                  <p className="mt-0.5 text-amber-900 leading-relaxed">
                    {missingFieldLabels.join(' • ')}
                  </p>
                </div>
              )}

              {/* Photo Upload / Camera / Ctrl+V */}
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setPhotoViewer({
                        src: resolveStudentAvatarUrl(
                          form.photoUrl,
                          form.fullNameKh || 'ស',
                          form.gender
                        ),
                        title: form.fullNameKh,
                        subtitle: `ថ្នាក់ ${classroom.name} • អត្តលេខ ${student.studentCode || '—'}`,
                      })
                    }
                    title="ចុចដើម្បីមើលរូបភាពធំ"
                    className="block rounded-2xl overflow-hidden border border-slate-200 hover:ring-2 hover:ring-emerald-400 transition cursor-zoom-in"
                  >
                    <img
                      src={resolveStudentAvatarUrl(
                        form.photoUrl,
                        form.fullNameKh || 'ស',
                        form.gender
                      )}
                      alt="preview"
                      className="h-16 w-16 object-cover"
                    />
                  </button>
                  {uploadingPhoto && (
                    <div className="absolute inset-0 rounded-2xl bg-slate-900/50 flex items-center justify-center">
                      <Loader2 className="h-5 w-5 animate-spin text-white" />
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handlePhotoFile(f);
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Upload className="h-3.5 w-3.5" /> ជ្រើសរូបថត
                  </button>
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Camera className="h-3.5 w-3.5" /> ថតរូបផ្ទាល់
                  </button>
                  {form.photoUrl && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => {
                        const cur = (form.photoUrl || '').trim();
                        if (cur && sessionPhotoUploadsRef.current.has(cur)) {
                          sessionPhotoUploadsRef.current.delete(cur);
                          void deleteUploadedMediaUrls([cur]);
                        }
                        setForm((prev) => (prev ? { ...prev, photoUrl: '' } : prev));
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> លុបរូប
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-2.5 py-2 text-[10.5px] text-slate-500">
                    <ClipboardPaste className="h-3 w-3" /> Ctrl+V បិទភ្ជាប់រូប
                  </span>
                </div>
              </div>

              {cameraOpen && (
                <div className="rounded-2xl bg-slate-900 p-3 text-center space-y-2">
                  <video ref={videoRef} autoPlay playsInline className="mx-auto max-h-56 rounded-xl" />
                  <div className="flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void captureCameraFrame()}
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

              {/* 1. Core Identity (Read-only administrative fields + editable English name) */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                    <Lock className="h-3 w-3 text-slate-400" /> អត្តលេខ
                  </label>
                  <div className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold font-mono text-slate-700 truncate">
                    {student.studentCode || '—'}
                  </div>
                </div>
                <div className="sm:col-span-2 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                    <Lock className="h-3 w-3 text-slate-400" /> គោត្តនាម និងនាម
                  </label>
                  <div className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-extrabold text-slate-800 truncate">
                    {student.fullNameKh}
                  </div>
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                    <Lock className="h-3 w-3 text-slate-400" /> ភេទ
                  </label>
                  <div className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700">
                    {student.gender}
                  </div>
                </div>
              </div>

              {/* 2. DOB (Khmer Calendar AppDatePicker + dd/mm/yyyy), Auto Age, Phone, English Name, Telegram */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-5 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    ថ្ងៃខែឆ្នាំកំណើត (ជ្រើស ឬវាយ dd/mm/yyyy)
                  </label>
                  <AppDatePicker
                    allowTextInput
                    value={form.dob}
                    onChange={(iso) => setForm({ ...form, dob: iso })}
                    title="ជ្រើសថ្ងៃខែឆ្នាំកំណើត"
                    placeholder="dd/mm/yyyy (ឧ. 14/05/2009)"
                  />
                </div>
                <div className="sm:col-span-3 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    អាយុ (Auto)
                  </label>
                  <div className="flex h-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 text-xs font-extrabold text-indigo-900">
                    {calculateAgeFromDob(form.dob) !== null
                      ? `${calculateAgeFromDob(form.dob)} ឆ្នាំ`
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
                    value={form.studentPhone || ''}
                    onChange={(e) => setForm({ ...form, studentPhone: e.target.value })}
                    placeholder="0xx xxx xxx"
                    className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none ${missingInputCls(
                      form.studentPhone
                    )}`}
                  />
                </div>
                <div className="sm:col-span-6 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    ឈ្មោះអង់គ្លេស (English Name)
                  </label>
                  <input
                    type="text"
                    value={form.fullNameEn || ''}
                    onChange={(e) => setForm({ ...form, fullNameEn: e.target.value })}
                    placeholder="ឧ. SOK DARA"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-6 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Telegram
                  </label>
                  <input
                    type="text"
                    value={form.telegram || ''}
                    onChange={(e) => setForm({ ...form, telegram: e.target.value })}
                    placeholder="@username ឬលេខទូរស័ព្ទ"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* 3. Class (locked), មកពីថ្នាក់, មកពីសាលា, ប្រភព (locked) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl bg-indigo-50/50 border border-indigo-100 p-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1 flex items-center gap-1">
                    <Lock className="h-3 w-3 opacity-60" /> ថ្នាក់ទី(បច្ចុប្បន្ន)
                  </label>
                  <div className="rounded-xl border border-indigo-200/70 bg-white/70 px-2.5 py-2 text-xs font-extrabold text-indigo-950 truncate">
                    {classroom.name}
                  </div>
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1">មកពីថ្នាក់</label>
                  <input
                    type="text"
                    value={form.previousGrade || ''}
                    onChange={(e) => setForm({ ...form, previousGrade: e.target.value })}
                    placeholder="ឧ. ១១A ឬ ថ្នាក់ទី ៦"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1">មកពីសាលា</label>
                  <input
                    type="text"
                    value={form.previousSchool || ''}
                    onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                    placeholder={db.settings.schoolName}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-indigo-900 mb-1 flex items-center gap-1">
                    <Lock className="h-3 w-3 opacity-60" /> ប្រភព (ឡើង/ផ្ទេរ)
                  </label>
                  <div className="rounded-xl border border-indigo-200/70 bg-white/70 px-2.5 py-2 text-xs font-bold text-slate-700 truncate">
                    {student.enrollmentType || 'ឡើងថ្នាក់'}
                  </div>
                </div>
              </div>

              {/* 4. ទីកន្លែងកំណើត (Cambodia Gazetteer: ខេត្ត -> ស្រុក/ក្រុង -> ឃុំ/សង្កាត់ -> ភូមិ) */}
              <CambodiaAddressSelector
                title="ទីកន្លែងកំណើត (ខេត្ត → ស្រុក/ក្រុង → ឃុំ/សង្កាត់ → ភូមិ)"
                variant="indigo"
                value={{
                  province: form.pobProvince || '',
                  district: form.pobDistrict || '',
                  commune: form.pobCommune || '',
                  village: form.pobVillage || '',
                }}
                onChange={(loc) =>
                  setForm({
                    ...form,
                    pobProvince: loc.province,
                    pobDistrict: loc.district,
                    pobCommune: loc.commune,
                    pobVillage: loc.village,
                  })
                }
              />

              {/* 5. ទីលំនៅបច្ចុប្បន្ន (Cambodia Gazetteer + Copy from POB) */}
              <CambodiaAddressSelector
                title="ទីលំនៅបច្ចុប្បន្ន (ខេត្ត → ស្រុក/ក្រុង → ឃុំ/សង្កាត់ → ភូមិ)"
                variant="emerald"
                value={{
                  province: form.addrProvince || '',
                  district: form.addrDistrict || '',
                  commune: form.addrCommune || '',
                  village: form.addrVillage || '',
                }}
                onChange={(loc) =>
                  setForm({
                    ...form,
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
                      setForm({
                        ...form,
                        addrProvince: form.pobProvince || '',
                        addrDistrict: form.pobDistrict || '',
                        addrCommune: form.pobCommune || '',
                        addrVillage: form.pobVillage || '',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-50"
                  >
                    <Copy className="h-3 w-3" /> ដូចទីកន្លែងកំណើត
                  </button>
                }
              />

              {/* 6. ព័ត៌មានឪពុក និងម្ដាយ (AppCombobox មុខរបរ + លេខទូរស័ព្ទ) */}
              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3">
                <p className="text-[11px] font-extrabold text-slate-800">ព័ត៌មានឪពុក និងម្ដាយ</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      ឈ្មោះឪពុក
                    </label>
                    <input
                      type="text"
                      value={form.fatherName}
                      onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                      className={`w-full rounded-xl border px-2.5 py-2 text-xs focus:outline-none ${missingInputCls(
                        form.fatherName
                      )}`}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      មុខរបរឪពុក
                    </label>
                    <AppCombobox
                      value={form.fatherJob}
                      onChange={(val) => setForm({ ...form, fatherJob: val })}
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
                      value={form.fatherPhone || ''}
                      onChange={(e) => setForm({ ...form, fatherPhone: e.target.value })}
                      placeholder="0xx xxx xxx"
                      className={`w-full rounded-xl border px-2.5 py-2 text-xs focus:outline-none ${missingInputCls(
                        form.fatherPhone
                      )}`}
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
                      value={form.motherName}
                      onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                      className={`w-full rounded-xl border px-2.5 py-2 text-xs focus:outline-none ${missingInputCls(
                        form.motherName
                      )}`}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      មុខរបរម្ដាយ
                    </label>
                    <AppCombobox
                      value={form.motherJob}
                      onChange={(val) => setForm({ ...form, motherJob: val })}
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
                      value={form.motherPhone || ''}
                      onChange={(e) => setForm({ ...form, motherPhone: e.target.value })}
                      placeholder="0xx xxx xxx"
                      className={`w-full rounded-xl border px-2.5 py-2 text-xs focus:outline-none ${missingInputCls(
                        form.motherPhone
                      )}`}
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
                        value={form.guardianName || ''}
                        onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                        placeholder="ឈ្មោះអាណាព្យាបាល..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">ភេទ</label>
                      <AppSelect
                        value={form.guardianGender || 'ស្រី'}
                        onChange={(val) =>
                          setForm({ ...form, guardianGender: val as StudentGender })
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
                        value={form.guardianJob || ''}
                        onChange={(val) => setForm({ ...form, guardianJob: val })}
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
                        value={form.guardianPhone || ''}
                        onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                        placeholder="0xx xxx xxx"
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 8. សញ្ជាតិ / ជនជាតិ / សុខភាព + Read-only Administrative Status */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      សញ្ជាតិ
                    </label>
                    <input
                      type="text"
                      value={form.nationality || 'ខ្មែរ'}
                      onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      ជនជាតិ
                    </label>
                    <input
                      type="text"
                      value={form.ethnicity || 'ខ្មែរ'}
                      onChange={(e) => setForm({ ...form, ethnicity: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                      សុខភាព / កំណត់ចំណាំ
                    </label>
                    <input
                      type="text"
                      value={form.healthNotes || ''}
                      onChange={(e) => setForm({ ...form, healthNotes: e.target.value })}
                      placeholder="បើមានបញ្ហាសុខភាព..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
                    <p className="text-[9.5px] font-bold text-slate-500 flex items-center gap-1">
                      <Lock className="h-2.5 w-2.5" /> តួនាទីក្នុងថ្នាក់
                    </p>
                    <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">{student.role}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
                    <p className="text-[9.5px] font-bold text-slate-500 flex items-center gap-1">
                      <Lock className="h-2.5 w-2.5" /> អាកប្បកិរិយា
                    </p>
                    <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">
                      {student.conductGrade || 'ល្អណាស់'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
                    <p className="text-[9.5px] font-bold text-slate-500 flex items-center gap-1">
                      <Lock className="h-2.5 w-2.5" /> ស្ថានភាព
                    </p>
                    <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">{student.status}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
                    <p className="text-[9.5px] font-bold text-slate-500 flex items-center gap-1">
                      <Lock className="h-2.5 w-2.5" /> ស្ថានភាពសង្គម
                    </p>
                    <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">
                      {student.socialStatus || 'ធម្មតា'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Inline Save Feedback (visible on mobile right next to the button!) */}
              {(saveFailedNotice || cloudSyncError) && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900">
                  {saveFailedNotice || `មិនទាន់រក្សាទុកបានទេ៖ ${cloudSyncError}`}
                </div>
              )}
              {savedNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{savedNotice}</span>
                </div>
              )}

              {/* Pinned PIN-lock notice + Save Button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>
                    សិស្សមិនអាចប្តូរលេខសម្ងាត់ (PIN) ខ្លួនឯងបានទេ។ បើចង់ប្តូរ សូមទាក់ទងគ្រូបន្ទុកថ្នាក់ ឬ Admin។
                  </span>
                </p>
                <button
                  type="submit"
                  disabled={editLocked || savingProfile || uploadingPhoto}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-md hover:bg-emerald-700 disabled:opacity-60 shrink-0"
                >
                  {savingProfile ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>{savingProfile ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកព័ត៌មាន'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ==================== TAB 2: OWN ACADEMIC RESULTS ==================== */}
        {!embeddedProfileOnly && tab === 'results' && (
          <div className="space-y-4">
            {results.length === 0 || !activeResult ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-2 shadow-xs">
                <GraduationCap className="h-10 w-10 text-slate-300 mx-auto" />
                <p className="text-sm font-extrabold text-slate-700">មិនទាន់មានលទ្ធផលពិន្ទុទេ</p>
                <p className="text-xs text-slate-500">
                  គ្រូបន្ទុកថ្នាក់មិនទាន់បញ្ចូលពិន្ទុប្រចាំខែសម្រាប់ថ្នាក់ {classroom.name} ទេ។
                </p>
              </div>
            ) : (
              <>
                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      លទ្ធផលសិក្សារបស់ខ្ញុំ — {activeResult.periodLabel}
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      ថ្នាក់ {classroom.name} • បង្ហាញតែពិន្ទុផ្ទាល់ខ្លួនប៉ុណ្ណោះ
                    </p>
                  </div>
                  <div className="w-full sm:w-56 min-w-0">
                    <AppSelect
                      value={activeResult.periodId}
                      onChange={setSelectedPeriodId}
                      title="ជ្រើសខែ / ឆមាស"
                      options={results.map((r) => ({
                        value: r.periodId,
                        label: r.periodLabel,
                        subLabel: `មធ្យមភាគ ${r.average} • ចំណាត់ថ្នាក់ ${r.rank ?? '—'}`,
                      }))}
                      className="w-full rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-extrabold text-indigo-950"
                    />
                  </div>
                </div>

                {/* KPI Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                    <p className="text-[11px] font-bold text-indigo-700">មធ្យមភាគ</p>
                    <p className="text-xl font-black text-indigo-950 mt-0.5">{activeResult.average}</p>
                  </div>
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                    <p className="text-[11px] font-bold text-amber-800">ចំណាត់ថ្នាក់</p>
                    <p className="text-xl font-black text-amber-950 mt-0.5">
                      {activeResult.rank ?? '—'} / {activeResult.totalStudents}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <p className="text-[11px] font-bold text-emerald-800">និទ្ទេស</p>
                    <p className="text-xl font-black text-emerald-950 mt-0.5">
                      {activeResult.gradeLetter}{' '}
                      <span className="text-xs font-bold">({activeResult.gradeLabel})</span>
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                    <p className="text-[11px] font-bold text-slate-600">ពិន្ទុសរុប</p>
                    <p className="text-xl font-black text-slate-900 mt-0.5">
                      {activeResult.totalScore}
                    </p>
                    {activeResult.englishBonus > 0 && (
                      <p className="text-[10px] text-emerald-700 font-bold">
                        (ជាក់ស្តែង {activeResult.actualTotalScore} • +ENG {activeResult.englishBonus})
                      </p>
                    )}
                  </div>
                </div>

                {/* Subject Scores Table */}
                <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-xs">
                  <table className="min-w-full divide-y divide-slate-100 text-xs">
                    <thead className="bg-slate-50 text-[11px] font-extrabold text-slate-600">
                      <tr>
                        <th className="px-4 py-3 text-left">មុខវិជ្ជា</th>
                        <th className="px-4 py-3 text-center">ពិន្ទុអតិបរមា</th>
                        <th className="px-4 py-3 text-right">ពិន្ទុទទួលបាន</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeResult.subjects.map((sub) => (
                        <tr key={sub.id} className={sub.isSubComponentOf ? 'bg-slate-50/50' : ''}>
                          <td className="px-4 py-2.5 font-bold text-slate-800">
                            {sub.isSubComponentOf ? `↳ ${sub.name}` : sub.name}
                          </td>
                          <td className="px-4 py-2.5 text-center text-slate-500">{sub.maxScore}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-extrabold text-indigo-950">
                            {sub.score !== null ? sub.score : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {activeResult.comment && (
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs text-indigo-950">
                    <p className="font-extrabold mb-1">មតិយោបល់គ្រូបន្ទុកថ្នាក់៖</p>
                    <p className="leading-relaxed">{activeResult.comment}</p>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== TAB 3: CLASS TIMETABLE ==================== */}
        {!embeddedProfileOnly && tab === 'timetable' && (
          <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                កាលវិភាគថ្នាក់ {classroom.name}
              </h2>
              <span className="rounded-xl bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-bold text-indigo-800">
                {classroom.timetable.length} ម៉ោង/សប្ដាហ៍
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-[640px] w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-indigo-950 text-white">
                    <th className="border border-indigo-900 px-2 py-2.5 w-24">ម៉ោង</th>
                    {DAYS_OF_WEEK_KH.map((d) => (
                      <th key={d.id} className="border border-indigo-900 px-2 py-2.5">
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
                              className={`border border-slate-200 px-2 py-2 text-center align-middle ${
                                cell ? 'bg-white' : 'bg-slate-100/70'
                              }`}
                            >
                              {cell ? (
                                <div className="space-y-0.5">
                                  <p className="font-extrabold text-indigo-950 leading-tight">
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
      </div>

      <PhotoViewerModal
        open={Boolean(photoViewer)}
        src={photoViewer?.src || ''}
        title={photoViewer?.title}
        subtitle={photoViewer?.subtitle}
        onClose={() => setPhotoViewer(null)}
      />

      <AvatarCropModal
        open={Boolean(cropPending)}
        source={cropPending}
        title={form.fullNameKh || 'កាត់រូបភាពសិស្ស'}
        saving={uploadingPhoto}
        onCancel={() => {
          if (!uploadingPhoto) setCropPending(null);
        }}
        onConfirm={async (croppedThumbDataUrl) => {
          if (!cropPending) return;
          setUploadingPhoto(true);
          try {
            const url = await processAndUploadImage(cropPending, {
              customThumbDataUrl: croppedThumbDataUrl,
            });
            if (/^https?:\/\//i.test(url)) {
              sessionPhotoUploadsRef.current.add(url);
            }
            setForm((prev) => {
              if (!prev) return prev;
              const prevTemp = (prev.photoUrl || '').trim();
              if (prevTemp && prevTemp !== url && sessionPhotoUploadsRef.current.has(prevTemp)) {
                sessionPhotoUploadsRef.current.delete(prevTemp);
                void deleteUploadedMediaUrls([prevTemp]);
              }
              return { ...prev, photoUrl: url };
            });
            setCropPending(null);
          } finally {
            setUploadingPhoto(false);
          }
        }}
      />
    </div>
  );
};
