import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Crown,
  GraduationCap,
  KeyRound,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  ClassAccessAccount,
  TeacherAccount,
  UserRole,
} from '../types';

interface RoleLoginPortalProps {
  db: AppDatabase;
  currentSession: ActiveSession;
  cloudUserEmail?: string | null;
  isModal?: boolean;
  onClose?: () => void;
  onSelectSession: (session: ActiveSession, targetClassId?: string) => void;
  onActAsTeacher: (teacher: TeacherAccount) => void;
  onActAsClassLeader?: (leader: ClassAccessAccount) => void;
  onOpenCloudModal: () => void;
}

export const RoleLoginPortal: React.FC<RoleLoginPortalProps> = ({
  db,
  currentSession,
  cloudUserEmail,
  isModal = false,
  onClose,
  onSelectSession,
  onActAsTeacher,
  onActAsClassLeader,
  onOpenCloudModal,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>(currentSession.role);
  const [classCodeInput, setClassCodeInput] = useState(
    db.classes.find((c) => c.id === db.activeClassId)?.classCode || 'HSSP-12A'
  );
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleAdminEnter = () => {
    onSelectSession({
      role: 'admin',
      accountId: 'school_admin',
      displayName: 'Admin វិទ្យាល័យហ៊ុនសែនសំពៅពូន',
      assignedClassIds: [],
      impersonatingFromAdmin: false,
    });
    onClose?.();
  };

  const loginAsTeacher = (tch: TeacherAccount, asAdminImpersonation = false) => {
    const primaryClassId = tch.homeroomClassId || tch.assignedClassIds[0];
    if (asAdminImpersonation) {
      onActAsTeacher(tch);
    } else {
      onSelectSession(
        {
          role: 'teacher',
          accountId: tch.id,
          displayName: tch.fullName,
          assignedClassIds: tch.assignedClassIds,
          impersonatingFromAdmin: false,
        },
        primaryClassId
      );
    }
    onClose?.();
  };

  const loginAsClassLeader = (acc: ClassAccessAccount, asImpersonation = false) => {
    if (asImpersonation && onActAsClassLeader) {
      onActAsClassLeader(acc);
    } else {
      onSelectSession(
        {
          role: 'class_leader',
          accountId: acc.id,
          displayName: acc.displayName,
          leaderPosition: acc.leaderPosition,
          assignedClassIds: [acc.classId],
          impersonatingFromAdmin: false,
        },
        acc.classId
      );
    }
    onClose?.();
  };

  const handlePinLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanCode = classCodeInput.trim().toUpperCase();
    const cleanPin = pinInput.trim();

    if (!cleanCode || !cleanPin) {
      setErrorMsg('សូមបញ្ចូលលេខកូដថ្នាក់ និងលេខកូដ PIN ៦ ខ្ទង់។');
      return;
    }

    if (selectedRole === 'teacher') {
      const matched = db.teachers.find(
        (t) =>
          t.active &&
          t.accessCode.trim().toUpperCase() === cleanCode &&
          t.pin.trim() === cleanPin
      );
      if (!matched) {
        setErrorMsg('កូដថ្នាក់ ឬ PIN គ្រូបង្រៀនមិនត្រឹមត្រូវទេ។ សូមសួរ Admin សាលា។');
        return;
      }
      loginAsTeacher(matched, false);
      return;
    }

    if (selectedRole === 'class_leader') {
      const matched = db.accessAccounts.find(
        (a) =>
          a.active &&
          a.role === 'class_leader' &&
          a.accessCode.trim().toUpperCase() === cleanCode &&
          a.pin.trim() === cleanPin
      );
      if (!matched) {
        setErrorMsg('កូដថ្នាក់ ឬ PIN ប្រធាន/អនុប្រធានថ្នាក់មិនត្រឹមត្រូវទេ។');
        return;
      }
      loginAsClassLeader(matched);
    }
  };

  const activeLeaders = db.accessAccounts.filter((a) => a.active && a.role === 'class_leader');
  const activeTeachers = db.teachers.filter((t) => t.active);

  const content = (
    <div className="ks-modal-card max-w-md mx-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-100 flex flex-col">
      {/* Header */}
      <div className="relative bg-gradient-to-br from-indigo-950 via-indigo-900 to-blue-800 px-5 py-5 text-white shrink-0">
        {isModal && onClose && (
          <button
            onClick={onClose}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25 transition"
            aria-label="បិទ"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400 text-indigo-950 shadow-lg">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight">Krou.Smart</h1>
              <span className="rounded-full bg-amber-400/20 border border-amber-300/40 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                ថ្នាក់ទី ៧–១២
              </span>
            </div>
            <p className="text-xs text-indigo-100 mt-0.5">{db.settings.schoolName}</p>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 overflow-y-auto overflow-x-hidden">
        {/* 3 User Roles Selector */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedRole('admin');
              setErrorMsg('');
            }}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center transition min-h-[78px] ${
              selectedRole === 'admin'
                ? 'border-purple-600 bg-purple-50 text-purple-950 shadow-sm'
                : 'border-slate-200 bg-slate-50/70 text-slate-600'
            }`}
          >
            <Crown
              className={`h-5 w-5 ${
                selectedRole === 'admin' ? 'text-purple-600' : 'text-slate-400'
              }`}
            />
            <span className="text-[11px] font-extrabold leading-tight">Admin សាលា</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedRole('teacher');
              setErrorMsg('');
            }}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center transition min-h-[78px] ${
              selectedRole === 'teacher'
                ? 'border-indigo-600 bg-indigo-50 text-indigo-950 shadow-sm'
                : 'border-slate-200 bg-slate-50/70 text-slate-600'
            }`}
          >
            <ShieldCheck
              className={`h-5 w-5 ${
                selectedRole === 'teacher' ? 'text-indigo-600' : 'text-slate-400'
              }`}
            />
            <span className="text-[11px] font-extrabold leading-tight">គ្រូបង្រៀន</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedRole('class_leader');
              setErrorMsg('');
            }}
            className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center transition min-h-[78px] ${
              selectedRole === 'class_leader'
                ? 'border-amber-500 bg-amber-50 text-amber-950 shadow-sm'
                : 'border-slate-200 bg-slate-50/70 text-slate-600'
            }`}
          >
            <UserCheck
              className={`h-5 w-5 ${
                selectedRole === 'class_leader' ? 'text-amber-600' : 'text-slate-400'
              }`}
            />
            <span className="text-[11px] font-extrabold leading-tight">ប្រធាន/អនុ (៣)</span>
          </button>
        </div>

        {/* ==================== 1. ADMIN PANEL ==================== */}
        {selectedRole === 'admin' && (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-purple-200 bg-purple-50/70 p-3.5 text-xs text-purple-950 space-y-1">
              <p className="font-extrabold">អ្នកគ្រប់គ្រងប្រព័ន្ធ (Admin — សិទ្ធិគ្រប់បែបយ៉ាង)</p>
              <p className="text-[11px] text-purple-800/90 leading-relaxed">
                គ្រប់គ្រងថ្នាក់ទី ៧–១២ ទាំងអស់ និងអាចចុច <strong>«ដើរតួជាគ្រូបង្រៀន»</strong> ភ្លាមៗដោយមិនចាំបាច់វាយលេខសម្ងាត់ឡើយ។
              </p>
            </div>

            <button
              type="button"
              onClick={handleAdminEnter}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-purple-700 px-4 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-purple-800 active:scale-[0.99] transition"
            >
              <Crown className="h-4 w-4" />
              <span>ចូលជា Admin សាលា</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            {/* Instant 1-Tap Act-As-Teacher for Admin (Zero Login Needed!) */}
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <p className="text-[11px] font-extrabold text-slate-600 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-purple-600" />
                ដើរតួជាគណនីគ្រូបង្រៀនភ្លាមៗ (មិនបាច់ Login)៖
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {activeTeachers.map((tch) => {
                  const hrCls = db.classes.find((c) => c.id === tch.homeroomClassId);
                  const teachCnt = (tch.teachingClassIds || []).filter(
                    (id) => id !== tch.homeroomClassId
                  ).length;
                  return (
                    <button
                      key={tch.id}
                      type="button"
                      onClick={() => loginAsTeacher(tch, true)}
                      className="flex w-full items-center justify-between rounded-xl border border-purple-100 bg-purple-50/40 px-3 py-2 text-left hover:bg-purple-100/60 transition"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{tch.fullName}</p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {hrCls ? `⭐ ${hrCls.name}` : 'គ្រូបង្រៀន'}
                          {teachCnt > 0 ? ` + 📘 ${teachCnt} ថ្នាក់` : ''}
                        </p>
                      </div>
                      <span className="rounded-lg bg-purple-700 px-2.5 py-1 text-[10px] font-bold text-white shrink-0 ml-2">
                        ដើរតួភ្លាម →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Instant 1-Tap Act-As Class President / Vice President for Admin */}
            {activeLeaders.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <p className="text-[11px] font-extrabold text-slate-600 flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-amber-600" />
                  ដើរតួជា ប្រធាន / អនុប្រធានថ្នាក់ភ្លាមៗ (មិនបាច់ PIN)៖
                </p>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                  {activeLeaders.map((acc) => {
                    const cls = db.classes.find((c) => c.id === acc.classId);
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => loginAsClassLeader(acc, true)}
                        className="flex w-full items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-left hover:bg-amber-100/60 transition"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {acc.displayName} ({acc.leaderPosition})
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">{cls?.name || acc.accessCode}</p>
                        </div>
                        <span className="rounded-lg bg-amber-600 px-2.5 py-1 text-[10px] font-bold text-white shrink-0 ml-2">
                          ដើរតួភ្លាម →
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenCloudModal();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800"
            >
              <Cloud className="h-4 w-4" />
              {cloudUserEmail ? `Cloud: ${cloudUserEmail}` : 'ភ្ជាប់គណនី Supabase Cloud'}
            </button>
          </div>
        )}

        {/* ==================== 2. TEACHER & 3. CLASS LEADER LOGIN ==================== */}
        {(selectedRole === 'teacher' || selectedRole === 'class_leader') && (
          <div className="space-y-4">
            <div
              className={`rounded-2xl border p-3 text-[11px] leading-relaxed ${
                selectedRole === 'teacher'
                  ? 'border-indigo-100 bg-indigo-50/70 text-indigo-950'
                  : 'border-amber-100 bg-amber-50/70 text-amber-950'
              }`}
            >
              {selectedRole === 'teacher' ? (
                <span>
                  <strong>គ្រូបង្រៀន / គ្រូបន្ទុកថ្នាក់៖</strong> គ្រប់គ្រងសិស្សក្នុងថ្នាក់ខ្លួន, ចាត់តាំងប្រធាន-អនុប្រធាន ៣ នាក់, Import តារាងពិន្ទុ Excel ប្រចាំខែ និងចេញរបាយការណ៍ទាំងអស់។
                </span>
              ) : (
                <span>
                  <strong>ប្រធានថ្នាក់ & អនុប្រធានទី១-ទី២ (៣ នាក់/ថ្នាក់)៖</strong> ចុះវត្តមានសិស្ស និងកត់កំណត់ត្រាមេរៀនប្រចាំថ្ងៃ។
                </span>
              )}
            </div>

            <form onSubmit={handlePinLogin} className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  លេខកូដថ្នាក់ (ឧ. HSSP-12A)
                </label>
                <input
                  type="text"
                  value={classCodeInput}
                  onChange={(e) => setClassCodeInput(e.target.value.toUpperCase())}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold uppercase tracking-wider focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  លេខកូដ PIN ៦ ខ្ទង់
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="••••••"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm font-bold tracking-[0.25em] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold text-white shadow-md transition active:scale-[0.99] ${
                  selectedRole === 'teacher'
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                <span>ចូលប្រើប្រាស់ដោយ PIN</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Quick Test Account Picker */}
            <div className="border-t border-slate-100 pt-3 space-y-1.5">
              <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                ចុចសាកល្បងរហ័ស (គណនីដែលមានស្រាប់)៖
              </p>

              {selectedRole === 'teacher' ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {activeTeachers.map((tch) => {
                    const hrCls = db.classes.find((c) => c.id === tch.homeroomClassId);
                    const teachCnt = (tch.teachingClassIds || []).filter(
                      (id) => id !== tch.homeroomClassId
                    ).length;
                    return (
                      <button
                        key={tch.id}
                        type="button"
                        onClick={() => loginAsTeacher(tch, false)}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-indigo-300 hover:bg-indigo-50/40"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">{tch.fullName}</p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {hrCls ? `⭐ ${hrCls.name}` : ''}
                            {teachCnt > 0 ? ` + 📘 ${teachCnt}` : ''} • កូដ {tch.accessCode} • PIN {tch.pin}
                          </p>
                        </div>
                        <CheckCircle2 className="h-4 w-4 text-indigo-500 shrink-0 ml-2" />
                      </button>
                    );
                  })}
                </div>
              ) : activeLeaders.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {activeLeaders.map((acc) => {
                    const cls = db.classes.find((c) => c.id === acc.classId);
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => loginAsClassLeader(acc)}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-amber-300 hover:bg-amber-50/40"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">{acc.displayName}</p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {cls?.name} • កូដ {acc.accessCode} • PIN {acc.pin}
                          </p>
                        </div>
                        <CheckCircle2 className="h-4 w-4 text-amber-500 shrink-0 ml-2" />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 p-3 text-center text-[11px] text-slate-500">
                  <Users className="h-4 w-4 mx-auto mb-1 text-slate-400" />
                  មិនទាន់មានគណនីប្រធាន/អនុប្រធានថ្នាក់ទេ។ គ្រូបង្រៀនអាចចាត់តាំងបាន ៣ នាក់ក្នុង ១ ថ្នាក់។
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div
        className="ks-modal-backdrop no-print"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        {content}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-100 to-indigo-50/60 p-4">
      {content}
    </div>
  );
};
