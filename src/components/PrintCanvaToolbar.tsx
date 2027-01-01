import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Anchor,
  Bold,
  Check,
  ChevronDown,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Italic,
  Layers,
  List,
  ListOrdered,
  Lock,
  MoreHorizontal,
  PaintRoller,
  Pipette,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Strikethrough,
  Trash2,
  Underline,
  Unlock,
  X,
} from 'lucide-react';
import { KHMER_GOOGLE_FONTS } from '../utils/khmerFonts';
import {
  GlobalPrintConfig,
  PrintBorderSideRule,
  PrintBorderStyle,
  PrintChartDataSource,
  PrintChartObject,
  PrintChartType,
  PrintElementObject,
  PrintElementStyle,
  PrintListStyle,
  PrintLiveDataField,
  PrintSelection,
  PrintTableBorderRules,
  PrintTextCase,
  PrintTextPosition,
  PrintTextboxObject,
} from '../utils/printConfig';
import type { RichTextStylePatch } from '../utils/printRichText';
import { PrintPositionPopover } from './PrintPositionPopover';
import { PrintBordersPanel, WordBorderAction } from './PrintBordersPopover';
import { useIsMobile } from './PrintCompactUi';

const COLOR_SWATCHES = [
  '#047857', '#0a03a3', '#581c87', '#c82829', '#dc2626',
  '#f97316', '#ffffff', '#000000',
];

const HIGHLIGHT_SWATCHES = [
  'transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fed7aa', '#fecaca', '#e9d5ff',
];

/** Small Canva-style document + palette icon for Text colors header */
const TextColorsHeaderIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M5 2.5h6l4 4V11" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5 2.5v13a1.5 1.5 0 0 0 1.5 1.5H10" strokeLinecap="round" />
    <circle cx="13.5" cy="13.5" r="4" />
    <circle cx="12.2" cy="12.5" r="0.6" fill="currentColor" stroke="none" />
    <circle cx="14.5" cy="12.2" r="0.6" fill="currentColor" stroke="none" />
    <circle cx="13" cy="14.8" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

/** Anchor top / middle / bottom icons matching Canva */
const AnchorTopIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M4 4h12M10 6.5v9M7 12.5l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const AnchorMiddleIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M4 10h12M10 3v14M7.5 5.5 10 3l2.5 2.5M7.5 14.5 10 17l2.5-2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const AnchorBottomIcon: React.FC = () => (
  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M4 16h12M10 13.5v-9M7 7.5l3-3 3 3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Small Canva-style checkerboard transparency icon */
const CheckerboardIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
    <rect x="1" y="1" width="3.5" height="3.5" fill="#0f172a" />
    <rect x="8" y="1" width="3.5" height="3.5" fill="#334155" />
    <rect x="4.5" y="4.5" width="3.5" height="3.5" fill="#334155" />
    <rect x="11.5" y="4.5" width="3.5" height="3.5" fill="#94a3b8" />
    <rect x="1" y="8" width="3.5" height="3.5" fill="#475569" />
    <rect x="8" y="8" width="3.5" height="3.5" fill="#64748b" />
    <rect x="4.5" y="11.5" width="3.5" height="3.5" fill="#94a3b8" />
    <rect x="11.5" y="11.5" width="3.5" height="3.5" fill="#cbd5e1" />
  </svg>
);

/** Small Canva-style T↔ spacing icon */
const SpacingIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M5 4h10M10 4v9" strokeLinecap="round" />
    <path d="M4 15.5h12M6.2 13.5l-2.2 2 2.2 2M13.8 13.5l2.2 2-2.2 2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Small Canva-style stroke weight icon (3 horizontal lines of increasing thickness) */
const StrokeIcon: React.FC<{ className?: string }> = ({ className = 'h-3.5 w-3.5' }) => (
  <svg viewBox="0 0 18 18" className={className} fill="currentColor" aria-hidden="true">
    <rect x="2" y="3" width="14" height="1.5" rx="0.75" />
    <rect x="2" y="7.5" width="14" height="2.5" rx="1" />
    <rect x="2" y="12.5" width="14" height="3.5" rx="1" />
  </svg>
);

type PopoverKind = null | 'font' | 'color' | 'list' | 'spacing' | 'opacity' | 'more' | 'data' | 'stroke' | 'borders' | 'position';

interface PrintCanvaToolbarProps {
  cfg: GlobalPrintConfig;
  selection: PrintSelection;
  richSelectionText?: string;
  copyStyleActive: boolean;
  liveFields?: PrintLiveDataField[];
  selectedTextboxIds?: string[];
  onInjectTokenIntoSelected?: (tokenKey: string) => void;
  onUpdateTextbox: (id: string, patch: Partial<PrintTextboxObject>, commit?: boolean) => void;
  onSelectTextbox?: (id: string) => void;
  onReorderTextbox?: (id: string, dir: 'front' | 'forward' | 'backward' | 'back') => void;
  onToggleLockTextbox?: (id: string) => void;
  onToggleHideTextbox?: (id: string) => void;
  onAlignSelectedTextboxes?: (
    mode: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'dist_h' | 'dist_v'
  ) => void;
  onApplyBorderAction?: (action: WordBorderAction, rule: PrintBorderSideRule) => void;
  onApplyBorderRulesCombo?: (rules: Partial<PrintTableBorderRules>) => void;
  onToggleGridlines?: (next: boolean) => void;
  onApplyRichOrTextboxStyle: (tb: PrintTextboxObject, patch: RichTextStylePatch) => void;
  onUpdateElementStyle: (
    kind: 'col' | 'row' | 'region' | 'cell' | 'table',
    id: string,
    patch: Partial<PrintElementStyle> | null
  ) => void;
  onUpdateElement?: (id: string, patch: Partial<PrintElementObject>, commit?: boolean) => void;
  onResetElement?: (id: string, scope?: 'all' | 'pos' | 'size' | 'rot' | 'style') => void;
  onDuplicateElement?: (id: string) => void;
  onDeleteElement?: (id: string) => void;
  onToggleLockElement?: (id: string) => void;
  onToggleLayerElement?: (id: string) => void;
  onUpdateChart?: (id: string, patch: Partial<PrintChartObject>, commit?: boolean) => void;
  onToggleAnchorChart?: (id: string, nextAnchor: 'page' | 'after_table') => void;
  onToggleLayerChart?: (id: string) => void;
  onToggleLockChart?: (id: string) => void;
  onDuplicateChart?: (id: string) => void;
  onDeleteChart?: (id: string) => void;
  onOpenInspector?: () => void;
  onToggleCopyStyle: () => void;
}

export const PrintCanvaToolbar: React.FC<PrintCanvaToolbarProps> = ({
  cfg,
  selection,
  richSelectionText,
  copyStyleActive,
  liveFields = [],
  selectedTextboxIds = [],
  onInjectTokenIntoSelected,
  onUpdateTextbox,
  onSelectTextbox,
  onReorderTextbox,
  onToggleLockTextbox,
  onToggleHideTextbox,
  onAlignSelectedTextboxes,
  onApplyBorderAction,
  onApplyBorderRulesCombo,
  onToggleGridlines,
  onApplyRichOrTextboxStyle,
  onUpdateElementStyle,
  onUpdateElement,
  onResetElement,
  onDuplicateElement,
  onDeleteElement,
  onToggleLockElement,
  onToggleLayerElement,
  onUpdateChart,
  onToggleAnchorChart,
  onToggleLayerChart,
  onToggleLockChart,
  onDuplicateChart,
  onDeleteChart,
  onOpenInspector,
  onToggleCopyStyle,
}) => {
  const [popover, setPopover] = useState<PopoverKind>(null);
  const [popoverAnchor, setPopoverAnchor] = useState<{ left: number; top: number; maxHeight: number }>({
    left: 16,
    top: 120,
    maxHeight: 520,
  });
  const [fontQuery, setFontQuery] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);
  const customColorInputRef = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile(640);

  useEffect(() => {
    if (!popover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPopover(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [popover]);

  const filteredFonts = useMemo(() => {
    const q = fontQuery.trim().toLowerCase();
    if (!q) return KHMER_GOOGLE_FONTS;
    return KHMER_GOOGLE_FONTS.filter(
      (f) =>
        f.family.toLowerCase().includes(q) ||
        f.labelKm.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [fontQuery]);

  // Dynamically extract unique colors already used in this document ("Colors in this design")
  const designColors = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const addHex = (raw?: string) => {
      if (!raw) return;
      const v = raw.trim().toLowerCase();
      if (!v || v === 'transparent' || v === 'inherit' || v === 'none') return;
      if (/^#[0-9a-f]{6}$/.test(v)) {
        if (!seen.has(v)) {
          seen.add(v);
          out.push(v);
        }
      } else if (/^#[0-9a-f]{3}$/.test(v)) {
        const exp = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
        if (!seen.has(exp)) {
          seen.add(exp);
          out.push(exp);
        }
      }
    };
    const hexRegex = /#[0-9a-fA-F]{6}\b/g;

    (cfg.textboxes || []).forEach((box) => {
      addHex(box.color);
      addHex(box.bgColor);
      addHex(box.borderColor);
      addHex(box.highlightColor);
      if (box.richHtml) {
        const matches = box.richHtml.match(hexRegex);
        matches?.forEach(addHex);
      }
    });

    const styleMaps = [cfg.colStyles, cfg.rowStyles, cfg.cellStyles, cfg.regionStyles, cfg.tableStyles];
    styleMaps.forEach((m) => {
      if (!m) return;
      Object.values(m).forEach((s) => {
        if (!s) return;
        addHex(s.color);
        addHex(s.bgColor);
        addHex(s.borderColor);
      });
    });

    if (cfg.tableSheet) {
      addHex(cfg.tableSheet.headerBg);
      addHex(cfg.tableSheet.headerColor);
      addHex(cfg.tableSheet.evenRowBg);
      addHex(cfg.tableSheet.oddRowBg);
      addHex(cfg.tableSheet.footerBg);
    }

    return out.slice(0, 12);
  }, [cfg]);

  if (!selection) return null;

  // Dedicated compact floating quick pill toolbar for SVG Charts
  if (selection.kind === 'chart') {
    const chObj = (cfg.charts || []).find((x) => x.id === selection.id);
    if (!chObj) return null;
    const isBehind = chObj.wrapLayer === 'behind';
    const typeOptions: Array<{ id: PrintChartType; label: string }> = [
      { id: 'bar', label: 'សសរ' },
      { id: 'grouped_bar', label: 'គូ' },
      { id: 'hbar', label: 'ផ្ដេក' },
      { id: 'pie', label: 'មូល' },
      { id: 'donut', label: 'Donut' },
    ];
    const nextDataSourceMap: Record<PrintChartDataSource, PrintChartDataSource> = {
      grades: 'grades_percent',
      grades_percent: 'pass_fail',
      pass_fail: 'gender',
      gender: 'subject_avg',
      subject_avg: 'manual',
      manual: 'grades',
    };
    const dataSourceShort: Record<PrintChartDataSource, string> = {
      grades: 'A–F',
      grades_percent: 'A–F%',
      pass_fail: 'ជាប់/ធ្លាក់',
      gender: 'ប្រុស/ស្រី',
      subject_avg: 'មុខវិជ្ជា',
      manual: 'Manual',
    };
    return (
      <div className="ks-editor-chrome shrink-0 px-2 pt-1.5 pb-1 flex justify-center z-20 no-print">
        <div className="flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2 py-1 shadow-md max-w-full overflow-x-auto no-scrollbar text-[10.5px]">
          <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full truncate max-w-[100px] shrink-0">
            {chObj.title}
          </span>
          <div className="h-4 w-px bg-slate-200 shrink-0" />
          {typeOptions.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onUpdateChart?.(chObj.id, { type: t.id }, true)}
              className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold transition ${
                chObj.type === t.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title={`ប្ដូរប្រភេទក្រាប៖ ${t.label}`}
            >
              {t.label}
            </button>
          ))}
          <div className="h-4 w-px bg-slate-200 shrink-0" />
          <button
            type="button"
            onClick={() =>
              onUpdateChart?.(
                chObj.id,
                { dataSource: nextDataSourceMap[chObj.dataSource] },
                true
              )
            }
            className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-bold text-slate-700 hover:bg-emerald-50"
            title="ប្ដូរប្រភពទិន្នន័យក្រាប"
          >
            {dataSourceShort[chObj.dataSource]}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateChart?.(
                chObj.id,
                {
                  paletteId:
                    chObj.paletteId === 'bw_pattern' ? 'official' : 'bw_pattern',
                },
                true
              )
            }
            className={`shrink-0 rounded-full border px-2 py-0.5 font-bold ${
              chObj.paletteId === 'bw_pattern'
                ? 'border-slate-800 bg-slate-800 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title="ប្ដូរពណ៌ / B&W"
          >
            {chObj.paletteId === 'bw_pattern' ? 'B&W' : 'ពណ៌'}
          </button>
          <button
            type="button"
            onClick={() =>
              onToggleAnchorChart?.(
                chObj.id,
                chObj.anchor === 'after_table' ? 'page' : 'after_table'
              )
            }
            className={`shrink-0 p-1 rounded-full hover:bg-slate-100 ${
              chObj.anchor === 'after_table' ? 'text-emerald-700' : 'text-amber-600'
            }`}
            title={
              chObj.anchor === 'after_table'
                ? 'កំពុងភ្ជាប់ក្រោមតារាង (ចុចដើម្បីដោះ)'
                : 'កំពុងភ្ជាប់លើទំព័រ (ចុចដើម្បីភ្ជាប់ក្រោមតារាង)'
            }
          >
            <Anchor className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleLayerChart?.(chObj.id)}
            className={`shrink-0 p-1 rounded-full hover:bg-slate-100 ${
              isBehind ? 'text-amber-600' : 'text-sky-700'
            }`}
            title={isBehind ? 'ដាក់មុខតារាង' : 'ដាក់ក្រោយតារាង'}
          >
            <Layers className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleLockChart?.(chObj.id)}
            className={`shrink-0 p-1 rounded-full hover:bg-slate-100 ${
              chObj.locked ? 'text-amber-600' : 'text-slate-600'
            }`}
            title={chObj.locked ? 'ដោះសោ' : 'ចាក់សោ'}
          >
            {chObj.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </button>
          {onOpenInspector && (
            <button
              type="button"
              onClick={onOpenInspector}
              className="shrink-0 p-1 rounded-full hover:bg-slate-100 text-indigo-700"
              title="បើកការកំណត់ក្រាបលម្អិត"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDuplicateChart?.(chObj.id)}
            className="shrink-0 p-1 rounded-full hover:bg-slate-100 text-slate-600"
            title="ចម្លង (Ctrl+D)"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteChart?.(chObj.id)}
            className="shrink-0 p-1 rounded-full hover:bg-rose-50 text-rose-600"
            title="លុប (Delete)"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // Dedicated compact toolbar pill for R2 image/SVG Elements (no text-only controls!)
  if (selection.kind === 'element') {
    const elObj = (cfg.elements || []).find((x) => x.id === selection.id);
    if (!elObj) return null;
    const isBehind = elObj.wrapLayer === 'behind';
    return (
      <div className="ks-editor-chrome shrink-0 px-2 pt-1.5 pb-1 flex justify-center z-20 no-print">
        <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 shadow-md max-w-full overflow-x-auto no-scrollbar text-[11px]">
          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full truncate max-w-[110px]">
            {elObj.label}
          </span>
          <div className="h-4 w-px bg-slate-200 shrink-0" />
          <button
            type="button"
            onClick={() => onUpdateElement?.(elObj.id, { flipX: !elObj.flipX }, true)}
            className={`p-1 rounded-full hover:bg-slate-100 ${elObj.flipX ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}
            title="ត្រឡប់ឆ្វេង/ស្ដាំ"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onUpdateElement?.(elObj.id, { flipY: !elObj.flipY }, true)}
            className={`p-1 rounded-full hover:bg-slate-100 ${elObj.flipY ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}
            title="ត្រឡប់លើ/ក្រោម"
          >
            <FlipVertical2 className="h-3.5 w-3.5" />
          </button>
          <div className="h-4 w-px bg-slate-200 shrink-0" />
          <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 px-1 shrink-0" title="ភាពថ្លា (Opacity)">
            <span>
              {Math.round(
                Math.max(
                  0.05,
                  Math.min(1, (elObj.opacity ?? 1) > 1 ? (elObj.opacity ?? 100) / 100 : elObj.opacity ?? 1)
                ) * 100
              )}
              %
            </span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={Math.max(
                0.1,
                Math.min(1, (elObj.opacity ?? 1) > 1 ? (elObj.opacity ?? 100) / 100 : elObj.opacity ?? 1)
              )}
              onChange={(e) => onUpdateElement?.(elObj.id, { opacity: Number(e.target.value) }, false)}
              className="w-14 accent-indigo-600"
            />
          </label>
          <div className="h-4 w-px bg-slate-200 shrink-0" />
          <button
            type="button"
            onClick={() => onToggleLayerElement?.(elObj.id)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold hover:bg-slate-100 ${
              isBehind ? 'bg-amber-50 text-amber-700' : 'bg-sky-50 text-sky-700'
            }`}
            title="ប្ដូរ Layer មុខ/ក្រោយតារាង"
          >
            <Layers className="h-3 w-3" />
            <span className="hidden sm:inline">{isBehind ? 'ក្រោយ' : 'មុខ'}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleLockElement?.(elObj.id)}
            className={`p-1 rounded-full hover:bg-slate-100 ${elObj.locked ? 'text-amber-600 bg-amber-50' : 'text-slate-600'}`}
            title={elObj.locked ? 'ដោះសោ' : 'ចាក់សោ'}
          >
            {elObj.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onResetElement?.(elObj.id, 'all')}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full hover:bg-slate-100 text-slate-700 text-[10px] font-semibold"
            title="Reset ទីតាំង & ទំហំដើម"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={() => onDuplicateElement?.(elObj.id)}
            className="p-1 rounded-full hover:bg-slate-100 text-slate-600"
            title="ចម្លង (Ctrl+D)"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteElement?.(elObj.id)}
            className="p-1 rounded-full hover:bg-rose-50 text-rose-600"
            title="លុប (Delete)"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  const isTextbox = selection.kind === 'textbox';
  const tb = isTextbox ? cfg.textboxes.find((x) => x.id === selection.id) || null : null;
  if (isTextbox && !tb) return null;

  const elKind = isTextbox ? null : selection.kind;
  const elId =
    selection.kind === 'col'
      ? selection.colId
      : selection.kind === 'row'
      ? selection.rowId
      : selection.kind === 'cell'
      ? selection.cellKey
      : selection.kind === 'table'
      ? String(selection.tableIdx)
      : selection.kind === 'region'
      ? selection.id
      : '';
  const elStyleMap =
    selection.kind === 'col'
      ? cfg.colStyles
      : selection.kind === 'row'
      ? cfg.rowStyles
      : selection.kind === 'cell'
      ? cfg.cellStyles
      : selection.kind === 'table'
      ? cfg.tableStyles
      : selection.kind === 'region'
      ? cfg.regionStyles
      : undefined;
  const elStyle: PrintElementStyle = (elId && elStyleMap?.[elId]) || {};

  // Unified current values across TextBox and Table/Region elements
  const fontFamily = isTextbox ? tb!.fontFamily || 'Kantumruy Pro' : elStyle.fontFamily || cfg.bodyFont;
  const fontSizePt = isTextbox ? tb!.fontSizePt : elStyle.fontSizePt ?? cfg.bodySizePt;
  const color = isTextbox ? tb!.color || '#0f172a' : elStyle.color || '#0f172a';
  const highlightColor = isTextbox ? tb!.highlightColor || 'transparent' : elStyle.bgColor || 'transparent';
  const bold = isTextbox ? tb!.bold : Boolean(elStyle.bold ?? cfg.bodyBold);
  const italic = isTextbox ? tb!.italic : Boolean(elStyle.italic);
  const underline = isTextbox ? Boolean(tb!.underline) : Boolean(elStyle.underline);
  const strikethrough = isTextbox ? Boolean(tb!.strikethrough) : false;
  const align = isTextbox ? tb!.align : elStyle.align || cfg.textAlign;
  const textCase: PrintTextCase = isTextbox ? tb!.textCase || 'none' : 'none';
  const listStyle: PrintListStyle = isTextbox ? tb!.listStyle || 'none' : 'none';
  const textPosition: PrintTextPosition = isTextbox ? tb!.textPosition || 'normal' : 'normal';
  const verticalAnchor: 'top' | 'middle' | 'bottom' = isTextbox
    ? tb!.verticalAlign || 'top'
    : elStyle.verticalAlign || 'middle';
  const kerningEnabled = isTextbox ? tb!.kerning !== false : true;
  const ligaturesEnabled = isTextbox ? tb!.ligatures !== false : true;
  const lineHeight = isTextbox ? tb!.lineHeight ?? 1.45 : elStyle.lineHeight ?? cfg.lineHeight;
  const letterSpacingPx = isTextbox ? tb!.letterSpacingPx ?? 0 : elStyle.letterSpacingPx ?? cfg.letterSpacingPx;
  const textOpacity = isTextbox ? tb!.textOpacity ?? 100 : 100;
  const fillOpacity = isTextbox ? tb!.fillOpacity ?? 100 : elStyle.bgOpacity ?? 100;

  const hasRichSel = Boolean(isTextbox && richSelectionText && richSelectionText.trim().length > 0);

  const openPopover = (kind: PopoverKind, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (popover === kind) {
      setPopover(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const popW = kind === 'font' || kind === 'position' || kind === 'borders' ? 284 : kind === 'color' || kind === 'spacing' ? 268 : 244;
    const estH = kind === 'spacing' ? 560 : kind === 'position' ? 500 : kind === 'color' || kind === 'borders' ? 380 : 320;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, r.left));
    const spaceBelow = window.innerHeight - r.bottom - 16;
    const spaceAbove = r.top - 16;
    let top: number;
    let maxHeight: number;
    if (spaceBelow >= Math.min(estH, 340) || spaceBelow >= spaceAbove) {
      top = Math.max(8, Math.min(window.innerHeight - 200, r.bottom + 8));
      maxHeight = Math.max(200, Math.min(window.innerHeight - 24, window.innerHeight - top - 12));
    } else {
      const clampedH = Math.max(200, Math.min(estH, spaceAbove, window.innerHeight - 24));
      top = Math.max(8, r.top - clampedH - 8);
      maxHeight = clampedH;
    }
    setPopoverAnchor({ left, top, maxHeight });
    if (kind === 'font') setFontQuery('');
    setPopover(kind);
  };

  const handleEyeDropper = async () => {
    const win = window as unknown as {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    };
    if (win.EyeDropper) {
      try {
        const dropper = new win.EyeDropper();
        const result = await dropper.open();
        if (result?.sRGBHex) applyColor(result.sRGBHex);
        return;
      } catch {
        // User cancelled or permission dismissed
        return;
      }
    }
    customColorInputRef.current?.click();
  };

  const applyFont = (fam: string) => {
    if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { fontFamily: fam });
    else if (elKind) onUpdateElementStyle(elKind, elId, { fontFamily: fam });
  };

  const applySize = (next: number) => {
    const clamped = Math.max(6, Math.min(72, Number(next.toFixed(1))));
    if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { fontSizePt: clamped });
    else if (elKind) onUpdateElementStyle(elKind, elId, { fontSizePt: clamped });
  };

  const applyColor = (c: string) => {
    if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { color: c });
    else if (elKind) onUpdateElementStyle(elKind, elId, { color: c });
  };

  const applyHighlight = (c: string) => {
    if (isTextbox && tb) {
      onUpdateTextbox(tb.id, { highlightColor: c === 'transparent' ? undefined : c });
    } else if (elKind) {
      onUpdateElementStyle(elKind, elId, { bgColor: c === 'transparent' ? 'transparent' : c });
    }
  };

  const cycleAlign = () => {
    const order: Array<'left' | 'center' | 'right' | 'justify'> = isTextbox
      ? ['left', 'center', 'right', 'justify']
      : ['left', 'center', 'right'];
    const next = order[(order.indexOf(align) + 1) % order.length];
    if (isTextbox && tb) onUpdateTextbox(tb.id, { align: next });
    else if (elKind && next !== 'justify') onUpdateElementStyle(elKind, elId, { align: next });
  };

  const cycleTextCase = () => {
    if (!isTextbox || !tb) return;
    const order: PrintTextCase[] = ['none', 'upper', 'lower', 'title'];
    const next = order[(order.indexOf(textCase) + 1) % order.length];
    onUpdateTextbox(tb.id, { textCase: next });
  };

  const renderPopoverBody = () => {
    if (!popover) return null;

    if (popover === 'font') {
      return (
        <div className="flex flex-col max-h-[60dvh] sm:max-h-[340px]">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100">
            <span className="text-xs font-extrabold text-slate-900">
              ពុម្ពអក្សរខ្មែរ ({KHMER_GOOGLE_FONTS.length})
            </span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="shrink-0 p-2 bg-slate-50 border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={fontQuery}
                onChange={(e) => setFontQuery(e.target.value)}
                placeholder="ស្វែងរក Font..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 py-1.5 text-xs font-bold focus:outline-none focus:border-indigo-400"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {filteredFonts.map((f) => {
              const active = f.family === fontFamily;
              return (
                <button
                  key={f.family}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    applyFont(f.family);
                    setPopover(null);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                    active ? 'bg-indigo-50 border border-indigo-200 text-indigo-950' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-xs font-semibold truncate text-slate-900"
                      style={{ fontFamily: `"${f.family}", sans-serif` }}
                    >
                      {f.family} — កខគ
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">{f.labelKm}</p>
                  </div>
                  {active && <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (popover === 'color') {
      const normalizedColor = color.toLowerCase();
      return (
        <div className="p-3.5 space-y-3">
          {/* Header: Text colors */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900">
              <TextColorsHeaderIcon className="h-4 w-4 text-slate-800 shrink-0" />
              <span className="text-[13px] font-extrabold">
                {hasRichSel ? 'Text colors (ផ្នែកជ្រើស)' : 'Text colors'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="បិទ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Primary circular swatches: Rainbow +, Eyedropper, curated circles */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Rainbow + custom color picker */}
            <label
              title="ជ្រើសពណ៌ផ្ទាល់ខ្លួន"
              className="relative h-8 w-8 rounded-full flex items-center justify-center cursor-pointer shrink-0 shadow-xs hover:scale-105 transition"
              style={{
                background:
                  'conic-gradient(#ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
              }}
            >
              <span className="h-6 w-6 rounded-full bg-white flex items-center justify-center">
                <Plus className="h-3.5 w-3.5 text-slate-900" strokeWidth={2.5} />
              </span>
              <input
                ref={customColorInputRef}
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#000000'}
                onChange={(e) => applyColor(e.target.value)}
                className="sr-only"
              />
            </label>

            {/* Eyedropper tool */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleEyeDropper}
              title="បឺតពណ៌ពីអេក្រង់ (Eyedropper)"
              className="h-8 w-8 rounded-full border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-50 hover:scale-105 transition shrink-0"
            >
              <Pipette className="h-3.5 w-3.5" />
            </button>

            {COLOR_SWATCHES.map((c) => {
              const active = normalizedColor === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-8 w-8 rounded-full transition shrink-0 ${
                    active
                      ? 'ring-2 ring-violet-500 ring-offset-2'
                      : c === '#ffffff'
                      ? 'border border-slate-200 hover:scale-105'
                      : 'hover:scale-105'
                  }`}
                  aria-label={c}
                  title={c}
                />
              );
            })}
          </div>

          {/* Colors in this design */}
          {designColors.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-[11px] font-semibold text-slate-500">ពណ៌ដែលប្រើក្នុងរបាយការណ៍</p>
              <div className="flex flex-wrap items-center gap-2">
                {designColors.map((c) => {
                  const active = normalizedColor === c.toLowerCase();
                  return (
                    <button
                      key={`design-${c}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-8 w-8 rounded-full transition shrink-0 ${
                        active
                          ? 'ring-2 ring-violet-500 ring-offset-2'
                          : 'border border-slate-200/80 hover:scale-105'
                      }`}
                      aria-label={c}
                      title={c}
                    />
                  );
                })}
                {/* Transparent circle for highlight/fill reset */}
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyHighlight('transparent')}
                  title="គ្មានផ្ទៃក្រោយ (Transparent)"
                  className="h-8 w-8 rounded-full border border-slate-200 shrink-0 hover:scale-105 transition"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                    backgroundSize: '8px 8px',
                    backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                  }}
                />
              </div>
            </div>
          )}

          {/* Highlight / Fill quick row */}
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <span className="text-[11px] font-semibold text-slate-500 block">
              {isTextbox ? 'Highlight ក្រោយអក្សរ' : 'ពណ៌ផ្ទៃក្រឡា (Fill)'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {HIGHLIGHT_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyHighlight(c)}
                  style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                  className={`h-6 w-6 rounded-full border text-[9px] font-extrabold transition ${
                    c === 'transparent' ? 'ks-transparent-swatch' : ''
                  } ${
                    highlightColor.toLowerCase() === c.toLowerCase()
                      ? 'ring-2 ring-violet-500 ring-offset-1 border-violet-500'
                      : 'border-slate-200 hover:scale-105'
                  }`}
                >
                  {c === 'transparent' ? '' : ''}
                </button>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (popover === 'list') {
      return (
        <div className="p-2 space-y-1">
          <p className="px-2 py-1 text-[11px] font-extrabold text-slate-700">ទម្រង់បញ្ជី (List)</p>
          {(
            [
              { id: 'none', label: 'គ្មានបញ្ជី (None)', icon: <AlignLeft className="h-4 w-4" /> },
              { id: 'bullet', label: 'ចំណុច (• Bullet List)', icon: <List className="h-4 w-4" /> },
              { id: 'number', label: 'លេខរៀង (1. 2. 3.)', icon: <ListOrdered className="h-4 w-4" /> },
            ] as Array<{ id: PrintListStyle; label: string; icon: React.ReactNode }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!isTextbox}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (isTextbox && tb) onUpdateTextbox(tb.id, { listStyle: item.id });
                setPopover(null);
              }}
              className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold disabled:opacity-40 ${
                listStyle === item.id ? 'bg-indigo-50 text-indigo-800' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      );
    }

    if (popover === 'spacing') {
      return (
        <div className="flex flex-col max-h-[75dvh] sm:max-h-full min-h-0 flex-1 overflow-hidden">
          {/* Header */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-100">
            <span className="text-[13px] font-extrabold text-slate-900">ការកំណត់កម្រិតខ្ពស់</span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="បិទ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-3.5">

          {/* Section 1: គម្លាត */}
          <div className="space-y-3">
            <p className="text-[12px] font-extrabold text-slate-900">គម្លាតអក្សរ & បន្ទាត់</p>

            {/* Letter spacing */}
            <div className="space-y-1">
              <span className="text-[11.5px] font-medium text-slate-700 block">គម្លាតតួអក្សរ (px)</span>
              <div className="flex items-center gap-2.5">
                <input
                  type="range"
                  min={-2}
                  max={10}
                  step={0.2}
                  value={letterSpacingPx}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (isTextbox && tb) onUpdateTextbox(tb.id, { letterSpacingPx: v });
                    else if (elKind) onUpdateElementStyle(elKind, elId, { letterSpacingPx: v });
                  }}
                  className="flex-1 min-w-0 accent-slate-600"
                />
                <input
                  type="number"
                  step={0.2}
                  min={-2}
                  max={20}
                  value={Number(letterSpacingPx.toFixed(1))}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isFinite(v)) return;
                    const clamped = Math.max(-2, Math.min(20, v));
                    if (isTextbox && tb) onUpdateTextbox(tb.id, { letterSpacingPx: clamped });
                    else if (elKind) onUpdateElementStyle(elKind, elId, { letterSpacingPx: clamped });
                  }}
                  className="w-12 h-8 rounded-lg border border-slate-200 bg-white text-center text-[11.5px] font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            {/* Line spacing */}
            <div className="space-y-1">
              <span className="text-[11.5px] font-medium text-slate-700 block">គម្លាតបន្ទាត់</span>
              <div className="flex items-center gap-2.5">
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.01}
                  value={lineHeight}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (isTextbox && tb) onUpdateTextbox(tb.id, { lineHeight: v });
                    else if (elKind) onUpdateElementStyle(elKind, elId, { lineHeight: v });
                  }}
                  className="flex-1 min-w-0 accent-slate-600"
                />
                <input
                  type="number"
                  step={0.01}
                  min={0.5}
                  max={3}
                  value={Number(lineHeight.toFixed(2))}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isFinite(v)) return;
                    const clamped = Math.max(0.5, Math.min(3, v));
                    if (isTextbox && tb) onUpdateTextbox(tb.id, { lineHeight: clamped });
                    else if (elKind) onUpdateElementStyle(elKind, elId, { lineHeight: clamped });
                  }}
                  className="w-12 h-8 rounded-lg border border-slate-200 bg-white text-center text-[11.5px] font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            {/* Anchor text box */}
            <div className="space-y-1.5">
              <span className="text-[11.5px] font-medium text-slate-700 block">តម្រឹមបញ្ឈរក្នុងប្រអប់</span>
              <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1 gap-1">
                {(
                  [
                    { id: 'top', label: 'កំពូល (Top)', icon: <AnchorTopIcon /> },
                    { id: 'middle', label: 'កណ្ដាល (Middle)', icon: <AnchorMiddleIcon /> },
                    { id: 'bottom', label: 'បាត (Bottom)', icon: <AnchorBottomIcon /> },
                  ] as Array<{ id: 'top' | 'middle' | 'bottom'; label: string; icon: React.ReactNode }>
                ).map((item) => {
                  const active = verticalAnchor === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (isTextbox && tb) {
                          onUpdateTextbox(tb.id, { verticalAlign: item.id, autoFitHeight: false });
                        } else if (elKind) {
                          onUpdateElementStyle(elKind, elId, { verticalAlign: item.id });
                        }
                      }}
                      className={`h-8 rounded-lg flex items-center justify-center transition ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {item.icon}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 2: ទម្រង់អក្សរ */}
          {isTextbox && tb && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-[12px] font-extrabold text-slate-900">ទម្រង់តួអក្សរ</p>
              <div className="space-y-1.5">
                <span className="text-[11.5px] font-medium text-slate-700 block">ទីតាំងអក្សរ (ធម្មតា / ស្វ័យគុណ / សន្ទស្សន៍)</span>
                <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1 gap-1">
                  {(
                    [
                      { id: 'normal', label: 'ធម្មតា (Normal)', content: <span>A2</span> },
                      {
                        id: 'super',
                        label: 'ស្វ័យគុណ (Superscript)',
                        content: (
                          <span>
                            A<sup className="text-[9px]">2</sup>
                          </span>
                        ),
                      },
                      {
                        id: 'sub',
                        label: 'សន្ទស្សន៍ (Subscript)',
                        content: (
                          <span>
                            A<sub className="text-[9px]">2</sub>
                          </span>
                        ),
                      },
                    ] as Array<{ id: PrintTextPosition; label: string; content: React.ReactNode }>
                  ).map((item) => {
                    const active = textPosition === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={item.label}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          if (hasRichSel) {
                            onApplyRichOrTextboxStyle(tb, { textPosition: item.id });
                          } else {
                            onUpdateTextbox(tb.id, { textPosition: item.id });
                          }
                        }}
                        className={`h-8 rounded-lg flex items-center justify-center text-[12px] font-bold transition ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {item.content}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Typography (Kerning & Ligatures) */}
          {isTextbox && tb && (
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <p className="text-[12px] font-extrabold text-slate-900">រចនាអក្សរកម្រិតខ្ពស់</p>

              {/* Kerning */}
              <div className="space-y-1">
                <span className="text-[11.5px] font-medium text-slate-800 block">តុល្យភាពចន្លោះអក្សរ</span>
                <p className="text-[10px] text-slate-500">សារ៉េគម្លាតគូអក្សរឱ្យសមតុល្យស្អាត</p>
                <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 gap-1 mt-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onUpdateTextbox(tb.id, { kerning: false })}
                    className={`h-8 rounded-lg flex items-center justify-center text-xs font-bold transition ${
                      !kerningEnabled
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="បិទ Kerning"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onUpdateTextbox(tb.id, { kerning: true })}
                    className={`h-8 rounded-lg flex items-center justify-center text-[11px] font-extrabold tracking-tight transition ${
                      kerningEnabled
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="បើក Kerning"
                  >
                    <span className="relative leading-none">
                      VA
                      <span className="block text-[7px] text-center leading-none -mt-0.5">←</span>
                    </span>
                  </button>
                </div>
              </div>

              {/* Ligatures */}
              <div className="space-y-1">
                <span className="text-[11.5px] font-medium text-slate-800 block">អក្សរភ្ជាប់</span>
                <p className="text-[10px] text-slate-500">ផ្សំជើងអក្សរ និងស្រៈខ្មែរឱ្យស្អាតតាមពុម្ព</p>
                <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 gap-1 mt-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onUpdateTextbox(tb.id, { ligatures: true })}
                    className={`h-8 rounded-lg flex items-center justify-center font-serif italic text-[13px] transition ${
                      ligaturesEnabled
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    style={{ fontVariantLigatures: 'normal' }}
                    title="បើក Ligatures"
                  >
                    fi
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onUpdateTextbox(tb.id, { ligatures: false })}
                    className={`h-8 rounded-lg flex items-center justify-center font-serif italic text-[13px] transition ${
                      !ligaturesEnabled
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    style={{ fontVariantLigatures: 'none' }}
                    title="បិទ Ligatures"
                  >
                    fi
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      );
    }

    if (popover === 'opacity') {
      return (
        <div className="p-3 space-y-3">
          <p className="text-xs font-extrabold text-slate-900">ភាពថ្លា (Transparency)</p>
          {isTextbox && tb && (
            <div>
              <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                <span>ភាពច្បាស់អក្សរ (Text)</span>
                <span>{textOpacity}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={textOpacity}
                onChange={(e) => onUpdateTextbox(tb.id, { textOpacity: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>
          )}
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
              <span>ភាពច្បាស់ផ្ទៃ (Fill)</span>
              <span>{fillOpacity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={fillOpacity}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (isTextbox && tb) onUpdateTextbox(tb.id, { fillOpacity: v });
                else if (elKind) onUpdateElementStyle(elKind, elId, { bgOpacity: v });
              }}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>
      );
    }

    if (popover === 'more') {
      return (
        <div className="p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-slate-900">ទម្រង់បន្ថែម (More)</span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { underline: !underline });
                else if (elKind) onUpdateElementStyle(elKind, elId, { underline: !underline });
              }}
              className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-bold transition ${
                underline && !hasRichSel
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Underline"
            >
              <Underline className="h-3.5 w-3.5" />
              <span>U</span>
            </button>
            <button
              type="button"
              disabled={!isTextbox}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => isTextbox && onApplyRichOrTextboxStyle(tb!, { strikethrough: !strikethrough })}
              className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-bold disabled:opacity-40 transition ${
                strikethrough && !hasRichSel
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Strikethrough"
            >
              <Strikethrough className="h-3.5 w-3.5" />
              <span>S</span>
            </button>
            <button
              type="button"
              disabled={!isTextbox}
              onMouseDown={(e) => e.preventDefault()}
              onClick={cycleTextCase}
              className={`h-8 rounded-lg border flex items-center justify-center text-[11px] font-bold disabled:opacity-40 transition ${
                textCase !== 'none'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Text case"
            >
              {textCase === 'upper' ? 'AA' : textCase === 'lower' ? 'aa' : textCase === 'title' ? 'Aa' : 'aA'}
            </button>
          </div>
          {isTextbox && (
            <div className="pt-1.5 border-t border-slate-100 space-y-1">
              <span className="text-[10.5px] font-bold text-slate-500 block">បញ្ជី (List)</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'none', label: 'គ្មាន', icon: <AlignLeft className="h-3.5 w-3.5" /> },
                    { id: 'bullet', label: '•', icon: <List className="h-3.5 w-3.5" /> },
                    { id: 'number', label: '1.', icon: <ListOrdered className="h-3.5 w-3.5" /> },
                  ] as Array<{ id: PrintListStyle; label: string; icon: React.ReactNode }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onUpdateTextbox(tb!.id, { listStyle: item.id })}
                    className={`h-8 rounded-lg border flex items-center justify-center gap-1 text-[10.5px] font-bold ${
                      listStyle === item.id
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (popover === 'data') {
      return (
        <div className="flex flex-col max-h-[55dvh] sm:max-h-[300px]">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100">
            <span className="text-[11.5px] font-extrabold text-slate-900">
              បញ្ចូលទិន្នន័យរស់ ({`{{}}`})
            </span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {liveFields.length === 0 ? (
              <p className="text-[11px] text-slate-500 text-center py-4">គ្មានទិន្នន័យរស់</p>
            ) : (
              liveFields.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onInjectTokenIntoSelected?.(f.key);
                    setPopover(null);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-emerald-50 transition"
                >
                  <span className="text-[11px] font-bold text-slate-800 truncate">{f.label}</span>
                  <span className="text-[9.5px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1 shrink-0 max-w-[90px] truncate">
                    {f.value || `{{${f.key}}}`}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      );
    }

    if (popover === 'stroke') {
      const curW = isTextbox ? tb!.borderWidthPx || 0 : elStyle.borderWidthPx ?? cfg.borderWidthPx;
      const curSt: PrintBorderStyle = isTextbox
        ? tb!.strokeStyle || 'solid'
        : elStyle.borderStyle || cfg.tableSheet?.borderStyle || 'solid';
      const curCol = isTextbox ? tb!.borderColor || '#000000' : elStyle.borderColor || cfg.borderColor || '#000000';
      const setStroke = (patch: { borderWidthPx?: number; strokeStyle?: PrintBorderStyle; borderColor?: string }) => {
        if (isTextbox && tb) {
          onUpdateTextbox(tb.id, patch);
        } else if (elKind) {
          onUpdateElementStyle(elKind, elId, {
            ...(patch.borderWidthPx !== undefined ? { borderWidthPx: patch.borderWidthPx } : {}),
            ...(patch.strokeStyle ? { borderStyle: patch.strokeStyle } : {}),
            ...(patch.borderColor ? { borderColor: patch.borderColor } : {}),
          });
        }
      };

      const styleChoices: Array<{ id: 'none' | PrintBorderStyle; label: string; node: React.ReactNode }> = [
        { id: 'none', label: 'None', node: <span className="text-sm font-bold text-slate-600">∅</span> },
        { id: 'solid', label: 'Solid', node: <span className="block w-6 border-t-2 border-slate-900" /> },
        { id: 'dashed', label: 'Dashed', node: <span className="block w-6 border-t-2 border-dashed border-slate-900" /> },
        { id: 'double', label: 'Double', node: <span className="block w-6 border-t-4 border-double border-slate-900" /> },
        { id: 'dotted', label: 'Dotted', node: <span className="block w-6 border-t-2 border-dotted border-slate-900" /> },
      ];

      return (
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-extrabold text-slate-900">Stroke style</span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              aria-label="បិទ"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {/* 5 Stroke style buttons matching Canva */}
          <div className="grid grid-cols-5 gap-1">
            {styleChoices.map((sc) => {
              const active = sc.id === 'none' ? curW <= 0 : curW > 0 && curSt === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  title={sc.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (sc.id === 'none') {
                      setStroke({ borderWidthPx: 0 });
                    } else {
                      const nextW = curW <= 0 ? (sc.id === 'double' ? 3 : 1.5) : sc.id === 'double' && curW < 2.5 ? 3 : curW;
                      setStroke({ strokeStyle: sc.id, borderWidthPx: nextW });
                    }
                  }}
                  className={`h-9 rounded-lg border-2 flex items-center justify-center transition ${
                    active ? 'border-violet-500 bg-violet-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  {sc.node}
                </button>
              );
            })}
          </div>
          {/* Stroke weight slider + numeric box */}
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-slate-700 block">កម្រាស់ស៊ុម (px)</span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                value={curW}
                onChange={(e) => setStroke({ borderWidthPx: Number(e.target.value) })}
                className="flex-1 min-w-0 accent-slate-600"
              />
              <input
                type="number"
                min={0}
                max={12}
                step={0.5}
                value={curW}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v)) setStroke({ borderWidthPx: Math.max(0, Math.min(12, v)) });
                }}
                className="w-11 h-7 rounded-lg border border-slate-200 text-center text-[11px] font-bold tabular-nums focus:outline-none focus:border-indigo-400"
              />
            </div>
          </div>
          {/* Quick stroke color row */}
          <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
            <span className="text-[10.5px] font-semibold text-slate-500">ពណ៌</span>
            <div className="flex items-center gap-1">
              {['#000000', '#334155', '#1d4ed8', '#dc2626', '#047857'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setStroke({ borderColor: c })}
                  style={{ backgroundColor: c }}
                  className={`h-5 w-5 rounded-full border ${
                    curCol.toLowerCase() === c ? 'ring-2 ring-violet-500 ring-offset-1 border-white' : 'border-slate-300'
                  }`}
                />
              ))}
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(curCol) ? curCol : '#000000'}
                onChange={(e) => setStroke({ borderColor: e.target.value })}
                className="h-5 w-5 border-0 bg-transparent p-0 cursor-pointer"
              />
            </div>
          </div>
        </div>
      );
    }

    if (popover === 'borders' && onApplyBorderAction && onApplyBorderRulesCombo) {
      return (
        <div className="p-2.5 max-h-[75dvh] overflow-y-auto space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-extrabold text-slate-900">Borders (Word-style)</span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              aria-label="បិទ"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <PrintBordersPanel
            defaultColor={elStyle.borderColor || cfg.borderColor || '#000000'}
            defaultWeight={elStyle.borderWidthPx ?? cfg.borderWidthPx ?? 1}
            defaultStyle={elStyle.borderStyle || cfg.tableSheet?.borderStyle || 'solid'}
            showGridlines={Boolean(cfg.tableSheet?.borderRules?.showGridlines)}
            targetLabel={selection && selection.kind !== 'textbox' ? selection.label : undefined}
            onApplyBorderAction={onApplyBorderAction}
            onApplyBorderRulesCombo={onApplyBorderRulesCombo}
            onToggleGridlines={onToggleGridlines}
          />
        </div>
      );
    }

    if (popover === 'position' && isTextbox && tb && onSelectTextbox && onReorderTextbox && onToggleLockTextbox && onToggleHideTextbox) {
      return (
        <PrintPositionPopover
          cfg={cfg}
          tb={tb}
          selectedTextboxIds={selectedTextboxIds}
          onClose={() => setPopover(null)}
          onUpdateTextbox={onUpdateTextbox}
          onSelectTextbox={onSelectTextbox}
          onReorderTextbox={onReorderTextbox}
          onToggleLockTextbox={onToggleLockTextbox}
          onToggleHideTextbox={onToggleHideTextbox}
          onAlignSelectedTextboxes={onAlignSelectedTextboxes}
        />
      );
    }

    return null;
  };

  return (
    <div
      ref={toolbarRef}
      data-ks-keep-edit="1"
      className="ks-editor-chrome no-print shrink-0 flex items-center justify-center px-2 py-1 bg-slate-200/85 border-b border-slate-300/60"
    >
      {/* Compact Canva-style Floating White Pill Toolbar (with mobile scroll cue) */}
      <div className="relative max-w-full min-w-0">
      <div
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).tagName !== 'INPUT') {
            e.preventDefault();
          }
        }}
        className="max-w-full overflow-x-auto no-scrollbar flex items-center gap-0.5 rounded-full bg-white border border-slate-200/90 shadow-sm px-1.5 pr-4 sm:pr-1.5 py-0.5"
      >
        {/* 1. Font Family Dropdown */}
        <button
          type="button"
          onClick={(e) => openPopover('font', e)}
          title="ពុម្ពអក្សរខ្មែរ (Google Fonts)"
          className="shrink-0 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 px-2 h-7 text-[11px] font-semibold text-slate-900 max-w-[106px] sm:max-w-[126px]"
        >
          <span
            className="truncate"
            style={{ fontFamily: `"${fontFamily.replace(/"/g, '')}", sans-serif` }}
          >
            {fontFamily}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
        </button>

        {/* 2. Font Size Stepper (-  28  +) */}
        <div className="shrink-0 inline-flex items-center rounded-full border border-slate-200 bg-white h-7 overflow-hidden">
          <button
            type="button"
            onClick={() => applySize(fontSizePt - 0.5)}
            className="px-1.5 h-full text-slate-700 hover:bg-slate-100 text-xs font-bold"
            aria-label="បង្រួមអក្សរ"
          >
            −
          </button>
          <input
            type="number"
            min={6}
            max={72}
            step={0.5}
            value={fontSizePt}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) applySize(v);
            }}
            className="w-8 h-full text-center text-[11px] font-bold text-slate-900 focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            aria-label="ទំហំអក្សរ"
          />
          <button
            type="button"
            onClick={() => applySize(fontSizePt + 0.5)}
            className="px-1.5 h-full text-slate-700 hover:bg-slate-100 text-xs font-bold"
            aria-label="ពង្រីកអក្សរ"
          >
            +
          </button>
        </div>

        {/* 3. Text Color (A with rainbow bar) */}
        <button
          type="button"
          onClick={(e) => openPopover('color', e)}
          title={hasRichSel ? 'Text colors (ផ្នែកជ្រើស)' : 'Text colors'}
          className={`shrink-0 h-7 w-7 rounded-lg flex flex-col items-center justify-center transition ${
            popover === 'color' ? 'bg-indigo-50 ring-1 ring-indigo-300' : 'hover:bg-slate-100'
          }`}
        >
          <span className="text-[12px] font-extrabold leading-none text-slate-900">A</span>
          <span
            className="mt-0.5 h-[2.5px] w-3.5 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, #ef4444, #f59e0b, #22c55e, #0ea5e9, #8b5cf6)',
            }}
          />
        </button>

        {/* 4. Bold / Italic */}
        <button
          type="button"
          onClick={() => {
            if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { bold: !bold });
            else if (elKind) onUpdateElementStyle(elKind, elId, { bold: !bold });
          }}
          title="ដិត (Bold)"
          className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition ${
            bold && !hasRichSel ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Bold className="h-3.5 w-3.5" strokeWidth={2.6} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { italic: !italic });
            else if (elKind) onUpdateElementStyle(elKind, elId, { italic: !italic });
          }}
          title="ទ្រេត (Italic)"
          className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition ${
            italic && !hasRichSel ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>

        {/* 5. Alignment */}
        <button
          type="button"
          onClick={cycleAlign}
          title={`តម្រឹមអក្សរ (${align})`}
          className="shrink-0 h-7 w-7 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 transition"
        >
          {align === 'center' ? (
            <AlignCenter className="h-3.5 w-3.5" />
          ) : align === 'right' ? (
            <AlignRight className="h-3.5 w-3.5" />
          ) : align === 'justify' ? (
            <AlignJustify className="h-3.5 w-3.5" />
          ) : (
            <AlignLeft className="h-3.5 w-3.5" />
          )}
        </button>

        {/* 6. Advanced Spacing & Typography (T↔) */}
        <button
          type="button"
          onClick={(e) => openPopover('spacing', e)}
          title="Advanced settings (Spacing, Anchor, A²/A₂, Kerning, Ligatures)"
          className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition ${
            popover === 'spacing' ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <SpacingIcon className="h-3.5 w-3.5" />
        </button>

        {/* 7. Stroke Style & Weight (Canva 3-line icon) */}
        <button
          type="button"
          onClick={(e) => openPopover('stroke', e)}
          title="Stroke style & thickness"
          className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition ${
            popover === 'stroke' ? 'bg-violet-100 text-violet-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <StrokeIcon className="h-3.5 w-3.5" />
        </button>

        {/* 7b. Word-style Table/Cell Borders button */}
        {!isTextbox && onApplyBorderAction && (
          <button
            type="button"
            onClick={(e) => openPopover('borders', e)}
            title="Table Borders (កម្រាស់/ស្ទីលខុសៗគ្នាតាមជ្រុង)"
            className={`shrink-0 h-7 px-1.5 rounded-lg flex items-center justify-center text-[10.5px] font-extrabold transition ${
              popover === 'borders' ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            ⊞
          </button>
        )}

        {/* 8. Transparency / Opacity (Checkerboard) */}
        <button
          type="button"
          onClick={(e) => openPopover('opacity', e)}
          title="ភាពថ្លា (Transparency)"
          className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition ${
            popover === 'opacity' ? 'bg-indigo-100 ring-1 ring-indigo-300' : 'hover:bg-slate-100'
          }`}
        >
          <CheckerboardIcon className="h-3.5 w-3.5" />
        </button>

        {/* 8. Grouped More (U / S / aA / List) */}
        <button
          type="button"
          onClick={(e) => openPopover('more', e)}
          title="U / S / aA / List"
          className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition ${
            popover === 'more' || underline || strikethrough || textCase !== 'none' || listStyle !== 'none'
              ? 'bg-indigo-100 text-indigo-800'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>

        {/* 9. Quick Live Data Token Injection ({{}}) for TextBox */}
        {isTextbox && liveFields.length > 0 && onInjectTokenIntoSelected && (
          <button
            type="button"
            onClick={(e) => openPopover('data', e)}
            title="បញ្ចូលទិន្នន័យរស់ ({{token}}) ទៅក្នុង TextBox"
            className={`shrink-0 h-7 px-1.5 rounded-lg flex items-center justify-center font-mono text-[10.5px] font-extrabold transition ${
              popover === 'data'
                ? 'bg-emerald-600 text-white'
                : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
            }`}
          >
            {`{{}}`}
          </button>
        )}

        {/* 9b. Position (Arrange | Align to page | Layers) for TextBox */}
        {isTextbox && onReorderTextbox && (
          <button
            type="button"
            onClick={(e) => openPopover('position', e)}
            title="ទីតាំង (រៀបចំ, តម្រឹម, កម្រិតខ្ពស់, Layers)"
            className={`shrink-0 h-7 px-2 rounded-lg flex items-center justify-center text-[10.5px] font-extrabold transition ${
              popover === 'position'
                ? 'bg-violet-100 text-violet-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            ទីតាំង
          </button>
        )}

        {/* Divider */}
        <span className="shrink-0 mx-0.5 h-4 w-[1px] bg-slate-200" />

        {/* 10. Copy Style (Paint Roller) */}
        <button
          type="button"
          onClick={onToggleCopyStyle}
          title={
            copyStyleActive
              ? 'ចុចលើ TextBox / Cell ផ្សេងដើម្បី Paste style (Esc = បោះបង់)'
              : 'ចម្លងម៉ូដ (Copy Style)'
          }
          className={`shrink-0 h-7 w-7 rounded-lg flex items-center justify-center transition ${
            copyStyleActive
              ? 'bg-indigo-600 text-white shadow-xs ring-2 ring-indigo-300'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <PaintRoller className="h-3.5 w-3.5" />
        </button>
      </div>
      {/* Subtle right-edge scroll cue on narrow mobile screens */}
      <span
        aria-hidden="true"
        className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-0 w-5 rounded-r-full bg-gradient-to-l from-white via-white/80 to-transparent"
      />
      </div>

      {/* Popovers (Mobile: bottom sheet z-[65]; Desktop: clamped fixed popover z-[65]) */}
      {popover &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="ks-picker-backdrop no-print"
              data-ks-keep-edit="1"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPopover(null);
              }}
            >
              <div className="ks-modal-sheet max-w-sm rounded-t-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
                {renderPopoverBody()}
              </div>
            </div>
          ) : (
            <div
              className="fixed inset-0 z-[65] no-print"
              data-ks-keep-edit="1"
              onClick={() => setPopover(null)}
            >
              <div
                data-ks-keep-edit="1"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => {
                  if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault();
                }}
                style={{
                  left: `${popoverAnchor.left}px`,
                  top: `${popoverAnchor.top}px`,
                  maxHeight: `min(calc(100dvh - 24px), ${popoverAnchor.maxHeight}px)`,
                  width:
                    popover === 'font' || popover === 'position' || popover === 'borders'
                      ? '276px'
                      : popover === 'color' || popover === 'spacing' || popover === 'stroke'
                      ? '260px'
                      : '232px',
                }}
                className="fixed flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
              >
                {renderPopoverBody()}
              </div>
            </div>
          ),
          document.body
        )}
    </div>
  );
};
