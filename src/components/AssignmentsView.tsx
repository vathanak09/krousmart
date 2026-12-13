import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CheckCheck,
  ClipboardList,
  Edit3,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  AppDatabase,
  Assignment,
  AssignmentCategory,
  AssignmentSubmission,
  Classroom,
  SubmissionStatus,
} from '../types';
import { ASSIGNMENT_CATEGORY_MAP, resolveStudentAvatarUrl, SCORE_PERIODS } from '../utils/constants';
import { computeAssignmentSubjectScores } from '../utils/grading';
import { uploadAttachmentFile } from '../utils/imageHelper';
import { AppDatePicker, AppSelect } from './ui/SystemControls';

interface AssignmentsViewProps {
  db: AppDatabase;
  activeClass: Classroom;
  session: ActiveSession;
  onSaveAssignment: (assignment: Assignment) => void;
  onDeleteAssignment: (assignmentId: string) => void;
  onSaveSubmissions: (submissions: AssignmentSubmission[]) => void;
  onSyncAssignmentScoresToPeriod: (
    periodId: string,
    subjectId: string,
    scoresByStudent: Record<string, number>,
    blendWeightPct: number
  ) => void;
}

export const AssignmentsView: React.FC<AssignmentsViewProps> = ({
  db,
  activeClass,
  session,
  onSaveAssignment,
  onDeleteAssignment,
  onSaveSubmissions,
  onSyncAssignmentScoresToPeriod,
}) => {
  const allowedSubjects = useMemo(() => {
    return activeClass.subjects;
  }, [activeClass.subjects]);
  const todayIso = new Date().toISOString().slice(0, 10);
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [editingAsg, setEditingAsg] = useState<Assignment | null>(null);
  const [selectedAsgId, setSelectedAsgId] = useState<string | null>(
    () => db.assignments.find((a) => a.classId === activeClass.id)?.id || null
  );
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync to monthly gradebook modal state
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncPeriodId, setSyncPeriodId] = useState('m_nov');
  const [syncSubjectId, setSyncSubjectId] = useState(activeClass.subjects[0]?.id || '');
  const [syncWeightPct, setSyncWeightPct] = useState(30); // e.g. 30% Homework + 70% Monthly Exam, or 100%

  const classStudents = useMemo(
    () =>
      db.students.filter(
        (s) => s.classId === activeClass.id && s.status === 'កំពុងសិក្សា'
      ),
    [db.students, activeClass.id]
  );

  const subjectMap = useMemo(
    () => new Map(activeClass.subjects.map((s) => [s.id, s])),
    [activeClass.subjects]
  );

  const classAssignments = useMemo(() => {
    return db.assignments
      .filter((a) => a.classId === activeClass.id)
      .filter((a) => subjectFilter === 'all' || a.subjectId === subjectFilter)
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }, [db.assignments, activeClass.id, subjectFilter]);

  const activeAssignment = useMemo(
    () =>
      classAssignments.find((a) => a.id === selectedAsgId) || classAssignments[0] || null,
    [classAssignments, selectedAsgId]
  );

  const openCreateAssignment = () => {
    setEditingAsg({
      id: `asg_${Date.now()}`,
      classId: activeClass.id,
      subjectId: allowedSubjects[0]?.id || activeClass.subjects[0]?.id || '',
      periodId: 'm_nov',
      title: '',
      category: 'homework',
      description: '',
      maxScore: 20,
      assignedDate: todayIso,
      dueDate: todayIso,
    });
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingAsg) return;
    setUploadingFile(true);
    try {
      const uploaded = await uploadAttachmentFile(file);
      setEditingAsg({
        ...editingAsg,
        attachmentUrl: uploaded.url,
        attachmentName: uploaded.name,
      });
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSaveAsgSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsg || !editingAsg.title.trim()) return;
    onSaveAssignment({
      ...editingAsg,
      title: editingAsg.title.trim(),
      maxScore: Math.max(1, Number(editingAsg.maxScore) || 10),
    });
    setSelectedAsgId(editingAsg.id);
    setEditingAsg(null);
  };

  const getStudentSubmission = (asgId: string, stuId: string): AssignmentSubmission => {
    const found = db.submissions.find(
      (s) => s.assignmentId === asgId && s.studentId === stuId
    );
    return (
      found || {
        id: `${asgId}_${stuId}`,
        assignmentId: asgId,
        studentId: stuId,
        status: 'missing',
        score: null,
        feedback: '',
        updatedAt: new Date().toISOString(),
      }
    );
  };

  const handleUpdateOneSubmission = (
    stuId: string,
    patch: Partial<AssignmentSubmission>
  ) => {
    if (!activeAssignment) return;
    const current = getStudentSubmission(activeAssignment.id, stuId);
    let clampedScore = patch.score !== undefined ? patch.score : current.score;
    if (typeof clampedScore === 'number') {
      clampedScore = Math.max(0, Math.min(activeAssignment.maxScore, clampedScore));
    }

    const nextStatus: SubmissionStatus =
      patch.status !== undefined
        ? patch.status
        : typeof clampedScore === 'number' && current.status === 'missing'
        ? 'submitted'
        : current.status;

    onSaveSubmissions([
      {
        ...current,
        ...patch,
        score: clampedScore,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      },
    ]);
  };

  const handleMarkAllSubmitted = () => {
    if (!activeAssignment) return;
    const batch: AssignmentSubmission[] = classStudents.map((stu) => {
      const cur = getStudentSubmission(activeAssignment.id, stu.id);
      return {
        ...cur,
        status: cur.status === 'missing' ? 'submitted' : cur.status,
        updatedAt: new Date().toISOString(),
      };
    });
    onSaveSubmissions(batch);
  };

  const handleExecuteSync = () => {
    const sub = subjectMap.get(syncSubjectId);
    if (!sub) return;
    const matchingAsgs = db.assignments.filter(
      (a) =>
        a.classId === activeClass.id &&
        a.subjectId === syncSubjectId &&
        a.periodId === syncPeriodId
    );
    if (matchingAsgs.length === 0) {
      alert('មិនមានលំហាត់សម្រាប់មុខវិជ្ជា និងខែដែលបានជ្រើសរើសនេះទេ។');
      return;
    }
    const computed = computeAssignmentSubjectScores(
      classStudents,
      matchingAsgs,
      db.submissions,
      sub.maxScore
    );
    if (Object.keys(computed).length === 0) {
      alert('មិនទាន់មានពិន្ទុលំហាត់ដែលបានដាក់រួចសម្រាប់គណនាទេ។');
      return;
    }
    onSyncAssignmentScoresToPeriod(syncPeriodId, syncSubjectId, computed, syncWeightPct);
    setSyncModalOpen(false);
    alert('បានបញ្ជូន និងគណនាពិន្ទុលំហាត់ចូលតារាងពិន្ទុប្រចាំខែដោយជោគជ័យ!');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="font-moul text-xl text-slate-900">
            លំហាត់ កិច្ចការផ្ទះ និងការដាក់ពិន្ទុ ({activeClass.name})
          </h1>
          <p className="text-sm text-slate-600">
            ដាក់លំហាត់តាមមុខវិជ្ជា តាមដានសិស្សប្រគល់កិច្ចការ និងបញ្ជូនពិន្ទុចូលតារាងប្រចាំខែ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setSyncSubjectId(activeAssignment?.subjectId || activeClass.subjects[0]?.id || '');
              setSyncPeriodId(activeAssignment?.periodId || 'm_nov');
              setSyncModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-indigo-800 hover:bg-indigo-100"
          >
            <RefreshCw className="h-4 w-4" />
            បញ្ជូនពិន្ទុលំហាត់ចូលខែ
          </button>
          <button
            onClick={openCreateAssignment}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            ដាក់លំហាត់ / កិច្ចការថ្មី
          </button>
        </div>
      </div>

      {/* Create / Edit Assignment Modal */}
      {editingAsg && (
        <form
          onSubmit={handleSaveAsgSubmit}
          className="rounded-2xl border-2 border-indigo-200 bg-white p-6 shadow-md space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-bold text-base text-indigo-950">
              {db.assignments.some((a) => a.id === editingAsg.id)
                ? 'កែប្រែលំហាត់ / កិច្ចការ'
                : 'បង្កើតលំហាត់ ឬកិច្ចការថ្មី'}
            </h2>
            <button
              type="button"
              onClick={() => setEditingAsg(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ចំណងជើងលំហាត់ / កិច្ចការ *
              </label>
              <input
                type="text"
                required
                placeholder="ឧ. លំហាត់សមីការដឺក្រេទី ២ ទំព័រ ៥៤"
                value={editingAsg.title}
                onChange={(e) => setEditingAsg({ ...editingAsg, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                មុខវិជ្ជា
              </label>
              <AppSelect
                value={editingAsg.subjectId}
                onChange={(v) =>
                  setEditingAsg({ ...editingAsg, subjectId: v })
                }
                title="មុខវិជ្ជា"
                searchable={allowedSubjects.length > 6}
                options={allowedSubjects.map((s) => ({
                  value: s.id,
                  label: s.name,
                }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ប្រភេទកិច្ចការ
              </label>
              <AppSelect
                value={editingAsg.category}
                onChange={(v) =>
                  setEditingAsg({
                    ...editingAsg,
                    category: v as AssignmentCategory,
                  })
                }
                title="ប្រភេទកិច្ចការ"
                options={[
                  { value: 'homework', label: 'កិច្ចការផ្ទះ' },
                  { value: 'classwork', label: 'លំហាត់ក្នុងថ្នាក់' },
                  { value: 'quiz', label: 'តេស្តខ្លី / សំណួរ' },
                  { value: 'project', label: 'កិច្ចការស្រាវជ្រាវ/ក្រុម' },
                ]}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                សម្រាប់ខែសិក្សា
              </label>
              <AppSelect
                value={editingAsg.periodId}
                onChange={(v) =>
                  setEditingAsg({ ...editingAsg, periodId: v })
                }
                title="សម្រាប់ខែសិក្សា"
                options={SCORE_PERIODS.filter((p) => p.kind === 'month').map((p) => ({
                  value: p.id,
                  label: p.label,
                  group: p.semester === 1 ? 'ឆមាសទី ១' : 'ឆមាសទី ២',
                }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ពិន្ទុពេញ *
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={editingAsg.maxScore}
                onChange={(e) =>
                  setEditingAsg({ ...editingAsg, maxScore: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ថ្ងៃដាក់កិច្ចការ
              </label>
              <AppDatePicker
                value={editingAsg.assignedDate}
                onChange={(v) =>
                  setEditingAsg({ ...editingAsg, assignedDate: v })
                }
                title="ថ្ងៃដាក់កិច្ចការ"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ថ្ងៃផុតកំណត់ប្រគល់
              </label>
              <AppDatePicker
                value={editingAsg.dueDate}
                onChange={(v) =>
                  setEditingAsg({ ...editingAsg, dueDate: v })
                }
                title="ថ្ងៃផុតកំណត់ប្រគល់"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              សេចក្ដីណែនាំ ឬប្រធានលំហាត់លម្អិត
            </label>
            <textarea
              rows={2}
              value={editingAsg.description}
              onChange={(e) =>
                setEditingAsg({ ...editingAsg, description: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                onChange={handleAttachFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Paperclip className="h-3.5 w-3.5" />
                {uploadingFile ? 'កំពុងភ្ជាប់ឯកសារ...' : 'ភ្ជាប់រូបភាពវិញ្ញាសា / PDF'}
              </button>
              {editingAsg.attachmentName && (
                <span className="text-xs font-medium text-indigo-700">
                  📎 {editingAsg.attachmentName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingAsg(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Save className="h-4 w-4" /> រក្សាទុកលំហាត់
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Main Split View: Assignment List (Left) + Student Submission & Grading Sheet (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 min-w-0">
            <span className="text-xs font-semibold text-slate-600 shrink-0">មុខវិជ្ជា៖</span>
            <AppSelect
              value={subjectFilter}
              onChange={setSubjectFilter}
              title="ច្រោះតាមមុខវិជ្ជា"
              searchable={allowedSubjects.length > 6}
              options={[
                { value: 'all', label: 'គ្រប់មុខវិជ្ជាទាំងអស់' },
                ...allowedSubjects.map((s) => ({
                  value: s.id,
                  label: s.name,
                })),
              ]}
              className="w-full sm:w-auto max-w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800"
            />
          </div>

          {classAssignments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center">
              <ClipboardList className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">មិនទាន់មានលំហាត់នៅឡើយទេ។</p>
            </div>
          ) : (
            classAssignments.map((asg) => {
              const isSelected = activeAssignment?.id === asg.id;
              const cat = ASSIGNMENT_CATEGORY_MAP[asg.category];
              const subName = subjectMap.get(asg.subjectId)?.name || '';
              const periodLabel =
                SCORE_PERIODS.find((p) => p.id === asg.periodId)?.shortLabel || '';
              const submittedCount = db.submissions.filter(
                (s) =>
                  s.assignmentId === asg.id &&
                  (s.status === 'submitted' || s.status === 'late')
              ).length;

              return (
                <div
                  key={asg.id}
                  onClick={() => setSelectedAsgId(asg.id)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${cat.badge}`}
                      >
                        {cat.label}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {subName}
                      </span>
                      {periodLabel && (
                        <span className="text-[11px] text-slate-500">• {periodLabel}</span>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => setEditingAsg({ ...asg })}
                        className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`លុបលំហាត់ "${asg.title}" មែនទេ?`)) {
                            onDeleteAssignment(asg.id);
                          }
                        }}
                        className="rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-2 font-bold text-sm text-slate-900">{asg.title}</h3>
                  {asg.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                      {asg.description}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                    <span className="text-slate-500">
                      ផុតកំណត់៖ <strong className="text-slate-700">{asg.dueDate}</strong>
                    </span>
                    <span className="font-bold text-indigo-700">
                      ប្រគល់ {submittedCount}/{classStudents.length} • ពិន្ទុពេញ {asg.maxScore}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Panel: Grading & Submission Sheet */}
        <div className="lg:col-span-7">
          {!activeAssignment ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
              សូមជ្រើសរើស ឬបង្កើតលំហាត់នៅផ្នែកខាងឆ្វេង ដើម្បីដាក់ពិន្ទុសិស្ស។
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-100 bg-slate-50/70 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-base text-slate-900">
                      {activeAssignment.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      មុខវិជ្ជា៖{' '}
                      <strong>{subjectMap.get(activeAssignment.subjectId)?.name}</strong> •
                      ពិន្ទុពេញ៖ <strong>{activeAssignment.maxScore} ពិន្ទុ</strong>
                    </p>
                    {activeAssignment.attachmentUrl && (
                      <a
                        href={activeAssignment.attachmentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        📎 បើកមើលឯកសារភ្ជាប់ ({activeAssignment.attachmentName || 'វិញ្ញាសា'})
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>

                  <button
                    onClick={handleMarkAllSubmitted}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCheck className="h-4 w-4" />
                    ធីក «បានប្រគល់» គ្រប់គ្នា
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">សិស្ស</th>
                      <th className="px-3 py-2.5">ស្ថានភាពប្រគល់</th>
                      <th className="px-3 py-2.5 text-center">
                        ពិន្ទុ (/{activeAssignment.maxScore})
                      </th>
                      <th className="px-3 py-2.5">មតិកែលម្អខ្លីៗ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classStudents.map((stu) => {
                      const sub = getStudentSubmission(activeAssignment.id, stu.id);
                      return (
                        <tr key={stu.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <img
                                src={resolveStudentAvatarUrl(stu.photoUrl, stu.fullNameKh, stu.gender)}
                                alt={stu.fullNameKh}
                                className="h-8 w-8 rounded-full object-cover"
                              />
                              <div>
                                <p className="font-bold text-slate-900">{stu.fullNameKh}</p>
                                <p className="text-[11px] text-slate-400">{stu.studentCode}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <AppSelect
                              value={sub.status}
                              onChange={(v) =>
                                handleUpdateOneSubmission(stu.id, {
                                  status: v as SubmissionStatus,
                                })
                              }
                              title={`ស្ថានភាពកិច្ចការ • ${stu.fullNameKh}`}
                              options={[
                                { value: 'submitted', label: 'បានប្រគល់' },
                                { value: 'late', label: 'ប្រគល់យឺត' },
                                { value: 'missing', label: 'មិនទាន់ប្រគល់' },
                                { value: 'excused', label: 'លើកលែងច្បាប់' },
                              ]}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                                sub.status === 'submitted'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : sub.status === 'late'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : sub.status === 'excused'
                                  ? 'border-slate-200 bg-slate-100 text-slate-600'
                                  : 'border-rose-200 bg-rose-50 text-rose-800'
                              }`}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={activeAssignment.maxScore}
                              step="0.5"
                              placeholder="—"
                              value={sub.score !== null ? sub.score : ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                handleUpdateOneSubmission(stu.id, {
                                  score: raw === '' ? null : Number(raw),
                                });
                              }}
                              className="no-spinner w-20 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold text-indigo-800 focus:border-indigo-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              placeholder="មតិគ្រូ..."
                              value={sub.feedback || ''}
                              onChange={(e) =>
                                handleUpdateOneSubmission(stu.id, {
                                  feedback: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs focus:bg-white focus:outline-none"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sync Assignments to Monthly Gradebook Modal */}
      {syncModalOpen && (
        <div
          className="ks-modal-backdrop no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSyncModalOpen(false);
          }}
        >
          <div className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-base text-slate-900">
                បញ្ជូនពិន្ទុលំហាត់ចូលតារាងពិន្ទុខែ
              </h3>
              <button
                onClick={() => setSyncModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              មុខងារនេះនឹងបូកសរុបពិន្ទុលំហាត់ទាំងអស់របស់មុខវិជ្ជាក្នុងខែនោះ រួចបម្លែងតាមពិន្ទុពេញរបស់មុខវិជ្ជា និងបញ្ចូលទៅក្នុងតារាងពិន្ទុប្រចាំខែដោយស្វ័យប្រវត្តិ។
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ជ្រើសរើសខែសិក្សា
                </label>
                <AppSelect
                  value={syncPeriodId}
                  onChange={setSyncPeriodId}
                  title="បញ្ចូលទៅកាន់ខែសិក្សា"
                  options={SCORE_PERIODS.filter((p) => p.kind === 'month').map((p) => ({
                    value: p.id,
                    label: p.label,
                    group: p.semester === 1 ? 'ឆមាសទី ១' : 'ឆមាសទី ២',
                  }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ជ្រើសរើសមុខវិជ្ជា
                </label>
                <AppSelect
                  value={syncSubjectId}
                  onChange={setSyncSubjectId}
                  title="មុខវិជ្ជាគោលដៅ"
                  searchable={allowedSubjects.length > 6}
                  options={allowedSubjects.map((s) => ({
                    value: s.id,
                    label: `${s.name} (ពិន្ទុពេញ ${s.maxScore})`,
                  }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  របៀបបញ្ចូលពិន្ទុ (សមាមាត្រភាគរយលំហាត់)
                </label>
                <AppSelect
                  value={String(syncWeightPct)}
                  onChange={(v) => setSyncWeightPct(Number(v))}
                  title="វិធីបូកបញ្ចូលពិន្ទុលំហាត់"
                  options={[
                    { value: '100', label: 'យកពិន្ទុលំហាត់ ១០០% ជំនួសពិន្ទុក្នុងខែផ្ទាល់' },
                    { value: '30', label: 'លំហាត់ ៣០% + ពិន្ទុប្រឡងដែលមានស្រាប់ ៧០%' },
                    { value: '40', label: 'លំហាត់ ៤០% + ពិន្ទុប្រឡងដែលមានស្រាប់ ៦០%' },
                    { value: '50', label: 'លំហាត់ ៥០% + ពិន្ទុប្រឡងដែលមានស្រាប់ ៥០%' },
                  ]}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setSyncModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs sm:text-sm font-medium text-slate-700"
              >
                បោះបង់
              </button>
              <button
                onClick={handleExecuteSync}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700"
              >
                គណនា និងបញ្ជូនពិន្ទុ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
