import { normalizeAcademicYearId } from './academicYear';

export interface UserUiPreferences {
  activeClassId?: string;
  selectedPeriodId?: string;
  honorSource?: string;
  attendanceReportMonth?: string;
}

function getPrefsKey(
  cloudKey: string | null | undefined,
  yearId: string | null | undefined
): string {
  if (!cloudKey) return '';
  return `krou_smart_ui_prefs_${cloudKey}_y_${normalizeAcademicYearId(yearId || '2026-2027')}`;
}

export function readUiPreferences(
  cloudKey: string | null | undefined,
  yearId: string | null | undefined
): UserUiPreferences {
  const key = getPrefsKey(cloudKey, yearId);
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as UserUiPreferences) : {};
  } catch {
    return {};
  }
}

export function updateUiPreferences(
  cloudKey: string | null | undefined,
  yearId: string | null | undefined,
  patch: Partial<UserUiPreferences>
): void {
  const key = getPrefsKey(cloudKey, yearId);
  if (!key) return;
  try {
    const cur = readUiPreferences(cloudKey, yearId);
    localStorage.setItem(key, JSON.stringify({ ...cur, ...patch }));
  } catch {
    // ignore storage errors (e.g. private browsing quota)
  }
}
