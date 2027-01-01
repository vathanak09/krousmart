import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronRight,
  Columns,
  Grid,
  Layers,
  Merge,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  Rows,
  Sparkles,
  Square,
  Trash2,
  WrapText,
} from 'lucide-react';
import {
  GlobalPrintConfig,
  PrintBorderPreset,
  PrintBorderSideRule,
  PrintNumberFormat,
  PrintSelection,
  PrintTableBorderRules,
  PrintTableSheetConfig,
  PrintTextWrapMode,
  PrintVerticalAlign,
  TABLE_THEME_PRESETS,
} from '../utils/printConfig';
import type { CellRangeRef } from '../utils/printTableDom';
import { CompactAccordion, CompactSelectMenu } from './PrintCompactUi';
import { PrintBordersPanel, WordBorderAction } from './PrintBordersPopover';
import type { HiddenTableItemLabel } from './print/PrintLayersPanel';

const BORDER_PRESETS: Array<{ id: PrintBorderPreset; label: string; short: string }> = [
  { id: 'all', label: 'ស៊ុមទាំងអស់', short: '⊞' },
  { id: 'outer', label: 'ស៊ុមក្រៅ', short: '□' },
  { id: 'horizontal', label: 'បន្ទាត់ដេក', short: '≡' },
  { id: 'vertical', label: 'បន្ទាត់ឈរ', short: '∥' },
  { id: 'none', label: 'គ្មានស៊ុម', short: '∅' },
];

const NUMBER_FORMATS: Array<{ id: PrintNumberFormat; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'plain', label: '123' },
  { id: 'decimal', label: '.00' },
  { id: 'percent', label: '%' },
  { id: 'usd', label: '$' },
  { id: 'khr', label: '៛' },
  { id: 'accounting', label: '(0)' },
];

interface PrintTableToolsPanelProps {
  cfg: GlobalPrintConfig;
  selection: PrintSelection;
  cellRange: CellRangeRef | null;
  multiSelectMode: boolean;
  onToggleMultiSelectMode: () => void;
  hideColumnMode: boolean;
  showSchoolRankToggle: boolean;
  onPatchCfg: (patch: Partial<GlobalPrintConfig>) => void;
  onPatchTableSheet: (patch: Partial<PrintTableSheetConfig>) => void;
  onConvertToTable: (themeId?: string) => void;
  onInsertRows: (position: 'above' | 'below' | 'bottom', count: number) => void;
  onInsertCols: (position: 'left' | 'right', count: number) => void;
  onFitColumnToData: () => void;
  onMergeSelectedCells: () => void;
  onUnmergeAtSelection: () => void;
  onToggleGroupRows: () => void;
  onToggleGroupCols: () => void;
  onToggleGroupCollapse: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onClearTableSheet: () => void;
  onApplyBorderAction?: (action: WordBorderAction, rule: PrintBorderSideRule) => void;
  onApplyBorderRulesCombo?: (rules: Partial<PrintTableBorderRules>) => void;
  onToggleGridlines?: (next: boolean) => void;
  hiddenTableItems?: HiddenTableItemLabel[];
  onRestoreHiddenTableItem?: (kind: 'row' | 'col', key: string) => void;
  onRestoreAllHiddenTableItems?: () => void;
}

export const PrintTableToolsPanel: React.FC<PrintTableToolsPanelProps> = ({
  cfg,
  selection,
  cellRange,
  multiSelectMode,
  onToggleMultiSelectMode,
  hideColumnMode,
  showSchoolRankToggle,
  onPatchCfg,
  onPatchTableSheet,
  onConvertToTable,
  onInsertRows,
  onInsertCols,
  onFitColumnToData,
  onMergeSelectedCells,
  onUnmergeAtSelection,
  onToggleGroupRows,
  onToggleGroupCols,
  onToggleGroupCollapse,
  onDeleteGroup,
  onClearTableSheet,
  onApplyBorderAction,
  onApplyBorderRulesCombo,
  onToggleGridlines,
  hiddenTableItems = [],
  onRestoreHiddenTableItem,
  onRestoreAllHiddenTableItems,
}) => {
  const ts = cfg.tableSheet || {};
  const [insertCount, setInsertCount] = useState(1);
  const [bottomRowsCount, setBottomRowsCount] = useState(5);
  const [section, setSection] = useState<'format' | 'manage' | 'layout'>('format');

  const canMerge =
    Boolean(cellRange) &&
    cellRange !== null &&
    (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol);

  const hasGroups = (ts.groups || []).length > 0;
  const hasMerges = (ts.mergedRanges || []).length > 0;
  const hasCustomData =
    Boolean(ts.converted) ||
    Boolean(ts.alternatingEnabled) ||
    (ts.insertedRows?.length || 0) > 0 ||
    (ts.insertedCols?.length || 0) > 0 ||
    (ts.extraBottomRows || 0) > 0 ||
    hasMerges ||
    hasGroups ||
    (ts.clearedRows?.length || 0) > 0 ||
    (ts.clearedCols?.length || 0) > 0;

  return (
    <div className="space-y-3">
      {/* Compact Google Sheets Sub-Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {(
          [
            { id: 'format', label: 'ទម្រង់' },
            { id: 'manage', label: 'ជួរ / Merge' },
            { id: 'layout', label: 'ទំហំ / ដើម' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id)}
            className={`rounded-lg py-1.5 text-[10.5px] font-extrabold transition ${
              section === t.id ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SECTION 1: FORMAT (Compact Collapsible Accordions) */}
      {section === 'format' && (
        <div className="space-y-1.5">
          {/* 1. Table Style Theme (Ctrl+Alt+T) */}
          <CompactAccordion
            title="រចនាប័ទ្មតារាង"
            summary={ts.converted ? 'បានបើក' : 'Ctrl+Alt+T'}
            icon={<Sparkles className="h-3.5 w-3.5" />}
            defaultOpen
          >
            <div className="flex items-center gap-1">
              <CompactSelectMenu
                className="flex-1"
                title="Theme តារាង"
                value={ts.themeId || 'indigo'}
                options={TABLE_THEME_PRESETS.map((th) => ({
                  value: th.id,
                  label: th.name,
                  swatch: th.headerBg,
                }))}
                onChange={(val) => onConvertToTable(val)}
              />
              <button
                type="button"
                onClick={() => onConvertToTable(ts.themeId || 'indigo')}
                className={`shrink-0 h-7 px-2 rounded-lg text-[10px] font-extrabold transition ${
                  ts.converted
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700'
                }`}
              >
                {ts.converted ? '✓ បើក' : 'ប្រើ'}
              </button>
            </div>
          </CompactAccordion>

          {/* 2. Alternating Colors */}
          <CompactAccordion
            title="ពណ៌ឆ្លាស់ជួរ"
            summary={ts.alternatingEnabled || ts.converted ? 'បើក' : 'បិទ'}
            icon={<Palette className="h-3.5 w-3.5" />}
            rightSlot={
              <input
                type="checkbox"
                checked={Boolean(ts.alternatingEnabled || ts.converted)}
                onChange={(e) => onPatchTableSheet({ alternatingEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-indigo-600 rounded"
              />
            }
          >
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { key: 'headerBg', label: 'ក្បាល', fallback: '#1e3a8a' },
                  { key: 'evenRowBg', label: 'គូ', fallback: 'transparent' },
                  { key: 'oddRowBg', label: 'សេស', fallback: '#eff6ff' },
                  { key: 'footerBg', label: 'បាត', fallback: '#dbeafe' },
                ] as const
              ).map((item) => {
                const rawVal = ts[item.key] ?? item.fallback;
                const isTransparent = !rawVal || rawVal === 'transparent';
                const pickerHex = /^#[0-9a-f]{6}$/i.test(rawVal) ? rawVal : '#ffffff';
                return (
                  <label
                    key={item.key}
                    className="relative flex flex-col items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-1 cursor-pointer"
                    title={isTransparent ? `${item.label}: ថ្លា (Transparent) — ចុចដើម្បីជ្រើសពណ៌` : `${item.label}: ${rawVal}`}
                  >
                    <span className="relative h-4 w-full rounded border border-slate-300 overflow-hidden block">
                      {isTransparent ? (
                        <span className="ks-transparent-swatch block h-full w-full" />
                      ) : (
                        <span className="block h-full w-full" style={{ backgroundColor: rawVal }} />
                      )}
                      <input
                        type="color"
                        value={pickerHex}
                        onChange={(e) => onPatchTableSheet({ [item.key]: e.target.value })}
                        className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                      />
                    </span>
                    <span className="text-[9px] font-bold text-slate-600">{item.label}</span>
                  </label>
                );
              })}
            </div>
          </CompactAccordion>

          {/* 3. Borders (Word-style per-side/inner/header thickness & style) */}
          <CompactAccordion
            title="ស៊ុមតារាង (Word Borders)"
            summary={ts.borderRules ? 'Custom' : `${cfg.borderWidthPx}px`}
            icon={<Grid className="h-3.5 w-3.5" />}
          >
            {onApplyBorderAction && onApplyBorderRulesCombo ? (
              <PrintBordersPanel
                defaultColor={cfg.borderColor || '#000000'}
                defaultWeight={cfg.borderWidthPx ?? 1}
                defaultStyle={ts.borderStyle || 'solid'}
                showGridlines={Boolean(ts.borderRules?.showGridlines)}
                targetLabel={
                  cellRange && (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol)
                    ? `ក្រឡាជ្រើស ${cellRange.endRow - cellRange.startRow + 1}×${cellRange.endCol - cellRange.startCol + 1}`
                    : selection?.kind === 'cell'
                    ? selection.label
                    : 'តារាងទាំងមូល'
                }
                onApplyBorderAction={onApplyBorderAction}
                onApplyBorderRulesCombo={onApplyBorderRulesCombo}
                onToggleGridlines={onToggleGridlines}
              />
            ) : (
              <div className="grid grid-cols-5 gap-1">
                {BORDER_PRESETS.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    title={bp.label}
                    onClick={() => onPatchTableSheet({ borderPreset: bp.id })}
                    className={`rounded-lg border py-1 text-center text-[11px] font-extrabold ${
                      (ts.borderPreset || 'all') === bp.id
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {bp.short}
                  </button>
                ))}
              </div>
            )}
          </CompactAccordion>

          {/* 4. Alignment & Text Wrapping */}
          <CompactAccordion
            title="តម្រឹម & Wrap"
            summary={ts.textWrap || 'wrap'}
            icon={<WrapText className="h-3.5 w-3.5" />}
          >
            <div className="grid grid-cols-2 gap-1">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 justify-between">
                {(
                  [
                    { id: 'left', icon: <AlignLeft className="h-3 w-3" /> },
                    { id: 'center', icon: <AlignCenter className="h-3 w-3" /> },
                    { id: 'right', icon: <AlignRight className="h-3 w-3" /> },
                  ] as const
                ).map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onPatchCfg({ textAlign: al.id })}
                    className={`flex-1 flex items-center justify-center rounded-md py-1 ${
                      cfg.textAlign === al.id ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    {al.icon}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 justify-between">
                {(
                  [
                    { id: 'top', label: 'លើ' },
                    { id: 'middle', label: 'កណ្ដាល' },
                    { id: 'bottom', label: 'ក្រោម' },
                  ] as Array<{ id: PrintVerticalAlign; label: string }>
                ).map((va) => (
                  <button
                    key={va.id}
                    type="button"
                    onClick={() => onPatchTableSheet({ verticalAlign: va.id })}
                    className={`flex-1 rounded-md py-1 text-[9px] font-extrabold ${
                      (ts.verticalAlign || 'middle') === va.id
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    {va.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'wrap', label: 'ចុះបន្ទាត់' },
                  { id: 'overflow', label: 'លៀនក្រៅ' },
                  { id: 'clip', label: 'កាត់ត្រឹម' },
                ] as Array<{ id: PrintTextWrapMode; label: string }>
              ).map((wm) => (
                <button
                  key={wm.id}
                  type="button"
                  onClick={() => onPatchTableSheet({ textWrap: wm.id })}
                  className={`rounded-lg border py-1 text-[10px] font-extrabold ${
                    ts.textWrap === wm.id
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {wm.label}
                </button>
              ))}
            </div>
          </CompactAccordion>

          {/* 5. Number Formatting */}
          <CompactAccordion
            title="ទម្រង់លេខ (Format)"
            summary={ts.numberFormat || 'auto'}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold text-slate-600">ទសភាគ</span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onPatchTableSheet({ numberDecimals: Math.max(0, (ts.numberDecimals ?? 2) - 1) })
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-extrabold"
                  title="បន្ថយខ្ទង់ទសភាគ"
                >
                  .0-
                </button>
                <span className="text-[10px] font-extrabold text-indigo-700 w-4 text-center">
                  {ts.numberDecimals ?? 2}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onPatchTableSheet({ numberDecimals: Math.min(4, (ts.numberDecimals ?? 2) + 1) })
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-extrabold"
                  title="បន្ថែមខ្ទង់ទសភាគ"
                >
                  .0+
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {NUMBER_FORMATS.map((nf) => (
                <button
                  key={nf.id}
                  type="button"
                  onClick={() => onPatchTableSheet({ numberFormat: nf.id })}
                  className={`rounded-lg border py-1 text-[10px] font-extrabold ${
                    (ts.numberFormat || 'auto') === nf.id
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {nf.label}
                </button>
              ))}
            </div>
          </CompactAccordion>
        </div>
      )}

      {/* SECTION 2: INSERT, MERGE, FIT, GROUP, BOTTOM ROWS */}
      {section === 'manage' && (
        <div className="space-y-3">
          {/* 1. Merge Cells */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-2.5 space-y-2">
            <span className="text-[11px] font-extrabold text-sky-950 inline-flex items-center gap-1">
              <Merge className="h-3.5 w-3.5 text-sky-600" />
              បញ្ចូលប្រអប់ (Merge Cells)
            </span>
            <p className="text-[10px] text-sky-900 leading-snug">
              អូសម៉ៅស៍លើប្រអប់ (Drag) ឬ <strong>Shift + Click</strong> ឬបើករបៀប <strong>«ជ្រើសច្រើនប្រអប់»</strong> (សម្រាប់ទូរស័ព្ទ)
              {cellRange && (
                <span className="ml-1 inline-block rounded bg-white border border-sky-300 px-1.5 font-extrabold text-sky-900">
                  R{cellRange.startRow + 1}:C{cellRange.startCol + 1} → R{cellRange.endRow + 1}:C{cellRange.endCol + 1} (
                  {(cellRange.endRow - cellRange.startRow + 1) * (cellRange.endCol - cellRange.startCol + 1)})
                </span>
              )}
            </p>
            <button
              type="button"
              onClick={onToggleMultiSelectMode}
              className={`w-full rounded-lg border py-1.5 text-[10.5px] font-extrabold transition ${
                multiSelectMode
                  ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                  : 'border-sky-300 bg-white text-sky-900 hover:bg-sky-100'
              }`}
            >
              {multiSelectMode ? '✓ កំពុងជ្រើសច្រើនប្រអប់ (ចុចប្រអប់ចុងក្រោយ)' : 'បើករបៀបជ្រើសច្រើនប្រអប់ (Touch/Click)'}
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!canMerge}
                onClick={onMergeSelectedCells}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-2 py-1.5 text-[10.5px] font-extrabold text-white hover:bg-sky-700 disabled:opacity-40"
              >
                <Merge className="h-3.5 w-3.5" />
                Merge
              </button>
              <button
                type="button"
                disabled={!hasMerges}
                onClick={onUnmergeAtSelection}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-sky-300 bg-white px-2 py-1.5 text-[10.5px] font-extrabold text-sky-900 hover:bg-sky-100 disabled:opacity-40"
              >
                <Square className="h-3 w-3" />
                Unmerge
              </button>
            </div>
          </div>

          {/* 2. Insert Rows / Columns */}
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-800 inline-flex items-center gap-1">
                <Plus className="h-3.5 w-3.5 text-indigo-600" />
                បន្ថែមជួរដេក / ជួរឈរ (Insert)
              </span>
              <label className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600">
                <span>ចំនួន</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={insertCount}
                  onChange={(e) => setInsertCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                  className="w-10 rounded border border-slate-200 text-center py-0.5 font-extrabold text-slate-900"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onInsertRows('above', insertCount)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10.5px] font-extrabold text-slate-800 hover:bg-indigo-50"
              >
                <Rows className="h-3 w-3" /> +{insertCount} ជួរលើ
              </button>
              <button
                type="button"
                onClick={() => onInsertRows('below', insertCount)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10.5px] font-extrabold text-slate-800 hover:bg-indigo-50"
              >
                <Rows className="h-3 w-3" /> +{insertCount} ជួរក្រោម
              </button>
              <button
                type="button"
                onClick={() => onInsertCols('left', insertCount)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10.5px] font-extrabold text-slate-800 hover:bg-indigo-50"
              >
                <Columns className="h-3 w-3" /> +{insertCount} ឈរឆ្វេង
              </button>
              <button
                type="button"
                onClick={() => onInsertCols('right', insertCount)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10.5px] font-extrabold text-slate-800 hover:bg-indigo-50"
              >
                <Columns className="h-3 w-3" /> +{insertCount} ឈរស្ដាំ
              </button>
            </div>
            <p className="text-[9.5px] text-slate-500">
              💡 Right-click លើក្រឡាតារាងដើម្បីបើក Menu រហ័ស (Insert / Delete / Clear / Hide / Fit to data)
            </p>
          </div>

          {/* 3. Fit to Data + Group Rows/Cols */}
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
            <button
              type="button"
              disabled={!selection || (selection.kind !== 'col' && selection.kind !== 'row' && selection.kind !== 'cell')}
              onClick={onFitColumnToData}
              className="w-full rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100 disabled:opacity-40"
            >
              ↔ សមទិន្នន័យ (Fit Column to Data)
            </button>

            <div className="pt-1 border-t border-slate-100 space-y-1.5">
              <span className="text-[11px] font-extrabold text-slate-800 inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5 text-indigo-600" />
                ក្រុមជួរដេក / ឈរ (Group +/−)
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onToggleGroupRows}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] font-extrabold text-slate-800 hover:bg-indigo-50"
                >
                  Group ជួរដេក
                </button>
                <button
                  type="button"
                  onClick={onToggleGroupCols}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] font-extrabold text-slate-800 hover:bg-indigo-50"
                >
                  Group ជួរឈរ
                </button>
              </div>
              {hasGroups && (
                <div className="space-y-1 pt-0.5">
                  {(ts.groups || []).map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleGroupCollapse(g.id)}
                        className="flex items-center gap-1 text-[10.5px] font-bold text-slate-800 min-w-0 flex-1 text-left"
                      >
                        {g.collapsed ? (
                          <ChevronRight className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        )}
                        <span className="truncate">{g.label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGroup(g.id)}
                        className="p-0.5 text-slate-400 hover:text-rose-600"
                        aria-label="លុបក្រុម"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 4. Add More Rows at Bottom */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
            <span className="text-[11px] font-extrabold text-amber-950">
              បន្ថែមជួរទទេខាងក្រោមតារាង (Add Bottom Rows)
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={50}
                value={bottomRowsCount}
                onChange={(e) => setBottomRowsCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                className="w-16 rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-center text-xs font-extrabold"
              />
              <button
                type="button"
                onClick={() =>
                  onPatchTableSheet({ extraBottomRows: Math.min(100, (ts.extraBottomRows || 0) + bottomRowsCount) })
                }
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-amber-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add {bottomRowsCount} ជួរ
              </button>
              {(ts.extraBottomRows || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => onPatchTableSheet({ extraBottomRows: Math.max(0, (ts.extraBottomRows || 0) - 1) })}
                  className="rounded-lg border border-amber-300 bg-white p-1.5 text-amber-900"
                  title="ដក ១ ជួរ"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {(ts.extraBottomRows || 0) > 0 && (
              <p className="text-[10px] font-bold text-amber-900">
                បានបន្ថែម {ts.extraBottomRows} ជួរទទេខាងក្រោម (ចុចផ្ទាល់លើប្រអប់ដើម្បីវាយអក្សរ!)
              </p>
            )}
          </div>

          {hiddenTableItems.length > 0 && onRestoreHiddenTableItem && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-sky-950">
                  ជួរដេក/ឈរដែលបានលាក់ ({hiddenTableItems.length})
                </span>
                {onRestoreAllHiddenTableItems && (
                  <button
                    type="button"
                    onClick={onRestoreAllHiddenTableItems}
                    className="text-[9.5px] font-extrabold text-sky-700 hover:underline"
                  >
                    បង្ហាញទាំងអស់
                  </button>
                )}
              </div>
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {hiddenTableItems.map((item) => (
                  <div
                    key={`${item.kind}_${item.key}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-2 py-1"
                  >
                    <span className="text-[10.5px] font-bold text-slate-800 truncate min-w-0 flex-1">
                      {item.label}{' '}
                      <span className="text-[9px] text-slate-400">
                        ({item.kind === 'col' ? 'ឈរ' : 'ដេក'})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onRestoreHiddenTableItem(item.kind, item.key)}
                      className="rounded-md bg-sky-600 px-2 py-0.5 text-[9.5px] font-extrabold text-white hover:bg-sky-700 shrink-0"
                    >
                      បង្ហាញ
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasCustomData && (
            <button
              type="button"
              onClick={onClearTableSheet}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-extrabold text-rose-800 hover:bg-rose-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              សម្អាតការកែតារាងទាំងអស់
            </button>
          )}
        </div>
      )}

      {/* SECTION 3: EXISTING PADDING, NAME WIDTH & TOGGLES */}
      {section === 'layout' && (
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">កម្ពស់ជួរ (Padding លើ-ក្រោម)</span>
              <span className="font-extrabold text-indigo-700">{cfg.cellPaddingY}px</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={8}
              step={0.5}
              value={cfg.cellPaddingY}
              onChange={(e) => onPatchCfg({ cellPaddingY: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">គម្លាតឆ្វេង-ស្ដាំក្នុងប្រអប់</span>
              <span className="font-extrabold text-indigo-700">{cfg.cellPaddingX}px</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={cfg.cellPaddingX}
              onChange={(e) => onPatchCfg({ cellPaddingX: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">ទទឹងជួរឈ្មោះសិស្ស</span>
              <span className="font-extrabold text-indigo-700">{cfg.nameColMinPx}px</span>
            </div>
            <input
              type="range"
              min={72}
              max={220}
              step={4}
              value={cfg.nameColMinPx}
              onChange={(e) => onPatchCfg({ nameColMinPx: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="space-y-2 pt-1">
            {(
              [
                { key: 'verticalHeaders' as const, label: 'បង្វិលក្បាលតារាងបញ្ឈរ (Vertical Headers)' },
                ...(!hideColumnMode
                  ? [
                      { key: 'showCodeCol' as const, label: 'បង្ហាញជួរ «លេខកូដតេស្ត»' },
                      { key: 'fillBlankRows' as const, label: 'បំពេញជួរទទេឱ្យស្មើគ្នា (២ ជួរ)' },
                    ]
                  : []),
                ...(showSchoolRankToggle
                  ? [{ key: 'showSchoolRank' as const, label: 'បង្ហាញជួរ «ចំ.ក្នុងសាលា»' }]
                  : []),
              ]
            ).map((opt) => (
              <label
                key={opt.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 cursor-pointer"
              >
                <span className="text-[11px] font-bold text-slate-700">{opt.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg[opt.key])}
                  onChange={(e) => onPatchCfg({ [opt.key]: e.target.checked })}
                  className="h-4 w-4 accent-indigo-600 rounded"
                />
              </label>
            ))}
          </div>

          {!hideColumnMode && cfg.showCodeCol && (
            <label className="block space-y-1">
              <span className="text-[10.5px] font-bold text-slate-600">ឈ្មោះជួរកូដ</span>
              <input
                type="text"
                value={cfg.codeColLabel}
                onChange={(e) => onPatchCfg({ codeColLabel: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
};
