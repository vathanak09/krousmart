import { ActiveSession, EditLocksConfig } from '../types';

/** Default weekdays with 2 sessions (Morning & Afternoon): Tuesday (2) & Friday (5). */
export const DEFAULT_DOUBLE_SESSION_WEEKDAYS: number[] = [2, 5];

export const WEEKDAY_OPTIONS_KH: Array<{ day: number; short: string; label: string }> = [
  { day: 1, short: 'ចន្ទ', label: 'ថ្ងៃចន្ទ' },
  { day: 2, short: 'អង្គារ', label: 'ថ្ងៃអង្គារ' },
  { day: 3, short: 'ពុធ', label: 'ថ្ងៃពុធ' },
  { day: 4, short: 'ព្រហ', label: 'ថ្ងៃព្រហស្បតិ៍' },
  { day: 5, short: 'សុក្រ', label: 'ថ្ងៃសុក្រ' },
  { day: 6, short: 'សៅរ៍', label: 'ថ្ងៃសៅរ៍' },
];

export function normalizeDoubleSessionWeekdays(raw?: unknown): number[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_DOUBLE_SESSION_WEEKDAYS];
  }
  const set = new Set<number>();
  for (const item of raw) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 6) {
      set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function isDoubleSessionIsoDate(isoDate: string, weekdays?: number[]): boolean {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const list = normalizeDoubleSessionWeekdays(weekdays);
  return list.includes(dt.getDay());
}

export function getDefaultEditLocksConfig(): EditLocksConfig {
  return {
    teachersLocked: false,
    studentsLocked: false,
    classLeadersLockedByClass: {},
    hourlyAttendanceEnabled: false,
    doubleSessionWeekdays: [...DEFAULT_DOUBLE_SESSION_WEEKDAYS],
  };
}

export function normalizeEditLocksConfig(raw?: unknown): EditLocksConfig {
  if (!raw || typeof raw !== 'object') {
    return getDefaultEditLocksConfig();
  }
  const obj = raw as Record<string, unknown>;
  const rawMap = obj.classLeadersLockedByClass;
  const classLeadersLockedByClass: Record<string, boolean> = {};
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const [classId, val] of Object.entries(rawMap as Record<string, unknown>)) {
      if (classId && Boolean(val)) {
        classLeadersLockedByClass[classId] = true;
      }
    }
  }
  return {
    teachersLocked: Boolean(obj.teachersLocked),
    studentsLocked: Boolean(obj.studentsLocked),
    classLeadersLockedByClass,
    hourlyAttendanceEnabled: Boolean(obj.hourlyAttendanceEnabled),
    doubleSessionWeekdays: normalizeDoubleSessionWeekdays(obj.doubleSessionWeekdays),
  };
}

export function extractEditLocksFromProfileJson(raw: unknown): EditLocksConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = (raw as Record<string, unknown>).editLocks;
  if (!candidate || typeof candidate !== 'object') return undefined;
  return normalizeEditLocksConfig(candidate);
}

export function isClassLeaderEditingLocked(
  config: EditLocksConfig | undefined,
  classId?: string
): boolean {
  if (!config || !classId) return false;
  return Boolean(config.classLeadersLockedByClass?.[classId]);
}

export function getRoleEditLockStatus(
  session: ActiveSession,
  config?: EditLocksConfig | null,
  activeClassId?: string
): { locked: boolean; reason: string } {
  const normalized = normalizeEditLocksConfig(config);
  if (session.role === 'admin' && !session.impersonatingFromAdmin) {
    return { locked: false, reason: '' };
  }
  if (session.role === 'teacher' && normalized.teachersLocked) {
    return {
      locked: true,
      reason: 'Admin បានបិទការកែប្រែសម្រាប់គ្រូបង្រៀនបណ្ដោះអាសន្ន (មើល និង Print បានប៉ុណ្ណោះ)',
    };
  }
  if (session.role === 'student' && normalized.studentsLocked) {
    return {
      locked: true,
      reason: 'Admin បានបិទការកែប្រែព័ត៌មានសិស្សបណ្ដោះអាសន្ន (មើលបានប៉ុណ្ណោះ)',
    };
  }
  if (session.role === 'class_leader') {
    const classId = session.assignedClassIds[0] || activeClassId || '';
    if (isClassLeaderEditingLocked(normalized, classId)) {
      return {
        locked: true,
        reason: 'បានបិទការកែព័ត៌មានផ្សេងៗ និងប្លង់តុ (ប្រធានថ្នាក់នៅតែអាចកត់វត្តមានថ្ងៃនេះ និងមើលបាន)',
      };
    }
  }
  return { locked: false, reason: '' };
}
