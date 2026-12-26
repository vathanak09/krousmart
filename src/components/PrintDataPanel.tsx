import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  extractTokenKeys,
  GlobalPrintConfig,
  PrintCustomVar,
  PrintLiveDataField,
  PrintRegionId,
  PrintSelection,
  PrintTextboxObject,
} from '../utils/printConfig';

type InjectTarget = 'new_box' | 'selected_box' | 'title' | 'subtitle';

interface PrintDataPanelProps {
  cfg: GlobalPrintConfig;
  liveFields: PrintLiveDataField[];
  liveMap: Record<string, string>;
  selection: PrintSelection;
  showRawTokens: boolean;
  onToggleShowRawTokens: () => void;
  onInjectToken: (tokenKey: string, target: InjectTarget) => void;
  onInjectSummaryPreset: (splitLines: boolean) => void;
  onDetachRegion: (regionId: PrintRegionId, splitLines?: boolean) => void;
  onRestoreRegion: (regionId: PrintRegionId) => void;
  onSelectTextbox: (id: string) => void;
  onToggleLockTextbox: (id: string) => void;
  onToggleHideTextbox: (id: string) => void;
  onDuplicateTextbox: (id: string) => void;
  onSplitTextbox: (id: string, mode: 'lines' | 'words' | 'delimiter') => void;
  onDeleteTextbox: (id: string) => void;
  onReorderTextbox: (id: string, dir: 'front' | 'back') => void;
  onChangeCustomVars: (vars: PrintCustomVar[]) => void;
}

const REGION_META: Array<{ id: PrintRegionId; label: string }> = [
  { id: 'dept', label: 'ក្បាលឆ្វេង' },
  { id: 'motto', label: 'បាវចនាជាតិ' },
  { id: 'title', label: 'ចំណងជើង' },
  { id: 'subtitle', label: 'ចំណងជើងរង' },
  { id: 'footer_summary', label: 'សង្ខេប A–F' },
  { id: 'footer_principal', label: 'នាយក' },
  { id: 'footer_teacher', label: 'គ្រូបន្ទុក' },
];

export const PrintDataPanel: React.FC<PrintDataPanelProps> = ({
  cfg,
  liveFields,
  liveMap,
  selection,
  showRawTokens,
  onToggleShowRawTokens,
  onInjectToken,
  onInjectSummaryPreset,
  onDetachRegion,
  onRestoreRegion,
  onSelectTextbox,
  onToggleLockTextbox,
  onToggleHideTextbox,
  onDuplicateTextbox,
  onSplitTextbox,
  onDeleteTextbox,
  onReorderTextbox,
  onChangeCustomVars,
}) => {
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<InjectTarget>(
    selection?.kind === 'textbox' ? 'selected_box' : 'new_box'
  );
  const [addingVar, setAddingVar] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newValue, setNewValue] = useState('');

  const effectiveTarget: InjectTarget =
    target === 'selected_box' && selection?.kind !== 'textbox' ? 'new_box' : target;

  const groupedFields = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, PrintLiveDataField[]>();
    for (const f of liveFields) {
      if (
        q &&
        !f.label.toLowerCase().includes(q) &&
        !f.key.toLowerCase().includes(q) &&
        !f.value.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = map.get(f.group) || [];
      list.push(f);
      map.set(f.group, list);
    }
    return Array.from(map.entries());
  }, [liveFields, search]);

  // Scan ALL {{tokens}} currently present in TextBoxes + Title + Subtitle + Header
  const detectedTokens = useMemo(() => {
    const allTexts = [
      cfg.customTitle,
      cfg.customSubtitle,
      cfg.deptLine1,
      cfg.deptLine2,
      cfg.schoolLine3,
      ...(cfg.textboxes || []).map((t) => t.text),
    ];
    const keys = new Set<string>();
    allTexts.forEach((txt) => extractTokenKeys(txt).forEach((k) => keys.add(k)));
    return Array.from(keys).map((k) => ({
      key: k,
      known: Object.prototype.hasOwnProperty.call(liveMap, k),
      value: liveMap[k] ?? '',
    }));
  }, [cfg.customTitle, cfg.customSubtitle, cfg.deptLine1, cfg.deptLine2, cfg.schoolLine3, cfg.textboxes, liveMap]);

  const sortedBoxes = useMemo(
    () => [...(cfg.textboxes || [])].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0)),
    [cfg.textboxes]
  );

  const handleAddCustomVar = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = newKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!cleanKey) return;
    const next: PrintCustomVar[] = [
      ...(cfg.customVars || []).filter((v) => v.key !== cleanKey),
      { key: cleanKey, label: newLabel.trim() || cleanKey, value: newValue },
    ];
    onChangeCustomVars(next);
    setNewKey('');
    setNewLabel('');
    setNewValue('');
    setAddingVar(false);
  };

  const handleQuickCreateVarForUnknown = (key: string) => {
    setNewKey(key);
    setNewLabel(key);
    setNewValue('');
    setAddingVar(true);
  };

  return (
    <div className="space-y-3.5 text-xs">
      {/* Live Preview vs Token View Toggle */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Database className="h-3.5 w-3.5 text-indigo-700 shrink-0" />
            <span className="text-[11px] font-extrabold text-indigo-950 truncate">
              ទិន្នន័យរស់ (Live Data Tags)
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleShowRawTokens}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold shrink-0 transition ${
              showRawTokens
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100'
            }`}
          >
            <Code2 className="h-3 w-3" />
            {showRawTokens ? 'បង្ហាញ {{Tag}}' : 'តម្លៃពិត'}
          </button>
        </div>

        {/* Injection Target Selector */}
        <div className="grid grid-cols-2 gap-1">
          {(
            [
              { id: 'new_box', label: '+ TextBox ថ្មី' },
              {
                id: 'selected_box',
                label: selection?.kind === 'textbox' ? 'ក្នុង TextBox នេះ' : 'ក្នុង TextBox (គ្មាន)',
                disabled: selection?.kind !== 'textbox',
              },
              { id: 'title', label: 'ចំណងជើង' },
              { id: 'subtitle', label: 'ចំណងជើងរង' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={'disabled' in opt && opt.disabled}
              onClick={() => setTarget(opt.id)}
              className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold transition truncate disabled:opacity-40 ${
                effectiveTarget === opt.id
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Fields Browser */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ស្វែងរកទិន្នន័យ (ឧ. សិស្ស, និទ្ទេស, គ្រូ...)"
            className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-[11px] font-bold focus:border-indigo-400 focus:outline-none"
          />
        </div>

        <div className="max-h-52 overflow-y-auto space-y-2 pr-0.5">
          {groupedFields.map(([group, fields]) => (
            <div key={group} className="space-y-1">
              <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wide">
                {group}
              </p>
              <div className="flex flex-wrap gap-1">
                {fields.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => onInjectToken(f.key, effectiveTarget)}
                    title={`ចុចដើម្បីបញ្ចូល {{${f.key}}} = "${f.value || '—'}"`}
                    className="inline-flex items-center gap-1 max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-800 hover:border-indigo-400 hover:bg-indigo-50 transition"
                  >
                    <Plus className="h-2.5 w-2.5 text-indigo-600 shrink-0" />
                    <span className="truncate">{f.label}</span>
                    {f.value && (
                      <span className="rounded bg-slate-100 px-1 text-[9.5px] font-semibold text-slate-600 truncate max-w-[78px]">
                        {f.value}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Smart Live Templates */}
      {liveMap.total_students && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-1.5">
          <p className="text-[10.5px] font-extrabold text-emerald-950 flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            បញ្ចូលស្ថិតិរស់ភ្លាមៗ
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onInjectSummaryPreset(false)}
              className="rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[10.5px] font-bold text-emerald-900 hover:bg-emerald-100"
            >
              + ១ ប្លុក A–F
            </button>
            <button
              type="button"
              onClick={() => onInjectSummaryPreset(true)}
              className="rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[10.5px] font-bold text-emerald-900 hover:bg-emerald-100"
            >
              + បំបែកដាច់តាមបន្ទាត់
            </button>
          </div>
        </div>
      )}

      {/* Scanner: Detected {{tokens}} in current document */}
      {detectedTokens.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-1.5">
          <p className="text-[10.5px] font-extrabold text-slate-800">
            អថេរដែលរកឃើញក្នុងឯកសារ ({detectedTokens.length})
          </p>
          <div className="flex flex-wrap gap-1">
            {detectedTokens.map((tk) =>
              tk.known ? (
                <span
                  key={tk.key}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900"
                  title={tk.value}
                >
                  <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600" />
                  {`{{${tk.key}}}`}
                </span>
              ) : (
                <button
                  key={tk.key}
                  type="button"
                  onClick={() => handleQuickCreateVarForUnknown(tk.key)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                  title="ចុចដើម្បីកំណត់តម្លៃអថេរនេះ"
                >
                  <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                  {`{{${tk.key}}}`}
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Detach Rigid Header / Footer Sections -> Free Draggable TextBoxes (zero layout shift!) */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <p className="text-[10.5px] font-extrabold text-slate-800 flex items-center gap-1">
          <Scissors className="h-3.5 w-3.5 text-indigo-600" />
          បំបែកជួរក្បាល/ហត្ថលេខា → ប្រអប់តូចអាចទាញ (នៅកន្លែងដើម)
        </p>
        <div className="flex flex-wrap gap-1">
          {REGION_META.map((reg) => {
            const st = cfg.regionStyles?.[reg.id];
            const isDetached = Boolean(st?.detached || st?.hidden);
            return isDetached ? (
              <button
                key={reg.id}
                type="button"
                onClick={() => onRestoreRegion(reg.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                {reg.label} (ដើម)
              </button>
            ) : (
              <button
                key={reg.id}
                type="button"
                onClick={() => onDetachRegion(reg.id, true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50"
              >
                <Scissors className="h-2.5 w-2.5 text-indigo-500" />
                {reg.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TextBox Layers Manager */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10.5px] font-extrabold text-slate-800 flex items-center gap-1">
            <Layers className="h-3.5 w-3.5 text-indigo-600" />
            Layers / TextBox លើទំព័រ ({sortedBoxes.length})
          </p>
        </div>
        {sortedBoxes.length === 0 ? (
          <p className="text-[10.5px] text-slate-400 py-1">
            មិនទាន់មាន TextBox ទេ — ចុចអថេរខាងលើ ឬប៊ូតុង + TextBox។
          </p>
        ) : (
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {sortedBoxes.map((tb: PrintTextboxObject) => {
              const isSelected = selection?.kind === 'textbox' && selection.id === tb.id;
              const tokenCount = extractTokenKeys(tb.text).length;
              const canSplit = /\r?\n/.test(tb.text || '') || (tb.text || '').trim().split(/\s+/).length >= 2;
              return (
                <div
                  key={tb.id}
                  className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 transition ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/70'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTextbox(tb.id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-[10.5px] font-bold text-slate-900 truncate">
                      {tb.label || tb.text.replace(/\s+/g, ' ').slice(0, 32) || '(ទទេ)'}
                    </p>
                    <div className="flex items-center gap-1 text-[9.5px] text-slate-500">
                      <span>z{tb.zIndex || 10}</span>
                      {tokenCount > 0 && (
                        <span className="rounded bg-emerald-100 px-1 text-emerald-800 font-bold">
                          🔗 {tokenCount}
                        </span>
                      )}
                      {tb.autoHideInPrint && (
                        <span className="rounded bg-amber-100 px-1 text-amber-800 font-bold">
                          Guide
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleHideTextbox(tb.id)}
                      title={tb.hidden ? 'បង្ហាញ' : 'លាក់'}
                      className="p-1 rounded hover:bg-white text-slate-500"
                    >
                      {tb.hidden ? <EyeOff className="h-3 w-3 text-amber-600" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLockTextbox(tb.id)}
                      title={tb.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                      className="p-1 rounded hover:bg-white text-slate-500"
                    >
                      {tb.locked ? <Lock className="h-3 w-3 text-amber-600" /> : <Unlock className="h-3 w-3" />}
                    </button>
                    {canSplit && (
                      <button
                        type="button"
                        onClick={() =>
                          onSplitTextbox(tb.id, /\r?\n/.test(tb.text) ? 'lines' : 'words')
                        }
                        title="បំបែក TextBox"
                        className="p-1 rounded hover:bg-white text-indigo-600"
                      >
                        <Scissors className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReorderTextbox(tb.id, 'front')}
                      title="ដាក់មុខ"
                      className="px-1 py-0.5 text-[9.5px] font-bold rounded hover:bg-white text-slate-600"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateTextbox(tb.id)}
                      title="ចម្លង"
                      className="p-1 rounded hover:bg-white text-slate-500"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTextbox(tb.id)}
                      title="លុប"
                      className="p-1 rounded hover:bg-rose-50 text-rose-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Variables Manager */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10.5px] font-extrabold text-slate-800">
            អថេរផ្ទាល់ខ្លួន ({(cfg.customVars || []).length})
          </p>
          <button
            type="button"
            onClick={() => setAddingVar((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-extrabold text-indigo-800"
          >
            <Plus className="h-3 w-3" /> បន្ថែម
          </button>
        </div>

        {addingVar && (
          <form onSubmit={handleAddCustomVar} className="space-y-1.5 rounded-lg bg-slate-50 p-2 border border-slate-200">
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="key (ឧ. exam_round)"
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-mono"
              />
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="ឈ្មោះបង្ហាញ"
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder="តម្លៃ (ឧ. លើកទី ១)"
                className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold"
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[10.5px] font-extrabold text-white shrink-0"
              >
                រក្សា
              </button>
            </div>
          </form>
        )}

        {(cfg.customVars || []).length > 0 && (
          <div className="space-y-1">
            {cfg.customVars.map((cv, idx) => (
              <div key={cv.key} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onInjectToken(cv.key, effectiveTarget)}
                  className="rounded bg-slate-100 px-1.5 py-1 text-[10px] font-mono font-bold text-indigo-800 hover:bg-indigo-100 shrink-0"
                  title="ចុចបញ្ចូល"
                >
                  {`{{${cv.key}}}`}
                </button>
                <input
                  type="text"
                  value={cv.value}
                  onChange={(e) => {
                    const next = [...cfg.customVars];
                    next[idx] = { ...cv, value: e.target.value };
                    onChangeCustomVars(next);
                  }}
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 px-2 py-1 text-[10.5px] font-bold"
                />
                <button
                  type="button"
                  onClick={() => onChangeCustomVars(cfg.customVars.filter((_, i) => i !== idx))}
                  className="p-1 text-slate-400 hover:text-rose-600"
                  aria-label="លុប"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
