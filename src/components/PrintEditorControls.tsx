import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bold,
  Check,
  ChevronDown,
  Columns,
  Copy,
  Eye,
  EyeOff,
  Italic,
  Layers,
  MousePointerClick,
  Plus,
  RotateCcw,
  Rows,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { KHMER_GOOGLE_FONTS } from '../utils/khmerFonts';
import {
  GlobalPrintConfig,
  PrintElementStyle,
  PrintSelection,
  PrintTextboxObject,
} from '../utils/printConfig';

const TEXT_COLORS = ['#000000', '#0f172a', '#1d4ed8', '#b91c1c', '#15803d', '#a21caf', '#d97706', '#ffffff'];
const BG_COLORS = ['transparent', '#fef08a', '#dbeafe', '#dcfce7', '#fee2e2', '#f3e8ff', '#f1f5f9', '#0f172a'];

/**
 * Visual Google Khmer Font Picker showing all 27 Khmer fonts rendered in their ACTUAL typeface.
 * Uses `.ks-picker-backdrop` (z-[65]) per AGENTS.md so it always stacks cleanly above modals.
 */
export const KhmerFontPicker: React.FC<{
  value: string;
  onChange: (family: string) => void;
  title?: string;
}> = ({ value, onChange, title = 'ជ្រើសពុម្ពអក្សរខ្មែរ (Google Fonts)' }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return KHMER_GOOGLE_FONTS;
    return KHMER_GOOGLE_FONTS.filter(
      (f) =>
        f.family.toLowerCase().includes(q) ||
        f.labelKm.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setQuery('');
          setOpen(true);
        }}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs hover:border-indigo-400 transition min-w-0"
      >
        <span
          className="truncate font-semibold text-slate-900"
          style={{ fontFamily: `"${value}", sans-serif` }}
        >
          {value} — អក្សរខ្មែរ
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="ks-picker-backdrop no-print"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="ks-modal-card max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200">
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                  {title} ({KHMER_GOOGLE_FONTS.length})
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="បិទ"
                  className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="shrink-0 border-b border-slate-100 bg-slate-50 px-3.5 py-2.5">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="ស្វែងរក Font (ឧ. Moul, Battambang...)"
                    className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-bold focus:border-indigo-400 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {filtered.map((f) => {
                  const active = f.family === value;
                  return (
                    <button
                      key={f.family}
                      type="button"
                      onClick={() => {
                        onChange(f.family);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                        active
                          ? 'bg-indigo-50 border border-indigo-300 text-indigo-950'
                          : 'hover:bg-slate-50 border border-transparent'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm leading-snug text-slate-900 truncate"
                          style={{ fontFamily: `"${f.family}", sans-serif` }}
                        >
                          {f.family} — កខគ លទ្ធផលសិក្សា
                        </p>
                        <p className="text-[10.5px] text-slate-500 truncate mt-0.5">
                          {f.category} • {f.labelKm}
                        </p>
                      </div>
                      {active && <Check className="h-4 w-4 text-indigo-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

interface SelectionInspectorPanelProps {
  cfg: GlobalPrintConfig;
  selection: PrintSelection;
  onChangeSelection: (sel: PrintSelection) => void;
  onPatchCfg: (patch: Partial<GlobalPrintConfig>) => void;
  onUpdateElementStyle: (
    kind: 'col' | 'row' | 'region',
    id: string,
    patch: Partial<PrintElementStyle> | null
  ) => void;
  onAddTextbox: () => void;
  onUpdateTextbox: (id: string, patch: Partial<PrintTextboxObject>, commit?: boolean) => void;
  onDuplicateTextbox: (id: string) => void;
  onDeleteTextbox: (id: string) => void;
  onReorderTextbox: (id: string, dir: 'front' | 'back') => void;
}

export const SelectionInspectorPanel: React.FC<SelectionInspectorPanelProps> = ({
  cfg,
  selection,
  onChangeSelection,
  onPatchCfg,
  onUpdateElementStyle,
  onAddTextbox,
  onUpdateTextbox,
  onDuplicateTextbox,
  onDeleteTextbox,
  onReorderTextbox,
}) => {
  // Empty selection helper + TextBox list
  if (!selection) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/50 p-3 text-center space-y-1.5">
          <MousePointerClick className="h-5 w-5 text-indigo-600 mx-auto" />
          <p className="text-[11.5px] font-extrabold text-indigo-950">
            ចុចលើក្រដាស A4 ដើម្បីជ្រើស (Select)
          </p>
          <p className="text-[10.5px] text-indigo-800 leading-relaxed">
            ចុចលើ <strong>ក្បាលឯកសារ / ចំណងជើង / ជួរឈរ (Col) / ជួរដេក (Row)</strong> ឬ <strong>TextBox</strong> ដើម្បីកែទទឹង, កម្ពស់, ពុម្ពអក្សរ, ពណ៌ និងទីតាំង។
          </p>
        </div>

        <button
          type="button"
          onClick={onAddTextbox}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          បន្ថែម TextBox (អាចទាញ Drag បាន)
        </button>

        {cfg.textboxes.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold text-slate-700">
              TextBox លើទំព័រនេះ ({cfg.textboxes.length})
            </p>
            {cfg.textboxes.map((tb) => (
              <div
                key={tb.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2"
              >
                <button
                  type="button"
                  onClick={() => onChangeSelection({ kind: 'textbox', id: tb.id })}
                  className="flex-1 min-w-0 text-left text-xs font-bold text-slate-800 truncate"
                >
                  {tb.text || '(ទទេ)'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTextbox(tb.id)}
                  className="p-1 text-slate-400 hover:text-rose-600"
                  aria-label="លុប"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {(Object.keys(cfg.colStyles || {}).length > 0 ||
          Object.keys(cfg.rowStyles || {}).length > 0 ||
          Object.keys(cfg.regionStyles || {}).length > 0) && (
          <button
            type="button"
            onClick={() => onPatchCfg({ colStyles: {}, rowStyles: {}, regionStyles: {} })}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-extrabold text-rose-800 hover:bg-rose-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            សម្អាតការកែជួរដេក/ជួរឈរ/ក្បាលទាំងអស់
          </button>
        )}
      </div>
    );
  }

  // TEXTBOX INSPECTOR
  if (selection.kind === 'textbox') {
    const tb = cfg.textboxes.find((x) => x.id === selection.id);
    if (!tb) return null;

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-extrabold text-indigo-900">កែ TextBox</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onDuplicateTextbox(tb.id)}
              title="ចម្លង"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteTextbox(tb.id)}
              title="លុប"
              className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeSelection(null)}
              aria-label="បោះបង់ការជ្រើស"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <textarea
          rows={3}
          value={tb.text}
          onChange={(e) => onUpdateTextbox(tb.id, { text: e.target.value })}
          placeholder="វាយអត្ថបទ..."
          className="w-full rounded-xl border border-indigo-300 bg-indigo-50/30 px-2.5 py-2 text-xs font-bold leading-relaxed focus:outline-none focus:border-indigo-500"
        />

        <div className="space-y-1.5">
          <span className="text-[11px] font-extrabold text-slate-700">ពុម្ពអក្សរខ្មែរ (Google Fonts)</span>
          <KhmerFontPicker
            value={tb.fontFamily}
            onChange={(fam) => onUpdateTextbox(tb.id, { fontFamily: fam })}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>ទំហំ</span>
              <span>{tb.fontSizePt}pt</span>
            </div>
            <input
              type="range"
              min={6}
              max={36}
              step={0.5}
              value={tb.fontSizePt}
              onChange={(e) => onUpdateTextbox(tb.id, { fontSizePt: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>ទទឹង</span>
              <span>{Math.round(tb.widthPct)}%</span>
            </div>
            <input
              type="range"
              min={8}
              max={95}
              step={1}
              value={tb.widthPct}
              onChange={(e) => onUpdateTextbox(tb.id, { widthPct: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateTextbox(tb.id, { bold: !tb.bold })}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
              tb.bold ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <Bold className="h-3.5 w-3.5" /> B
          </button>
          <button
            type="button"
            onClick={() => onUpdateTextbox(tb.id, { italic: !tb.italic })}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
              tb.italic ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <Italic className="h-3.5 w-3.5" /> I
          </button>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 ml-auto">
            {(
              [
                { id: 'left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
                { id: 'center', icon: <AlignCenter className="h-3.5 w-3.5" /> },
                { id: 'right', icon: <AlignRight className="h-3.5 w-3.5" /> },
              ] as const
            ).map((al) => (
              <button
                key={al.id}
                type="button"
                onClick={() => onUpdateTextbox(tb.id, { align: al.id })}
                className={`rounded-lg p-1.5 ${
                  tb.align === al.id ? 'bg-indigo-100 text-indigo-800' : 'text-slate-500'
                }`}
              >
                {al.icon}
              </button>
            ))}
          </div>
        </div>

        {/* Text color & Bg color */}
        <div className="space-y-1.5">
          <span className="text-[10.5px] font-bold text-slate-600">ពណ៌អក្សរ</span>
          <div className="flex flex-wrap gap-1">
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onUpdateTextbox(tb.id, { color: c })}
                className={`h-6 w-6 rounded-full border-2 ${
                  tb.color === c ? 'border-blue-600 scale-110' : 'border-slate-200'
                }`}
                style={{ backgroundColor: c }}
                aria-label={c}
              />
            ))}
          </div>
          <span className="text-[10.5px] font-bold text-slate-600 block pt-1">ពណ៌ផ្ទៃ</span>
          <div className="flex flex-wrap gap-1">
            {BG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onUpdateTextbox(tb.id, { bgColor: c })}
                className={`h-6 w-6 rounded-full border-2 text-[9px] font-extrabold ${
                  tb.bgColor === c ? 'border-blue-600 scale-110' : 'border-slate-200'
                }`}
                style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                title={c === 'transparent' ? 'គ្មានផ្ទៃ (Transparent)' : c}
              >
                {c === 'transparent' ? '∅' : ''}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>ស៊ុម (Border)</span>
              <span>{tb.borderWidthPx}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={tb.borderWidthPx}
              onChange={(e) => onUpdateTextbox(tb.id, { borderWidthPx: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>បង្វិល</span>
              <span>{tb.rotationDeg}°</span>
            </div>
            <input
              type="range"
              min={-45}
              max={45}
              step={1}
              value={tb.rotationDeg}
              onChange={(e) => onUpdateTextbox(tb.id, { rotationDeg: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>

        {/* Mobile-friendly fine nudge pad + Layer order */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10.5px] font-extrabold text-slate-700 mb-1">រំកិលលម្អិត (1%)</p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onUpdateTextbox(tb.id, { xPct: Math.max(0, Number((tb.xPct - 1).toFixed(1))) })}
                className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                aria-label="ឆ្វេង"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onUpdateTextbox(tb.id, { yPct: Math.max(0, Number((tb.yPct - 1).toFixed(1))) })}
                className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                aria-label="ឡើងលើ"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onUpdateTextbox(tb.id, { yPct: Math.min(96, Number((tb.yPct + 1).toFixed(1))) })}
                className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                aria-label="ចុះក្រោម"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onUpdateTextbox(tb.id, { xPct: Math.min(96, Number((tb.xPct + 1).toFixed(1))) })}
                className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                aria-label="ស្ដាំ"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[10.5px] font-extrabold text-slate-700 mb-1 inline-flex items-center gap-1">
              <Layers className="h-3 w-3" /> Layer
            </p>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onReorderTextbox(tb.id, 'back')}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold hover:bg-slate-100"
              >
                ក្រោយ
              </button>
              <button
                type="button"
                onClick={() => onReorderTextbox(tb.id, 'front')}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold hover:bg-slate-100"
              >
                មុខ
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // COLUMN / ROW / REGION INSPECTOR
  const id =
    selection.kind === 'col'
      ? selection.colId
      : selection.kind === 'row'
      ? selection.rowId
      : selection.id;
  const styleMap =
    selection.kind === 'col'
      ? cfg.colStyles
      : selection.kind === 'row'
      ? cfg.rowStyles
      : cfg.regionStyles;
  const current: PrintElementStyle = styleMap?.[id] || {};
  const update = (patch: Partial<PrintElementStyle>) =>
    onUpdateElementStyle(selection.kind, id, patch);

  return (
    <div className="space-y-3">
      {/* Header + Switch Col/Row toggle */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-blue-700">
              {selection.kind === 'col'
                ? 'ជួរឈរ (Column)'
                : selection.kind === 'row'
                ? 'ជួរដេក (Row)'
                : 'តំបន់ (Section)'}
            </p>
            <p className="text-xs font-extrabold text-slate-900 truncate">{selection.label}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateElementStyle(selection.kind, id, null)}
              title="កំណត់ឡើងវិញ"
              className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeSelection(null)}
              aria-label="បិទ"
              className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Instant toggle between Column & Row when selecting a table cell */}
        {selection.kind === 'col' && selection.rowIdFallback && (
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 py-1 text-[10.5px] font-extrabold text-white"
            >
              <Columns className="h-3 w-3" /> ជួរឈរ
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeSelection({
                  kind: 'row',
                  rowId: selection.rowIdFallback!,
                  tableIdx: selection.tableIdx,
                  rowIndex: selection.rowIndexFallback,
                  label: selection.rowLabelFallback || 'ជួរដេក',
                  colIdFallback: selection.colId,
                  colIndexFallback: selection.colIndex,
                  colLabelFallback: selection.label,
                })
              }
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-white px-2 py-1 text-[10.5px] font-extrabold text-blue-800 hover:bg-blue-100"
            >
              <Rows className="h-3 w-3" /> ជួរដេក
            </button>
          </div>
        )}
        {selection.kind === 'row' && selection.colIdFallback && (
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() =>
                onChangeSelection({
                  kind: 'col',
                  colId: selection.colIdFallback!,
                  tableIdx: selection.tableIdx,
                  colIndex: selection.colIndexFallback,
                  label: selection.colLabelFallback || 'ជួរឈរ',
                  rowIdFallback: selection.rowId,
                  rowIndexFallback: selection.rowIndex,
                  rowLabelFallback: selection.label,
                })
              }
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-white px-2 py-1 text-[10.5px] font-extrabold text-blue-800 hover:bg-blue-100"
            >
              <Columns className="h-3 w-3" /> ជួរឈរ
            </button>
            <button
              type="button"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 py-1 text-[10.5px] font-extrabold text-white"
            >
              <Rows className="h-3 w-3" /> ជួរដេក
            </button>
          </div>
        )}
      </div>

      {/* Inline text editing for key regions */}
      {selection.kind === 'region' && selection.id === 'title' && (
        <input
          type="text"
          value={cfg.customTitle}
          onChange={(e) => onPatchCfg({ customTitle: e.target.value })}
          className="w-full rounded-xl border border-indigo-300 bg-white px-2.5 py-2 text-xs font-extrabold"
          placeholder="ចំណងជើង"
        />
      )}
      {selection.kind === 'region' && selection.id === 'subtitle' && (
        <input
          type="text"
          value={cfg.customSubtitle}
          onChange={(e) => onPatchCfg({ customSubtitle: e.target.value })}
          className="w-full rounded-xl border border-indigo-300 bg-white px-2.5 py-2 text-xs font-bold"
          placeholder="ចំណងជើងរង"
        />
      )}

      {/* Column width slider + hide toggle */}
      {selection.kind === 'col' && (
        <div className="space-y-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">ទទឹងជួរឈរ (Width mm)</span>
              <span className="font-extrabold text-indigo-700">
                {current.widthMm ? `${current.widthMm}mm` : 'Auto'}
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={85}
              step={1}
              value={current.widthMm || 16}
              onChange={(e) => update({ widthMm: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <button
            type="button"
            onClick={() => update({ hidden: !current.hidden })}
            className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-extrabold ${
              current.hidden
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {current.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {current.hidden ? 'បង្ហាញជួរឈរនេះវិញ' : 'លាក់ជួរឈរនេះ (Hide Column)'}
          </button>
        </div>
      )}

      {/* Row height & padding */}
      {selection.kind === 'row' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>កម្ពស់ (mm)</span>
              <span>{current.heightMm ? `${current.heightMm}mm` : 'Auto'}</span>
            </div>
            <input
              type="range"
              min={4}
              max={32}
              step={0.5}
              value={current.heightMm || 7}
              onChange={(e) => update({ heightMm: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>Padding Y</span>
              <span>{current.paddingY ?? 'Auto'}</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={0.5}
              value={current.paddingY ?? cfg.cellPaddingY}
              onChange={(e) => update({ paddingY: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>
      )}

      {/* Shared Font / Size / Style / Color / Fill / Align */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-extrabold text-slate-700">ពុម្ពអក្សរខ្មែរ (Google Fonts)</span>
        <KhmerFontPicker
          value={current.fontFamily || (selection.kind === 'region' && selection.id === 'title' ? cfg.titleFont : cfg.bodyFont)}
          onChange={(fam) => update({ fontFamily: fam })}
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-bold text-slate-700">ទំហំអក្សរ</span>
          <span className="font-extrabold text-indigo-700">
            {current.fontSizePt ? `${current.fontSizePt}pt` : 'Auto'}
          </span>
        </div>
        <input
          type="range"
          min={6}
          max={24}
          step={0.5}
          value={current.fontSizePt || cfg.bodySizePt}
          onChange={(e) => update({ fontSizePt: Number(e.target.value) })}
          className="w-full accent-indigo-600"
        />
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => update({ bold: !current.bold })}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
            current.bold ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <Bold className="h-3.5 w-3.5" /> B
        </button>
        <button
          type="button"
          onClick={() => update({ italic: !current.italic })}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
            current.italic ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <Italic className="h-3.5 w-3.5" /> I
        </button>
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 ml-auto">
          {(
            [
              { id: 'left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
              { id: 'center', icon: <AlignCenter className="h-3.5 w-3.5" /> },
              { id: 'right', icon: <AlignRight className="h-3.5 w-3.5" /> },
            ] as const
          ).map((al) => (
            <button
              key={al.id}
              type="button"
              onClick={() => update({ align: al.id })}
              className={`rounded-lg p-1.5 ${
                current.align === al.id ? 'bg-indigo-100 text-indigo-800' : 'text-slate-500'
              }`}
            >
              {al.icon}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-[10.5px] font-bold text-slate-600">ពណ៌អក្សរ</span>
        <div className="flex flex-wrap gap-1">
          {TEXT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => update({ color: c })}
              className={`h-6 w-6 rounded-full border-2 ${
                current.color === c ? 'border-blue-600 scale-110' : 'border-slate-200'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <span className="text-[10.5px] font-bold text-slate-600 block pt-1">ពណ៌ផ្ទៃក្រឡា (Highlight)</span>
        <div className="flex flex-wrap gap-1">
          {BG_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => update({ bgColor: c })}
              className={`h-6 w-6 rounded-full border-2 text-[9px] font-extrabold ${
                current.bgColor === c ? 'border-blue-600 scale-110' : 'border-slate-200'
              }`}
              style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
            >
              {c === 'transparent' ? '∅' : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Quick hidden-columns restore bar */}
      {Object.entries(cfg.colStyles || {}).some(([, s]) => s?.hidden) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2 space-y-1">
          <p className="text-[10.5px] font-extrabold text-amber-900">ជួរឈរដែលបានលាក់៖</p>
          <div className="flex flex-wrap gap-1">
            {Object.entries(cfg.colStyles)
              .filter(([, s]) => s?.hidden)
              .map(([cid]) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => onUpdateElementStyle('col', cid, { hidden: false })}
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                >
                  <Eye className="h-3 w-3" /> {cid}
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
