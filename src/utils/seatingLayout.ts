import { Classroom, Student } from '../types';

export type TeacherDeskPosition = 'left' | 'center' | 'right';
export type DoorSidePosition = 'left' | 'right';
export type AutoArrangeMode = 'order' | 'alternate_gender';

export interface SeatingPreset {
  id: string;
  name: string;
  rows: number; // 6..9
  deskPos: TeacherDeskPosition;
  doorSide: DoorSidePosition;
  winLeft: number; // 0..5
  winRight: number; // 0..5
  seats: Record<string, string>; // `${r}-${c}-${L|R}` -> studentId
  savedAt: string;
}

export interface SeatingConfig {
  deskPos: TeacherDeskPosition;
  doorSide: DoorSidePosition;
  winLeft: number; // 0..5
  winRight: number; // 0..5
  presets: SeatingPreset[];
}

export const SEATING_DESK_COLS = 4;
export const SEATING_MIN_ROWS = 6;
export const SEATING_MAX_ROWS = 9;
export const SEATING_DEFAULT_WINDOWS = 3;
export const SEATING_MAX_WINDOWS = 5;
export const MAX_SEATING_PRESETS = 10;

export const META_DESK_POS_KEY = '__meta__deskPos';
export const META_DOOR_SIDE_KEY = '__meta__doorSide';
export const META_WIN_LEFT_KEY = '__meta__winLeft';
export const META_WIN_RIGHT_KEY = '__meta__winRight';
export const META_PRESETS_KEY = '__meta__presets';

export function clampWindowCount(raw?: unknown, fallback = SEATING_DEFAULT_WINDOWS): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(SEATING_MAX_WINDOWS, n));
}

export function isSeatMetaKey(key: string): boolean {
  return key.startsWith('__meta__');
}

export function clampSeatingRows(raw?: number | null): number {
  const n = Math.floor(Number(raw) || SEATING_MIN_ROWS);
  return Math.max(SEATING_MIN_ROWS, Math.min(SEATING_MAX_ROWS, n));
}

export function getSafeDeskPos(raw?: unknown): TeacherDeskPosition {
  return raw === 'left' || raw === 'right' ? raw : 'center';
}

export function getSafeDoorSide(raw?: unknown): DoorSidePosition {
  return raw === 'left' ? 'left' : 'right';
}

export function parseSeatingPresets(raw?: string): SeatingPreset[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SeatingPreset[] = [];
    for (const item of parsed.slice(0, MAX_SEATING_PRESETS)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = String(obj.id || '').trim();
      const name = String(obj.name || '').trim().slice(0, 60);
      if (!id || !name) continue;
      const cleanSeats: Record<string, string> = {};
      if (obj.seats && typeof obj.seats === 'object' && !Array.isArray(obj.seats)) {
        for (const [k, v] of Object.entries(obj.seats as Record<string, unknown>)) {
          if (!isSeatMetaKey(k) && typeof v === 'string' && v.trim()) {
            cleanSeats[k] = v.trim();
          }
        }
      }
      out.push({
        id,
        name,
        rows: clampSeatingRows(Number(obj.rows)),
        deskPos: getSafeDeskPos(obj.deskPos),
        doorSide: getSafeDoorSide(obj.doorSide),
        winLeft: clampWindowCount(obj.winLeft),
        winRight: clampWindowCount(obj.winRight),
        seats: cleanSeats,
        savedAt: String(obj.savedAt || ''),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function getSeatingConfig(map?: Record<string, string> | null): SeatingConfig {
  const safe = map || {};
  return {
    deskPos: getSafeDeskPos(safe[META_DESK_POS_KEY]),
    doorSide: getSafeDoorSide(safe[META_DOOR_SIDE_KEY]),
    winLeft: clampWindowCount(safe[META_WIN_LEFT_KEY]),
    winRight: clampWindowCount(safe[META_WIN_RIGHT_KEY]),
    presets: parseSeatingPresets(safe[META_PRESETS_KEY]),
  };
}

export function withSeatingConfig(
  map: Record<string, string> | undefined | null,
  patch: Partial<SeatingConfig>
): Record<string, string> {
  const next: Record<string, string> = { ...(map || {}) };
  if (patch.deskPos !== undefined) {
    next[META_DESK_POS_KEY] = getSafeDeskPos(patch.deskPos);
  }
  if (patch.doorSide !== undefined) {
    next[META_DOOR_SIDE_KEY] = getSafeDoorSide(patch.doorSide);
  }
  if (patch.winLeft !== undefined) {
    next[META_WIN_LEFT_KEY] = String(clampWindowCount(patch.winLeft));
  }
  if (patch.winRight !== undefined) {
    next[META_WIN_RIGHT_KEY] = String(clampWindowCount(patch.winRight));
  }
  if (patch.presets !== undefined) {
    next[META_PRESETS_KEY] = JSON.stringify(patch.presets.slice(0, MAX_SEATING_PRESETS));
  }
  return next;
}

export function extractPureSeats(map?: Record<string, string> | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(map || {})) {
    if (!isSeatMetaKey(k) && typeof v === 'string' && v.trim()) {
      out[k] = v.trim();
    }
  }
  return out;
}

export function getSeatOccupantId(
  map: Record<string, string> | undefined | null,
  r: number,
  c: number,
  side: 'L' | 'R'
): string {
  const safe = map || {};
  const key = `${r}-${c}-${side}`;
  if (safe[key]) return safe[key];
  // Backwards compatibility with legacy single-seat `${r}-${c}` keys
  if (side === 'L' && safe[`${r}-${c}`]) return safe[`${r}-${c}`];
  return '';
}

export function resolveSeatValue(map: Record<string, string>, key: string): string {
  if (map[key]) return map[key];
  const legacyMatch = key.match(/^(\d+-\d+)-L$/);
  if (legacyMatch && map[legacyMatch[1]]) return map[legacyMatch[1]];
  return '';
}

export function setSeatMapValue(map: Record<string, string>, key: string, studentId: string): void {
  const legacyMatch = key.match(/^(\d+-\d+)-L$/);
  if (legacyMatch && legacyMatch[1] in map) {
    delete map[legacyMatch[1]];
  }
  if (studentId) map[key] = studentId;
  else delete map[key];
}

export function clearPureSeatsPreservingMeta(
  map?: Record<string, string> | null
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(map || {})) {
    if (isSeatMetaKey(k)) {
      next[k] = v;
    }
  }
  return next;
}

export function buildAutoArrangedSeats(
  students: Student[],
  mode: AutoArrangeMode
): { seats: Record<string, string>; rows: number } {
  const active = students.filter((s) => s.status === 'កំពុងសិក្សា');
  let ordered: Student[] = [];

  if (mode === 'alternate_gender') {
    const females = active.filter((s) => s.gender === 'ស្រី');
    const males = active.filter((s) => s.gender !== 'ស្រី');
    const maxLen = Math.max(females.length, males.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < females.length) ordered.push(females[i]);
      if (i < males.length) ordered.push(males[i]);
    }
  } else {
    ordered = [...active];
  }

  const rows = clampSeatingRows(Math.ceil(ordered.length / (SEATING_DESK_COLS * 2)));
  const seats: Record<string, string> = {};
  ordered.forEach((stu, idx) => {
    const deskIdx = Math.floor(idx / 2);
    const side: 'L' | 'R' = idx % 2 === 0 ? 'L' : 'R';
    const r = Math.floor(deskIdx / SEATING_DESK_COLS);
    if (r >= SEATING_MAX_ROWS) return;
    const c = deskIdx % SEATING_DESK_COLS;
    seats[`${r}-${c}-${side}`] = stu.id;
  });

  return { seats, rows };
}

export function applySeatingPreset(cls: Classroom, preset: SeatingPreset): Classroom {
  const currentConfig = getSeatingConfig(cls.seatingMap);
  const nextMap = withSeatingConfig(
    { ...preset.seats },
    {
      deskPos: preset.deskPos,
      doorSide: preset.doorSide,
      winLeft: clampWindowCount(preset.winLeft),
      winRight: clampWindowCount(preset.winRight),
      presets: currentConfig.presets,
    }
  );
  return {
    ...cls,
    seatingCols: SEATING_DESK_COLS,
    seatingRows: clampSeatingRows(preset.rows),
    seatingMap: nextMap,
  };
}
