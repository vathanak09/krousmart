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
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';

interface AuthPageProps {
  initialMode?: 'signin' | 'forgot' | 'recovery';
  intendedPath?: string;
  onAuthSuccess?: (targetPath?: string) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'signin',
  intendedPath = '/dashboard',
  onAuthSuccess,
}) => {
  const {
    isRecoveryMode,
    signInWithPassword,
    sendPasswordReset,
    updatePassword,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'forgot' | 'recovery'>(
    isRecoveryMode ? 'recovery' : initialMode
  );
  useEffect(() => {
    if (isRecoveryMode) setMode('recovery');
  }, [isRecoveryMode]);

  const [loginRole, setLoginRole] = useState<'user' | 'admin'>('user');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

      const trimmedUser = email.trim();
      const defaultDomain = import.meta.env.VITE_AUTH_EMAIL_DOMAIN?.trim();
      const resolvedIdentifier =
        trimmedUser.includes('@') || !defaultDomain
          ? trimmedUser
          : `${trimmedUser}@${defaultDomain.replace(/^@/, '')}`;

      if (!resolvedIdentifier.includes('@')) {
        throw new Error(
          'ទំព័រនេះប្រើសម្រាប់ចូលគណនីសាលា Supabase Auth (Email + Password) ជាមុនសិន។ ដើម្បីចូលជា «គ្រូបង្រៀន» ឬ «ប្រធាន/អនុប្រធានថ្នាក់» ដោយប្រើ User Name និង PIN សូមឱ្យ Admin ចូលគណនីសាលាជាមុន រួចចុចប៊ូតុង «ប្ដូរ» នៅក្នុងកម្មវិធី។'
        );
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
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-800 truncate">
                  {loginRole === 'admin' ? 'ចូលប្រើជា Admin សាលា' : 'ចូលប្រើប្រាស់ប្រព័ន្ធ'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {loginRole === 'admin'
                    ? 'បញ្ចូលអ៊ីមែល Admin និងពាក្យសម្ងាត់ (Supabase Auth)'
                    : 'ចូលគណនីសាលា (Email) ជាមុន រួចប្ដូរទៅគ្រូ/ប្រធានដោយ PIN'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLoginRole((prev) => (prev === 'admin' ? 'user' : 'admin'));
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold shrink-0 transition ${
                  loginRole === 'admin'
                    ? 'border-purple-600 bg-purple-600 text-white shadow-2xs'
                    : 'border-purple-200 bg-purple-50 text-purple-800 hover:bg-purple-100'
                }`}
              >
                <Crown className="h-3 w-3" />
                {loginRole === 'admin' ? 'Admin Mode' : 'ចូលជា Admin'}
              </button>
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
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> ត្រឡប់ទៅចូលគណនី
            </button>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode !== 'recovery' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {loginRole === 'admin'
                    ? 'អ៊ីមែល Admin (Supabase Email) *'
                    : 'អ៊ីមែលសាលា (School Email) *'}
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      loginRole === 'admin'
                        ? 'admin@school.edu.kh'
                        : 'បញ្ចូល User Name ឬ Email'
                    }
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
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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

            {feedback && (
              <div
                className={`rounded-xl border p-3 text-xs font-medium leading-relaxed flex items-start gap-2 ${
                  feedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {feedback.type === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !isSupabaseConfigured}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white shadow-md hover:bg-indigo-700 disabled:opacity-50 active:scale-[0.99] transition"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Cloud className="h-4 w-4" />
              )}
              <span>
                {mode === 'recovery'
                  ? 'រក្សាទុកពាក្យសម្ងាត់ថ្មី'
                  : mode === 'forgot'
                  ? 'ផ្ញើតំណកំណត់ពាក្យសម្ងាត់'
                  : loginRole === 'admin'
                  ? 'ចូលប្រើជា Admin'
                  : 'ចូលប្រើប្រាស់កម្មវិធី'}
              </span>
            </button>
          </form>

          {!isSupabaseConfigured && (
            <div className="border-t border-slate-100 pt-3">
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 leading-relaxed">
                មិនទាន់ឃើញការកំណត់ <code>VITE_SUPABASE_URL</code> និង <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> ក្នុង Environment Variables ទេ។ សូមភ្ជាប់ Supabase ជាមុនសិន។
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
