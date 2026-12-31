import { supabase } from '../lib/supabase';
import {
  ActiveSession,
  StudentNote,
  StudentNoteSource,
  StudentNoteTagKey,
} from '../types';

export interface StudentNoteTagMeta {
  key: StudentNoteTagKey;
  label: string;
  badgeClass: string;
  activeClass: string;
  dotClass: string;
  level: number;
}

export const STUDENT_NOTE_TAGS: StudentNoteTagMeta[] = [
  {
    key: 'no_idea',
    label: 'អត់ចេះសោះ',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
    dotClass: 'bg-rose-500',
    level: 1,
  },
  {
    key: 'basic',
    label: 'ចេះតិចៗ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    activeClass: 'bg-amber-500 text-white border-amber-500 shadow-sm',
    dotClass: 'bg-amber-500',
    level: 2,
  },
  {
    key: 'average',
    label: 'បង្គួរ',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm',
    dotClass: 'bg-sky-500',
    level: 3,
  },
  {
    key: 'good',
    label: 'ពូកែ',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
    dotClass: 'bg-emerald-500',
    level: 4,
  },
  {
    key: 'excellent',
    label: 'ពូកែណាស់',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    activeClass: 'bg-violet-600 text-white border-violet-600 shadow-sm',
    dotClass: 'bg-violet-500',
    level: 5,
  },
  {
    key: 'other',
    label: 'ផ្សេងៗ',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    activeClass: 'bg-slate-700 text-white border-slate-700 shadow-sm',
    dotClass: 'bg-slate-400',
    level: 0,
  },
];

export const STUDENT_NOTE_TAG_MAP: Record<StudentNoteTagKey, StudentNoteTagMeta> =
  STUDENT_NOTE_TAGS.reduce(
    (acc, item) => {
      acc[item.key] = item;
      return acc;
    },
    {} as Record<StudentNoteTagKey, StudentNoteTagMeta>
  );

export const STUDENT_NOTE_SOURCE_LABELS: Record<StudentNoteSource, string> = {
  students: 'សិស្ស',
  seating: 'ប្លង់តុ',
  picker: 'ហៅឈ្មោះ',
  attendance: 'វត្តមាន',
};

export function getNoteTagMeta(tagKey: StudentNoteTagKey): StudentNoteTagMeta {
  return STUDENT_NOTE_TAG_MAP[tagKey] || STUDENT_NOTE_TAG_MAP.other;
}

export function getNoteDisplayLabel(note: Pick<StudentNote, 'tagKey' | 'customTag'>): string {
  if (note.tagKey === 'other' && note.customTag.trim()) {
    return note.customTag.trim();
  }
  return getNoteTagMeta(note.tagKey).label;
}

export interface StudentNoteSummary {
  latest: StudentNote;
  count: number;
  notes: StudentNote[];
}

export function getNoteSummaryByStudent(notes: StudentNote[]): Map<string, StudentNoteSummary> {
  const grouped = new Map<string, StudentNote[]>();
  for (const n of notes) {
    const arr = grouped.get(n.studentId);
    if (arr) {
      arr.push(n);
    } else {
      grouped.set(n.studentId, [n]);
    }
  }
  const summary = new Map<string, StudentNoteSummary>();
  grouped.forEach((arr, studentId) => {
    const sorted = [...arr].sort((a, b) => {
      const aStamp = a.updatedAt || a.createdAt;
      const bStamp = b.updatedAt || b.createdAt;
      const uDiff = bStamp.localeCompare(aStamp);
      if (uDiff !== 0) return uDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });
    summary.set(studentId, {
      latest: sorted[0],
      count: sorted.length,
      notes: sorted,
    });
  });
  return summary;
}

export function canEditOrDeleteNote(
  note: StudentNote,
  session: Pick<ActiveSession, 'role' | 'accountId'>
): boolean {
  if (session.role === 'admin') return true;
  if (session.role === 'teacher') return note.authorAccountId === session.accountId;
  return false;
}

export function formatNoteDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  } catch {
    return iso;
  }
}

export function createStudentNoteId(): string {
  return `sn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ==================== LOCAL CACHE + SUPABASE CLOUD SYNC ====================
const TABLE = 'student_notes';
const LOCAL_PREFIX = 'krou_smart_student_notes_v1';

function localCacheKey(ownerKey: string, yearId: string, classId: string): string {
  return `${LOCAL_PREFIX}::${ownerKey}::${yearId}::${classId}`;
}

export function readLocalStudentNotes(
  ownerKey: string,
  yearId: string,
  classId: string
): StudentNote[] {
  try {
    const raw = localStorage.getItem(localCacheKey(ownerKey, yearId, classId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudentNote[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalStudentNotes(
  ownerKey: string,
  yearId: string,
  classId: string,
  notes: StudentNote[]
): void {
  try {
    localStorage.setItem(localCacheKey(ownerKey, yearId, classId), JSON.stringify(notes));
  } catch {
    // ignore quota errors
  }
}

function normalizeTagKey(raw: unknown): StudentNoteTagKey {
  const val = String(raw || '');
  if (
    val === 'no_idea' ||
    val === 'basic' ||
    val === 'average' ||
    val === 'good' ||
    val === 'excellent' ||
    val === 'other'
  ) {
    return val;
  }
  return 'average';
}

function normalizeSource(raw: unknown): StudentNoteSource {
  const val = String(raw || '');
  if (val === 'students' || val === 'seating' || val === 'picker' || val === 'attendance') {
    return val;
  }
  return 'students';
}

function mapNoteRow(row: Record<string, unknown>): StudentNote {
  return {
    id: String(row.id || ''),
    classId: String(row.class_id || ''),
    studentId: String(row.student_id || ''),
    academicYearId: String(row.academic_year_id || '2026-2027'),
    tagKey: normalizeTagKey(row.tag_key),
    customTag: String(row.custom_tag || ''),
    subjectId: String(row.subject_id || ''),
    content: String(row.content || ''),
    source: normalizeSource(row.source),
    authorRole: String(row.author_role) === 'admin' ? 'admin' : 'teacher',
    authorAccountId: String(row.author_account_id || 'school_admin'),
    authorName: String(row.author_name || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function isMissingNotesTableErr(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('does not exist') && msg.includes(TABLE))
  );
}

export interface NotesFetchResult {
  notes: StudentNote[];
  missingTable: boolean;
  source: 'cloud' | 'local';
  error?: string;
}

export async function fetchStudentNotesCloud(params: {
  isStaffMode: boolean;
  adminUserId?: string;
  ownerKey: string;
  classId: string;
  yearId: string;
}): Promise<NotesFetchResult> {
  const { isStaffMode, adminUserId, ownerKey, classId, yearId } = params;
  const cached = readLocalStudentNotes(ownerKey, yearId, classId);

  if (isStaffMode) {
    try {
      const res = await fetch(
        `/api/staff/notes?classId=${encodeURIComponent(classId)}&yearId=${encodeURIComponent(yearId)}`,
        { credentials: 'same-origin', cache: 'no-store' }
      );
      if (!res.ok) {
        return { notes: cached, missingTable: false, source: 'local', error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        missingTable?: boolean;
        notes?: Record<string, unknown>[];
      };
      if (data.missingTable) {
        return { notes: cached, missingTable: true, source: 'local' };
      }
      const mapped = (data.notes || []).map(mapNoteRow);
      writeLocalStudentNotes(ownerKey, yearId, classId, mapped);
      return { notes: mapped, missingTable: false, source: 'cloud' };
    } catch (err) {
      return {
        notes: cached,
        missingTable: false,
        source: 'local',
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  }

  if (!supabase || !adminUserId) {
    return { notes: cached, missingTable: false, source: 'local' };
  }

  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select(
        'id, class_id, student_id, academic_year_id, tag_key, custom_tag, subject_id, content, source, author_role, author_account_id, author_name, created_at, updated_at'
      )
      .eq('teacher_id', adminUserId)
      .eq('class_id', classId)
      .eq('academic_year_id', yearId)
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      if (isMissingNotesTableErr(error)) {
        return { notes: cached, missingTable: true, source: 'local' };
      }
      return { notes: cached, missingTable: false, source: 'local', error: error.message };
    }

    const mapped = ((data || []) as Record<string, unknown>[]).map(mapNoteRow);
    writeLocalStudentNotes(ownerKey, yearId, classId, mapped);
    return { notes: mapped, missingTable: false, source: 'cloud' };
  } catch (err) {
    return {
      notes: cached,
      missingTable: false,
      source: 'local',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function saveStudentNoteCloud(params: {
  isStaffMode: boolean;
  adminUserId?: string;
  note: StudentNote;
}): Promise<{ ok: boolean; missingTable: boolean; note: StudentNote; error?: string }> {
  const { isStaffMode, adminUserId, note } = params;

  if (isStaffMode) {
    try {
      const res = await fetch('/api/staff/notes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId: note.classId,
          yearId: note.academicYearId,
          note: {
            id: note.id,
            studentId: note.studentId,
            tagKey: note.tagKey,
            customTag: note.customTag,
            subjectId: note.subjectId,
            content: note.content,
            source: note.source,
            createdAt: note.createdAt,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        missingTable?: boolean;
        note?: Record<string, unknown>;
        error?: string;
      };
      if (data.missingTable) {
        return { ok: false, missingTable: true, note };
      }
      if (!res.ok || !data.ok) {
        return { ok: false, missingTable: false, note, error: data.error || `HTTP ${res.status}` };
      }
      return {
        ok: true,
        missingTable: false,
        note: data.note ? mapNoteRow(data.note) : note,
      };
    } catch (err) {
      return {
        ok: false,
        missingTable: false,
        note,
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  }

  if (!supabase || !adminUserId) {
    return { ok: false, missingTable: false, note };
  }

  const nowIso = new Date().toISOString();
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .upsert(
        {
          teacher_id: adminUserId,
          class_id: note.classId,
          student_id: note.studentId,
          academic_year_id: note.academicYearId,
          id: note.id,
          tag_key: note.tagKey,
          custom_tag: note.customTag,
          subject_id: note.subjectId,
          content: note.content,
          source: note.source,
          author_role: note.authorRole,
          author_account_id: note.authorAccountId,
          author_name: note.authorName,
          created_at: note.createdAt || nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'teacher_id,id' }
      )
      .select(
        'id, class_id, student_id, academic_year_id, tag_key, custom_tag, subject_id, content, source, author_role, author_account_id, author_name, created_at, updated_at'
      )
      .single();

    if (error) {
      if (isMissingNotesTableErr(error)) {
        return { ok: false, missingTable: true, note };
      }
      return { ok: false, missingTable: false, note, error: error.message };
    }

    return {
      ok: true,
      missingTable: false,
      note: mapNoteRow(data as Record<string, unknown>),
    };
  } catch (err) {
    return {
      ok: false,
      missingTable: false,
      note,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function deleteStudentNoteCloud(params: {
  isStaffMode: boolean;
  adminUserId?: string;
  classId: string;
  id: string;
}): Promise<{ ok: boolean; missingTable: boolean; error?: string }> {
  const { isStaffMode, adminUserId, classId, id } = params;

  if (isStaffMode) {
    try {
      const res = await fetch(
        `/api/staff/notes?classId=${encodeURIComponent(classId)}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE', credentials: 'same-origin' }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        missingTable?: boolean;
        error?: string;
      };
      if (data.missingTable) return { ok: false, missingTable: true };
      if (!res.ok || !data.ok) {
        return { ok: false, missingTable: false, error: data.error || `HTTP ${res.status}` };
      }
      return { ok: true, missingTable: false };
    } catch (err) {
      return {
        ok: false,
        missingTable: false,
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  }

  if (!supabase || !adminUserId) return { ok: false, missingTable: false };

  try {
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('teacher_id', adminUserId)
      .eq('class_id', classId)
      .eq('id', id);

    if (error) {
      if (isMissingNotesTableErr(error)) return { ok: false, missingTable: true };
      return { ok: false, missingTable: false, error: error.message };
    }
    return { ok: true, missingTable: false };
  } catch (err) {
    return {
      ok: false,
      missingTable: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
