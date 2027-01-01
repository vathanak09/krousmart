import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignJustify,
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
  Lock,
  MousePointerClick,
  Plus,
  RotateCcw,
  Rows,
  Scissors,
  Search,
  Strikethrough,
  Trash2,
  Underline,
  Unlock,
  X,
} from 'lucide-react';
import { KHMER_GOOGLE_FONTS } from '../utils/khmerFonts';
import {
  GlobalPrintConfig,
  PrintBorderStyle,
  PrintChartObject,
  PrintElementObject,
  PrintElementStyle,
  PrintLiveDataField,
  PrintRegionId,
  PrintSelection,
  PrintTextboxDirection,
  PrintTextboxFillMode,
  PrintTextboxObject,
  PrintTextboxShape,
} from '../utils/printConfig';
import {
  applyStyleToRichRange,
  plainTextToRichHtml,
  RichTextStylePatch,
  sanitizePrintRichHtml,
  stripHtmlToPlainText,
  stripInlineStylePropsFromHtml,
} from '../utils/printRichText';
import type { RichSelectionHandle } from './PrintCanvasOverlay';
import { R2ElementImg } from './R2ElementImg';
import { PrintChartInspector } from './PrintChartsPanel';

const TEXT_COLORS = ['#000000', '#0f172a', '#1d4ed8', '#b91c1c', '#15803d', '#a21caf', '#d97706', '#ffffff'];
const BG_COLORS = ['transparent', '#fef08a', '#dbeafe', '#dcfce7', '#fee2e2', '#f3e8ff', '#f1f5f9', '#0f172a'];
const STROKE_COLORS = ['#000000', '#334155', '#1d4ed8', '#b91c1c', '#15803d', '#d97706', '#6d28d9'];
const STROKE_STYLES: Array<{ id: PrintBorderStyle; label: string }> = [
  { id: 'solid', label: 'ជាប់' },
  { id: 'dashed', label: 'ដាច់' },
  { id: 'dotted', label: 'ចុច' },
  { id: 'double', label: 'ពីរ' },
];
const QUICK_DELIMS: Array<{ label: string; value: string }> = [
  { label: ',', value: ',' },
  { label: '•', value: '•' },
  { label: '|', value: '|' },
  { label: '៖', value: '៖' },
  { label: '-', value: '-' },
];

/** Color picker chip row + custom HTML5 color input */
const ColorControl: React.FC<{
  label: string;
  value: string;
  swatches: string[];
  allowTransparent?: boolean;
  onChange: (val: string) => void;
}> = ({ label, value, swatches, allowTransparent, onChange }) => {
  const isTransparent = !value || value === 'transparent';
  const pickerHex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-bold text-slate-600">{label}</span>
        <label className="relative inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-600 cursor-pointer">
          <span className="relative h-4 w-4 rounded border border-slate-300 overflow-hidden shrink-0">
            {isTransparent ? (
              <span className="ks-transparent-swatch block h-full w-full" />
            ) : (
              <span className="block h-full w-full" style={{ backgroundColor: value }} />
            )}
            <input
              type="color"
              value={pickerHex}
              onChange={(e) => onChange(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label={label}
            />
          </span>
          <span>{isTransparent ? 'គ្មាន' : value}</span>
        </label>
      </div>
      <div className="flex flex-wrap gap-1">
        {swatches.map((c) => {
          if (c === 'transparent' && !allowTransparent) return null;
          return (
            <button
              key={c}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(c)}
              className={`h-6 w-6 rounded-full border-2 text-[9px] font-extrabold ${
                value === c ? 'border-blue-600 scale-110' : 'border-slate-200'
              }`}
              style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
              title={c === 'transparent' ? 'គ្មានផ្ទៃ (Transparent)' : c}
            >
              {c === 'transparent' ? '∅' : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
};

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
            data-ks-keep-edit="1"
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
  liveFields: PrintLiveDataField[];
  onChangeSelection: (sel: PrintSelection) => void;
  onPatchCfg: (patch: Partial<GlobalPrintConfig>) => void;
  onUpdateElementStyle: (
    kind: 'col' | 'row' | 'region' | 'cell' | 'table',
    id: string,
    patch: Partial<PrintElementStyle> | null
  ) => void;
  onEditCellText?: (cellKey: string, value: string) => void;
  onFitColumnToData?: () => void;
  onAddTextbox: () => void;
  onUpdateTextbox: (id: string, patch: Partial<PrintTextboxObject>, commit?: boolean) => void;
  onDuplicateTextbox: (id: string) => void;
  onDeleteTextbox: (id: string) => void;
  onToggleLockTextbox: (id: string) => void;
  onToggleHideTextbox: (id: string) => void;
  onToggleTextboxAnchor?: (id: string, nextAnchor: 'page' | 'after_table') => void;
  onReorderTextbox: (id: string, dir: 'front' | 'forward' | 'backward' | 'back') => void;
  selectedTextboxIds?: string[];
  onAlignSelectedTextboxes?: (mode: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'dist_h' | 'dist_v') => void;
  onToggleGroupTextboxes?: () => void;
  onSplitTextbox: (
    id: string,
    mode: 'lines' | 'paragraphs' | 'words' | 'delimiter',
    delimiter?: string,
    layout?: 'vertical' | 'horizontal'
  ) => void;
  onDetachRegion: (regionId: PrintRegionId, splitLines?: boolean) => void;
  onOpenDataTab: () => void;
  richSelectionMeta?: { tbId: string; text: string } | null;
  onApplyRichSelection?: (patch: RichTextStylePatch) => boolean;
  onClearRichSelection?: () => void;
  onUpdateElement?: (id: string, patch: Partial<PrintElementObject>, commit?: boolean) => void;
  onResetElement?: (id: string, scope?: 'all' | 'pos' | 'size' | 'rot' | 'style') => void;
  onDuplicateElement?: (id: string) => void;
  onDeleteElement?: (id: string) => void;
  onToggleLockElement?: (id: string) => void;
  onToggleHideElement?: (id: string) => void;
  onToggleLayerElement?: (id: string) => void;
  onOpenElementsTab?: () => void;
  onUpdateChart?: (id: string, patch: Partial<PrintChartObject>, commit?: boolean) => void;
  onDuplicateChart?: (id: string) => void;
  onDeleteChart?: (id: string) => void;
  onToggleHideChart?: (id: string) => void;
  onToggleLockChart?: (id: string) => void;
  onToggleLayerChart?: (id: string) => void;
  onToggleAnchorChart?: (id: string, nextAnchor: 'page' | 'after_table') => void;
  onResetChart?: (id: string) => void;
  onOpenChartsTab?: () => void;
}

export const SelectionInspectorPanel: React.FC<SelectionInspectorPanelProps> = ({
  cfg,
  selection,
  liveFields,
  onChangeSelection,
  onPatchCfg,
  onUpdateElementStyle,
  onEditCellText,
  onFitColumnToData,
  onAddTextbox,
  onUpdateTextbox,
  onDuplicateTextbox,
  onDeleteTextbox,
  onToggleLockTextbox,
  onToggleHideTextbox,
  onToggleTextboxAnchor,
  onReorderTextbox,
  selectedTextboxIds = [],
  onAlignSelectedTextboxes,
  onToggleGroupTextboxes,
  onSplitTextbox,
  onDetachRegion,
  onOpenDataTab,
  richSelectionMeta,
  onApplyRichSelection,
  onClearRichSelection,
  onUpdateElement,
  onResetElement,
  onDuplicateElement,
  onDeleteElement,
  onToggleLockElement,
  onToggleHideElement,
  onToggleLayerElement,
  onOpenElementsTab,
  onUpdateChart,
  onDuplicateChart,
  onDeleteChart,
  onToggleHideChart,
  onToggleLockChart,
  onToggleLayerChart,
  onToggleAnchorChart,
  onResetChart,
  onOpenChartsTab,
}) => {
  const [tbSubTab, setTbSubTab] = useState<'text' | 'box' | 'layout'>('text');
  const [nudgeStep, setNudgeStep] = useState<number>(1);
  const [customDelim, setCustomDelim] = useState<string>(',');
  const [splitLayout, setSplitLayout] = useState<'vertical' | 'horizontal'>('horizontal');

  // Rich mini-editor state (works cleanly on mobile 360px–430px as well as desktop!)
  const miniEditorRef = useRef<HTMLDivElement>(null);
  const miniRangeRef = useRef<Range | null>(null);
  const miniLastHtmlRef = useRef<string>('');
  const [miniSelectedText, setMiniSelectedText] = useState<string>('');

  const selectedTb =
    selection?.kind === 'textbox' ? cfg.textboxes.find((x) => x.id === selection.id) || null : null;
  const selectedTbId = selectedTb?.id || null;

  // Keep mini contentEditable synced when switching TextBoxes or when canvas/Undo changes richHtml
  useEffect(() => {
    if (!selectedTb || tbSubTab !== 'text') return;
    const el = miniEditorRef.current;
    if (!el) return;
    const targetHtml = sanitizePrintRichHtml(
      selectedTb.richHtml || plainTextToRichHtml(selectedTb.text)
    );
    if (targetHtml !== miniLastHtmlRef.current) {
      el.innerHTML = targetHtml;
      miniLastHtmlRef.current = targetHtml;
    }
  }, [selectedTb?.id, selectedTb?.richHtml, selectedTb?.text, tbSubTab]);

  // Clear mini selection when switching selected TextBox
  useEffect(() => {
    miniRangeRef.current = null;
    miniLastHtmlRef.current = '';
    setMiniSelectedText('');
  }, [selectedTbId]);

  // Track text highlighted inside the Inspector mini rich editor
  useEffect(() => {
    if (!selectedTbId || tbSubTab !== 'text') return;
    const onSelChange = () => {
      const el = miniEditorRef.current;
      if (!el) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) return;
      if (!range.collapsed && sel.toString().length > 0) {
        miniRangeRef.current = range.cloneRange();
        setMiniSelectedText(sel.toString());
      } else {
        const active = document.activeElement as HTMLElement | null;
        if (active?.closest('[data-ks-keep-edit="1"]')) {
          return;
        }
        miniRangeRef.current = null;
        setMiniSelectedText('');
      }
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => document.removeEventListener('selectionchange', onSelChange);
  }, [selectedTbId, tbSubTab]);

  const applyRichOrWholeStyle = useCallback(
    (tb: PrintTextboxObject, patch: RichTextStylePatch) => {
      // 1. Prefer highlighted text inside the Inspector mini-editor
      if (miniEditorRef.current && miniRangeRef.current && !miniRangeRef.current.collapsed) {
        const res = applyStyleToRichRange(miniEditorRef.current, miniRangeRef.current, patch);
        if (res) {
          miniLastHtmlRef.current = res.html;
          if (res.newRange) miniRangeRef.current = res.newRange.cloneRange();
          onUpdateTextbox(tb.id, { richHtml: res.html, text: res.text }, true);
          return;
        }
      }
      // 2. Next prefer highlighted text directly on the A4 canvas
      if (richSelectionMeta?.tbId === tb.id && onApplyRichSelection?.(patch)) {
        return;
      }
      // 3. Otherwise update the whole TextBox while keeping all other mixed formats & spacer gaps intact
      const stripProps: Array<
        'color' | 'font-family' | 'font-size' | 'font-weight' | 'font-style' | 'text-decoration' | 'background-color'
      > = [];
      const wholePatch: Partial<PrintTextboxObject> = {};
      if (patch.fontFamily) {
        wholePatch.fontFamily = patch.fontFamily;
        stripProps.push('font-family');
      }
      if (typeof patch.fontSizePt === 'number') {
        wholePatch.fontSizePt = patch.fontSizePt;
        stripProps.push('font-size');
      }
      if (patch.color) {
        wholePatch.color = patch.color;
        stripProps.push('color');
      }
      if (typeof patch.bold === 'boolean') {
        wholePatch.bold = patch.bold;
        stripProps.push('font-weight');
      }
      if (typeof patch.italic === 'boolean') {
        wholePatch.italic = patch.italic;
        stripProps.push('font-style');
      }
      if (typeof patch.underline === 'boolean') {
        wholePatch.underline = patch.underline;
        stripProps.push('text-decoration');
      }
      if (tb.richHtml && stripProps.length > 0) {
        const cleaned = stripInlineStylePropsFromHtml(tb.richHtml, stripProps);
        wholePatch.richHtml = cleaned;
        miniLastHtmlRef.current = cleaned;
        if (miniEditorRef.current) miniEditorRef.current.innerHTML = cleaned;
      }
      onUpdateTextbox(tb.id, wholePatch, true);
    },
    [onApplyRichSelection, onUpdateTextbox, richSelectionMeta?.tbId]
  );

  // Silence unused type import warning if only consumed via ref prop elsewhere
  void (undefined as unknown as RichSelectionHandle);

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
            ចុចលើ <strong>ក្បាលឯកសារ / ចំណងជើង / ជួរឈរ (Col) / ជួរដេក (Row)</strong> ឬ <strong>TextBox</strong> ដើម្បីកែ Font, Fill/Stroke, ទំហំ, ទីតាំង និងបំបែក។
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onAddTextbox}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            TextBox ថ្មី
          </button>
          <button
            type="button"
            onClick={onOpenDataTab}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-2.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
          >
            + ទិន្នន័យរស់
          </button>
        </div>

        {cfg.textboxes.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold text-slate-700">
              TextBox លើទំព័រនេះ ({cfg.textboxes.length})
            </p>
            {cfg.textboxes.map((tb) => (
              <div
                key={tb.id}
                className="flex items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2"
              >
                <button
                  type="button"
                  onClick={() => onChangeSelection({ kind: 'textbox', id: tb.id })}
                  className="flex-1 min-w-0 text-left text-xs font-bold text-slate-800 truncate"
                >
                  {tb.label || tb.text || '(ទទេ)'}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLockTextbox(tb.id)}
                  className="p-1 text-slate-400 hover:text-amber-600"
                  aria-label="Lock"
                >
                  {tb.locked ? <Lock className="h-3.5 w-3.5 text-amber-600" /> : <Unlock className="h-3.5 w-3.5" />}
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

  // TEXTBOX INSPECTOR (Full Canva + MS Word Power)
  if (selection.kind === 'textbox') {
    const tb = cfg.textboxes.find((x) => x.id === selection.id);
    if (!tb) return null;

    const lineCount = (tb.text || '').split(/\r?\n/).filter((x) => x.trim()).length;
    const paraCount = (tb.text || '').split(/\r?\n\s*\r?\n/).filter((x) => x.trim()).length;
    const wordCount = (tb.text || '').trim().split(/\s+/).filter(Boolean).length;

    return (
      <div className="space-y-3">
        {/* Header Bar: Full-width Layer Name + Font Summary + Action Buttons */}
        <div className="space-y-1.5">
          <input
            type="text"
            value={tb.label || ''}
            onChange={(e) => onUpdateTextbox(tb.id, { label: e.target.value })}
            placeholder="ឈ្មោះ Layer (TextBox)"
            className="w-full rounded-lg border border-slate-200 hover:border-indigo-300 focus:border-indigo-500 bg-white px-2.5 py-1.5 text-[11.5px] font-extrabold text-indigo-950 focus:outline-none"
          />
          <p className="text-[10.5px] font-semibold text-slate-500 px-0.5 break-words">
            {tb.fontFamily} • {tb.fontSizePt}pt
          </p>
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => onToggleHideTextbox(tb.id)}
              title={tb.hidden ? 'បង្ហាញ' : 'លាក់'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            >
              {tb.hidden ? <EyeOff className="h-3.5 w-3.5 text-amber-600" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onToggleLockTextbox(tb.id)}
              title={tb.locked ? 'ដោះសោ' : 'ចាក់សោ'}
              className={`rounded-lg border p-1.5 ${
                tb.locked
                  ? 'border-amber-400 bg-amber-100 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tb.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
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

        {/* Sub-Tabs for TextBox */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {(
            [
              { id: 'text', label: 'អក្សរ' },
              { id: 'box', label: 'Fill / Stroke' },
              { id: 'layout', label: 'ទីតាំង & បំបែក' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTbSubTab(t.id)}
              className={`rounded-lg py-1.5 text-[10.5px] font-extrabold transition ${
                tbSubTab === t.id ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* SUB-TAB 1: TEXT (Selection-aware rich formatting for mixed fonts/colors inside one TextBox!) */}
        {tbSubTab === 'text' && (() => {
          const canvasSelText = richSelectionMeta?.tbId === tb.id ? richSelectionMeta.text : '';
          const activeSelPreview = (miniSelectedText || canvasSelText).trim();
          const hasTextSelection = activeSelPreview.length > 0;
          return (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold text-slate-600">
                  អត្ថបទ (ជ្រើសពាក្យដើម្បីប្តូរ Font / ពណ៌ដោយឡែក)
                </span>
                <button
                  type="button"
                  onClick={onOpenDataTab}
                  className="shrink-0 text-[10px] font-extrabold text-emerald-700 hover:underline"
                >
                  + ទិន្នន័យរស់
                </button>
              </div>
              <div
                ref={miniEditorRef}
                data-ks-rich-editor={tb.id}
                contentEditable
                suppressContentEditableWarning
                onInput={(e) => {
                  const html = sanitizePrintRichHtml((e.currentTarget as HTMLDivElement).innerHTML);
                  miniLastHtmlRef.current = html;
                  const text = stripHtmlToPlainText(html);
                  onUpdateTextbox(tb.id, { richHtml: html, text }, false);
                }}
                style={{
                  fontFamily: `"${(tb.fontFamily || 'Kantumruy Pro').replace(/"/g, '')}", sans-serif`,
                  color: tb.color || '#0f172a',
                  textAlign: tb.align,
                  lineHeight: 1.5,
                }}
                className="ks-rt-content w-full min-h-[76px] max-h-[180px] overflow-y-auto rounded-xl border border-indigo-300 bg-white px-2.5 py-2 text-xs leading-relaxed focus:outline-none focus:border-indigo-500 select-text"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] text-slate-500">
                  {hasTextSelection ? 'ចុច Font / ពណ៌ / B-I-U ខាងក្រោមដើម្បីអនុវត្ត' : 'អូសជ្រើសពាក្យខាងលើ ឬចុចពីរដងលើក្រដាស'}
                </span>
                {tb.richHtml && (
                  <button
                    type="button"
                    onClick={() => {
                      const plain = stripHtmlToPlainText(tb.richHtml || '') || tb.text;
                      miniLastHtmlRef.current = '';
                      miniRangeRef.current = null;
                      setMiniSelectedText('');
                      onUpdateTextbox(tb.id, { richHtml: undefined, text: plain }, true);
                    }}
                    className="shrink-0 text-[9.5px] font-bold text-rose-600 hover:underline"
                    title="សម្អាត Format ចម្រុះទាំងអស់ឱ្យទៅជាធម្មតា"
                  >
                    ↺ សម្អាត Format
                  </button>
                )}
              </div>
              {liveFields.length > 0 && (
                <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
                  {liveFields.slice(0, 8).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => {
                        const tok = `{{${f.key}}}`;
                        const nextText = `${tb.text}${tb.text && !tb.text.endsWith(' ') && !tb.text.endsWith('\n') ? ' ' : ''}${tok}`;
                        if (tb.richHtml) {
                          const nextHtml = sanitizePrintRichHtml(`${tb.richHtml}<span> ${tok}</span>`);
                          miniLastHtmlRef.current = nextHtml;
                          if (miniEditorRef.current) miniEditorRef.current.innerHTML = nextHtml;
                          onUpdateTextbox(tb.id, { richHtml: nextHtml, text: nextText }, true);
                        } else {
                          onUpdateTextbox(tb.id, { text: nextText }, true);
                        }
                      }}
                      className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-800 hover:bg-indigo-50"
                    >
                      +{f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {hasTextSelection && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-300 bg-blue-50 px-2.5 py-1.5">
                <span className="text-[10px] font-extrabold text-blue-900 truncate">
                  ✨ កំពុងជ្រើស៖ «{activeSelPreview.slice(0, 24)}{activeSelPreview.length > 24 ? '…' : ''}»
                </span>
                <button
                  type="button"
                  onClick={() => {
                    miniRangeRef.current = null;
                    setMiniSelectedText('');
                    window.getSelection()?.removeAllRanges();
                    onClearRichSelection?.();
                  }}
                  className="shrink-0 rounded-md border border-blue-200 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-blue-800"
                >
                  បោះបង់
                </button>
              </div>
            )}

            <div className="space-y-1">
              <span className="text-[10.5px] font-bold text-slate-600">
                ពុម្ពអក្សរខ្មែរ {hasTextSelection ? '(អនុវត្តលើផ្នែកជ្រើស)' : '(Google Fonts)'}
              </span>
              <KhmerFontPicker
                value={tb.fontFamily}
                onChange={(fam) => applyRichOrWholeStyle(tb, { fontFamily: fam })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                  <span>{hasTextSelection ? 'ទំហំ (ផ្នែកជ្រើស)' : 'ទំហំ'}</span>
                  <span>{tb.fontSizePt}pt</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={48}
                  step={0.5}
                  value={tb.fontSizePt}
                  onChange={(e) => applyRichOrWholeStyle(tb, { fontSizePt: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                  <span>ភាពច្បាស់អក្សរ</span>
                  <span>{tb.textOpacity ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={tb.textOpacity ?? 100}
                  onChange={(e) => onUpdateTextbox(tb.id, { textOpacity: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyRichOrWholeStyle(tb, { bold: !tb.bold })}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
                  hasTextSelection
                    ? 'border-blue-400 bg-blue-600 text-white'
                    : tb.bold
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <Bold className="h-3.5 w-3.5" /> B
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyRichOrWholeStyle(tb, { italic: !tb.italic })}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
                  tb.italic && !hasTextSelection
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <Italic className="h-3.5 w-3.5" /> I
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyRichOrWholeStyle(tb, { underline: !tb.underline })}
                className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-extrabold ${
                  tb.underline && !hasTextSelection
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <Underline className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyRichOrWholeStyle(tb, { strikethrough: !tb.strikethrough })}
                title="គូសឆូតកណ្ដាល (Strikethrough)"
                className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-extrabold ${
                  tb.strikethrough && !hasTextSelection
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <Strikethrough className="h-3.5 w-3.5" />
              </button>
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 ml-auto">
                {(
                  [
                    { id: 'left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
                    { id: 'center', icon: <AlignCenter className="h-3.5 w-3.5" /> },
                    { id: 'right', icon: <AlignRight className="h-3.5 w-3.5" /> },
                    { id: 'justify', icon: <AlignJustify className="h-3.5 w-3.5" /> },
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

            <ColorControl
              label={hasTextSelection ? 'ពណ៌អក្សរ (អនុវត្តលើផ្នែកជ្រើស)' : 'ពណ៌អក្សរ'}
              value={tb.color}
              swatches={TEXT_COLORS}
              onChange={(c) => applyRichOrWholeStyle(tb, { color: c })}
            />

            <ColorControl
              label="ពណ៌ Highlight ក្រោយអក្សរ"
              value={tb.highlightColor || 'transparent'}
              swatches={['transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff']}
              allowTransparent
              onChange={(c) =>
                onUpdateTextbox(tb.id, { highlightColor: c === 'transparent' ? undefined : c })
              }
            />

            {/* Text Stroke, Text Shadow & Text Direction */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-600 mb-0.5">
                  <span>ស៊ុមអក្សរ (Stroke)</span>
                  <span>{tb.textStrokeWidthPx ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.25}
                  value={tb.textStrokeWidthPx ?? 0}
                  onChange={(e) => onUpdateTextbox(tb.id, { textStrokeWidthPx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] font-bold text-slate-600">ពណ៌ Stroke អក្សរ</span>
                <input
                  type="color"
                  value={tb.textStrokeColor || '#000000'}
                  onChange={(e) => onUpdateTextbox(tb.id, { textStrokeColor: e.target.value })}
                  className="h-6 w-full rounded border border-slate-200 p-0.5 bg-white cursor-pointer"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[10px] font-bold text-slate-600 block mb-1">ស្រមោលអក្សរ</span>
                <div className="grid grid-cols-3 gap-0.5">
                  {(
                    [
                      { id: 'none', label: 'គ្មាន' },
                      { id: 'soft', label: 'ស្រាល' },
                      { id: 'strong', label: 'ច្បាស់' },
                    ] as const
                  ).map((ts) => (
                    <button
                      key={ts.id}
                      type="button"
                      onClick={() => onUpdateTextbox(tb.id, { textShadow: ts.id })}
                      className={`rounded-md border py-1 text-[9.5px] font-extrabold ${
                        (tb.textShadow || 'none') === ts.id
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {ts.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-600 block mb-1">ទិសដៅអក្សរ</span>
                <div className="grid grid-cols-4 gap-0.5">
                  {(
                    [
                      { id: 'horizontal', label: '→' },
                      { id: 'vertical-rl', label: '↓' },
                      { id: 'rotate-90', label: '90°' },
                      { id: 'rotate-270', label: '270°' },
                    ] as Array<{ id: PrintTextboxDirection; label: string }>
                  ).map((dr) => (
                    <button
                      key={dr.id}
                      type="button"
                      onClick={() => onUpdateTextbox(tb.id, { textDirection: dr.id })}
                      className={`rounded-md border py-1 text-[9.5px] font-extrabold ${
                        (tb.textDirection || 'horizontal') === dr.id
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {dr.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                  <span>គម្លាតបន្ទាត់</span>
                  <span>{(tb.lineHeight ?? 1.45).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.95}
                  max={2.4}
                  step={0.05}
                  value={tb.lineHeight ?? 1.45}
                  onChange={(e) => onUpdateTextbox(tb.id, { lineHeight: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                  <span>គម្លាតអក្សរ</span>
                  <span>{tb.letterSpacingPx ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={6}
                  step={0.2}
                  value={tb.letterSpacingPx ?? 0}
                  onChange={(e) => onUpdateTextbox(tb.id, { letterSpacingPx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>
          </div>
          );
        })()}

        {/* SUB-TAB 2: FILL & STROKE */}
        {tbSubTab === 'box' && (
          <div className="space-y-3">
            {/* Fill Mode: None / Solid / Gradient (Opacity applies ONLY to background!) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'none', label: 'គ្មានផ្ទៃ' },
                    { id: 'solid', label: 'ពណ៌ទោល' },
                    { id: 'gradient', label: 'Gradient' },
                  ] as Array<{ id: PrintTextboxFillMode; label: string }>
                ).map((fm) => {
                  const curMode = tb.fillMode || (tb.bgColor && tb.bgColor !== 'transparent' ? 'solid' : 'none');
                  return (
                    <button
                      key={fm.id}
                      type="button"
                      onClick={() =>
                        onUpdateTextbox(tb.id, {
                          fillMode: fm.id,
                          bgColor: fm.id === 'none' ? 'transparent' : tb.bgColor === 'transparent' ? '#dbeafe' : tb.bgColor,
                        })
                      }
                      className={`rounded-lg border py-1 text-[10px] font-extrabold ${
                        curMode === fm.id
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {fm.label}
                    </button>
                  );
                })}
              </div>

              {(tb.fillMode || (tb.bgColor && tb.bgColor !== 'transparent' ? 'solid' : 'none')) !== 'none' && (
                <>
                  <ColorControl
                    label={tb.fillMode === 'gradient' ? 'ពណ៌ទី ១ (Gradient)' : 'ពណ៌ផ្ទៃ (Fill Color)'}
                    value={tb.bgColor}
                    swatches={BG_COLORS}
                    allowTransparent
                    onChange={(c) => onUpdateTextbox(tb.id, { bgColor: c, fillMode: c === 'transparent' ? 'none' : tb.fillMode || 'solid' })}
                  />
                  {tb.fillMode === 'gradient' && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-0.5">
                        <span className="text-[10px] font-bold text-slate-600">ពណ៌ទី ២</span>
                        <input
                          type="color"
                          value={tb.gradientColor2 || '#c7d2fe'}
                          onChange={(e) => onUpdateTextbox(tb.id, { gradientColor2: e.target.value })}
                          className="h-6 w-full rounded border border-slate-200 bg-white p-0.5 cursor-pointer"
                        />
                      </label>
                      <div>
                        <div className="flex justify-between text-[10px] font-bold text-slate-600 mb-0.5">
                          <span>មុំ</span>
                          <span>{tb.gradientAngleDeg ?? 135}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          step={15}
                          value={tb.gradientAngleDeg ?? 135}
                          onChange={(e) => onUpdateTextbox(tb.id, { gradientAngleDeg: Number(e.target.value) })}
                          className="w-full accent-indigo-600"
                        />
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                      <span>Opacity ផ្ទៃ (អក្សរនៅច្បាស់ 100%)</span>
                      <span>{tb.fillOpacity ?? 100}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={tb.fillOpacity ?? 100}
                      onChange={(e) => onUpdateTextbox(tb.id, { fillOpacity: Number(e.target.value) })}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Shapes */}
            <div className="space-y-1">
              <span className="text-[10.5px] font-bold text-slate-600">ទម្រង់រាង (Shape)</span>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'rect', label: 'កែង' },
                    { id: 'rounded', label: 'មូលជ្រុង' },
                    { id: 'pill', label: 'ថ្នាំ' },
                    { id: 'circle', label: 'រង្វង់' },
                    { id: 'diamond', label: 'ពេជ្រ' },
                    { id: 'arrow', label: 'ព្រួញ' },
                    { id: 'speech', label: 'ពពុះ' },
                  ] as Array<{ id: PrintTextboxShape; label: string }>
                ).map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => onUpdateTextbox(tb.id, { shape: sh.id })}
                    className={`rounded-lg border py-1 text-[10px] font-extrabold ${
                      (tb.shape || 'rect') === sh.id
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {sh.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Stroke */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
              <ColorControl
                label="ពណ៌ស៊ុម (Stroke Color)"
                value={tb.borderColor}
                swatches={STROKE_COLORS}
                onChange={(c) =>
                  onUpdateTextbox(tb.id, {
                    borderColor: c,
                    borderWidthPx: tb.borderWidthPx > 0 ? tb.borderWidthPx : 1,
                  })
                }
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                    <span>កម្រាស់ស៊ុម</span>
                    <span>{tb.borderWidthPx}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.5}
                    value={tb.borderWidthPx}
                    onChange={(e) => onUpdateTextbox(tb.id, { borderWidthPx: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                    <span>Opacity ស៊ុម</span>
                    <span>{tb.strokeOpacity ?? 100}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={tb.strokeOpacity ?? 100}
                    onChange={(e) => onUpdateTextbox(tb.id, { strokeOpacity: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>

              <div>
                <span className="text-[10.5px] font-bold text-slate-600 block mb-1">ម៉ូដស៊ុម (Stroke Style)</span>
                <div className="grid grid-cols-4 gap-1">
                  {STROKE_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        onUpdateTextbox(tb.id, {
                          strokeStyle: st.id,
                          borderWidthPx: tb.borderWidthPx > 0 ? tb.borderWidthPx : 1,
                        })
                      }
                      className={`rounded-lg border py-1 text-[10px] font-extrabold ${
                        (tb.strokeStyle || 'solid') === st.id
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Radius, 4-side Padding & Auto-Fit Height */}
            <div className="space-y-2">
              <div>
                <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                  <span>កោងជ្រុង (Radius)</span>
                  <span>{tb.borderRadiusPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={tb.borderRadiusPx}
                  onChange={(e) => onUpdateTextbox(tb.id, { borderRadiusPx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-bold text-slate-600">គម្លាតក្នុង (Padding T/R/B/L px)</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTextbox(tb.id, {
                        paddingTopPx: undefined,
                        paddingRightPx: undefined,
                        paddingBottomPx: undefined,
                        paddingLeftPx: undefined,
                      })
                    }
                    className="text-[9.5px] font-bold text-indigo-700 hover:underline"
                  >
                    ស្មើគ្នា
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { k: 'paddingTopPx', label: 'លើ' },
                      { k: 'paddingRightPx', label: 'ស្ដាំ' },
                      { k: 'paddingBottomPx', label: 'ក្រោម' },
                      { k: 'paddingLeftPx', label: 'ឆ្វេង' },
                    ] as const
                  ).map(({ k, label }) => (
                    <label key={k} className="block rounded-lg border border-slate-200 bg-white px-1 py-0.5 text-center">
                      <span className="block text-[8.5px] font-bold text-slate-400">{label}</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        value={tb[k] ?? tb.paddingPx ?? 4}
                        onChange={(e) => onUpdateTextbox(tb.id, { [k]: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })}
                        className="w-full text-center text-[10.5px] font-extrabold focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 cursor-pointer">
                <span className="text-[10.5px] font-bold text-slate-700">
                  Auto-Fit Height (ពន្លាតតាមអក្សរ)
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(tb.autoFitHeight ?? !tb.heightPct)}
                  onChange={(e) =>
                    onUpdateTextbox(tb.id, {
                      autoFitHeight: e.target.checked,
                      ...(e.target.checked ? { heightPct: undefined } : {}),
                    })
                  }
                  className="h-4 w-4 accent-indigo-600 rounded"
                />
              </label>
            </div>

            <div>
              <span className="text-[10.5px] font-bold text-slate-600 block mb-1">ស្រមោល (Shadow)</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'none', label: 'គ្មាន' },
                    { id: 'soft', label: 'ស្រាល' },
                    { id: 'strong', label: 'ច្បាស់' },
                  ] as const
                ).map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => onUpdateTextbox(tb.id, { shadow: sh.id })}
                    className={`rounded-lg border py-1.5 text-[10.5px] font-extrabold ${
                      (tb.shadow || 'none') === sh.id
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {sh.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: POSITION, SPLIT & LAYER */}
        {tbSubTab === 'layout' && (
          <div className="space-y-3">
            {/* Exact Numeric Position, Width & Height */}
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { k: 'xPct', label: 'X %', min: 0, max: 96 },
                  { k: 'yPct', label: 'Y %', min: 0, max: 96 },
                  { k: 'widthPct', label: 'W %', min: 5, max: 99 },
                ] as const
              ).map(({ k, label, min, max }) => (
                <label
                  key={k}
                  className="block rounded-xl border border-slate-200 bg-white px-1.5 py-1 text-center"
                >
                  <span className="block text-[9px] font-bold text-slate-500">{label}</span>
                  <input
                    type="number"
                    min={min}
                    max={max}
                    step={0.5}
                    value={tb[k]}
                    onChange={(e) =>
                      onUpdateTextbox(tb.id, {
                        [k]: Math.max(min, Math.min(max, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full text-center text-[11px] font-extrabold text-slate-900 focus:outline-none tabular-nums"
                  />
                </label>
              ))}
              <label className="block rounded-xl border border-slate-200 bg-white px-1.5 py-1 text-center">
                <span className="block text-[9px] font-bold text-slate-500">H %</span>
                <input
                  type="number"
                  min={2}
                  max={99}
                  step={0.5}
                  placeholder="Auto"
                  value={tb.heightPct ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    onUpdateTextbox(tb.id, {
                      heightPct: raw === '' ? undefined : Math.max(2, Math.min(99, Number(raw) || 4)),
                    });
                  }}
                  className="w-full text-center text-[11px] font-extrabold text-slate-900 focus:outline-none tabular-nums"
                />
              </label>
            </div>

            {typeof tb.heightPct === 'number' && tb.heightPct > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-600">តម្រឹមអក្សរឈរ៖</span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'top', label: 'លើ' },
                      { id: 'middle', label: 'កណ្ដាល' },
                      { id: 'bottom', label: 'ក្រោម' },
                    ] as const
                  ).map((va) => (
                    <button
                      key={va.id}
                      type="button"
                      onClick={() => onUpdateTextbox(tb.id, { verticalAlign: va.id })}
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        (tb.verticalAlign || 'top') === va.id
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {va.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onUpdateTextbox(tb.id, { heightPct: undefined })}
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-rose-600 hover:bg-rose-50"
                    title="Auto Height"
                  >
                    Auto
                  </button>
                </div>
              </div>
            )}

            {/* Quick Align to A4 Page */}
            <div className="space-y-1">
              <span className="text-[10.5px] font-bold text-slate-600">តម្រឹមធៀបនឹងក្រដាស A4</span>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { xPct: 4 })}
                  className="rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-bold hover:bg-indigo-50"
                >
                  ឆ្វេង
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { xPct: Number(Math.max(0, 50 - tb.widthPct / 2).toFixed(2)) })}
                  className="rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-bold hover:bg-indigo-50"
                >
                  កណ្ដាល X
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { xPct: Number(Math.max(0, 96 - tb.widthPct).toFixed(2)) })}
                  className="rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-bold hover:bg-indigo-50"
                >
                  ស្ដាំ
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { yPct: 3 })}
                  className="rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-bold hover:bg-indigo-50"
                >
                  លើ
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { yPct: 46 })}
                  className="rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-bold hover:bg-indigo-50"
                >
                  កណ្ដាល Y
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { yPct: 86 })}
                  className="rounded-lg border border-slate-200 bg-white py-1 text-[10px] font-bold hover:bg-indigo-50"
                >
                  ក្រោម
                </button>
              </div>
            </div>

            {/* Rotation */}
            <div>
              <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                <span>បង្វិល (Rotate)</span>
                <span>{tb.rotationDeg}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={tb.rotationDeg}
                onChange={(e) => onUpdateTextbox(tb.id, { rotationDeg: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>

            {/* Mobile-friendly fine nudge pad + Layer order */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10.5px] font-extrabold text-slate-700">រំកិលលម្អិត</p>
                <div className="flex gap-1">
                  {[0.5, 1, 5].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setNudgeStep(st)}
                      className={`rounded px-1.5 py-0.5 text-[9.5px] font-extrabold ${
                        nudgeStep === st
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {st}%
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTextbox(tb.id, {
                        xPct: Math.max(0, Number((tb.xPct - nudgeStep).toFixed(2))),
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                    aria-label="ឆ្វេង"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTextbox(tb.id, {
                        yPct: Math.max(0, Number((tb.yPct - nudgeStep).toFixed(2))),
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                    aria-label="ឡើងលើ"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTextbox(tb.id, {
                        yPct: Math.min(96, Number((tb.yPct + nudgeStep).toFixed(2))),
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                    aria-label="ចុះក្រោម"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTextbox(tb.id, {
                        xPct: Math.min(96, Number((tb.xPct + nudgeStep).toFixed(2))),
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-indigo-50"
                    aria-label="ស្ដាំ"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <Layers className="h-3 w-3 text-slate-500 mr-0.5 shrink-0" />
                  <button
                    type="button"
                    onClick={() => onReorderTextbox(tb.id, 'back')}
                    title="ទៅក្រោយបំផុត"
                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[9.5px] font-bold hover:bg-slate-100"
                  >
                    ↓↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onReorderTextbox(tb.id, 'backward')}
                    title="ចុះ ១ ជាន់"
                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[9.5px] font-bold hover:bg-slate-100"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onReorderTextbox(tb.id, 'forward')}
                    title="ឡើង ១ ជាន់"
                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[9.5px] font-bold hover:bg-slate-100"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => onReorderTextbox(tb.id, 'front')}
                    title="មកមុខបំផុត"
                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[9.5px] font-bold hover:bg-slate-100"
                  >
                    ↑↑
                  </button>
                </div>
              </div>

              {/* Wrap Relative to Document: In Front of Text / Behind Text */}
              <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { wrapLayer: 'front' })}
                  className={`min-w-0 truncate rounded-lg border px-1.5 py-1 text-[10px] font-extrabold ${
                    (tb.wrapLayer || 'front') === 'front'
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  មុខអត្ថបទ
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTextbox(tb.id, { wrapLayer: 'behind' })}
                  className={`min-w-0 truncate rounded-lg border px-1.5 py-1 text-[10px] font-extrabold ${
                    tb.wrapLayer === 'behind'
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  ក្រោយអត្ថបទ
                </button>
              </div>

              {/* Flow Anchor Toggle: Page vs After Table (1-click conversion for legacy saved footers) */}
              {onToggleTextboxAnchor && (
                <div className="pt-1 border-t border-slate-200 space-y-1">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleTextboxAnchor(tb.id, 'page')}
                      className={`min-w-0 truncate rounded-lg border px-1.5 py-1 text-[10px] font-extrabold ${
                        tb.anchor !== 'after_table'
                          ? 'border-slate-700 bg-slate-800 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      ភ្ជាប់លើទំព័រ
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleTextboxAnchor(tb.id, 'after_table')}
                      className={`min-w-0 truncate rounded-lg border px-1.5 py-1 text-[10px] font-extrabold ${
                        tb.anchor === 'after_table'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100'
                      }`}
                    >
                      ភ្ជាប់ក្រោមតារាង
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Multi-Select Align, Distribute & Grouping (Shift+Click 2+ TextBoxes!) */}
            {selectedTextboxIds.length >= 2 && onAlignSelectedTextboxes && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-extrabold text-blue-950">
                    ជ្រើស {selectedTextboxIds.length} TextBox (Multi-Select)
                  </span>
                  {onToggleGroupTextboxes && (
                    <button
                      type="button"
                      onClick={onToggleGroupTextboxes}
                      className="rounded-lg bg-blue-600 px-2 py-0.5 text-[9.5px] font-extrabold text-white"
                    >
                      {tb.groupId ? 'Ungroup' : 'Group'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'left', label: 'ឆ្វេង' },
                      { id: 'center', label: 'កណ្ដាល' },
                      { id: 'right', label: 'ស្ដាំ' },
                      { id: 'dist_h', label: 'ចន្លោះ X' },
                      { id: 'top', label: 'លើ' },
                      { id: 'middle', label: 'កណ្ដាល Y' },
                      { id: 'bottom', label: 'ក្រោម' },
                      { id: 'dist_v', label: 'ចន្លោះ Y' },
                    ] as const
                  ).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onAlignSelectedTextboxes(al.id)}
                      className="rounded-lg border border-blue-200 bg-white py-1 text-[9.5px] font-bold text-blue-900 hover:bg-blue-100"
                    >
                      {al.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Print Visibility Guide Flag */}
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(tb.autoHideInPrint)}
                onChange={(e) => onUpdateTextbox(tb.id, { autoHideInPrint: e.target.checked })}
                className="h-4 w-4 accent-amber-500 rounded shrink-0"
              />
              <span className="text-[11px] font-bold text-slate-700 leading-snug">
                លាក់ពេល Print / PNG (Guide Note តែលើអេក្រង់)
              </span>
            </label>

            {/* SPLIT TEXTBOX TOOL (បំបែកជួរក្នុង TextBox ជាប្រអប់តូចៗ) */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 space-y-2">
              <p className="text-[11px] font-extrabold text-indigo-950 flex items-center gap-1">
                <Scissors className="h-3.5 w-3.5 text-indigo-600" />
                បំបែកជួរជាប្រអប់តូច (Split TextBox)
              </p>
              <button
                type="button"
                disabled={lineCount < 2}
                onClick={() => onSplitTextbox(tb.id, 'lines', undefined, 'vertical')}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-2 text-[11px] font-extrabold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-40"
              >
                <Scissors className="h-3.5 w-3.5" />
                បំបែកជួរ ({lineCount}) ជាប្រអប់តូចៗ
              </button>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  disabled={paraCount < 2}
                  onClick={() => onSplitTextbox(tb.id, 'paragraphs', undefined, 'vertical')}
                  className="rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-[10px] font-extrabold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40"
                >
                  កថាខណ្ឌ ({paraCount})
                </button>
                <button
                  type="button"
                  disabled={wordCount < 2}
                  onClick={() => onSplitTextbox(tb.id, 'words', undefined, splitLayout)}
                  className="rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-[10px] font-extrabold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40"
                >
                  ពាក្យ ({wordCount})
                </button>
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={customDelim}
                  onChange={(e) => setCustomDelim(e.target.value)}
                  placeholder="សញ្ញា"
                  className="w-12 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-center text-xs font-extrabold"
                />
                <div className="flex gap-0.5">
                  {QUICK_DELIMS.map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setCustomDelim(d.value)}
                      className={`rounded px-1.5 py-1 text-[10px] font-extrabold ${
                        customDelim === d.value
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onSplitTextbox(tb.id, 'delimiter', customDelim, splitLayout)}
                  className="ml-auto rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-extrabold text-white shrink-0"
                >
                  បំបែក
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setSplitLayout('horizontal')}
                  className={`rounded-lg py-1 text-[10px] font-bold border ${
                    splitLayout === 'horizontal'
                      ? 'border-indigo-500 bg-white text-indigo-800'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  ដាក់ដេកទន្ទឹម
                </button>
                <button
                  type="button"
                  onClick={() => setSplitLayout('vertical')}
                  className={`rounded-lg py-1 text-[10px] font-bold border ${
                    splitLayout === 'vertical'
                      ? 'border-indigo-500 bg-white text-indigo-800'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  ដាក់បញ្ឈរតម្រៀប
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // SVG CHART INSPECTOR
  if (selection.kind === 'chart') {
    const chObj = (cfg.charts || []).find((x) => x.id === selection.id);
    if (!chObj) {
      return (
        <div className="p-3 text-center text-xs text-slate-400">
          រកមិនឃើញក្រាបនេះទេ។{' '}
          {onOpenChartsTab && (
            <button type="button" onClick={onOpenChartsTab} className="text-emerald-600 font-bold underline">
              បើកបណ្ណាល័យក្រាប
            </button>
          )}
        </div>
      );
    }
    return (
      <PrintChartInspector
        chart={chObj}
        onUpdate={(id, patch, commit) => onUpdateChart?.(id, patch, commit)}
        onDuplicate={(id) => onDuplicateChart?.(id)}
        onDelete={(id) => onDeleteChart?.(id)}
        onToggleHide={(id) => onToggleHideChart?.(id)}
        onToggleLock={(id) => onToggleLockChart?.(id)}
        onToggleLayer={(id) => onToggleLayerChart?.(id)}
        onToggleAnchor={(id, nextAnchor) => onToggleAnchorChart?.(id, nextAnchor)}
        onReset={(id) => onResetChart?.(id)}
      />
    );
  }

  // R2 ELEMENT (PNG / SVG / WebP) INSPECTOR
  if (selection.kind === 'element') {
    const elObj = (cfg.elements || []).find((x) => x.id === selection.id);
    if (!elObj) {
      return (
        <div className="p-3 text-center text-xs text-slate-400">
          រកមិនឃើញធាតុនេះទេ។{' '}
          {onOpenElementsTab && (
            <button type="button" onClick={onOpenElementsTab} className="text-indigo-600 font-bold underline">
              បើកបណ្ណាល័យធាតុ
            </button>
          )}
        </div>
      );
    }
    const updEl = (patch: Partial<PrintElementObject>, commit = true) =>
      onUpdateElement?.(elObj.id, patch, commit);

    return (
      <div className="space-y-3 text-xs">
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5 flex items-center gap-2">
          <R2ElementImg
            url={elObj.url}
            proxyUrl={elObj.proxyUrl}
            alt={elObj.label}
            className="w-10 h-10 object-contain rounded bg-white border border-indigo-100 shrink-0"
            fallbackClassName="w-10 h-10 shrink-0 border border-indigo-100"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase text-indigo-700">ធាតុ R2 (Element)</div>
            <div className="font-extrabold text-slate-900 truncate">{elObj.label}</div>
          </div>
          <div className="flex gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleHideElement?.(elObj.id)}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
              title={elObj.hidden ? 'បង្ហាញ' : 'លាក់'}
            >
              {elObj.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onToggleLockElement?.(elObj.id)}
              className={`p-1.5 rounded-lg border border-slate-200 bg-white ${elObj.locked ? 'text-amber-600' : 'text-slate-600'}`}
              title={elObj.locked ? 'ដោះសោ' : 'ចាក់សោ'}
            >
              {elObj.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Position & Size (%) */}
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-700 text-[11px]">ទីតាំង & ទំហំ (%)</span>
            <button
              type="button"
              onClick={() => onResetElement?.(elObj.id, 'all')}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:underline"
            >
              <RotateCcw className="w-3 h-3" /> Reset ដើម
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['X (%)', 'xPct', elObj.xPct],
                ['Y (%)', 'yPct', elObj.yPct],
                ['ទទឹង (%)', 'widthPct', elObj.widthPct],
                ['កម្ពស់ (%)', 'heightPct', elObj.heightPct],
              ] as const
            ).map(([lbl, key, val]) => (
              <label key={key} className="space-y-0.5 text-[10px] text-slate-500 font-semibold">
                <span>{lbl}</span>
                <input
                  type="number"
                  step={0.5}
                  value={Math.round(val * 100) / 100}
                  onChange={(e) => updEl({ [key]: Number(e.target.value) } as Partial<PrintElementObject>, true)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900"
                />
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5 text-[10px] text-slate-500 font-semibold">
              <span>បង្វិល (°)</span>
              <input
                type="number"
                step={1}
                value={elObj.rotationDeg || 0}
                onChange={(e) => updEl({ rotationDeg: Number(e.target.value) }, true)}
                className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-700 pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={elObj.keepAspectRatio !== false}
                onChange={(e) => updEl({ keepAspectRatio: e.target.checked }, true)}
                className="rounded accent-indigo-600"
              />
              <span>រក្សាសមាមាត្រ</span>
            </label>
          </div>
          <div className="flex flex-wrap gap-1 pt-1">
            <button
              type="button"
              onClick={() =>
                updEl(
                  elObj.anchor === 'after_table'
                    ? { anchor: 'page', yPct: 70 }
                    : { anchor: 'after_table', offsetYPx: elObj.offsetYPx ?? 12 },
                  true
                )
              }
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                elObj.anchor === 'after_table'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                  : 'bg-amber-50 border-amber-300 text-amber-800'
              }`}
            >
              {elObj.anchor === 'after_table' ? 'ភ្ជាប់ក្រោមតារាង' : 'ភ្ជាប់លើទំព័រ'}
            </button>
            <button
              type="button"
              onClick={() => updEl({ anchor: 'page', xPct: 0, yPct: 0, widthPct: 100, heightPct: 100, rotationDeg: 0, objectFit: 'fill' }, true)}
              className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-bold"
            >
              ស៊ុមពេញទំព័រ
            </button>
            <button
              type="button"
              onClick={() => updEl({ xPct: Math.max(0, (100 - elObj.widthPct) / 2) }, true)}
              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold"
            >
              កណ្ដាលផ្ដេក
            </button>
            <button
              type="button"
              onClick={() => onToggleLayerElement?.(elObj.id)}
              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold"
            >
              {elObj.wrapLayer === 'behind' ? 'ដាក់មុខតារាង' : 'ដាក់ក្រោយតារាង'}
            </button>
          </div>
          {elObj.anchor === 'after_table' && (
            <label className="flex items-center justify-between gap-2 pt-1 text-[10px] font-semibold text-slate-600">
              <span>គម្លាតក្រោមតារាង (px)</span>
              <input
                type="number"
                min={0}
                max={2000}
                step={2}
                value={elObj.offsetYPx ?? 12}
                onChange={(e) =>
                  updEl(
                    { offsetYPx: Math.max(0, Math.min(2000, Number(e.target.value) || 0)) },
                    true
                  )
                }
                className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900"
              />
            </label>
          )}
        </div>

        {/* Visual style */}
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
          <div className="font-bold text-slate-700 text-[11px]">រូបរាង & ស្រមោល</div>
          <label className="block space-y-0.5 text-[10px] text-slate-500 font-semibold">
            <div className="flex justify-between">
              <span>ភាពថ្លា (Opacity)</span>
              <span>
                {Math.round(
                  Math.max(
                    0.05,
                    Math.min(1, (elObj.opacity ?? 1) > 1 ? (elObj.opacity ?? 100) / 100 : elObj.opacity ?? 1)
                  ) * 100
                )}
                %
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={Math.max(
                0.05,
                Math.min(1, (elObj.opacity ?? 1) > 1 ? (elObj.opacity ?? 100) / 100 : elObj.opacity ?? 1)
              )}
              onChange={(e) => updEl({ opacity: Number(e.target.value) }, false)}
              className="w-full accent-indigo-600"
            />
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(['contain', 'fill', 'cover'] as const).map((fit) => (
              <button
                key={fit}
                type="button"
                onClick={() => updEl({ objectFit: fit }, true)}
                className={`py-1 rounded-lg border text-[10px] font-bold ${
                  (elObj.objectFit || 'contain') === fit
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {fit === 'contain' ? 'សម' : fit === 'fill' ? 'លាតពេញ' : 'កាត់ពេញ'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => updEl({ flipX: !elObj.flipX }, true)}
              className={`py-1 rounded-lg border text-[10px] font-bold ${elObj.flipX ? 'bg-indigo-50 border-indigo-400 text-indigo-700' : 'border-slate-200 text-slate-600'}`}
            >
              ត្រឡប់ឆ្វេង/ស្ដាំ
            </button>
            <button
              type="button"
              onClick={() => updEl({ flipY: !elObj.flipY }, true)}
              className={`py-1 rounded-lg border text-[10px] font-bold ${elObj.flipY ? 'bg-indigo-50 border-indigo-400 text-indigo-700' : 'border-slate-200 text-slate-600'}`}
            >
              ត្រឡប់លើ/ក្រោម
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['none', 'soft', 'strong'] as const).map((sh) => (
              <button
                key={sh}
                type="button"
                onClick={() => updEl({ shadow: sh }, true)}
                className={`py-1 rounded-lg border text-[10px] font-bold ${
                  (elObj.shadow || 'none') === sh
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {sh === 'none' ? 'គ្មានស្រមោល' : sh === 'soft' ? 'ស្រាល' : 'ខ្លាំង'}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={elObj.grayscaleInBw !== false}
              onChange={(e) => updEl({ grayscaleInBw: e.target.checked }, true)}
              className="rounded accent-indigo-600"
            />
            <span>បម្លែងស-ខ្មៅពេល Print B&W</span>
          </label>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onDuplicateElement?.(elObj.id)}
            className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-bold"
          >
            <Copy className="w-3.5 h-3.5" /> ចម្លង
          </button>
          <button
            type="button"
            onClick={() => onDeleteElement?.(elObj.id)}
            className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-bold"
          >
            <Trash2 className="w-3.5 h-3.5" /> លុប
          </button>
        </div>
      </div>
    );
  }

  // CELL / COLUMN / ROW / TABLE / REGION INSPECTOR
  const id =
    selection.kind === 'col'
      ? selection.colId
      : selection.kind === 'row'
      ? selection.rowId
      : selection.kind === 'cell'
      ? selection.cellKey
      : selection.kind === 'table'
      ? String(selection.tableIdx)
      : selection.id;
  const styleMap =
    selection.kind === 'col'
      ? cfg.colStyles
      : selection.kind === 'row'
      ? cfg.rowStyles
      : selection.kind === 'cell'
      ? cfg.cellStyles
      : selection.kind === 'table'
      ? cfg.tableStyles
      : cfg.regionStyles;
  const current: PrintElementStyle = styleMap?.[id] || {};
  const update = (patch: Partial<PrintElementStyle>) =>
    onUpdateElementStyle(selection.kind, id, patch);

  const isTableElement =
    selection.kind === 'cell' ||
    selection.kind === 'col' ||
    selection.kind === 'row' ||
    selection.kind === 'table';

  const switchTargetTableIdx =
    selection.kind === 'table'
      ? selection.tableIdx
      : selection.kind === 'cell'
      ? selection.tableIdx
      : selection.kind === 'col' || selection.kind === 'row'
      ? selection.tableIdx ?? 0
      : 0;

  return (
    <div className="space-y-3">
      {/* Header + Instant 4-Way Table Scope Switcher (Cell / Column / Row / Whole Table!) */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-blue-700">
              {selection.kind === 'cell'
                ? 'ក្រឡាតែមួយ (Single Cell)'
                : selection.kind === 'col'
                ? 'ជួរឈរ (Column)'
                : selection.kind === 'row'
                ? 'ជួរដេក (Row)'
                : selection.kind === 'table'
                ? 'តារាងទាំងមូល (Whole Table)'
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

        {/* 4-Way Switcher: Cell / Col / Row / Whole Table (always visible so users never hit a dead end!) */}
        {isTableElement && (
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => {
                if (selection.kind === 'cell') return;
                const tIdx = selection.tableIdx ?? 0;
                const rIdx =
                  selection.kind === 'row'
                    ? selection.rowIndex ?? 0
                    : selection.kind === 'table'
                    ? 0
                    : selection.rowIndexFallback ?? 0;
                const cIdx =
                  selection.kind === 'col'
                    ? selection.colIndex ?? 0
                    : selection.kind === 'table'
                    ? 0
                    : selection.colIndexFallback ?? 0;
                onChangeSelection({
                  kind: 'cell',
                  cellKey: `t${tIdx}_r${rIdx}_c${cIdx}`,
                  tableIdx: tIdx,
                  rowIndex: rIdx,
                  colIndex: cIdx,
                  label: `ក្រឡា R${rIdx + 1}:C${cIdx + 1}`,
                  colIdFallback:
                    selection.kind === 'col'
                      ? selection.colId
                      : selection.kind === 'table'
                      ? `t${tIdx}_c${cIdx}`
                      : selection.colIdFallback || `t${tIdx}_c${cIdx}`,
                  colLabelFallback:
                    selection.kind === 'col'
                      ? selection.label
                      : selection.kind === 'table'
                      ? `ជួរឈរ ${cIdx + 1}`
                      : selection.colLabelFallback || `ជួរឈរ ${cIdx + 1}`,
                  rowIdFallback:
                    selection.kind === 'row'
                      ? selection.rowId
                      : selection.kind === 'table'
                      ? `t${tIdx}_r${rIdx}`
                      : selection.rowIdFallback || `t${tIdx}_r${rIdx}`,
                  rowLabelFallback:
                    selection.kind === 'row'
                      ? selection.label
                      : selection.kind === 'table'
                      ? `ជួរដេក ${rIdx + 1}`
                      : selection.rowLabelFallback || `ជួរដេក ${rIdx + 1}`,
                });
              }}
              className={`rounded-lg py-1 text-[9.5px] font-extrabold border ${
                selection.kind === 'cell'
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white border-blue-200 text-blue-800 hover:bg-blue-100'
              }`}
            >
              ក្រឡា
            </button>
            <button
              type="button"
              onClick={() => {
                if (selection.kind === 'col') return;
                const tIdx = selection.tableIdx ?? 0;
                const colId =
                  selection.kind === 'table' ? `t${tIdx}_c0` : selection.colIdFallback || `t${tIdx}_c0`;
                const colIdx =
                  selection.kind === 'cell'
                    ? selection.colIndex
                    : selection.kind === 'table'
                    ? 0
                    : selection.colIndexFallback;
                onChangeSelection({
                  kind: 'col',
                  colId,
                  tableIdx: tIdx,
                  colIndex: colIdx,
                  label: selection.kind === 'table' ? 'ជួរឈរ 1' : selection.colLabelFallback || 'ជួរឈរ',
                  rowIdFallback:
                    selection.kind === 'row'
                      ? selection.rowId
                      : selection.kind === 'table'
                      ? `t${tIdx}_r0`
                      : selection.rowIdFallback,
                  rowIndexFallback:
                    selection.kind === 'row'
                      ? selection.rowIndex
                      : selection.kind === 'table'
                      ? 0
                      : selection.rowIndex,
                  rowLabelFallback:
                    selection.kind === 'row'
                      ? selection.label
                      : selection.kind === 'table'
                      ? 'ជួរដេក 1'
                      : selection.rowLabelFallback,
                });
              }}
              className={`inline-flex items-center justify-center gap-0.5 rounded-lg py-1 text-[9.5px] font-extrabold border ${
                selection.kind === 'col'
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white border-blue-200 text-blue-800 hover:bg-blue-100'
              }`}
            >
              <Columns className="h-2.5 w-2.5" /> ឈរ
            </button>
            <button
              type="button"
              onClick={() => {
                if (selection.kind === 'row') return;
                const tIdx = selection.tableIdx ?? 0;
                const rowId =
                  selection.kind === 'table' ? `t${tIdx}_r0` : selection.rowIdFallback || `t${tIdx}_r0`;
                const rowIdx =
                  selection.kind === 'cell'
                    ? selection.rowIndex
                    : selection.kind === 'table'
                    ? 0
                    : selection.rowIndexFallback;
                onChangeSelection({
                  kind: 'row',
                  rowId,
                  tableIdx: tIdx,
                  rowIndex: rowIdx,
                  label: selection.kind === 'table' ? 'ជួរដេក 1' : selection.rowLabelFallback || 'ជួរដេក',
                  colIdFallback:
                    selection.kind === 'col'
                      ? selection.colId
                      : selection.kind === 'table'
                      ? `t${tIdx}_c0`
                      : selection.colIdFallback,
                  colIndexFallback:
                    selection.kind === 'col'
                      ? selection.colIndex
                      : selection.kind === 'table'
                      ? 0
                      : selection.colIndex,
                  colLabelFallback:
                    selection.kind === 'col'
                      ? selection.label
                      : selection.kind === 'table'
                      ? 'ជួរឈរ 1'
                      : selection.colLabelFallback,
                });
              }}
              className={`inline-flex items-center justify-center gap-0.5 rounded-lg py-1 text-[9.5px] font-extrabold border ${
                selection.kind === 'row'
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white border-blue-200 text-blue-800 hover:bg-blue-100'
              }`}
            >
              <Rows className="h-2.5 w-2.5" /> ដេក
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeSelection({
                  kind: 'table',
                  tableIdx: switchTargetTableIdx,
                  label: `តារាងទី ${switchTargetTableIdx + 1} (ទាំងមូល)`,
                })
              }
              className={`rounded-lg py-1 text-[9.5px] font-extrabold border ${
                selection.kind === 'table'
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'bg-white border-indigo-300 text-indigo-800 hover:bg-indigo-100'
              }`}
            >
              ⊞ តារាង
            </button>
          </div>
        )}
      </div>

      {/* Inline text editor for Single Cell */}
      {selection.kind === 'cell' && onEditCellText && (
        <div className="space-y-1.5">
          <span className="text-[10.5px] font-bold text-slate-600">កែអត្ថបទក្រឡានេះ (Cell Value)</span>
          <input
            type="text"
            value={cfg.tableSheet?.cellOverrides?.[selection.cellKey] ?? ''}
            onChange={(e) => onEditCellText(selection.cellKey, e.target.value)}
            placeholder="វាយអត្ថបទថ្មីជំនួសក្រឡានេះ..."
            className="w-full rounded-xl border border-blue-300 bg-white px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-blue-500"
          />
          {onFitColumnToData && (
            <button
              type="button"
              onClick={onFitColumnToData}
              className="w-full rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[10.5px] font-extrabold text-emerald-900 hover:bg-emerald-100"
            >
              ↔ សមទិន្នន័យ (Fit Column)
            </button>
          )}
        </div>
      )}

      {/* Region detach buttons -> keep layout slot frozen (`visibility: hidden`), spawn movable TextBox(es) at EXACT spot! */}
      {selection.kind === 'region' && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onDetachRegion(selection.id, false)}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-indigo-300 bg-indigo-50 px-2 py-2 text-[10.5px] font-extrabold text-indigo-900 hover:bg-indigo-100"
          >
            <Scissors className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">ផ្លាស់ទី/ដោះសេរី</span>
          </button>
          <button
            type="button"
            onClick={() => onDetachRegion(selection.id, true)}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-2 py-2 text-[10.5px] font-extrabold text-white hover:bg-indigo-700"
          >
            <Scissors className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">បំបែកជួរតូចៗ</span>
          </button>
        </div>
      )}

      {/* Inline text editing for key regions */}
      {selection.kind === 'region' && selection.id === 'title' && (
        <input
          type="text"
          value={cfg.customTitle}
          onChange={(e) => onPatchCfg({ customTitle: e.target.value })}
          className="w-full rounded-xl border border-indigo-300 bg-white px-2.5 py-2 text-xs font-extrabold"
          placeholder="ចំណងជើង (គាំទ្រ {{token}})"
        />
      )}
      {selection.kind === 'region' && selection.id === 'subtitle' && (
        <input
          type="text"
          value={cfg.customSubtitle}
          onChange={(e) => onPatchCfg({ customSubtitle: e.target.value })}
          className="w-full rounded-xl border border-indigo-300 bg-white px-2.5 py-2 text-xs font-bold"
          placeholder="ចំណងជើងរង (គាំទ្រ {{token}})"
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
          {onFitColumnToData && (
            <button
              type="button"
              onClick={onFitColumnToData}
              className="w-full rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100"
            >
              ↔ សមទិន្នន័យ (Fit Column)
            </button>
          )}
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

      {/* Shared Font / Size / Style / Color / Fill / Stroke / Align */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-extrabold text-slate-700">ពុម្ពអក្សរខ្មែរ (Google Fonts)</span>
        <KhmerFontPicker
          value={current.fontFamily || (selection.kind === 'region' && selection.id === 'title' ? cfg.titleFont : cfg.bodyFont)}
          onChange={(fam) => update({ fontFamily: fam })}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
            <span>ទំហំ</span>
            <span>{current.fontSizePt ? `${current.fontSizePt}pt` : 'Auto'}</span>
          </div>
          <input
            type="range"
            min={6}
            max={28}
            step={0.5}
            value={current.fontSizePt || cfg.bodySizePt}
            onChange={(e) => update({ fontSizePt: Number(e.target.value) })}
            className="w-full accent-indigo-600"
          />
        </div>
        <div>
          <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
            <span>Line Height</span>
            <span>{current.lineHeight ? current.lineHeight.toFixed(2) : 'Auto'}</span>
          </div>
          <input
            type="range"
            min={1}
            max={2.2}
            step={0.05}
            value={current.lineHeight || cfg.lineHeight}
            onChange={(e) => update({ lineHeight: Number(e.target.value) })}
            className="w-full accent-indigo-600"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1">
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
        <button
          type="button"
          onClick={() => update({ underline: !current.underline })}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
            current.underline ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <Underline className="h-3.5 w-3.5" /> U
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

      <ColorControl
        label="ពណ៌អក្សរ"
        value={current.color || '#000000'}
        swatches={TEXT_COLORS}
        onChange={(c) => update({ color: c })}
      />

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
        <ColorControl
          label="ពណ៌ផ្ទៃក្រឡា (Fill)"
          value={current.bgColor || 'transparent'}
          swatches={BG_COLORS}
          allowTransparent
          onChange={(c) => update({ bgColor: c })}
        />
        {current.bgColor && current.bgColor !== 'transparent' && (
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>Fill Opacity</span>
              <span>{current.bgOpacity ?? 100}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={current.bgOpacity ?? 100}
              onChange={(e) => update({ bgOpacity: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
        <ColorControl
          label="ពណ៌ស៊ុម (Stroke)"
          value={current.borderColor || '#000000'}
          swatches={STROKE_COLORS}
          onChange={(c) => update({ borderColor: c })}
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
              <span>កម្រាស់ស៊ុម</span>
              <span>{current.borderWidthPx ?? 'Auto'}</span>
            </div>
            <input
              type="range"
              min={0}
              max={6}
              step={0.5}
              value={current.borderWidthPx ?? cfg.borderWidthPx}
              onChange={(e) => update({ borderWidthPx: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
          {selection.kind === 'region' && (
            <div>
              <div className="flex justify-between text-[10.5px] font-bold text-slate-600 mb-0.5">
                <span>Radius</span>
                <span>{current.borderRadiusPx ?? 0}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={current.borderRadiusPx ?? 0}
                onChange={(e) => update({ borderRadiusPx: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {STROKE_STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => update({ borderStyle: st.id })}
              className={`rounded-lg border py-1 text-[10px] font-extrabold ${
                (current.borderStyle || 'solid') === st.id
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {st.label}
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
