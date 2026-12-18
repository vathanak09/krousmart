import { supabase } from '../lib/supabase';
import { Classroom, Student } from '../types';
import {
  clampSeatingRows,
  getDeskKey,
  getDeskSides,
  getSeatOccupantId,
  getSeatingConfig,
  SEATING_DESK_COLS,
} from './seatingLayout';

export type PickerMode = 'wheel' | 'shuffle' | 'group';
export type PickerResultTag = 'star' | 'ok' | 'retry' | 'absent';
export type PickerGenderFilter = 'all' | 'boy' | 'girl';
export type PickerGroupMode = 'random' | 'alternate_gender';

export interface PickerHistoryItem {
  id: string;
  studentId: string;
  studentName: string;
  gender: 'ប្រុស' | 'ស្រី';
  calledAt: string;
  tag?: PickerResultTag;
  note?: string;
}

export interface PickerGroup {
  id: string;
  name: string;
  studentIds: string[];
}

export interface PickerSettings {
  excludeAbsent: boolean;
  noRepeat: boolean;
  genderFilter: PickerGenderFilter;
  excludedIds: string[];
  timerSec: number;
  soundEnabled: boolean;
  groupCount: number;
  groupMode: PickerGroupMode;
}

export interface PickerSessionPayload {
  calledIds: string[];
  history: PickerHistoryItem[];
  groups: PickerGroup[];
  settings: PickerSettings;
}

export interface PickerSession {
  id: string;
  classId: string;
  academicYearId: string;
  ownerAccountId: string;
  name: string;
  mode: PickerMode;
  payload: PickerSessionPayload;
  createdAt: string;
  updatedAt: string;
}

const TABLE = 'student_picker_sessions';
const LOCAL_PREFIX = 'krou_smart_picker_v1';

export const WHEEL_PALETTE = [
  '#4f46e5', // indigo
  '#0891b2', // cyan
  '#059669', // emerald
  '#d97706', // amber
  '#e11d48', // rose
  '#7c3aed', // violet
  '#2563eb', // blue
  '#ea580c', // orange
  '#0d9488', // teal
  '#db2777', // pink
];

export const DEFAULT_PICKER_SETTINGS: PickerSettings = {
  excludeAbsent: true,
  noRepeat: true,
  genderFilter: 'all',
  excludedIds: [],
  timerSec: 30,
  soundEnabled: true,
  groupCount: 4,
  groupMode: 'alternate_gender',
};

export function createEmptyPayload(): PickerSessionPayload {
  return {
    calledIds: [],
    history: [],
    groups: [],
    settings: { ...DEFAULT_PICKER_SETTINGS },
  };
}

export function normalizePickerPayload(raw: unknown): PickerSessionPayload {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const rawSettings =
    obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
      ? (obj.settings as Record<string, unknown>)
      : {};
  const settings: PickerSettings = {
    excludeAbsent: typeof rawSettings.excludeAbsent === 'boolean' ? rawSettings.excludeAbsent : true,
    noRepeat: typeof rawSettings.noRepeat === 'boolean' ? rawSettings.noRepeat : true,
    genderFilter:
      rawSettings.genderFilter === 'boy' || rawSettings.genderFilter === 'girl'
        ? rawSettings.genderFilter
        : 'all',
    excludedIds: Array.isArray(rawSettings.excludedIds)
      ? rawSettings.excludedIds.map(String).filter(Boolean)
      : [],
    timerSec:
      typeof rawSettings.timerSec === 'number' && rawSettings.timerSec >= 0 && rawSettings.timerSec <= 600
        ? Math.round(rawSettings.timerSec)
        : 30,
    soundEnabled: typeof rawSettings.soundEnabled === 'boolean' ? rawSettings.soundEnabled : true,
    groupCount:
      typeof rawSettings.groupCount === 'number'
        ? Math.max(2, Math.min(12, Math.round(rawSettings.groupCount)))
        : 4,
    groupMode: rawSettings.groupMode === 'random' ? 'random' : 'alternate_gender',
  };

  return {
    calledIds: Array.isArray(obj.calledIds) ? Array.from(new Set(obj.calledIds.map(String).filter(Boolean))) : [],
    history: Array.isArray(obj.history)
      ? (obj.history as PickerHistoryItem[]).filter((h) => h && h.id && h.studentId).slice(0, 250)
      : [],
    groups: Array.isArray(obj.groups)
      ? (obj.groups as PickerGroup[]).filter((g) => g && g.id && Array.isArray(g.studentIds)).slice(0, 12)
      : [],
    settings,
  };
}

export function shuffleArray<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function generateStudentGroups(
  students: Student[],
  groupCount: number,
  mode: PickerGroupMode
): PickerGroup[] {
  const count = Math.max(2, Math.min(12, Math.round(groupCount)));
  const buckets: string[][] = Array.from({ length: count }, () => []);

  if (mode === 'alternate_gender') {
    const boys = shuffleArray(students.filter((s) => s.gender === 'ប្រុស'));
    const girls = shuffleArray(students.filter((s) => s.gender === 'ស្រី'));
    const others = shuffleArray(
      students.filter((s) => s.gender !== 'ប្រុស' && s.gender !== 'ស្រី')
    );
    let idx = 0;
    for (const s of [...boys, ...girls, ...others]) {
      buckets[idx % count].push(s.id);
      idx += 1;
    }
  } else {
    const shuffled = shuffleArray(students);
    shuffled.forEach((s, i) => {
      buckets[i % count].push(s.id);
    });
  }

  return buckets.map((studentIds, i) => ({
    id: `grp_${i + 1}`,
    name: `ក្រុមទី ${i + 1}`,
    studentIds,
  }));
}

export function findStudentSeatLabel(classroom: Classroom, studentId: string): string | null {
  const rows = clampSeatingRows(classroom.seatingRows);
  const map = classroom.seatingMap || {};
  const cfg = getSeatingConfig(map);
  const hiddenSet = new Set(cfg.hiddenDesks);
  const tripleSet = new Set(cfg.tripleDesks);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < SEATING_DESK_COLS; c++) {
      if (hiddenSet.has(getDeskKey(r, c))) continue;
      for (const side of getDeskSides(tripleSet, r, c, 'student')) {
        if (getSeatOccupantId(map, r, c, side) === studentId) {
          const sideLabel = side === 'L' ? 'ឆ្វេង' : side === 'M' ? 'កណ្ដាល' : 'ស្ដាំ';
          return `ជួរ ${c + 1} • តុ ${r + 1} (${sideLabel})`;
        }
      }
    }
  }
  return null;
}

// ==================== 0 KB WEB AUDIO FEEDBACK ====================
let sharedAudioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playWheelTick(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.035);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
  } catch {
    // ignore audio block
  }
}

export function playWinnerChime(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    try {
      const t = ctx.currentTime + i * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    } catch {
      // ignore audio block
    }
  });
}

export function playTimerBeep(enabled: boolean, finalBeep = false): void {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = finalBeep ? 'square' : 'sine';
    osc.frequency.setValueAtTime(finalBeep ? 880 : 540, ctx.currentTime);
    gain.gain.setValueAtTime(finalBeep ? 0.1 : 0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (finalBeep ? 0.45 : 0.12));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (finalBeep ? 0.48 : 0.14));
  } catch {
    // ignore
  }
}

// ==================== LOCAL CACHE + SUPABASE CLOUD SYNC ====================
function localCacheKey(ownerAccountId: string, yearId: string, classId: string): string {
  return `${LOCAL_PREFIX}::${ownerAccountId}::${yearId}::${classId}`;
}

export function readLocalPickerSessions(
  ownerAccountId: string,
  yearId: string,
  classId: string
): PickerSession[] {
  try {
    const raw = localStorage.getItem(localCacheKey(ownerAccountId, yearId, classId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalPickerSessions(
  ownerAccountId: string,
  yearId: string,
  classId: string,
  sessions: PickerSession[]
): void {
  try {
    localStorage.setItem(localCacheKey(ownerAccountId, yearId, classId), JSON.stringify(sessions));
  } catch {
    // ignore quota errors
  }
}

function mapPickerRow(row: Record<string, unknown>): PickerSession {
  const modeRaw = String(row.mode || 'wheel');
  const mode: PickerMode = modeRaw === 'shuffle' || modeRaw === 'group' ? modeRaw : 'wheel';
  return {
    id: String(row.id),
    classId: String(row.class_id || ''),
    academicYearId: String(row.academic_year_id || '2026-2027'),
    ownerAccountId: String(row.owner_account_id || 'school_admin'),
    name: String(row.name || 'ឈុតហៅឈ្មោះ'),
    mode,
    payload: normalizePickerPayload(row.payload),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function isMissingPickerTableErr(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('does not exist') && msg.includes(TABLE))
  );
}

export interface PickerSyncFetchResult {
  sessions: PickerSession[];
  missingTable: boolean;
  error?: string;
  source: 'cloud' | 'local';
}

export async function fetchPickerSessionsCloud(params: {
  isStaffMode: boolean;
  adminUserId?: string;
  ownerAccountId: string;
  classId: string;
  yearId: string;
}): Promise<PickerSyncFetchResult> {
  const { isStaffMode, adminUserId, ownerAccountId, classId, yearId } = params;
  const cached = readLocalPickerSessions(ownerAccountId, yearId, classId);

  if (isStaffMode) {
    try {
      const res = await fetch(
        `/api/staff/picker?classId=${encodeURIComponent(classId)}&yearId=${encodeURIComponent(yearId)}`,
        { credentials: 'same-origin', cache: 'no-store' }
      );
      if (!res.ok) {
        return { sessions: cached, missingTable: false, source: 'local', error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        missingTable?: boolean;
        sessions?: Record<string, unknown>[];
      };
      if (data.missingTable) {
        return { sessions: cached, missingTable: true, source: 'local' };
      }
      const mapped = (data.sessions || []).map(mapPickerRow);
      writeLocalPickerSessions(ownerAccountId, yearId, classId, mapped);
      return { sessions: mapped, missingTable: false, source: 'cloud' };
    } catch (err) {
      return {
        sessions: cached,
        missingTable: false,
        source: 'local',
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  }

  if (!supabase || !adminUserId) {
    return { sessions: cached, missingTable: false, source: 'local' };
  }

  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('id, class_id, academic_year_id, owner_account_id, name, mode, payload, created_at, updated_at')
      .eq('teacher_id', adminUserId)
      .eq('owner_account_id', ownerAccountId)
      .eq('class_id', classId)
      .eq('academic_year_id', yearId)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingPickerTableErr(error)) {
        return { sessions: cached, missingTable: true, source: 'local' };
      }
      return { sessions: cached, missingTable: false, source: 'local', error: error.message };
    }

    const mapped = ((data || []) as Record<string, unknown>[]).map(mapPickerRow);
    writeLocalPickerSessions(ownerAccountId, yearId, classId, mapped);
    return { sessions: mapped, missingTable: false, source: 'cloud' };
  } catch (err) {
    return {
      sessions: cached,
      missingTable: false,
      source: 'local',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function savePickerSessionCloud(params: {
  isStaffMode: boolean;
  adminUserId?: string;
  session: PickerSession;
}): Promise<{ ok: boolean; missingTable: boolean; session: PickerSession; error?: string }> {
  const { isStaffMode, adminUserId, session } = params;

  if (isStaffMode) {
    try {
      const res = await fetch('/api/staff/picker', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId: session.classId,
          yearId: session.academicYearId,
          session: {
            id: session.id,
            name: session.name,
            mode: session.mode,
            payload: session.payload,
            createdAt: session.createdAt,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        missingTable?: boolean;
        session?: Record<string, unknown>;
        error?: string;
      };
      if (data.missingTable) {
        return { ok: false, missingTable: true, session };
      }
      if (!res.ok || !data.ok) {
        return { ok: false, missingTable: false, session, error: data.error || `HTTP ${res.status}` };
      }
      return {
        ok: true,
        missingTable: false,
        session: data.session ? mapPickerRow(data.session) : session,
      };
    } catch (err) {
      return {
        ok: false,
        missingTable: false,
        session,
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  }

  if (!supabase || !adminUserId) {
    return { ok: false, missingTable: false, session };
  }

  const nowIso = new Date().toISOString();
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          teacher_id: adminUserId,
          owner_account_id: session.ownerAccountId,
          class_id: session.classId,
          academic_year_id: session.academicYearId,
          id: session.id,
          name: session.name,
          mode: session.mode,
          payload: session.payload,
          created_at: session.createdAt || nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'teacher_id,owner_account_id,class_id,id' }
      )
      .select('id, class_id, academic_year_id, owner_account_id, name, mode, payload, created_at, updated_at')
      .single();

    if (error) {
      if (isMissingPickerTableErr(error)) {
        return { ok: false, missingTable: true, session };
      }
      return { ok: false, missingTable: false, session, error: error.message };
    }
    return { ok: true, missingTable: false, session: mapPickerRow(data as Record<string, unknown>) };
  } catch (err) {
    return {
      ok: false,
      missingTable: false,
      session,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function deletePickerSessionCloud(params: {
  isStaffMode: boolean;
  adminUserId?: string;
  ownerAccountId: string;
  classId: string;
  id: string;
}): Promise<{ ok: boolean; missingTable: boolean; error?: string }> {
  const { isStaffMode, adminUserId, ownerAccountId, classId, id } = params;

  if (isStaffMode) {
    try {
      const res = await fetch(
        `/api/staff/picker?classId=${encodeURIComponent(classId)}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE', credentials: 'same-origin' }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        missingTable?: boolean;
        error?: string;
      };
      if (data.missingTable) return { ok: false, missingTable: true };
      if (!res.ok || !data.ok) return { ok: false, missingTable: false, error: data.error || `HTTP ${res.status}` };
      return { ok: true, missingTable: false };
    } catch (err) {
      return { ok: false, missingTable: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  }

  if (!supabase || !adminUserId) return { ok: false, missingTable: false };

  try {
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('teacher_id', adminUserId)
      .eq('owner_account_id', ownerAccountId)
      .eq('class_id', classId)
      .eq('id', id);
    if (error) {
      if (isMissingPickerTableErr(error)) return { ok: false, missingTable: true };
      return { ok: false, missingTable: false, error: error.message };
    }
    return { ok: true, missingTable: false };
  } catch (err) {
    return { ok: false, missingTable: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}
