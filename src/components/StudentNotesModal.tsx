import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Clock,
  Edit3,
  Loader2,
  Plus,
  StickyNote,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  Classroom,
  Student,
  StudentNote,
  StudentNoteSource,
  StudentNoteTagKey,
} from '../types';
import { resolveStudentAvatarUrl } from '../utils/constants';
import {
  canEditOrDeleteNote,
  formatNoteDateTime,
  STUDENT_NOTE_SOURCE_LABELS,
  STUDENT_NOTE_TAGS,
} from '../utils/studentNotes';
import { StudentNoteTagBadge } from './StudentNoteTagBadge';
import { AppSelect, AppSelectOption } from './ui/SystemControls';

export interface SaveStudentNoteInput {
  id?: string;
  classId?: string;
  studentId: string;
  tagKey: StudentNoteTagKey;
  customTag: string;
  subjectId: string;
  content: string;
  source: StudentNoteSource;
}

interface StudentNotesModalProps {
  open: boolean;
  onClose: () => void;
  student: Student | null;
  classroom: Classroom;
  session: ActiveSession;
  notes: StudentNote[];
  defaultSource: StudentNoteSource;
  onSaveNote: (input: SaveStudentNoteInput) => Promise<boolean>;
  onDeleteNote: (note: StudentNote) => Promise<boolean>;
  readOnly?: boolean;
  missingTable?: boolean;
}

export const StudentNotesModal: React.FC<StudentNotesModalProps> = ({
  open,
  onClose,
  student,
  classroom,
  session,
  notes,
  defaultSource,
  onSaveNote,
  onDeleteNote,
  readOnly = false,
  missingTable = false,
}) => {
  const [tagKey, setTagKey] = useState<StudentNoteTagKey>('average');
  const [customTag, setCustomTag] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [content, setContent] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  const studentNotes = useMemo(() => {
    if (!student) return [];
    return notes
      .filter((n) => n.studentId === student.id && n.classId === classroom.id)
      .sort((a, b) => {
        const aStamp = a.updatedAt || a.createdAt;
        const bStamp = b.updatedAt || b.createdAt;
        const diff = bStamp.localeCompare(aStamp);
        return diff !== 0 ? diff : b.createdAt.localeCompare(a.createdAt);
      });
  }, [notes, student, classroom.id]);

  const latestNote = studentNotes[0] || null;

  const subjectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const sub of classroom.subjects || []) {
      map.set(sub.id, sub.name);
    }
    return map;
  }, [classroom.subjects]);

  const subjectOptions: AppSelectOption[] = useMemo(
    () => [
      { value: '', label: 'ទូទៅ (មិនជ្រើសមុខវិជ្ជា)' },
      ...(classroom.subjects || []).map((sub) => ({
        value: sub.id,
        label: sub.name,
        subLabel: sub.teacherName || undefined,
      })),
    ],
    [classroom.subjects]
  );

  useEffect(() => {
    if (open) {
      setTagKey(latestNote ? latestNote.tagKey : 'average');
      setCustomTag(latestNote && latestNote.tagKey === 'other' ? latestNote.customTag : '');
      setSubjectId('');
      setContent('');
      setEditingNoteId(null);
      setConfirmDeleteId(null);
      setFormError('');
    }
    // Only prefill when modal opens or switches student
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, student?.id]);

  if (!open || !student || typeof document === 'undefined') return null;

  const isManager = session.role === 'admin' || session.role === 'teacher';
  if (!isManager) return null;

  const avatarUrl = resolveStudentAvatarUrl(student.photoUrl, student.fullNameKh, student.gender);

  const resetForm = (nextLatest?: StudentNote | null) => {
    const basis = nextLatest !== undefined ? nextLatest : latestNote;
    setTagKey(basis ? basis.tagKey : 'average');
    setCustomTag(basis && basis.tagKey === 'other' ? basis.customTag : '');
    setSubjectId('');
    setContent('');
    setEditingNoteId(null);
    setFormError('');
  };

  const handleStartEdit = (note: StudentNote) => {
    setEditingNoteId(note.id);
    setTagKey(note.tagKey);
    setCustomTag(note.customTag);
    setSubjectId(note.subjectId);
    setContent(note.content);
    setConfirmDeleteId(null);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || saving) return;

    const trimmedCustom = customTag.trim();
    const trimmedContent = content.trim();

    if (tagKey === 'other' && !trimmedCustom && !trimmedContent) {
      setFormError('សូមបញ្ចូលឈ្មោះ Tag ផ្ទាល់ខ្លួន ឬខ្លឹមសារ Note។');
      return;
    }
    if (trimmedCustom.length > 40) {
      setFormError('Tag ផ្ទាល់ខ្លួនមិនត្រូវលើស 40 តួអក្សរទេ។');
      return;
    }
    if (trimmedContent.length > 1000) {
      setFormError('ខ្លឹមសារ Note មិនត្រូវលើស 1000 តួអក្សរទេ។');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const ok = await onSaveNote({
        id: editingNoteId || undefined,
        classId: classroom.id,
        studentId: student.id,
        tagKey,
        customTag: tagKey === 'other' ? trimmedCustom : '',
        subjectId,
        content: trimmedContent,
        source: defaultSource,
      });
      if (ok) {
        resetForm({
          id: editingNoteId || 'pending',
          classId: classroom.id,
          studentId: student.id,
          academicYearId: '',
          tagKey,
          customTag: tagKey === 'other' ? trimmedCustom : '',
          subjectId,
          content: trimmedContent,
          source: defaultSource,
          authorRole: session.role === 'admin' ? 'admin' : 'teacher',
          authorAccountId: session.accountId,
          authorName: session.displayName,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (note: StudentNote) => {
    if (readOnly || deletingId) return;
    setDeletingId(note.id);
    try {
      const ok = await onDeleteNote(note);
      if (ok) {
        if (editingNoteId === note.id) {
          resetForm();
        }
        setConfirmDeleteId(null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  return createPortal(
    <div
      className="ks-modal-backdrop no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ks-modal-card max-w-xl rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 flex flex-col">
        {/* Pinned Header */}
        <div className="shrink-0 flex items-center justify-between gap-2.5 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-3.5 bg-gradient-to-r from-indigo-50/70 to-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={avatarUrl}
              alt={student.fullNameKh}
              className="h-10 w-10 rounded-full object-cover object-top border border-indigo-200 shrink-0 bg-slate-100"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <StickyNote className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 truncate">
                  {student.fullNameKh}
                </h3>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {classroom.name} • Note & ការវាយតម្លៃសិស្ស ({studentNotes.length})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 shrink-0"
            aria-label="បិទ"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-3.5 sm:px-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {/* Current Unified Assessment Summary Card */}
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 px-3 py-2.5 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-extrabold text-indigo-950 truncate">
                ការវាយតម្លៃបច្ចុប្បន្ន
              </span>
              {latestNote ? (
                <StudentNoteTagBadge
                  note={latestNote}
                  count={studentNotes.length}
                  maxLabelWidthClass="max-w-[160px]"
                />
              ) : (
                <span className="text-[10.5px] font-bold text-slate-400">
                  មិនទាន់មាន Tag វាយតម្លៃទេ
                </span>
              )}
            </div>
            <p className="text-[10px] text-indigo-700/80 leading-snug">
              រួមគ្នាគ្រប់ទំព័រ (សិស្ស • ប្លង់តុ • ហៅឈ្មោះ • វត្តមាន)
            </p>
          </div>

          {missingTable && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <div className="min-w-0">
                <p className="font-bold">មិនទាន់បាន Run Migration `019_student_notes.sql` ទេ</p>
                <p className="text-amber-700">
                  ទិន្នន័យបច្ចុប្បន្នត្រូវបានរក្សាទុកបណ្ដោះអាសន្ននៅលើឧបករណ៍នេះ (Local cache)។
                </p>
              </div>
            </div>
          )}

          {/* Add / Edit Form */}
          {!readOnly ? (
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5 min-w-0">
                  {editingNoteId ? (
                    <>
                      <Edit3 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                      <span className="truncate">កែប្រែ Note វាយតម្លៃ</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                      <span className="truncate">កត់ត្រា Note ថ្មី (អាចរក្សាទុកតែ Tag បាន)</span>
                    </>
                  )}
                </span>
                {editingNoteId && (
                  <button
                    type="button"
                    onClick={() => resetForm()}
                    className="text-[11px] font-bold text-slate-500 hover:text-slate-700 shrink-0"
                  >
                    បោះបង់ការកែ
                  </button>
                )}
              </div>

              {/* 5+1 Tag Chips */}
              <div className="flex flex-wrap gap-1.5">
                {STUDENT_NOTE_TAGS.map((tag) => {
                  const selected = tagKey === tag.key;
                  return (
                    <button
                      key={tag.key}
                      type="button"
                      onClick={() => {
                        setTagKey(tag.key);
                        setFormError('');
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                        selected
                          ? tag.activeClass
                          : `${tag.badgeClass} hover:opacity-90`
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          selected ? 'bg-white' : tag.dotClass
                        }`}
                      />
                      <span>{tag.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Tag input (when 'other' selected) */}
              {tagKey === 'other' && (
                <div>
                  <input
                    type="text"
                    value={customTag}
                    onChange={(e) => {
                      setCustomTag(e.target.value);
                      setFormError('');
                    }}
                    maxLength={40}
                    placeholder="វាយឈ្មោះ Tag ផ្ទាល់ខ្លួន (អតិបរមា 40 តួអក្សរ)..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                  <div className="mt-0.5 text-right text-[10px] text-slate-400">
                    {customTag.length}/40
                  </div>
                </div>
              )}

              {/* Optional Subject Select */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="text-[11px] font-bold text-slate-600 shrink-0 flex items-center gap-1">
                  <BookOpen className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>មុខវិជ្ជា (ស្រេចចិត្ត)</span>
                </label>
                <div className="flex-1 min-w-0">
                  <AppSelect
                    value={subjectId}
                    onChange={setSubjectId}
                    options={subjectOptions}
                    title="ជ្រើសមុខវិជ្ជា"
                    placeholder="ទូទៅ (មិនជ្រើសមុខវិជ្ជា)"
                    allowClear
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:border-indigo-400"
                  />
                </div>
              </div>

              {/* Optional Note Textarea */}
              <div>
                <textarea
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    setFormError('');
                  }}
                  rows={2}
                  maxLength={1000}
                  placeholder="កំណត់សម្គាល់បន្ថែមអំពីសិស្ស (អាចទុកទទេបាន)..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 resize-none"
                />
                <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span className="truncate">
                    ប្រភព៖ {STUDENT_NOTE_SOURCE_LABELS[defaultSource]}
                  </span>
                  <span className="shrink-0">{content.length}/1000</span>
                </div>
              </div>

              {formError && (
                <p className="text-[11px] font-bold text-rose-600">{formError}</p>
              )}

              <div className="flex flex-col sm:flex-row sm:justify-end gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>{editingNoteId ? 'រក្សាទុកការកែប្រែ' : 'រក្សាទុក Note'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 font-medium">
              មើលបានតែប៉ុណ្ណោះ (Read-Only)៖ ការកែប្រែត្រូវបានបិទបណ្ដោះអាសន្ន។
            </div>
          )}

          {/* Notes History List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>ប្រវត្តិ Note & ការវាយតម្លៃ ({studentNotes.length})</span>
              </h4>
            </div>

            {studentNotes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 py-8 px-4 text-center">
                <StickyNote className="h-7 w-7 text-slate-300 mx-auto mb-1.5" />
                <p className="text-xs font-bold text-slate-500">មិនទាន់មាន Note សម្រាប់សិស្សនេះទេ</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  ជ្រើស Tag ខាងលើរួចចុច «រក្សាទុក Note» ដើម្បីកត់ត្រា។
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {studentNotes.map((note) => {
                  const canModify = !readOnly && canEditOrDeleteNote(note, session);
                  const subjectName = note.subjectId ? subjectMap.get(note.subjectId) : '';
                  const isConfirmingDelete = confirmDeleteId === note.id;

                  return (
                    <div
                      key={note.id}
                      className={`rounded-2xl border p-3 transition ${
                        editingNoteId === note.id
                          ? 'border-indigo-400 bg-indigo-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <StudentNoteTagBadge
                            note={note}
                            maxLabelWidthClass="max-w-[160px]"
                          />
                          {subjectName && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 max-w-full">
                              <BookOpen className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate max-w-[140px]">{subjectName}</span>
                            </span>
                          )}
                        </div>

                        {canModify && (
                          <div className="flex items-center gap-1 shrink-0">
                            {!isConfirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(note)}
                                  className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200"
                                  title="កែប្រែ"
                                  aria-label="កែប្រែ"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(note.id)}
                                  className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200"
                                  title="លុប"
                                  aria-label="លុប"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingId === note.id}
                                  onClick={() => handleConfirmDelete(note)}
                                  className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {deletingId === note.id ? '...' : 'លុប'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                                >
                                  ទេ
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {note.content && (
                        <p className="mt-2 text-xs text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                          {note.content}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-slate-400">
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <User className="h-3 w-3 shrink-0" />
                          <span className="truncate font-medium text-slate-500">
                            {note.authorName || (note.authorRole === 'admin' ? 'Admin' : 'គ្រូបង្រៀន')}
                          </span>
                          {note.authorRole === 'admin' && (
                            <span className="rounded bg-slate-100 px-1 text-[9px] font-bold text-slate-500">
                              Admin
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          កត់ពី {STUDENT_NOTE_SOURCE_LABELS[note.source] || note.source} •{' '}
                          {formatNoteDateTime(note.updatedAt || note.createdAt)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
