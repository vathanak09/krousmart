import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Crown,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';

interface AuthPageProps {
  initialMode?: 'signin' | 'forgot' | 'recovery';
  intendedPath?: string;
  onAuthSuccess?: (targetPath?: string) => void;
}

type LoginTab = 'teacher' | 'class_leader' | 'admin';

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
  const [staffUser, setStaffUser] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const switchLoginTab = (next: LoginTab) => {
    setLoginTab(next);
    setStaffPin('');
    setPassword('');
    setShowPassword(false);
    setFeedback(null);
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

      if (mode === 'signin' && (loginTab === 'teacher' || loginTab === 'class_leader')) {
        const cleanUser = staffUser.trim();
        const cleanPin = staffPin.trim();
        if (!cleanUser || !cleanPin) {
          throw new Error(
            loginTab === 'class_leader'
              ? 'សូមបញ្ចូលឈ្មោះសិស្ស/កូដថ្នាក់ និងលេខកូដ PIN។'
              : 'សូមបញ្ចូល User Name/កូដគ្រូ និងលេខកូដ PIN។'
          );
        }
        await signInAsStaff(cleanUser, cleanPin, loginTab);
        onAuthSuccess?.(intendedPath);
        return;
      }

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

  const isStaffMode = mode === 'signin' && (loginTab === 'teacher' || loginTab === 'class_leader');

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-indigo-50/70 to-blue-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white shadow-2xl border border-slate-100 overflow-hidden">
        {/* Hero Header */}
        <div className="bg-gradient-to-br from-indigo-950 via-indigo-900 to-blue-800 px-5 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400 text-indigo-950 shadow-lg shrink-0">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="text-lg font-extrabold tracking-tight">Krou.Smart</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 px-2 py-0.5 text-[10px] font-bold text-emerald-100">
                  <Lock className="h-2.5 w-2.5" /> Protected Auth
                </span>
              </div>
              <p className="text-xs text-indigo-100 mt-0.5 truncate">
                ប្រព័ន្ធគ្រប់គ្រងបន្ទុកថ្នាក់វិទ្យាល័យ • Cloud Sync
              </p>
            </div>
          </div>

          {intendedPath && intendedPath !== '/dashboard' && intendedPath !== '/login' && (
            <div className="mt-3 rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-[11px] text-amber-100 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-300 shrink-0" />
              <span className="truncate">
                សូមចូលគណនីជាមុនដើម្បីបើកទំព័រ <strong className="font-mono">{intendedPath}</strong>
              </span>
            </div>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {mode === 'signin' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-800 truncate">
                    {loginTab === 'admin'
                      ? 'ចូលប្រើជា Admin សាលា'
                      : loginTab === 'class_leader'
                      ? 'ចូលប្រើជាប្រធាន/អនុប្រធានថ្នាក់'
                      : 'ចូលប្រើជាគ្រូបង្រៀន'}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {loginTab === 'admin'
                      ? 'អ៊ីមែល Admin និងពាក្យសម្ងាត់ (Supabase Auth)'
                      : 'ចូលផ្ទាល់ពីទូរស័ព្ទដោយមិនបាច់វាយ Email សាលា'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchLoginTab(loginTab === 'admin' ? 'teacher' : 'admin')}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold shrink-0 transition ${
                    loginTab === 'admin'
                      ? 'border-purple-600 bg-purple-600 text-white shadow-2xs'
                      : 'border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100'
                  }`}
                >
                  <Crown className="h-3 w-3" />
                  {loginTab === 'admin' ? 'ត្រឡប់ទៅគ្រូ' : 'ចូលជា Admin'}
                </button>
              </div>

              {loginTab !== 'admin' && (
                <div
                  role="tablist"
                  aria-label="ជ្រើសប្រភេទគណនី"
                  className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={loginTab === 'teacher'}
                    onClick={() => switchLoginTab('teacher')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-extrabold transition min-w-0 ${
                      loginTab === 'teacher'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-800'
                    }`}
                  >
                    <User className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">គ្រូបង្រៀន</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={loginTab === 'class_leader'}
                    onClick={() => switchLoginTab('class_leader')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-extrabold transition min-w-0 ${
                      loginTab === 'class_leader'
                        ? 'bg-white text-emerald-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-800'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">ប្រធាន/អនុ</span>
                  </button>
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
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> ត្រឡប់ទៅចូលគណនី Admin
            </button>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {isStaffMode ? (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {loginTab === 'class_leader'
                      ? 'កូដថ្នាក់ / ឈ្មោះសិស្ស / អត្តលេខ *'
                      : 'User Name / កូដគ្រូ / លេខទូរស័ព្ទ *'}
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={staffUser}
                      onChange={(e) => setStaffUser(e.target.value)}
                      placeholder={
                        loginTab === 'class_leader'
                          ? 'ឧ. 10C ឬ CLS-XXX ឬ ឈ្មោះសិស្ស'
                          : 'ឧ. TCH-XXX ឬ ឈ្មោះគ្រូ ឬ 012...'
                      }
                      className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    លេខកូដ PIN *
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      maxLength={32}
                      autoComplete="current-password"
                      value={staffPin}
                      onChange={(e) => setStaffPin(e.target.value)}
                      placeholder="បញ្ចូល PIN (អក្សរខ្មែរ/ឡាតាំងក៏បាន)"
                      className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                      aria-label={showPassword ? 'លាក់ PIN' : 'មើល PIN'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    ទទួលបានកូដ និង PIN ពី Admin សាលា ឬគ្រូបន្ទុកថ្នាក់របស់អ្នក។
                  </p>
                </div>
              </>
            ) : (
              <>
                {mode !== 'recovery' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      អ៊ីមែល Admin (Supabase Email) *
                    </label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@school.edu.kh"
                        className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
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
                          className="text-[11px] font-bold text-indigo-600 hover:underline"
                        >
                          ភ្លេចពាក្យសម្ងាត់?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <KeyRound className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="យ៉ាងតិច ៦ តួអក្សរ"
                        className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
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
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}
              </>
            )}

            {feedback && (
              <div
                className={`rounded-xl border p-3 text-xs font-medium leading-relaxed flex items-start gap-2 ${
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
              disabled={loading || (!isStaffMode && !isSupabaseConfigured)}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold text-white shadow-md disabled:opacity-50 active:scale-[0.99] transition ${
                isStaffMode && loginTab === 'class_leader'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isStaffMode ? (
                <ShieldCheck className="h-4 w-4" />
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
                  : loginTab === 'class_leader'
                  ? 'ចូលជាប្រធាន/អនុប្រធានថ្នាក់'
                  : 'ចូលជាគ្រូបង្រៀន'}
              </span>
            </button>
          </form>

          {!isStaffMode && !isSupabaseConfigured && (
            <div className="border-t border-slate-100 pt-3">
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 leading-relaxed">
                មិនទាន់ឃើញការកំណត់ <code>VITE_SUPABASE_URL</code> និង{' '}
                <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> ក្នុង Environment Variables ទេ។ សូមភ្ជាប់ Supabase ជាមុនសិន។
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
