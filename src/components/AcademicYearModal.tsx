import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  FolderPlus,
  GraduationCap,
  Lock,
  Plus,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { AcademicYearPack, AppDatabase } from '../types';
import {
  NewYearCopyMode,
  normalizeAcademicYearId,
  previewAcademicYearTransition,
  suggestNextAcademicYear,
  toKhmerYearDigits,
} from '../utils/academicYear';

interface AcademicYearModalProps {
  open: boolean;
  db: AppDatabase;
  isAdmin: boolean;
  switching?: boolean;
  onClose: () => void;
  onSwitchYear: (yearId: string) => void;
  onToggleYearLock: (yearId: string, nextLocked: boolean) => void;
  onCreateNewYear: (payload: {
    newYearId: string;
    newYearLabel: string;
    mode: NewYearCopyMode;
    lockSourceYear: boolean;
    grade11TrackChoice: 'science' | 'social';
  }) => void;
}

export const AcademicYearModal: React.FC<AcademicYearModalProps> = ({
  open,
  db,
  isAdmin,
  switching = false,
  onClose,
  onSwitchYear,
  onToggleYearLock,
  onCreateNewYear,
}) => {
  const academicYearsList = useMemo(() => db.academicYears || [], [db.academicYears]);
  const [tab, setTab] = useState<'list' | 'create'>('list');
  const suggestion = useMemo(
    () => suggestNextAcademicYear(academicYearsList),
    [academicYearsList]
  );
  const [yearInput, setYearInput] = useState(suggestion.id);
  const [labelInput, setLabelInput] = useState(suggestion.label);
  const [copyMode, setCopyMode] = useState<NewYearCopyMode>(
    db.students.length > 0 ? 'promote' : db.classes.length > 0 ? 'copy_structure' : 'fresh'
  );
  const [lockSourceYear, setLockSourceYear] = useState(true);
  const [grade11Track, setGrade11Track] = useState<'science' | 'social'>('science');
  const [errMsg, setErrMsg] = useState('');

  const previewRows = useMemo(
    () => previewAcademicYearTransition(db, copyMode),
    [db, copyMode]
  );

  if (!open) return null;

  const openCreateTab = () => {
    const nextSug = suggestNextAcademicYear(academicYearsList);
    setYearInput(nextSug.id);
    setLabelInput(nextSug.label);
    setCopyMode(
      db.students.length > 0 ? 'promote' : db.classes.length > 0 ? 'copy_structure' : 'fresh'
    );
    setErrMsg('');
    setTab('create');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    const cleanId = normalizeAcademicYearId(yearInput);
    if (!cleanId) {
      setErrMsg('សូមបញ្ចូលឆ្នាំសិក្សា (ឧ. 2027-2028)។');
      return;
    }
    if (academicYearsList.some((y) => y.id === cleanId)) {
      setErrMsg(`ឆ្នាំសិក្សា ${cleanId} មានរួចហើយនៅក្នុងប្រព័ន្ធ!`);
      return;
    }
    const cleanLabel = labelInput.trim() || toKhmerYearDigits(cleanId);
    onCreateNewYear({
      newYearId: cleanId,
      newYearLabel: cleanLabel,
      mode: copyMode,
      lockSourceYear,
      grade11TrackChoice: grade11Track,
    });
    setTab('list');
    onClose();
  };

  const sortedYears: AcademicYearPack[] = [...academicYearsList].sort((a, b) =>
    b.id.localeCompare(a.id)
  );

  return (
    <div
      className="ks-modal-backdrop no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget && !switching) onClose();
      }}
    >
      <div className="ks-modal-card max-w-2xl rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-indigo-950 via-indigo-900 to-blue-800 px-4 py-3.5 sm:px-5 text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-indigo-950 shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                គ្រប់គ្រងកញ្ចប់ឆ្នាំសិក្សា (Academic Year Packs)
              </h3>
              <p className="text-[11px] text-indigo-100 truncate">
                បំបែកទិន្នន័យដាច់ដោយឡែកតាមឆ្នាំសិក្សា និងបង្កើតឆ្នាំថ្មីងាយស្រួល
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={switching}
            onClick={onClose}
            className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Bar */}
        {isAdmin && (
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 sm:px-5 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTab('list')}
              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                tab === 'list'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              ឆ្នាំសិក្សាទាំងអស់ ({academicYearsList.length})
            </button>
            <button
              type="button"
              onClick={openCreateTab}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                tab === 'create'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              <Plus className="h-3.5 w-3.5" /> បង្កើតឆ្នាំសិក្សាថ្មី
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-3.5 overscroll-contain touch-pan-y">
          {tab === 'list' ? (
            <>
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3 text-xs text-indigo-950 leading-relaxed">
                • ព័ត៌មានសាលា, ការកំណត់ Font (PC/Mobile) និងបញ្ជីគ្រូបង្រៀន ត្រូវបានប្រើប្រាស់ <strong>រួមទូទាំងគ្រប់ឆ្នាំសិក្សា</strong>។
                <br />• ថ្នាក់រៀន សិស្ស វត្តមាន និងពិន្ទុ ត្រូវបានរក្សាទុក <strong>ដាច់ដោយឡែកតាមឆ្នាំសិក្សានីមួយៗ</strong> ដើម្បីរក្សាល្បឿនលឿន និងសុវត្ថិភាពទិន្នន័យ។
              </div>

              <div className="space-y-2">
                {sortedYears.map((yr) => {
                  const isActive = yr.id === db.activeAcademicYearId;
                  return (
                    <div
                      key={yr.id}
                      className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 transition ${
                        isActive
                          ? 'border-indigo-500 bg-indigo-50/50 shadow-2xs'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-slate-900">
                            ឆ្នាំសិក្សា {yr.label}
                          </span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                            {yr.id}
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" /> កំពុងប្រើ
                            </span>
                          )}
                          {yr.locked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                              <Lock className="h-3 w-3" /> Read-Only
                            </span>
                          )}
                        </div>
                        {isActive && (
                          <p className="text-[11px] text-slate-500">
                            ថ្នាក់ {db.classes.length} • សិស្ស {db.students.length} នាក់
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={switching}
                            onClick={() => onToggleYearLock(yr.id, !yr.locked)}
                            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                              yr.locked
                                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                            title={yr.locked ? 'ដោះសោដើម្បីកែប្រែ' : 'ចាក់សោ Read-Only'}
                          >
                            {yr.locked ? (
                              <>
                                <Unlock className="h-3.5 w-3.5" /> ដោះសោ
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5" /> ចាក់សោ
                              </>
                            )}
                          </button>
                        )}
                        {!isActive && (
                          <button
                            type="button"
                            disabled={switching}
                            onClick={() => onSwitchYear(yr.id)}
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50"
                          >
                            {switching ? 'កំពុងបើក...' : 'បើកឆ្នាំនេះ'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <form id="ks-create-year-form" onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    កូដឆ្នាំសិក្សា (Format: 2027-2028) *
                  </label>
                  <input
                    type="text"
                    required
                    value={yearInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setYearInput(val);
                      setLabelInput(toKhmerYearDigits(normalizeAcademicYearId(val)));
                    }}
                    placeholder="2027-2028"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ឈ្មោះបង្ហាញលើឯកសារផ្លូវការ
                  </label>
                  <input
                    type="text"
                    required
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="២០២៧-២០២៨"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-extrabold text-slate-800">
                  ជ្រើសរើសវិធីបង្កើតឆ្នាំសិក្សាថ្មី (ពី {db.settings.academicYear})៖
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      {
                        id: 'promote' as const,
                        icon: <GraduationCap className="h-4 w-4 text-emerald-600 shrink-0" />,
                        title: '៣. ឡើងថ្នាក់សិស្សស្វ័យប្រវត្តិ (៧→៨ ... ១១→១២)',
                        desc: 'ឡើងថ្នាក់សិស្សកំពុងសិក្សាទៅកម្រិតបន្ទាប់, រក្សាពិន្ទុឆ្នាំចាស់ទុកក្នុងសិក្ខាគារិក, ចំណែកថ្នាក់ទី ១២ ចប់ការសិក្សា។',
                      },
                      {
                        id: 'copy_structure' as const,
                        icon: <Copy className="h-4 w-4 text-indigo-600 shrink-0" />,
                        title: '២. ចម្លងរចនាសម្ព័ន្ធថ្នាក់, មុខវិជ្ជា និងអក្សរកាត់ប៉ុណ្ណោះ',
                        desc: 'យកឈ្មោះថ្នាក់ (7A, 10C...) មុខវិជ្ជា និងអក្សរកាត់ពីឆ្នាំចាស់ តែគ្មានសិស្សទេ (សម្រាប់ Import Excel សិស្សថ្មី)។',
                      },
                      {
                        id: 'fresh' as const,
                        icon: <FolderPlus className="h-4 w-4 text-slate-600 shrink-0" />,
                        title: '១. ឆ្នាំថ្មីស្អាត (ប្រើព័ត៌មានសាលា, Font & បញ្ជីគ្រូដដែល)',
                        desc: 'ចាប់ផ្ដើមដោយមិនទាន់មានថ្នាក់រៀន — រួចបង្កើត ឬ Import Excel សិស្សរួមថ្មីទាំងស្រុង។',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCopyMode(opt.id)}
                      className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                        copyMode === opt.id
                          ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-300'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="mt-0.5">{opt.icon}</div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900">{opt.title}</p>
                        <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">
                          {opt.desc}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {copyMode === 'promote' &&
                db.classes.some((c) => c.gradeLevel.includes('១០') || /\b10/.test(c.name)) && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-1.5">
                    <label className="block text-[11px] font-extrabold text-indigo-950">
                      ផ្នែកលំនាំដើមសម្រាប់សិស្សឡើងពី ថ្នាក់ទី ១០ → ថ្នាក់ទី ១១៖
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'science', label: 'វិទ្យាសាស្ត្រពិត (SC)' },
                          { id: 'social', label: 'វិទ្យាសាស្ត្រសង្គម (SS)' },
                        ] as const
                      ).map((tr) => (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => setGrade11Track(tr.id)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold border ${
                            grade11Track === tr.id
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {tr.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {previewRows.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    សង្ខេបការរៀបចំថ្នាក់ថ្មី ({previewRows.length} ថ្នាក់ដើម)៖
                  </p>
                  <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {previewRows.map((p) => (
                      <div
                        key={p.sourceClassId}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                      >
                        <span className="font-bold text-slate-800 truncate">
                          {p.sourceClassName} →{' '}
                          <span className={p.targetClassName ? 'text-indigo-700' : 'text-amber-700'}>
                            {p.targetClassName || 'បញ្ចប់ថ្នាក់ទី ១២'}
                          </span>
                        </span>
                        {copyMode === 'promote' && (
                          <span className="text-[10px] font-bold text-slate-500 shrink-0">
                            {p.targetClassName ? `${p.promotedCount} នាក់` : `${p.graduatedCount} ចប់`}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-bold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lockSourceYear}
                  onChange={(e) => setLockSourceYear(e.target.checked)}
                  className="rounded border-amber-400 text-indigo-600"
                />
                <span>ចាក់សោឆ្នាំចាស់ ({db.settings.academicYear}) ជា Read-Only ការពារការកែខុស</span>
              </label>

              {errMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{errMsg}</span>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 rounded-b-3xl">
          <button
            type="button"
            disabled={switching}
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700"
          >
            បិទ
          </button>
          {tab === 'create' && isAdmin && (
            <button
              type="submit"
              form="ks-create-year-form"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs sm:text-sm font-extrabold text-white shadow-md hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" /> បង្កើត & បើកឆ្នាំសិក្សាថ្មី
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
