import { ActiveTab, AppTypographySettings, EditLocksConfig, NavMenuConfig } from '../types';
import { normalizeEditLocksConfig } from './editLocks';
import { normalizeAppTypography } from './khmerFonts';

export const DEFAULT_NAV_ORDER: ActiveTab[] = [
  'dashboard',
  'attendance',
  'students',
  'gradebook',
  'reports',
  'seating',
  'picker',
  'teaching',
  'settings',
];

/** Bottom nav shows 5 tabs + 1 "ម៉ឺនុយ" button = 6 slots total. */
export const MOBILE_BOTTOM_TAB_SLOTS = 5;

const VALID_TABS_SET = new Set<string>(DEFAULT_NAV_ORDER);

/**
 * Normalizes a persisted NavMenuConfig so every valid ActiveTab appears exactly once
 * in `order` and `hidden` contains only valid unique ActiveTab IDs (never locking out `settings`).
 */
export function normalizeNavMenuConfig(raw?: Partial<NavMenuConfig> | null): NavMenuConfig {
  const rawOrder = Array.isArray(raw?.order) ? raw!.order : [];
  const seen = new Set<ActiveTab>();
  const order: ActiveTab[] = [];

  for (const id of rawOrder) {
    if (typeof id === 'string' && VALID_TABS_SET.has(id) && !seen.has(id as ActiveTab)) {
      seen.add(id as ActiveTab);
      order.push(id as ActiveTab);
    }
  }
  for (const fallbackId of DEFAULT_NAV_ORDER) {
    if (!seen.has(fallbackId)) {
      seen.add(fallbackId);
      order.push(fallbackId);
    }
  }

  const rawHidden = Array.isArray(raw?.hidden) ? raw!.hidden : [];
  const hiddenSet = new Set<ActiveTab>();
  for (const id of rawHidden) {
    if (
      typeof id === 'string' &&
      VALID_TABS_SET.has(id) &&
      id !== 'settings'
    ) {
      hiddenSet.add(id as ActiveTab);
    }
  }

  // Guarantee at least 1 tab stays visible across the workspace
  if (hiddenSet.size >= DEFAULT_NAV_ORDER.length) {
    hiddenSet.delete('dashboard');
  }

  return {
    order,
    hidden: Array.from(hiddenSet),
  };
}

export function getDefaultNavMenuConfig(): NavMenuConfig {
  return {
    order: [...DEFAULT_NAV_ORDER],
    hidden: [],
  };
}

/**
 * Embeds `navMenu`, `editLocks`, and `departmentLine2` inside the existing `teacher_profiles.typography_settings` JSONB column
 * so Admin/Teacher settings sync across all devices & roles with zero SQL migration
 * and zero extra Supabase egress.
 */
export function serializeProfileTypographyJson(
  typography?: AppTypographySettings | null,
  navMenu?: NavMenuConfig | null,
  editLocks?: EditLocksConfig | null,
  departmentLine2?: string | null
): Record<string, unknown> {
  const baseTypo = normalizeAppTypography(typography);
  const payload: Record<string, unknown> = { ...baseTypo };
  if (navMenu) {
    payload.navMenu = normalizeNavMenuConfig(navMenu);
  }
  if (editLocks) {
    payload.editLocks = normalizeEditLocksConfig(editLocks);
  }
  if (typeof departmentLine2 === 'string') {
    payload.departmentLine2 = departmentLine2.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 200);
  }
  return payload;
}

export function extractDepartmentLine2FromProfileJson(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = (raw as Record<string, unknown>).departmentLine2;
  if (typeof candidate !== 'string') return undefined;
  return candidate.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 200);
}

export function extractNavMenuFromProfileJson(raw: unknown): NavMenuConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = (raw as Record<string, unknown>).navMenu;
  if (!candidate || typeof candidate !== 'object') return undefined;
  return normalizeNavMenuConfig(candidate as Partial<NavMenuConfig>);
}

export function applyNavMenuOrderAndVisibility<T extends { id: ActiveTab }>(
  roleItems: T[],
  config?: NavMenuConfig | null
): {
  orderedAll: T[];
  visibleItems: T[];
  hiddenItems: T[];
  bottomBarItems: T[];
} {
  const normalized = normalizeNavMenuConfig(config);
  const rankMap = new Map(normalized.order.map((id, idx) => [id, idx]));
  const hiddenSet = new Set(normalized.hidden);

  const orderedAll = [...roleItems].sort(
    (a, b) => (rankMap.get(a.id) ?? 999) - (rankMap.get(b.id) ?? 999)
  );
  let visibleItems = orderedAll.filter((item) => !hiddenSet.has(item.id));
  let hiddenItems = orderedAll.filter((item) => hiddenSet.has(item.id));

  // Never leave a role with 0 visible navigation buttons
  if (visibleItems.length === 0 && orderedAll.length > 0) {
    visibleItems = [orderedAll[0]];
    hiddenItems = orderedAll.slice(1);
  }

  return {
    orderedAll,
    visibleItems,
    hiddenItems,
    bottomBarItems: visibleItems.slice(0, MOBILE_BOTTOM_TAB_SLOTS),
  };
}
