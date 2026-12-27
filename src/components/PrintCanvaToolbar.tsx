import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Italic,
  List,
  ListOrdered,
  PaintRoller,
  Search,
  Strikethrough,
  Underline,
  X,
} from 'lucide-react';
import { KHMER_GOOGLE_FONTS } from '../utils/khmerFonts';
import {
  GlobalPrintConfig,
  PrintElementStyle,
  PrintListStyle,
  PrintSelection,
  PrintTextCase,
  PrintTextboxObject,
} from '../utils/printConfig';
import type { RichTextStylePatch } from '../utils/printRichText';

const COLOR_SWATCHES = [
  '#000000', '#0f172a', '#475569', '#94a3b8', '#ffffff',
  '#1d4ed8', '#0284c7', '#047857', '#65a30d', '#ca8a04',
  '#ea580c', '#dc2626', '#be123c', '#9333ea', '#db2777',
];

const HIGHLIGHT_SWATCHES = [
  'transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fed7aa', '#fecaca', '#e9d5ff',
];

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

type PopoverKind = null | 'font' | 'color' | 'list' | 'spacing' | 'opacity';

interface PrintCanvaToolbarProps {
  cfg: GlobalPrintConfig;
  selection: PrintSelection;
  richSelectionText?: string;
  copyStyleActive: boolean;
  onUpdateTextbox: (id: string, patch: Partial<PrintTextboxObject>, commit?: boolean) => void;
  onApplyRichOrTextboxStyle: (tb: PrintTextboxObject, patch: RichTextStylePatch) => void;
  onUpdateElementStyle: (
    kind: 'col' | 'row' | 'region' | 'cell' | 'table',
    id: string,
    patch: Partial<PrintElementStyle> | null
  ) => void;
  onToggleCopyStyle: () => void;
}

export const PrintCanvaToolbar: React.FC<PrintCanvaToolbarProps> = ({
  cfg,
  selection,
  richSelectionText,
  copyStyleActive,
  onUpdateTextbox,
  onApplyRichOrTextboxStyle,
  onUpdateElementStyle,
  onToggleCopyStyle,
}) => {
  const [popover, setPopover] = useState<PopoverKind>(null);
  const [popoverAnchor, setPopoverAnchor] = useState<{ left: number; top: number }>({ left: 16, top: 120 });
  const [fontQuery, setFontQuery] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);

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

  if (!selection) return null;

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
    const popW = kind === 'font' ? 300 : 256;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, r.left));
    const top = Math.max(8, Math.min(window.innerHeight - 280, r.bottom + 8));
    setPopoverAnchor({ left, top });
    if (kind === 'font') setFontQuery('');
    setPopover(kind);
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
      onUpdateElementStyle(elKind, elId, { bgColor: c === 'transparent' ? undefined : c });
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

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;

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
      return (
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-900">
              {hasRichSel ? 'ពណ៌អក្សរ (ផ្នែកជ្រើស)' : 'ពណ៌អក្សរ'}
            </span>
            <label className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-1.5 py-0.5 text-[10px] font-mono cursor-pointer">
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#000000'}
                onChange={(e) => applyColor(e.target.value)}
                className="h-4 w-4 border-0 bg-transparent p-0 cursor-pointer"
              />
              <span>{color}</span>
            </label>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyColor(c)}
                style={{ backgroundColor: c }}
                className={`h-7 rounded-lg border-2 transition ${
                  color.toLowerCase() === c.toLowerCase()
                    ? 'border-blue-600 scale-105'
                    : 'border-slate-200'
                }`}
                aria-label={c}
              />
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <span className="text-[11px] font-bold text-slate-600 block">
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
                  className={`h-6 w-6 rounded-full border-2 text-[9px] font-extrabold ${
                    highlightColor.toLowerCase() === c.toLowerCase()
                      ? 'border-blue-600 scale-110'
                      : 'border-slate-200'
                  }`}
                >
                  {c === 'transparent' ? '∅' : ''}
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
        <div className="p-3 space-y-3">
          <p className="text-xs font-extrabold text-slate-900">គម្លាតអក្សរ & បន្ទាត់ (Spacing)</p>
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
              <span>គម្លាតតួអក្សរ (Letter)</span>
              <span>{letterSpacingPx}px</span>
            </div>
            <input
              type="range"
              min={-1}
              max={6}
              step={0.2}
              value={letterSpacingPx}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (isTextbox && tb) onUpdateTextbox(tb.id, { letterSpacingPx: v });
                else if (elKind) onUpdateElementStyle(elKind, elId, { letterSpacingPx: v });
              }}
              className="w-full accent-indigo-600"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
              <span>គម្លាតបន្ទាត់ (Line Height)</span>
              <span>{lineHeight.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.95}
              max={2.4}
              step={0.05}
              value={lineHeight}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (isTextbox && tb) onUpdateTextbox(tb.id, { lineHeight: v });
                else if (elKind) onUpdateElementStyle(elKind, elId, { lineHeight: v });
              }}
              className="w-full accent-indigo-600"
            />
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

    return null;
  };

  return (
    <div
      ref={toolbarRef}
      data-ks-keep-edit="1"
      className="ks-editor-chrome no-print shrink-0 flex items-center justify-center px-2 py-1.5 bg-slate-200/85 border-b border-slate-300/60"
    >
      {/* Canva-style Floating White Pill Toolbar (scrolls cleanly horizontally on mobile 360px!) */}
      <div
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).tagName !== 'INPUT') {
            e.preventDefault();
          }
        }}
        className="max-w-full overflow-x-auto no-scrollbar flex items-center gap-0.5 sm:gap-1 rounded-full bg-white border border-slate-200/90 shadow-md px-2 py-1"
      >
        {/* 1. Font Family Dropdown */}
        <button
          type="button"
          onClick={(e) => openPopover('font', e)}
          title="ពុម្ពអក្សរខ្មែរ (Google Fonts)"
          className="shrink-0 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 px-2.5 h-8 text-[11.5px] font-semibold text-slate-900 max-w-[128px] sm:max-w-[148px]"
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
        <div className="shrink-0 inline-flex items-center rounded-full border border-slate-200 bg-white h-8 overflow-hidden">
          <button
            type="button"
            onClick={() => applySize(fontSizePt - 0.5)}
            className="px-2 h-full text-slate-700 hover:bg-slate-100 text-sm font-bold"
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
            className="w-9 h-full text-center text-[11.5px] font-bold text-slate-900 focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            aria-label="ទំហំអក្សរ"
          />
          <button
            type="button"
            onClick={() => applySize(fontSizePt + 0.5)}
            className="px-2 h-full text-slate-700 hover:bg-slate-100 text-sm font-bold"
            aria-label="ពង្រីកអក្សរ"
          >
            +
          </button>
        </div>

        {/* 3. Text Color (A with rainbow bar) */}
        <button
          type="button"
          onClick={(e) => openPopover('color', e)}
          title={hasRichSel ? 'ពណ៌អក្សរ (ផ្នែកជ្រើស)' : 'ពណ៌អក្សរ'}
          className={`shrink-0 h-8 w-8 rounded-lg flex flex-col items-center justify-center transition ${
            popover === 'color' ? 'bg-indigo-50 ring-1 ring-indigo-300' : 'hover:bg-slate-100'
          }`}
        >
          <span className="text-[13px] font-extrabold leading-none text-slate-900">A</span>
          <span
            className="mt-0.5 h-[3px] w-4 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, #ef4444, #f59e0b, #22c55e, #0ea5e9, #8b5cf6)',
            }}
          />
        </button>

        {/* 4. Bold / Italic / Underline / Strikethrough */}
        <button
          type="button"
          onClick={() => {
            if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { bold: !bold });
            else if (elKind) onUpdateElementStyle(elKind, elId, { bold: !bold });
          }}
          title="ដិត (Bold)"
          className={`shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition ${
            bold && !hasRichSel ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Bold className="h-4 w-4" strokeWidth={2.6} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { italic: !italic });
            else if (elKind) onUpdateElementStyle(elKind, elId, { italic: !italic });
          }}
          title="ទ្រេត (Italic)"
          className={`shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition ${
            italic && !hasRichSel ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Italic className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (isTextbox && tb) onApplyRichOrTextboxStyle(tb, { underline: !underline });
            else if (elKind) onUpdateElementStyle(elKind, elId, { underline: !underline });
          }}
          title="គូសបន្ទាត់ក្រោម"
          className={`shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition ${
            underline && !hasRichSel ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Underline className="h-4 w-4" />
        </button>
        {isTextbox && (
          <button
            type="button"
            onClick={() => onApplyRichOrTextboxStyle(tb!, { strikethrough: !strikethrough })}
            title="គូសឆូតកណ្ដាល (Strikethrough)"
            className={`shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition ${
              strikethrough && !hasRichSel ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Strikethrough className="h-4 w-4" />
          </button>
        )}

        {/* 5. Text Case (aA) */}
        {isTextbox && (
          <button
            type="button"
            onClick={cycleTextCase}
            title="ប្ដូរទម្រង់អក្សរ (AA / aa / Aa)"
            className={`shrink-0 h-8 px-2 rounded-lg flex items-center justify-center text-[12px] font-bold transition ${
              textCase !== 'none' ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {textCase === 'upper' ? 'AA' : textCase === 'lower' ? 'aa' : textCase === 'title' ? 'Aa' : 'aA'}
          </button>
        )}

        {/* 6. Alignment */}
        <button
          type="button"
          onClick={cycleAlign}
          title={`តម្រឹមអក្សរ (${align})`}
          className="shrink-0 h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 transition"
        >
          {align === 'center' ? (
            <AlignCenter className="h-4 w-4" />
          ) : align === 'right' ? (
            <AlignRight className="h-4 w-4" />
          ) : align === 'justify' ? (
            <AlignJustify className="h-4 w-4" />
          ) : (
            <AlignLeft className="h-4 w-4" />
          )}
        </button>

        {/* 7. List (Bullet / Number) */}
        {isTextbox && (
          <button
            type="button"
            onClick={(e) => openPopover('list', e)}
            title="បញ្ជី (Bullet / Number)"
            className={`shrink-0 h-8 px-1.5 rounded-lg flex items-center gap-0.5 transition ${
              popover === 'list' || listStyle !== 'none'
                ? 'bg-indigo-100 text-indigo-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {listStyle === 'number' ? <ListOrdered className="h-4 w-4" /> : <List className="h-4 w-4" />}
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>
        )}

        {/* 8. Spacing (T↔) */}
        <button
          type="button"
          onClick={(e) => openPopover('spacing', e)}
          title="គម្លាតអក្សរ & បន្ទាត់ (Spacing)"
          className={`shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition ${
            popover === 'spacing' ? 'bg-indigo-100 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <SpacingIcon className="h-4 w-4" />
        </button>

        {/* 9. Transparency / Opacity (Checkerboard) */}
        <button
          type="button"
          onClick={(e) => openPopover('opacity', e)}
          title="ភាពថ្លា (Transparency)"
          className={`shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition ${
            popover === 'opacity' ? 'bg-indigo-100 ring-1 ring-indigo-300' : 'hover:bg-slate-100'
          }`}
        >
          <CheckerboardIcon className="h-4 w-4" />
        </button>

        {/* Divider */}
        <span className="shrink-0 mx-0.5 h-5 w-[1px] bg-slate-200" />

        {/* 10. Copy Style (Paint Roller) */}
        <button
          type="button"
          onClick={onToggleCopyStyle}
          title={
            copyStyleActive
              ? 'ចុចលើ TextBox / Cell ផ្សេងដើម្បី Paste style (Esc = បោះបង់)'
              : 'ចម្លងម៉ូដ (Copy Style)'
          }
          className={`shrink-0 h-8 w-8 rounded-lg flex items-center justify-center transition ${
            copyStyleActive
              ? 'bg-indigo-600 text-white shadow-xs ring-2 ring-indigo-300'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <PaintRoller className="h-4 w-4" />
        </button>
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
                  width: popover === 'font' ? '300px' : '256px',
                }}
                className="fixed rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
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
