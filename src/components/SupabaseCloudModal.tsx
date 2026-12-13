import React, { useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  CheckCircle2,
  Cloud,
  Download,
  Loader2,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { CloudRealtimeStatus } from '../utils/supabaseSync';

interface SupabaseCloudModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  cloudSyncing: boolean;
  cloudSyncError?: string | null;
  realtimeStatus?: CloudRealtimeStatus;
  lastRealtimeSyncAt?: string | null;
  onManualSyncNow: () => Promise<void>;
  onManualPullNow?: () => Promise<void>;
  onSignedOut: () => void;
}

export const SupabaseCloudModal: React.FC<SupabaseCloudModalProps> = ({
  open,
  onClose,
  user,
  cloudSyncing,
  cloudSyncError,
  realtimeStatus = 'disconnected',
  lastRealtimeSyncAt,
  onManualSyncNow,
  onManualPullNow,
  onSignedOut,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  if (!open) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setMessage(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      setMessage({
        type: 'ok',
        text: 'បានចូលគណនី Supabase Cloud ដោយជោគជ័យ!',
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'មានបញ្ហាក្នុងការចូលគណនី សូមពិនិត្យអ៊ីមែល និងពាក្យសម្ងាត់ឡើងវិញ។',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    setLoading(true);
    await supabase.auth.signOut();
    setLoading(false);
    onSignedOut();
  };

  return (
    <div
      className="ks-modal-backdrop no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-emerald-100 p-2 text-emerald-700">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-slate-900">
                Supabase Cloud Sync
              </h2>
              <p className="text-xs text-slate-500">
                រក្សាទុកទិន្នន័យលើ Cloud សុវត្ថិភាពខ្ពស់ (RLS Enabled)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {user ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>បានភ្ជាប់គណនី Cloud រួចរាល់</span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold shrink-0 ${
                    realtimeStatus === 'live'
                      ? 'bg-emerald-600 text-white'
                      : realtimeStatus === 'error'
                      ? 'bg-rose-100 text-rose-800 border border-rose-200'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  <Radio className={`h-3 w-3 ${realtimeStatus === 'live' ? 'animate-pulse' : ''}`} />
                  {realtimeStatus === 'live'
                    ? 'Real-time Live'
                    : realtimeStatus === 'error'
                    ? 'Real-time Error'
                    : 'កំពុងភ្ជាប់ RT'}
                </span>
              </div>
              <p className="text-xs text-slate-700">
                អ៊ីមែល៖ <strong>{user.email}</strong>
              </p>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {realtimeStatus === 'live'
                  ? 'ទិន្នន័យធ្វើបច្ចុប្បន្នភាពដោយស្វ័យប្រវត្តិភ្លាមៗ (Real-time) រវាងគ្រប់កុំព្យូទ័រ និងទូរស័ព្ទដែលចូលគណនីនេះ។'
                  : realtimeStatus === 'error'
                  ? 'មិនទាន់អាចភ្ជាប់ Real-time Stream បានទេ។ សូមប្រាកដថាអ្នកបានរត់ Migration 006_enable_supabase_realtime.sql ក្នុង Supabase SQL Editor។'
                  : 'កំពុងភ្ជាប់បណ្ដាញ Real-time ទៅកាន់ Supabase PostgreSQL...'}
              </p>
              {lastRealtimeSyncAt && (
                <p className="text-[10px] text-slate-500">
                  សមកាលកម្មចុងក្រោយ៖ {new Date(lastRealtimeSyncAt).toLocaleTimeString()}
                </p>
              )}
            </div>

            {cloudSyncError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1.5 text-xs text-rose-800">
                <p className="font-extrabold">មានបញ្ហាក្នុងការភ្ជាប់ ឬរក្សាទុកទៅ Database៖</p>
                <p className="font-mono text-[11px] break-words">{cloudSyncError}</p>
                <p className="text-[11px] text-rose-700 leading-relaxed">
                  {cloudSyncError.includes('42501') || cloudSyncError.includes('permission denied') ? (
                    <>
                      កូដ <code>42501</code> បង្ហាញថា Supabase មិនទាន់បានផ្ដល់សិទ្ធិ Table Grants (<code>GRANT SELECT, INSERT, UPDATE, DELETE ... TO authenticated</code>) ឬ RLS Policies ទេ។ សូម Run ឯកសារ <code>supabase/FULL_SETUP_ALL_IN_ONE.sql</code> (ឬ <code>009_fix_grants_and_rls_policies.sql</code>) ក្នុង Supabase SQL Editor រួចចុច «បញ្ជូនទិន្នន័យទៅ Cloud ឥឡូវនេះ»។
                    </>
                  ) : (
                    <>
                      សូមប្រាកដថាអ្នកបានដំណើរការ SQL Schema (<code>supabase/FULL_SETUP_ALL_IN_ONE.sql</code>) ក្នុង Supabase SQL Editor រួចរាល់ ហើយចុច «បញ្ជូនទិន្នន័យទៅ Cloud ឥឡូវនេះ»។
                    </>
                  )}
                </p>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={onManualSyncNow}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${cloudSyncing ? 'animate-spin' : ''}`} />
                {cloudSyncing
                  ? 'កំពុងធ្វើសមកាលកម្មទិន្នន័យ...'
                  : 'បញ្ជូនទិន្នន័យទៅ Cloud ឥឡូវនេះ'}
              </button>

              {onManualPullNow && (
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={onManualPullNow}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  ទាញទិន្នន័យចុងក្រោយពី Cloud
                </button>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={handleSignOut}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs sm:text-sm font-semibold text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="h-4 w-4" />
                ចាកចេញពីគណនី (Sign Out)
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ឈ្មោះអ្នកប្រើប្រាស់ / អ៊ីមែល (User Name / Email) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="username@school.edu.kh"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ពាក្យសម្ងាត់ (យ៉ាងតិច ៦ តួអក្សរ) *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {message && (
              <div
                className={`rounded-xl border p-3 text-xs font-medium leading-relaxed ${
                  message.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {message.text}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              ចូលប្រើប្រាស់គណនី Cloud
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
