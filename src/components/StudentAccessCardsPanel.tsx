import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  KeyRound,
  Printer,
  RefreshCw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Classroom, SchoolSettings, Student } from '../types';
import { resolveStudentAvatarUrl } from '../utils/constants';

interface StudentAccessCardsPanelProps {
  settings: SchoolSettings;
  classroom: Classroom;
  students: Student[];
  onBulkUpdatePins: (updates: Array<{ studentId: string; loginPin: string }>) => void;
}

function generateSixDigitPin(): string {
  // Cryptographically random 6-digit code (100000..999999)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export const StudentAccessCardsPanel: React.FC<StudentAccessCardsPanelProps> = ({
  settings,
  classroom,
  students,
  onBulkUpdatePins,
}) => {
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftPin, setDraftPin] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'has_pin' | 'missing_pin'>('all');
  const [showPhotoOnCard, setShowPhotoOnCard] = useState(false);
  const [cardDensity, setCardDensity] = useState<'compact' | 'standard'>('compact');

  const activeStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === classroom.id && s.status === 'កំពុងសិក្សា')
        .sort((a, b) => a.fullNameKh.localeCompare(b.fullNameKh, 'km')),
    [students, classroom.id]
  );

  const missingCount = useMemo(
    () => activeStudents.filter((s) => !(s.loginPin || '').trim()).length,
    [activeStudents]
  );
  const readyCount = activeStudents.length - missingCount;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents.filter((s) => {
      const hasPin = Boolean((s.loginPin || '').trim());
      if (filterMode === 'has_pin' && !hasPin) return false;
      if (filterMode === 'missing_pin' && hasPin) return false;
      if (!q) return true;
      return (
        s.fullNameKh.toLowerCase().includes(q) ||
        s.fullNameEn.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        (s.loginPin || '').toLowerCase().includes(q)
      );
    });
  }, [activeStudents, search, filterMode]);

  const printableCards = useMemo(
    () => filtered.filter((s) => Boolean((s.loginPin || '').trim())),
    [filtered]
  );

  const handleGenerateMissing = () => {
    const used = new Set(activeStudents.map((s) => (s.loginPin || '').trim()).filter(Boolean));
    const updates: Array<{ studentId: string; loginPin: string }> = [];
    for (const s of activeStudents) {
      if ((s.loginPin || '').trim()) continue;
      let next = generateSixDigitPin();
      let guard = 0;
      while (used.has(next) && guard < 25) {
        next = generateSixDigitPin();
        guard += 1;
      }
      used.add(next);
      updates.push({ studentId: s.id, loginPin: next });
    }
    if (updates.length > 0) onBulkUpdatePins(updates);
  };

  const handleRegenerateAll = () => {
    if (activeStudents.length === 0) return;
    const ok = window.confirm(
      `បង្កើតលេខកូដ PIN ថ្មីជំនួសឱ្យសិស្សទាំង ${activeStudents.length} នាក់ក្នុងថ្នាក់ ${classroom.name} មែនទេ?\n(កាតចាស់នឹងលែងប្រើបានភ្លាមៗ)`
    );
    if (!ok) return;
    const used = new Set<string>();
    const updates = activeStudents.map((s) => {
      let next = generateSixDigitPin();
      let guard = 0;
      while (used.has(next) && guard < 25) {
        next = generateSixDigitPin();
        guard += 1;
      }
      used.add(next);
      return { studentId: s.id, loginPin: next };
    });
    onBulkUpdatePins(updates);
  };

  const handleGenerateOne = (studentId: string) => {
    onBulkUpdatePins([{ studentId, loginPin: generateSixDigitPin() }]);
  };

  const handleClearOne = (studentId: string) => {
    onBulkUpdatePins([{ studentId, loginPin: '' }]);
  };

  const handleSaveDraft = (studentId: string) => {
    const cleaned = draftPin.replace(/\s+/g, '').trim();
    if (!cleaned) {
      setEditingId(null);
      return;
    }
    onBulkUpdatePins([{ studentId, loginPin: cleaned.slice(0, 24) }]);
    setEditingId(null);
    setDraftPin('');
  };

  const handleCopyCardInfo = async (s: Student) => {
    const text = [
      `${settings.schoolName || 'Krou.Smart'} (${settings.academicYear || ''})`,
      `ថ្នាក់៖ ${classroom.name}`,
      `ឈ្មោះ៖ ${s.fullNameKh}`,
      `អត្តលេខ៖ ${s.studentCode || '-'}`,
      `PIN ចូលប្រព័ន្ធ៖ ${s.loginPin || '-'}`,
      `តំណចូល៖ ${window.location.origin}/login`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(s.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const loginHost =
    typeof window !== 'undefined' ? `${window.location.host}/login` : 'krousmart.vercel.app/login';

  return (
    <div className="space-y-4">
      {/* Control Toolbar (Hidden on Print) */}
      <div className="no-print rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-emerald-600 shrink-0" />
              <span className="truncate">កូដ & កាតចូលប្រព័ន្ធសិស្ស — ថ្នាក់ {classroom.name}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              បង្កើតលេខកូដ PIN ផ្ទាល់ខ្លួន និង Print កាត A4 (8 កាត/ទំព័រ) ឱ្យសិស្សចូលមើលពិន្ទុ កាលវិភាគ និងកែព័ត៌មានផ្ទាល់ខ្លួន។
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
              មានកូដ៖ {readyCount}
            </span>
            <span className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-extrabold text-amber-800">
              មិនទាន់មាន៖ {missingCount}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={missingCount === 0}
            onClick={handleGenerateMissing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-45"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>បង្កើតកូដអ្នកខ្វះ ({missingCount})</span>
          </button>
          <button
            type="button"
            disabled={activeStudents.length === 0}
            onClick={handleRegenerateAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900 hover:bg-amber-100 disabled:opacity-45"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>បង្កើតថ្មីទាំងអស់</span>
          </button>
          <button
            type="button"
            disabled={printableCards.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-45 sm:ml-auto"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print កាត A4 ({printableCards.length})</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ស្វែងរកឈ្មោះសិស្ស អត្តលេខ ឬ PIN..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 shrink-0">
            {(
              [
                ['all', 'ទាំងអស់'],
                ['has_pin', 'មានកូដ'],
                ['missing_pin', 'ខ្វះកូដ'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterMode(k)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                  filterMode === k
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
          <strong>ចំណាំ៖</strong> ប្រព័ន្ធរក្សាទុកលេខកូដ PIN ក្នុង Supabase (`students.login_pin`)។ សូមប្រាកដថាអ្នកបាន run SQL migration `alter table public.students add column if not exists login_pin text not null default '';` ម្ដងរួចហើយ។
        </div>
      </div>

      {/* Screen Management Table (Hidden on Print) */}
      <div className="no-print overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-100 text-xs">
          <thead className="bg-slate-50 text-[11px] font-extrabold text-slate-600">
            <tr>
              <th className="px-3 py-2.5 text-left w-10">#</th>
              <th className="px-3 py-2.5 text-left">សិស្ស</th>
              <th className="px-3 py-2.5 text-left">អត្តលេខ</th>
              <th className="px-3 py-2.5 text-left">លេខកូដ / PIN</th>
              <th className="px-3 py-2.5 text-right">សកម្មភាព</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((s, idx) => {
              const hasPin = Boolean((s.loginPin || '').trim());
              const isEditing = editingId === s.id;
              return (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 text-slate-400 font-bold">{idx + 1}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={resolveStudentAvatarUrl(s.photoUrl, s.fullNameKh, s.gender, idx)}
                        alt={s.fullNameKh}
                        className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{s.fullNameKh}</p>
                        <p className="text-[10.5px] text-slate-500">{s.gender}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-700">
                    {s.studentCode || '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftPin}
                          onChange={(e) => setDraftPin(e.target.value)}
                          placeholder="PIN ថ្មី"
                          maxLength={24}
                          className="w-28 rounded-lg border border-indigo-300 px-2 py-1 font-mono text-xs focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveDraft(s.id)}
                          className="rounded-lg bg-emerald-600 px-2 py-1 text-[10.5px] font-bold text-white"
                        >
                          រក្សាទុក
                        </button>
                      </div>
                    ) : hasPin ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(s.id);
                          setDraftPin(s.loginPin || '');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-mono text-xs font-extrabold text-emerald-800 hover:bg-emerald-100"
                        title="ចុចដើម្បីកែ PIN"
                      >
                        <KeyRound className="h-3 w-3" />
                        {s.loginPin}
                      </button>
                    ) : (
                      <span className="inline-flex items-center rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                        មិនទាន់មាន
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleGenerateOne(s.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                        title="បង្កើតកូដថ្មី"
                      >
                        <RefreshCw className="h-3 w-3 inline mr-1" />
                        {hasPin ? 'ប្តូរ' : 'បង្កើត'}
                      </button>
                      {hasPin && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleCopyCardInfo(s)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"
                            title="Copy ព័ត៌មានកាត"
                          >
                            {copiedId === s.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleClearOne(s.id)}
                            className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                            title="លុប/បិទកូដសិស្សនេះ"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  មិនមានសិស្សត្រូវនឹងលក្ខខណ្ឌស្វែងរកទេ
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Printable A4 Student Access Cards Grid — Ink-Save Black & White Design */}
      {printableCards.length > 0 && (
        <div className="space-y-3">
          <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
            <p className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
              <Scissors className="h-4 w-4 text-slate-600 shrink-0" />
              <span>
                គំរូកាតសន្សំទឹកថ្នាំ (Ink-Save •{' '}
                {cardDensity === 'compact' ? '2 × 5 = 10 កាត/ទំព័រ A4' : '2 × 4 = 8 កាត/ទំព័រ A4'})
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPhotoOnCard}
                  onChange={(e) => setShowPhotoOnCard(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>រូបថត (ស-ខ្មៅ)</span>
              </label>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setCardDensity('compact')}
                  className={`rounded-md px-2 py-0.5 font-bold transition ${
                    cardDensity === 'compact'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  2×5
                </button>
                <button
                  type="button"
                  onClick={() => setCardDensity('standard')}
                  className={`rounded-md px-2 py-0.5 font-bold transition ${
                    cardDensity === 'standard'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  2×4
                </button>
              </div>
            </div>
          </div>

          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              cardDensity === 'compact'
                ? 'gap-2.5 print:grid-cols-2 print:gap-2'
                : 'gap-3 print:grid-cols-2 print:gap-3'
            }`}
          >
            {printableCards.map((s) => {
              const hasRealPhoto =
                showPhotoOnCard &&
                Boolean(s.photoUrl) &&
                !s.photoUrl.startsWith('data:image/svg+xml');
              const compact = cardDensity === 'compact';
              return (
                <div
                  key={s.id}
                  className={`break-inside-avoid border border-dashed border-slate-500 bg-white text-slate-950 ${
                    compact ? 'rounded-md' : 'rounded-lg'
                  }`}
                >
                  {/* Minimal white header with thin bottom line (0 ink fill) */}
                  <div
                    className={`flex items-center justify-between gap-2 border-b border-slate-800 ${
                      compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-extrabold text-slate-950 truncate leading-tight">
                        {settings.schoolName || 'Krou.Smart'}
                      </p>
                      <p className="text-[9px] text-slate-600 truncate leading-tight">
                        កាតចូលប្រព័ន្ធសិស្ស • {settings.academicYear || classroom.academicYear}
                      </p>
                    </div>
                    <span className="rounded border border-slate-900 bg-white px-1.5 py-0.5 text-[10.5px] font-extrabold text-slate-950 shrink-0 leading-none">
                      {classroom.name}
                    </span>
                  </div>

                  {/* Body: pure white, optional grayscale real photo, outlined high-contrast PIN */}
                  <div
                    className={`flex items-center gap-2.5 ${
                      compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
                    }`}
                  >
                    {hasRealPhoto && (
                      <img
                        src={s.photoUrl}
                        alt={s.fullNameKh}
                        className={`${
                          compact ? 'h-11 w-11' : 'h-14 w-14'
                        } rounded border border-slate-400 object-cover grayscale shrink-0`}
                      />
                    )}
                    <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <p
                          className={`${
                            compact ? 'text-[13px]' : 'text-sm'
                          } font-extrabold text-slate-950 truncate leading-snug`}
                        >
                          {s.fullNameKh}
                        </p>
                        <p className="text-[10.5px] text-slate-700 leading-tight">
                          អត្តលេខ៖{' '}
                          <strong className="font-mono text-slate-950">
                            {s.studentCode || '—'}
                          </strong>
                          <span className="mx-1.5 text-slate-400">|</span>
                          ភេទ៖ {s.gender}
                        </p>
                      </div>
                      <div className="shrink-0 rounded border-[1.5px] border-slate-900 bg-white px-2 py-1 text-center">
                        <p className="text-[8px] font-bold uppercase tracking-wider text-slate-600 leading-none">
                          PIN
                        </p>
                        <p
                          className={`font-mono ${
                            compact ? 'text-[13px]' : 'text-sm'
                          } font-black tracking-wider text-slate-950 leading-tight mt-0.5`}
                        >
                          {s.loginPin}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Minimal hairline footer */}
                  <div
                    className={`border-t border-slate-300 bg-white text-[9px] text-slate-700 flex items-center justify-between gap-2 ${
                      compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
                    }`}
                  >
                    <span className="truncate">
                      ចូល៖ <strong className="text-slate-950">{loginHost}</strong>
                    </span>
                    <span className="shrink-0">ជ្រើស «សិស្ស» → {classroom.name}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
