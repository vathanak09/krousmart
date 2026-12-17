import { ActiveTab, UserRole } from '../types';

export type PublicRoutePath = '/login' | '/reset-password';
export type ProtectedRoutePath =
  | '/dashboard'
  | '/attendance'
  | '/students'
  | '/seating'
  | '/picker'
  | '/teaching'
  | '/gradebook'
  | '/reports'
  | '/settings';

export type AppRoutePath = PublicRoutePath | ProtectedRoutePath;

export interface RouteDef {
  path: ProtectedRoutePath;
  tab: ActiveTab;
  titleKh: string;
  allowedRoles: UserRole[];
}

export const PROTECTED_ROUTES: RouteDef[] = [
  {
    path: '/dashboard',
    tab: 'dashboard',
    titleKh: 'ទំព័រដើម',
    allowedRoles: ['admin', 'teacher', 'class_leader', 'student', 'guest'],
  },
  {
    path: '/attendance',
    tab: 'attendance',
    titleKh: 'វត្តមានសិស្ស',
    allowedRoles: ['admin', 'teacher', 'class_leader', 'student', 'guest'],
  },
  {
    path: '/students',
    tab: 'students',
    titleKh: 'បញ្ជីសិស្ស',
    allowedRoles: ['admin', 'teacher', 'class_leader', 'student', 'guest'],
  },
  {
    path: '/seating',
    tab: 'seating',
    titleKh: 'ប្លង់តុ (2D / 3D)',
    allowedRoles: ['admin', 'teacher', 'class_leader', 'student', 'guest'],
  },
  {
    path: '/picker',
    tab: 'picker',
    titleKh: 'ហៅឈ្មោះ & ចែកក្រុម',
    allowedRoles: ['admin', 'teacher'],
  },
  {
    path: '/teaching',
    tab: 'teaching',
    titleKh: 'កំណត់ត្រាមេរៀន & កាលវិភាគ',
    allowedRoles: ['admin', 'teacher', 'class_leader', 'student', 'guest'],
  },
  {
    path: '/gradebook',
    tab: 'gradebook',
    titleKh: 'តារាងពិន្ទុ & មេគុណ',
    allowedRoles: ['admin', 'teacher', 'class_leader', 'student', 'guest'],
  },
  {
    path: '/reports',
    tab: 'reports',
    titleKh: 'លិខិតរដ្ឋបាល & របាយការណ៍',
    allowedRoles: ['admin', 'teacher', 'class_leader', 'student', 'guest'],
  },
  {
    path: '/settings',
    tab: 'settings',
    titleKh: 'កំណត់ (Setting)',
    allowedRoles: ['admin', 'teacher'],
  },
];

const ROUTE_BY_PATH = new Map<string, RouteDef>(PROTECTED_ROUTES.map((r) => [r.path, r]));
const ROUTE_BY_TAB = new Map<ActiveTab, RouteDef>(PROTECTED_ROUTES.map((r) => [r.tab, r]));

export function normalizePathname(rawPath: string): AppRoutePath {
  const clean = rawPath.replace(/\/+$/, '') || '/';
  if (clean === '/login') return '/login';
  if (clean === '/reset-password') return '/reset-password';
  if (clean === '/') return '/dashboard';
  const match = ROUTE_BY_PATH.get(clean);
  return match ? match.path : '/dashboard';
}

export function getRouteDefByPath(path: string): RouteDef {
  return ROUTE_BY_PATH.get(path) || PROTECTED_ROUTES[0];
}

export function getPathForTab(tab: ActiveTab): ProtectedRoutePath {
  return ROUTE_BY_TAB.get(tab)?.path || '/dashboard';
}

export function isRoleAllowedOnPath(path: string, role: UserRole): boolean {
  const def = ROUTE_BY_PATH.get(path);
  if (!def) return true;
  return def.allowedRoles.includes(role);
}
