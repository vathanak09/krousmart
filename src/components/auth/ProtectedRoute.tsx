import React from 'react';
import { ArrowLeft, Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '../../types';
import { AuthPage } from './AuthPage';

interface ProtectedRouteProps {
  currentPath: string;
  onNavigatePath: (path: string) => void;
  children: React.ReactNode;
}

/**
 * Auth guard protecting all application routes.
 * Holds rendering during initial JWT/session verification (`getSession` + `getClaims`)
 * and routes unauthenticated or recovery visitors to `AuthPage`.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  currentPath,
  onNavigatePath,
  children,
}) => {
  const { authLoading, canAccessApp, isRecoveryMode } = useAuth();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="flex items-center gap-3 rounded-2xl bg-white px-6 py-4 shadow-md border border-slate-100">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600 shrink-0" />
          <span className="text-sm font-bold text-slate-700">
            កំពុងផ្ទៀងផ្ទាត់សិទ្ធិ Supabase Auth...
          </span>
        </div>
      </div>
    );
  }

  if (isRecoveryMode || currentPath === '/reset-password') {
    return (
      <AuthPage
        initialMode="recovery"
        intendedPath="/dashboard"
        onAuthSuccess={(target) => onNavigatePath(target || '/dashboard')}
      />
    );
  }

  if (!canAccessApp || currentPath === '/login') {
    const intended =
      currentPath === '/login' || currentPath === '/reset-password' ? '/dashboard' : currentPath;
    return (
      <AuthPage
        initialMode="signin"
        intendedPath={intended}
        onAuthSuccess={(target) => onNavigatePath(target || '/dashboard')}
      />
    );
  }

  return <>{children}</>;
};

interface RoleRouteProps {
  currentRole: UserRole;
  allowedRoles: UserRole[];
  onFallback: () => void;
  children: React.ReactNode;
}

/**
 * Role-based route guard enforcing School Role boundaries (`admin`, `teacher`, `class_leader`).
 */
export const RoleRoute: React.FC<RoleRouteProps> = ({
  currentRole,
  allowedRoles,
  onFallback,
  children,
}) => {
  if (!allowedRoles.includes(currentRole)) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-white p-6 shadow-xs space-y-3 text-center max-w-lg mx-auto my-6">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-base font-extrabold text-slate-900">
          គ្មានសិទ្ធិចូលប្រើទំព័រនេះទេ
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          ទំព័រនេះត្រូវបានការពារសម្រាប់តែ Admin សាលា ឬ គ្រូបង្រៀនប៉ុណ្ណោះ។
          គណនីប្រធាន/អនុប្រធានថ្នាក់អាចប្រើប្រាស់ ទំព័រដើម, វត្តមាន, បញ្ជីសិស្ស និងកំណត់ត្រាមេរៀន។
        </p>
        <button
          type="button"
          onClick={onFallback}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white"
        >
          <ArrowLeft className="h-4 w-4" /> ត្រឡប់ទៅទំព័រដើម
        </button>
      </div>
    );
  }

  return <>{children}</>;
};
