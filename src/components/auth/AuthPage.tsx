import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Cloud,
  Crown,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  fetchPublicClasses,
  PublicClassOption,
  StaffRole,
} from '../../utils/staffClient';
import { AppSelect, AppSelectOption } from '../ui/SystemControls';

interface AuthPageProps {
  initialMode?: 'signin' | 'forgot' | 'recovery';
  intendedPath?: string;
  onAuthSuccess?: (targetPath?: string) => void;
}

type LoginTab = StaffRole | 'admin';

const ROLE_CARDS: Array<{
  id: StaffRole;
  label: string;
  shortDesc: string;
  icon: React.FC<{ className?: string }>;
  activeCls: string;
  iconBg: string;
  btnCls: string;
}> = [
  {
    id: 'teacher',
    label: 'គ្រូបង្រៀន',
    shortDesc: 'កូដ & PIN',
    icon: UserCheck,
    activeCls: 'border-indigo-500 bg-indigo-50/90 text-indigo-900 shadow-xs ring-2 ring-indigo-500/15',
    iconBg: 'bg-indigo-600 text-white',
    btnCls: 'bg-indigo-600 hover:bg-indigo-700',
  },
  {
    id: 'class_leader',
    label: 'ប្រធានថ្នាក់',
    shortDesc: 'ថ្នាក់ & PIN',
    icon: Shield,
    activeCls: 'border-amber-500 bg-amber-50/90 text-amber-950 shadow-xs ring-2 ring-amber-500/15',
    iconBg: 'bg-amber-500 text-white',
    btnCls: 'bg-amber-600 hover:bg-amber-700',
  },
  {
    id: 'student',
    label: 'សិស្ស',
    shortDesc: 'កាតសិស្ស',
    icon: GraduationCap,
    activeCls: 'border-emerald-500 bg-emerald-50/90 text-emerald-950 shadow-xs ring-2 ring-emerald-500/15',
    iconBg: 'bg-emerald-600 text-white',
    btnCls: 'bg-emerald-600 hover:bg-emerald-700',
  },
  {
    id: 'guest',
    label: 'ភ្ញៀវ',
    shortDesc: 'មើលប៉ុណ្ណោះ',
    icon: Eye,
    activeCls: 'border-sky-500 bg-sky-50/90 text-sky-950 shadow-xs ring-2 ring-sky-500/15',
    iconBg: 'bg-sky-600 text-white',
    btnCls: 'bg-sky-600 hover:bg-sky-700',
  },
];

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'signin',
  intendedPath = '/dashboard',
  onAuthSuccess,
}) => {
  const {
    isRecoveryMode,
    signInWithPassword,
    signInAsStaff,
    sendPasswordReset,
    updatePassword,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'forgot' | 'recovery'>(
    isRecoveryMode ? 'recovery' : initialMode
  );
  useEffect(() => {
    if (isRecoveryMode) setMode('recovery');
  }, [isRecoveryMode]);

  const [loginTab, setLoginTab] = useState<LoginTab>('teacher');
  const [classes, setClasses] = useState<PublicClassOption[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);
  const [classesError, setClassesError] = useState<string | null>(null);
  const [classesLoaded, setClassesLoaded] = useState(false);
  const [selectedClassKey, setSelectedClassKey] = useState('');

  const [staffUser, setStaffUser] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const needsClassPicker =
    mode === 'signin' &&
    (loginTab === 'class_leader' || loginTab === 'student' || loginTab === 'guest');

  const loadPublicClasses = useCallback(async () => {
    setClassesLoading(true);
    setClassesError(null);
    setClassesLoaded(true);
    try {
      const list = await fetchPublicClasses();
      setClasses(list);
    } catch (err) {
      setClassesError(
        err instanceof Error ? err.message : 'មិនអាចទាញបញ្ជីថ្នាក់រៀនបានទេ។'
      );
    } finally {
      setClassesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (needsClassPicker && !classesLoaded && !classesLoading) {
      void loadPublicClasses();
    }
  }, [needsClassPicker, classesLoaded, classesLoading, loadPublicClasses]);

  const selectedClass = useMemo(
    () =>
      classes.find((c) => `${c.ownerTeacherId}::${c.id}` === selectedClassKey) || null,
    [classes, selectedClassKey]
  );

  const uniqueSchoolsCount = useMemo(
    () => new Set(classes.map((c) => c.ownerTeacherId)).size,
    [classes]
  );

  const classOptions: AppSelectOption[] = useMemo(
    () =>
      classes.map((c) => ({
        value: `${c.ownerTeacherId}::${c.id}`,
        label: `ថ្នាក់ ${c.name}`,
        subLabel: [
          c.gradeLevel,
          c.roomNumber ? `បន្ទប់ ${c.roomNumber}` : '',
          c.academicYear,
          uniqueSchoolsCount > 1 ? c.schoolName : '',
        ]
          .filter(Boolean)
          .join(' • '),
        group: uniqueSchoolsCount > 1 ? c.schoolName || 'សាលា' : c.gradeLevel || 'ថ្នាក់រៀន',
      })),
    [classes, uniqueSchoolsCount]
  );

  const activeRoleCard = useMemo(
    () => ROLE_CARDS.find((r) => r.id === loginTab) || ROLE_CARDS[0],
    [loginTab]
  );

  const switchLoginTab = (next: LoginTab) => {
    setLoginTab(next);
    setStaffPin('');
    setPassword('');
    setShowPassword(false);
    setFeedback(null);
    if (next === 'teacher' || next === 'admin') {
      // keep selectedClassKey handy in case they switch back
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);

    try {
      if (mode === 'recovery') {
        if (password.length < 6) {
          throw new Error('ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៦ តួអក្សរ។');
        }
        if (password !== confirmPassword) {
          throw new Error('ពាក្យសម្ងាត់ទាំងពីរមិនត្រូវគ្នាទេ។');
        }
        await updatePassword(password);
        setFeedback({
          type: 'ok',
          text: 'បានកំណត់ពាក្យសម្ងាត់ថ្មីដោយជោគជ័យ! កំពុងបើកកម្មវិធី...',
        });
        onAuthSuccess?.(intendedPath);
        return;
      }

      if (mode === 'signin' && loginTab !== 'admin') {
        if (loginTab === 'guest') {
          if (!selectedClass) {
            throw new Error('សូមជ្រើសរើសថ្នាក់រៀនជាមុនសិន។');
          }
          await signInAsStaff({
            role: 'guest',
            classId: selectedClass.id,
            ownerTeacherId: selectedClass.ownerTeacherId,
          });
          onAuthSuccess?.('/dashboard');
          return;
        }

        if (loginTab === 'class_leader' || loginTab === 'student') {
          if (!selectedClass) {
            throw new Error('សូមជ្រើសរើសថ្នាក់រៀនជាមុនសិន។');
          }
          const cleanPin = staffPin.trim();
          const cleanUser = staffUser.trim();
          if (loginTab === 'student' && !cleanUser) {
            throw new Error('សូមបញ្ចូលអត្តលេខ ឬឈ្មោះសិស្ស។');
          }
          if (!cleanPin) {
            throw new Error('សូមបញ្ចូលលេខកូដ PIN។');
          }
          await signInAsStaff({
            role: loginTab,
            classId: selectedClass.id,
            ownerTeacherId: selectedClass.ownerTeacherId,
            username: cleanUser,
            pin: cleanPin,
          });
          onAuthSuccess?.('/dashboard');
          return;
        }

        // Teacher
        const cleanUser = staffUser.trim();
        const cleanPin = staffPin.trim();
        if (!cleanUser || !cleanPin) {
          throw new Error('សូមបញ្ចូល User Name/កូដគ្រូ និងលេខកូដ PIN។');
        }
        await signInAsStaff({
          role: 'teacher',
          username: cleanUser,
          pin: cleanPin,
        });
        onAuthSuccess?.(intendedPath);
        return;
      }

      // Admin Supabase Auth
      const trimmedUser = email.trim();
      const defaultDomain = import.meta.env.VITE_AUTH_EMAIL_DOMAIN?.trim();
      const resolvedIdentifier =
        trimmedUser.includes('@') || !defaultDomain
          ? trimmedUser
          : `${trimmedUser}@${defaultDomain.replace(/^@/, '')}`;

      if (!resolvedIdentifier.includes('@')) {
        throw new Error('សូមបញ្ចូលអ៊ីមែល Admin សាលា (ឧ. admin@school.edu.kh)។');
      }

      if (mode === 'forgot') {
        await sendPasswordReset(resolvedIdentifier);
        setFeedback({
          type: 'ok',
          text: 'បានផ្ញើតំណកំណត់ពាក្យសម្ងាត់ថ្មីទៅកាន់អ៊ីមែលរបស់អ្នកហើយ! សូមពិនិត្យ Inbox ឬ Spam។',
        });
        return;
      }

      await signInWithPassword(resolvedIdentifier, password);
      onAuthSuccess?.(intendedPath);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'មានបញ្ហាក្នុងការផ្ទៀងផ្ទាត់គណនី។ សូមពិនិត្យព័ត៌មានឡើងវិញ។',
      });
    } finally {
      setLoading(false);
    }
  };

  const isStaffMode = mode === 'signin' && loginTab !== 'admin';
  const submitDisabled =
    loading ||
    (!isStaffMode && !isSupabaseConfigured) ||
    (needsClassPicker && !selectedClass);

  const heroTitle =
    loginTab === 'admin'
      ? 'ចូលប្រើជា Admin សាលា'
      : loginTab === 'class_leader'
      ? 'ចូលប្រើជាប្រធាន/អនុប្រធានថ្នាក់'
      : loginTab === 'student'
      ? 'ចូលគណនីសិស្ស'
      : loginTab === 'guest'
      ? 'ចូលមើលជាភ្ញៀវ (Read-Only)'
      : 'ចូលប្រើជាគ្រូបង្រៀន';

  const heroSub =
    loginTab === 'admin'
      ? 'ប្រើអ៊ីមែល Admin និងពាក្យសម្ងាត់ (Supabase Auth)'
      : loginTab === 'class_leader'
      ? 'ជ្រើសថ្នាក់ជាមុន រួចវាយកូដ ឬ PIN'
      : loginTab === 'student'
      ? 'ជ្រើសថ្នាក់ រួចប្រើអត្តលេខ & កូដកាតសិស្ស'
      : loginTab === 'guest'
      ? 'ជ្រើសថ្នាក់ដើម្បីមើលកាលវិភាគ & ព័ត៌មានរួម'
      : 'ចូលផ្ទាល់ពីទូរស័ព្ទដោយកូដគ្រូ & PIN';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-indigo-50/70 to-sky-50 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-[28px] bg-white shadow-2xl shadow-indigo-950/10 border border-white/80 overflow-hidden">
        {/* ==================== HERO PANEL ==================== */}
        <aside className="relative lg:col-span-5 bg-gradient-to-br from-indigo-950 via-indigo-900 to-blue-800 p-5 sm:p-6 lg:p-8 text-white flex flex-col justify-between overflow-hidden">
          {/* Decorative glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-amber-400/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-sky-400/20 blur-3xl"
          />

          <div className="relative space-y-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 lg:h-14 lg:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-indigo-950 shadow-lg shadow-amber-500/25 shrink-0">
                <GraduationCap className="h-7 w-7 lg:h-8 lg:w-8" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl lg:text-2xl font-extrabold tracking-tight">Krou.Smart</h1>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 border border-emerald-300/35 px-2 py-0.5 text-[10px] font-bold text-emerald-100">
                    <Lock className="h-2.5 w-2.5" /> Secure
                  </span>
                </div>
                <p className="text-xs text-indigo-100/90 mt-0.5 truncate">
                  ប្រព័ន្ធគ្រប់គ្រងសាលា & បន្ទុកថ្នាក់ឌីជីថល
                </p>
              </div>
            </div>

            {intendedPath && intendedPath !== '/dashboard' && intendedPath !== '/login' && (
              <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-[11px] text-amber-100 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-amber-300 shrink-0" />
                <span className="truncate">
                  សូមចូលគណនីជាមុនដើម្បីបើក <strong className="font-mono">{intendedPath}</strong>
                </span>
              </div>
            )}

            <div className="hidden lg:block space-y-3 pt-2">
              <p className="text-sm font-extrabold text-white/95 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-300" />
                <span>ប្រព័ន្ធតែមួយ សម្រាប់គ្រប់តួនាទី</span>
              </p>
              <div className="space-y-2.5 text-xs text-indigo-100/90">
                <div className="flex items-start gap-2.5 rounded-2xl bg-white/10 border border-white/10 p-3">
                  <UserCheck className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold text-white">គ្រូបង្រៀន & ប្រធានថ្នាក់</p>
                    <p className="text-[11px] text-indigo-100/80 mt-0.5">
                      ស្រង់វត្តមាន, កំណត់ត្រាមេរៀន, កាលវិភាគ & ពិន្ទុប្រចាំខែ
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-2xl bg-white/10 border border-white/10 p-3">
                  <GraduationCap className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold text-white">សិស្ស (កាតចូលប្រព័ន្ធផ្ទាល់ខ្លួន)</p>
                    <p className="text-[11px] text-indigo-100/80 mt-0.5">
                      កែព័ត៌មានផ្ទាល់ខ្លួន, មើលលទ្ធផលសិក្សា & កាលវិភាគថ្នាក់
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-2xl bg-white/10 border border-white/10 p-3">
                  <Eye className="h-4 w-4 text-sky-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold text-white">ភ្ញៀវ (ចូលមើលដោយសុវត្ថិភាព)</p>
                    <p className="text-[11px] text-indigo-100/80 mt-0.5">
                      មើលទិដ្ឋភាពរួម, កាលវិភាគ & បញ្ជីឈ្មោះសិស្សមូលដ្ឋាន
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative hidden lg:flex items-center justify-between pt-6 mt-6 border-t border-white/15 text-[11px] text-indigo-200">
            <span className="inline-flex items-center gap-1.5">
              <Cloud className="h-3.5 w-3.5 text-emerald-300" />
              Cloud Sync Live
            </span>
            <span>ការពារទិន្នន័យតាមតួនាទី</span>
          </div>
        </aside>

        {/* ==================== LOGIN FORM PANEL ==================== */}
        <section className="lg:col-span-7 p-4 sm:p-6 lg:p-8 flex flex-col justify-center space-y-4 sm:space-y-5 min-w-0">
          {mode === 'signin' && (
            <div className="space-y-3.5">
              {/* Top Heading + Subtle Admin Button */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                    {heroTitle}
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">
                    {heroSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchLoginTab(loginTab === 'admin' ? 'teacher' : 'admin')}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold shrink-0 transition ${
                    loginTab === 'admin'
                      ? 'border-purple-600 bg-purple-600 text-white shadow-xs'
                      : 'border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100'
                  }`}
                >
                  <Crown className="h-3.5 w-3.5" />
                  <span>{loginTab === 'admin' ? 'ត្រឡប់' : 'Admin'}</span>
                </button>
              </div>

              {/* 4-Role Selector Grid */}
              {loginTab !== 'admin' && (
                <div
                  role="tablist"
                  aria-label="ជ្រើសប្រភេទអ្នកប្រើប្រាស់"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                  {ROLE_CARDS.map((card) => {
                    const Icon = card.icon;
                    const selected = loginTab === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => switchLoginTab(card.id)}
                        className={`flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 text-center transition min-w-0 ${
                          selected
                            ? card.activeCls
                            : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-white'
                        }`}
                      >
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
                            selected ? card.iconBg : 'bg-white text-slate-500 border border-slate-200'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 w-full">
                          <p className="text-[11px] sm:text-xs font-extrabold truncate">
                            {card.label}
                          </p>
                          <p className="text-[9.5px] opacity-75 truncate">{card.shortDesc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mode === 'recovery' && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-950 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-600 shrink-0" />
              <span>កំណត់ពាក្យសម្ងាត់ថ្មីសម្រាប់គណនី Supabase Auth របស់អ្នក</span>
            </div>
          )}

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setLoginTab('admin');
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline self-start"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> ត្រឡប់ទៅចូលគណនី Admin
            </button>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {/* Step 1: Mandatory Class Picker for Class Leader, Student & Guest */}
            {needsClassPicker && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5 min-w-0">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[10px] font-extrabold shrink-0">
                      1
                    </span>
                    <span className="truncate">ជ្រើសរើសថ្នាក់រៀនជាមុន *</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => void loadPublicClasses()}
                    disabled={classesLoading}
                    className="inline-flex items-center gap-1 text-[10.5px] font-bold text-indigo-600 hover:underline shrink-0"
                    title="ផ្ទុកបញ្ជីថ្នាក់ឡើងវិញ"
                  >
                    <RefreshCw className={`h-3 w-3 ${classesLoading ? 'animate-spin' : ''}`} />
                    <span>ផ្ទុកថ្មី</span>
                  </button>
                </div>

                {classesLoading && classes.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
                    <span>កំពុងទាញបញ្ជីថ្នាក់រៀន...</span>
                  </div>
                ) : classesError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                    {classesError}
                  </div>
                ) : (
                  <AppSelect
                    value={selectedClassKey}
                    onChange={(val) => {
                      setSelectedClassKey(val);
                      setFeedback(null);
                    }}
                    options={classOptions}
                    title="ជ្រើសរើសថ្នាក់រៀន"
                    placeholder="— ចុចជ្រើសរើសថ្នាក់រៀន —"
                    searchable={classOptions.length > 6}
                    emptyText="មិនទាន់មានថ្នាក់រៀនទេ។ សូមសួរ Admin សាលា។"
                    className={`w-full rounded-xl border-2 px-3.5 py-2.5 text-xs sm:text-sm font-extrabold ${
                      selectedClass
                        ? 'border-emerald-300 bg-white text-slate-900'
                        : 'border-indigo-200 bg-white text-slate-700'
                    }`}
                  />
                )}

                {selectedClass && (
                  <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      បានជ្រើស៖ ថ្នាក់ {selectedClass.name}
                      {selectedClass.academicYear ? ` (${selectedClass.academicYear})` : ''}
                    </span>
                  </p>
                )}
              </div>
            )}

            {/* Step 2: Role-specific Credentials */}
            {isStaffMode ? (
              loginTab === 'guest' ? (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2.5">
                  <p className="text-xs font-extrabold text-sky-950 flex items-center gap-1.5">
                    <Eye className="h-4 w-4 text-sky-600 shrink-0" />
                    <span>សិទ្ធិចូលមើលសម្រាប់ភ្ញៀវ (Read-Only)</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-sky-900">
                    <div className="flex items-center gap-1.5 rounded-xl bg-white/85 border border-sky-100 px-2.5 py-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                      <span className="truncate">ទិដ្ឋភាពរួមថ្នាក់</span>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-xl bg-white/85 border border-sky-100 px-2.5 py-2">
                      <CalendarDays className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                      <span className="truncate">កាលវិភាគថ្នាក់</span>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-xl bg-white/85 border border-sky-100 px-2.5 py-2">
                      <Users className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                      <span className="truncate">បញ្ជីឈ្មោះមូលដ្ឋាន</span>
                    </div>
                  </div>
                  <p className="text-[10.5px] text-sky-800/85">
                    មិនបង្ហាញលេខទូរស័ព្ទ អាសយដ្ឋាន ពិន្ទុ ឬកំណត់ត្រាវិន័យសិស្សទេ និងមិនអាចកែប្រែទិន្នន័យបានឡើយ។
                  </p>
                </div>
              ) : (
                <div
                  className={`space-y-3 transition ${
                    needsClassPicker && !selectedClass ? 'opacity-55 pointer-events-none' : ''
                  }`}
                >
                  {needsClassPicker && (
                    <p className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[10px] font-extrabold shrink-0">
                        2
                      </span>
                      <span>
                        {loginTab === 'student'
                          ? 'បញ្ចូលព័ត៌មានកាតសិស្ស'
                          : 'បញ្ចូលគណនីប្រធាន/អនុប្រធាន'}
                      </span>
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {loginTab === 'student'
                        ? 'អត្តលេខ ឬ ឈ្មោះសិស្ស *'
                        : loginTab === 'class_leader'
                        ? 'ឈ្មោះ / កូដ / អត្តលេខ (ស្រេចចិត្ត)'
                        : 'User Name / កូដគ្រូ / លេខទូរស័ព្ទ *'}
                    </label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required={loginTab !== 'class_leader'}
                        autoComplete="username"
                        value={staffUser}
                        onChange={(e) => setStaffUser(e.target.value)}
                        placeholder={
                          loginTab === 'student'
                            ? 'ឧ. 9040079 ឬ កាក់ សារឿន'
                            : loginTab === 'class_leader'
                            ? 'ទុកទំនេរបាន បើប្រើ PIN ផ្ទាល់ខ្លួន'
                            : 'ឧ. TCH-XXX ឬ ឈ្មោះគ្រូ ឬ 012...'
                        }
                        className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {loginTab === 'student' ? 'លេខកូដកាតសិស្ស (PIN) *' : 'លេខកូដ PIN *'}
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        maxLength={32}
                        autoComplete="current-password"
                        value={staffPin}
                        onChange={(e) => setStaffPin(e.target.value)}
                        placeholder={
                          loginTab === 'student'
                            ? 'លេខកូដលើកាតសិស្ស (ឧ. 482913)'
                            : 'បញ្ចូល PIN (លេខខ្មែរ/ឡាតាំងក៏បាន)'
                        }
                        className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600"
                        aria-label={showPassword ? 'លាក់ PIN' : 'មើល PIN'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {loginTab === 'student'
                        ? 'ទទួលកាតសិស្ស និងលេខកូដពីគ្រូបន្ទុកថ្នាក់ ឬ Admin សាលា។'
                        : 'ទទួលកូដ និង PIN ពី Admin សាលា ឬគ្រូបន្ទុកថ្នាក់របស់អ្នក។'}
                    </p>
                  </div>
                </div>
              )
            ) : (
              <>
                {mode !== 'recovery' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      អ៊ីមែល Admin (Supabase Email) *
                    </label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@school.edu.kh"
                        className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-500/15 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        {mode === 'recovery' ? 'ពាក្យសម្ងាត់ថ្មី *' : 'ពាក្យសម្ងាត់ *'}
                      </label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setFeedback(null);
                          }}
                          className="text-[11px] font-bold text-purple-700 hover:underline"
                        >
                          ភ្លេចពាក្យសម្ងាត់?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <KeyRound className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="យ៉ាងតិច ៦ តួអក្សរ"
                        className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-500/15 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600"
                        aria-label="មើលពាក្យសម្ងាត់"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'recovery' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      បញ្ជាក់ពាក្យសម្ងាត់ថ្មីម្ដងទៀត *
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="វាយពាក្យសម្ងាត់ម្ដងទៀត"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-purple-500 focus:outline-none"
                    />
                  </div>
                )}
              </>
            )}

            {feedback && (
              <div
                className={`rounded-2xl border p-3 text-xs font-medium leading-relaxed flex items-start gap-2 ${
                  feedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {feedback.type === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />}
                <span className="min-w-0 break-words">{feedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitDisabled}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold text-white shadow-lg disabled:opacity-50 active:scale-[0.99] transition ${
                isStaffMode
                  ? activeRoleCard.btnCls
                  : 'bg-purple-700 hover:bg-purple-800'
              }`}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isStaffMode ? (
                loginTab === 'guest' ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )
              ) : (
                <Cloud className="h-4 w-4" />
              )}
              <span>
                {mode === 'recovery'
                  ? 'រក្សាទុកពាក្យសម្ងាត់ថ្មី'
                  : mode === 'forgot'
                  ? 'ផ្ញើតំណកំណត់ពាក្យសម្ងាត់'
                  : loginTab === 'admin'
                  ? 'ចូលប្រើជា Admin'
                  : loginTab === 'guest'
                  ? 'ចូលមើលជាភ្ញៀវ'
                  : loginTab === 'student'
                  ? 'ចូលគណនីសិស្ស'
                  : loginTab === 'class_leader'
                  ? 'ចូលជាប្រធានថ្នាក់'
                  : 'ចូលជាគ្រូបង្រៀន'}
              </span>
            </button>
          </form>

          {!isStaffMode && !isSupabaseConfigured && (
            <div className="border-t border-slate-100 pt-3">
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 leading-relaxed">
                មិនទាន់ឃើញការកំណត់ <code>VITE_SUPABASE_URL</code> និង{' '}
                <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> ក្នុង Environment Variables ទេ។
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
