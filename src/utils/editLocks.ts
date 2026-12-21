import { ActiveSession, EditLocksConfig } from '../types';

export function getDefaultEditLocksConfig(): EditLocksConfig {
  return {
    teachersLocked: false,
    studentsLocked: false,
    classLeadersLockedByClass: {},
    hourlyAttendanceEnabled: false,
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
        reason: 'ការកែប្រែសម្រាប់ប្រធាន/អនុប្រធានថ្នាក់នេះត្រូវបានបិទបណ្ដោះអាសន្ន (មើលបានប៉ុណ្ណោះ)',
      };
    }
  }
  return { locked: false, reason: '' };
}
