import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  GraduationCap,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  User,
} from 'lucide-react';
import { AppDatabase, Student } from '../types';
import {
  DAYS_OF_WEEK_KH,
  resolveStudentAvatarUrl,
  resolveTimetableRowForSlot,
  TIMETABLE_PERIOD_ROWS,
} from '../utils/constants';
import { processAndUploadImage } from '../utils/imageHelper';
import { AppSelect } from './ui/SystemControls';

interface StudentPortalViewProps {
  db: AppDatabase;
  studentId: string;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  cloudSyncError: string | null;
  onUpdateOwnStudent: (updated: Student) => void;
  onSignOut: () => Promise<void>;
}

type PortalTab = 'profile' | 'results' | 'timetable';

export const StudentPortalView: React.FC<StudentPortalViewProps> = ({
  db,
  studentId,
  saveStatus,
  cloudSyncError,
  onUpdateOwnStudent,
  onSignOut,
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
  const [newPin, setNewPin] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (student) setForm(student);
  }, [student?.id, student?.photoUrl, student?.studentPhone, student?.address]);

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

  const handlePhotoFile = async (file: File) => {
    setUploadingPhoto(true);
    try {
      const url = await processAndUploadImage(file, { squareCrop: true, maxSize: 320 });
      setForm((prev) => (prev ? { ...prev, photoUrl: url } : prev));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items || [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) {
          await handlePhotoFile(f);
          break;
        }
      }
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPin = newPin.replace(/\s+/g, '').trim();
    const updated: Student = {
      ...student,
      fullNameEn: form.fullNameEn,
      photoUrl: form.photoUrl,
      studentPhone: form.studentPhone,
      telegram: form.telegram,
      pob: form.pob,
      pobProvince: form.pobProvince,
      pobDistrict: form.pobDistrict,
      pobCommune: form.pobCommune,
      pobVillage: form.pobVillage,
      address: form.address,
      addrProvince: form.addrProvince,
      addrDistrict: form.addrDistrict,
      addrCommune: form.addrCommune,
      addrVillage: form.addrVillage,
      fatherName: form.fatherName,
      fatherJob: form.fatherJob,
      fatherPhone: form.fatherPhone,
      motherName: form.motherName,
      motherJob: form.motherJob,
      motherPhone: form.motherPhone,
      hasGuardian: form.hasGuardian,
      guardianName: form.guardianName,
      guardianGender: form.guardianGender,
      guardianJob: form.guardianJob,
      guardianPhone: form.guardianPhone,
      healthNotes: form.healthNotes,
      loginPin: cleanedPin || '',
    };
    onUpdateOwnStudent(updated);
    setNewPin('');
    setSavedNotice('បានផ្ញើការរក្សាទុកព័ត៌មានផ្ទាល់ខ្លួន!');
    window.setTimeout(() => setSavedNotice(''), 2800);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/30 to-indigo-50/40 pb-20 lg:pb-10">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md no-print">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={resolveStudentAvatarUrl(student.photoUrl, student.fullNameKh, student.gender, 0)}
              alt={student.fullNameKh}
              className="h-10 w-10 rounded-xl object-cover border border-emerald-200 shrink-0"
            />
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
              className={`hidden sm:inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                saveStatus === 'error' || cloudSyncError
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : saveStatus === 'saving'
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {saveStatus === 'saving' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : saveStatus === 'error' || cloudSyncError ? (
                <AlertTriangle className="h-3 w-3" />
              ) : (
                <CheckCircle2 className="h-3 w-3" />
              )}
              <span>
                {saveStatus === 'saving'
                  ? 'កំពុងរក្សាទុក...'
                  : saveStatus === 'error' || cloudSyncError
                  ? 'បរាជ័យ'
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

      <div className="max-w-5xl mx-auto p-4 sm:p-5 space-y-4">
        {cloudSyncError && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900">
            មិនទាន់រក្សាទុកបានទេ៖ {cloudSyncError}
          </div>
        )}
        {savedNotice && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Navigation Pills */}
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

        {/* ==================== TAB 1: OWN PROFILE ==================== */}
        {tab === 'profile' && (
          <form
            onSubmit={handleSaveProfile}
            onPaste={handlePaste}
            className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs"
          >
            {/* Read-only Identity Header */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-slate-100">
              <div className="relative self-start">
                <img
                  src={resolveStudentAvatarUrl(form.photoUrl, student.fullNameKh, student.gender, 0)}
                  alt={student.fullNameKh}
                  className="h-20 w-20 rounded-2xl object-cover border-2 border-emerald-200 shadow-xs"
                />
                {uploadingPhoto && (
                  <div className="absolute inset-0 rounded-2xl bg-slate-900/50 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-white" />
                  </div>
                )}
              </div>
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-extrabold text-slate-900">{student.fullNameKh}</h2>
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                    {student.role}
                  </span>
                  <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                    អត្តលេខ៖ {student.studentCode || '—'}
                  </span>
                  <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                    សីលធម៌៖ {student.conductGrade || 'ល្អណាស់'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePhotoFile(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-extrabold text-white"
                  >
                    <Camera className="h-3.5 w-3.5" /> ប្តូររូបថត
                  </button>
                  <span className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-2.5 py-1.5 text-[10.5px] text-slate-500">
                    <ClipboardPaste className="h-3 w-3" /> ឬ Ctrl+V បិទភ្ជាប់រូប
                  </span>
                </div>
              </div>
            </div>

            {/* Editable Personal Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">ឈ្មោះអង់គ្លេស (English Name)</label>
                <input
                  type="text"
                  value={form.fullNameEn || ''}
                  onChange={(e) => setForm({ ...form, fullNameEn: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">លេខទូរស័ព្ទសិស្ស</label>
                <input
                  type="text"
                  value={form.studentPhone || ''}
                  onChange={(e) => setForm({ ...form, studentPhone: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Telegram</label>
                <input
                  type="text"
                  value={form.telegram || ''}
                  onChange={(e) => setForm({ ...form, telegram: e.target.value })}
                  placeholder="@username ឬលេខទូរស័ព្ទ"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">សុខភាព / កំណត់ចំណាំផ្ទាល់ខ្លួន</label>
                <input
                  type="text"
                  value={form.healthNotes || ''}
                  onChange={(e) => setForm({ ...form, healthNotes: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {/* POB & Current Address */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5 text-xs">
              <p className="font-extrabold text-slate-800">ទីកន្លែងកំណើត & អាសយដ្ឋានបច្ចុប្បន្ន</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  placeholder="ភូមិកំណើត"
                  value={form.pobVillage || ''}
                  onChange={(e) => setForm({ ...form, pobVillage: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ឃុំ/សង្កាត់កំណើត"
                  value={form.pobCommune || ''}
                  onChange={(e) => setForm({ ...form, pobCommune: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ស្រុក/ក្រុង/ខណ្ឌកំណើត"
                  value={form.pobDistrict || ''}
                  onChange={(e) => setForm({ ...form, pobDistrict: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ខេត្ត/រាជធានីកំណើត"
                  value={form.pobProvince || ''}
                  onChange={(e) => setForm({ ...form, pobProvince: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ភូមិបច្ចុប្បន្ន"
                  value={form.addrVillage || ''}
                  onChange={(e) => setForm({ ...form, addrVillage: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ឃុំ/សង្កាត់បច្ចុប្បន្ន"
                  value={form.addrCommune || ''}
                  onChange={(e) => setForm({ ...form, addrCommune: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ស្រុក/ក្រុង/ខណ្ឌបច្ចុប្បន្ន"
                  value={form.addrDistrict || ''}
                  onChange={(e) => setForm({ ...form, addrDistrict: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ខេត្ត/រាជធានីបច្ចុប្បន្ន"
                  value={form.addrProvince || ''}
                  onChange={(e) => setForm({ ...form, addrProvince: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            {/* Parents / Guardian */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5 text-xs">
              <p className="font-extrabold text-slate-800">ព័ត៌មានឪពុកម្ដាយ & អាណាព្យាបាល</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  placeholder="ឈ្មោះឪពុក"
                  value={form.fatherName || ''}
                  onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="មុខរបរឪពុក"
                  value={form.fatherJob || ''}
                  onChange={(e) => setForm({ ...form, fatherJob: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="លេខទូរស័ព្ទឪពុក"
                  value={form.fatherPhone || ''}
                  onChange={(e) => setForm({ ...form, fatherPhone: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ឈ្មោះម្ដាយ"
                  value={form.motherName || ''}
                  onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="មុខរបរម្ដាយ"
                  value={form.motherJob || ''}
                  onChange={(e) => setForm({ ...form, motherJob: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="លេខទូរស័ព្ទម្ដាយ"
                  value={form.motherPhone || ''}
                  onChange={(e) => setForm({ ...form, motherPhone: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="ឈ្មោះអាណាព្យាបាល"
                  value={form.guardianName || ''}
                  onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="មុខរបរអាណាព្យាបាល"
                  value={form.guardianJob || ''}
                  onChange={(e) => setForm({ ...form, guardianJob: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="លេខទូរស័ព្ទអាណាព្យាបាល"
                  value={form.guardianPhone || ''}
                  onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            {/* Optional PIN change */}
            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-end">
              <div>
                <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                  <span>ប្តូរលេខកូដ PIN ផ្ទាល់ខ្លួន (ស្រេចចិត្ត)</span>
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="ទុកទំនេរ បើមិនចង់ប្តូរ PIN"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono focus:border-amber-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-md hover:bg-emerald-700"
              >
                <Save className="h-4 w-4" />
                <span>រក្សាទុកព័ត៌មានផ្ទាល់ខ្លួន</span>
              </button>
            </div>
          </form>
        )}

        {/* ==================== TAB 2: OWN ACADEMIC RESULTS ==================== */}
        {tab === 'results' && (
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
        {tab === 'timetable' && (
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
    </div>
  );
};
