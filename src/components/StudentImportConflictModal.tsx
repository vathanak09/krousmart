import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  FolderPlus,
  GitCompare,
  RefreshCw,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { Classroom, Student } from '../types';
import {
  AnalyzedStudentImport,
  mergeStudentForUpdate,
  StudentImportConflict,
} from '../utils/excelHelper';

export type ConflictDecision = 'update' | 'allow_duplicate' | 'skip';

interface StudentImportConflictModalProps {
  open: boolean;
  analysis: AnalyzedStudentImport | null;
  onClose: () => void;
  onConfirmApply: (payload: {
    newClassesToCreate: Classroom[];
    studentsToAdd: Student[];
    studentsToUpdate: Student[];
    summaryText: string;
  }) => void;
}

export const StudentImportConflictModal: React.FC<StudentImportConflictModalProps> = ({
  open,
  analysis,
  onClose,
  onConfirmApply,
}) => {
  const [decisions, setDecisions] = useState<Record<string, ConflictDecision>>({});
  const [filterKind, setFilterKind] = useState<'all' | 'existing' | 'duplicate'>('all');

  const conflicts = analysis?.conflicts || [];

  const getDecision = (c: StudentImportConflict): ConflictDecision =>
    decisions[c.id] || 'skip';

  const setAllDecisions = (mode: 'accept_all' | 'skip_all') => {
    const next: Record<string, ConflictDecision> = {};
    conflicts.forEach((c) => {
      if (mode === 'skip_all') {
        next[c.id] = 'skip';
      } else {
        next[c.id] = c.duplicateInFile ? 'allow_duplicate' : 'update';
      }
    });
    setDecisions(next);
  };

  const visibleConflicts = useMemo(() => {
    return conflicts.filter((c) => {
      if (filterKind === 'existing') return !c.duplicateInFile;
      if (filterKind === 'duplicate') return c.duplicateInFile;
      return true;
    });
  }, [conflicts, filterKind]);

  const counts = useMemo(() => {
    let updateCount = 0;
    let dupAllowCount = 0;
    let skipCount = 0;
    conflicts.forEach((c) => {
      const d = decisions[c.id] || 'skip';
      if (d === 'update') updateCount += 1;
      else if (d === 'allow_duplicate') dupAllowCount += 1;
      else skipCount += 1;
    });
    return {
      newCount: (analysis?.newStudents.length || 0) + dupAllowCount,
      updateCount,
      skipCount,
    };
  }, [analysis, conflicts, decisions]);

  if (!open || !analysis) return null;

  const handleApply = () => {
    const extraAdds: Student[] = [];
    const updates: Student[] = [];

    conflicts.forEach((c) => {
      const d = getDecision(c);
      if (d === 'update' && c.existingStudent && !c.duplicateInFile) {
        updates.push(mergeStudentForUpdate(c.existingStudent, c.incomingStudent));
      } else if (d === 'allow_duplicate') {
        extraAdds.push(c.incomingStudent);
      }
    });

    const finalAdds = [...analysis.newStudents, ...extraAdds];
    const usedClassIds = new Set<string>([
      ...finalAdds.map((s) => s.classId),
      ...updates.map((s) => s.classId),
    ]);
    const finalNewClasses = analysis.newClassesToCreate.filter((c) => usedClassIds.has(c.id));

    const summaryText = `បន្ថែមថ្មី ${finalAdds.length} នាក់ • Update ${updates.length} នាក់ • បដិសេធស្ទួន ${counts.skipCount} នាក់${
      finalNewClasses.length > 0 ? ` • បង្កើតថ្នាក់ថ្មី ${finalNewClasses.length} ថ្នាក់` : ''
    }`;

    setDecisions({});
    onConfirmApply({
      newClassesToCreate: finalNewClasses,
      studentsToAdd: finalAdds,
      studentsToUpdate: updates,
      summaryText,
    });
  };

  return (
    <div
      className="ks-modal-backdrop no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setDecisions({});
          onClose();
        }
      }}
    >
      <div className="ks-modal-card max-w-4xl rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl flex flex-col">
        {/* Pinned Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-indigo-950 via-indigo-900 to-blue-800 px-4 py-3.5 sm:px-5 text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-indigo-950 shrink-0">
              <GitCompare className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                ផ្ទៀងផ្ទាត់សិស្សមានស្រាប់ និងទិន្នន័យស្ទួន (ផ្អែកលើអត្តលេខ)
              </h3>
              <p className="text-[11px] text-indigo-100 truncate">
                ប្រៀបធៀបទិន្នន័យចាស់ និងថ្មី មុននឹង Update ឬ បដិសេធសិស្សស្ទួន
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDecisions({});
              onClose();
            }}
            className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary & Bulk Actions */}
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 space-y-2.5 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
              <p className="text-[10px] font-bold text-emerald-700">សិស្សថ្មីស្អាត</p>
              <p className="text-sm font-extrabold text-emerald-950">
                {analysis.newStudents.length} នាក់
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-[10px] font-bold text-amber-800">ស្ទួន / មានរួច (ត្រូវសួរ)</p>
              <p className="text-sm font-extrabold text-amber-950">{conflicts.length} នាក់</p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2">
              <p className="text-[10px] font-bold text-indigo-700">ថ្នាក់បង្កើតថ្មី</p>
              <p className="text-sm font-extrabold text-indigo-950">
                {analysis.newClassesToCreate.length} ថ្នាក់
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <p className="text-[10px] font-bold text-slate-500">គ្មានឈ្មោះថ្នាក់ (រំលង)</p>
              <p className="text-sm font-extrabold text-slate-800">
                {analysis.skippedNoClassCount} ជួរ
              </p>
            </div>
          </div>

          {analysis.newClassesToCreate.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 font-extrabold text-indigo-900">
                <FolderPlus className="h-3.5 w-3.5 text-indigo-600" />
                ថ្នាក់នឹងបង្កើតស្វ័យប្រវត្តិ៖
              </span>
              {analysis.newClassesToCreate.map((cls) => (
                <span
                  key={cls.id}
                  className="rounded-lg bg-indigo-100 border border-indigo-200 px-2 py-0.5 font-extrabold text-indigo-900"
                >
                  ★ {cls.name}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `ទាំងអស់ (${conflicts.length})` },
                  {
                    id: 'existing',
                    label: `មានរួចក្នុងប្រព័ន្ធ (${conflicts.filter((c) => !c.duplicateInFile).length})`,
                  },
                  {
                    id: 'duplicate',
                    label: `ស្ទួនក្នុង Excel (${conflicts.filter((c) => c.duplicateInFile).length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterKind(tab.id)}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-bold transition ${
                    filterKind === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAllDecisions('accept_all')}
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-indigo-700"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Update / អនុញ្ញាតទាំងអស់
              </button>
              <button
                type="button"
                onClick={() => setAllDecisions('skip_all')}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-extrabold text-rose-700 hover:bg-rose-100"
              >
                <XCircle className="h-3.5 w-3.5" /> បដិសេធស្ទួនទាំងអស់
              </button>
            </div>
          </div>
        </div>

        {/* Conflict Rows List */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-3 overscroll-contain">
          {visibleConflicts.map((c) => {
            const decision = getDecision(c);
            const acceptLabel = c.duplicateInFile
              ? 'អនុញ្ញាតឲ្យចូល (ស្ទួន)'
              : 'Update ទិន្នន័យសិស្ស';
            const acceptValue: ConflictDecision = c.duplicateInFile
              ? 'allow_duplicate'
              : 'update';

            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-3.5 space-y-2.5 transition ${
                  decision === 'skip'
                    ? 'border-rose-200 bg-rose-50/35'
                    : 'border-indigo-300 bg-indigo-50/35'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-extrabold text-white">
                        អត្តលេខ៖ {c.studentCode}
                      </span>
                      <h4 className="text-sm font-extrabold text-slate-900 truncate">
                        {c.incomingStudent.fullNameKh}
                      </h4>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          c.duplicateInFile
                            ? 'bg-rose-100 text-rose-800'
                            : c.reason === 'existing_same_class'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-sky-100 text-sky-900'
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {c.duplicateInFile
                          ? 'ស្ទួនអត្តលេខក្នុង Excel'
                          : c.reason === 'existing_same_class'
                          ? `មានរួចក្នុងថ្នាក់ ${c.existingClassName || c.targetClassName}`
                          : `មានក្នុងថ្នាក់ ${c.existingClassName || 'ចាស់'} → ថ្នាក់ថ្មី ${c.targetClassName}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      ថ្នាក់គោលដៅ៖ <strong className="text-slate-800">{c.targetClassName}</strong>
                      {c.existingStudent && (
                        <>
                          {' '}
                          • ឈ្មោះចាស់៖{' '}
                          <strong className="text-slate-700">{c.existingStudent.fullNameKh}</strong> (
                          {c.existingClassName || '—'})
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setDecisions((prev) => ({ ...prev, [c.id]: acceptValue }))
                      }
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                        decision === acceptValue
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" /> {acceptLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDecisions((prev) => ({ ...prev, [c.id]: 'skip' }))
                      }
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                        decision === 'skip'
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-rose-50'
                      }`}
                    >
                      <XCircle className="h-3.5 w-3.5" /> បដិសេធ
                    </button>
                  </div>
                </div>

                {/* Comparison Diff Grid */}
                {c.diffs.length > 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="grid grid-cols-12 bg-slate-100 px-3 py-1.5 text-[10px] font-extrabold text-slate-600">
                      <div className="col-span-4 sm:col-span-3">ទិន្នន័យ (Field)</div>
                      <div className="col-span-4 sm:col-span-4">ចាស់ (ក្នុងប្រព័ន្ធ / ជួរទី១)</div>
                      <div className="col-span-4 sm:col-span-5">ថ្មី (ពី Excel)</div>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {c.diffs.map((d, i) => (
                        <div
                          key={i}
                          className="grid grid-cols-12 items-center gap-1 px-3 py-1.5 text-[11px]"
                        >
                          <div className="col-span-4 sm:col-span-3 font-bold text-slate-700 truncate">
                            {d.label}
                          </div>
                          <div className="col-span-4 sm:col-span-4 text-slate-500 break-words line-through decoration-rose-300">
                            {d.oldValue || '—'}
                          </div>
                          <div className="col-span-4 sm:col-span-5 font-bold text-indigo-800 break-words flex items-center gap-1">
                            <ArrowRight className="h-3 w-3 text-indigo-400 shrink-0 hidden sm:inline" />
                            <span>{d.newValue || '—'}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    ទិន្នន័យសិស្សថ្មីដូចគ្នាទាំងស្រុងជាមួយទិន្នន័យដែលមានស្រាប់។
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Pinned Footer */}
        <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-slate-200 bg-slate-50 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 rounded-b-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
            <span className="text-emerald-700">បន្ថែមថ្មី៖ {counts.newCount}</span>
            <span>•</span>
            <span className="text-indigo-700">Update៖ {counts.updateCount}</span>
            <span>•</span>
            <span className="text-rose-700">បដិសេធ៖ {counts.skipCount}</span>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDecisions({});
                onClose();
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700"
            >
              បោះបង់
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs sm:text-sm font-extrabold text-white shadow-md hover:bg-indigo-700"
            >
              <CheckCircle2 className="h-4 w-4" /> បញ្ជាក់ និងអនុវត្តការនាំចូល
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
