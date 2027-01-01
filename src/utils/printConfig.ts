import type React from 'react';
import { SchoolSettings } from '../types';
import {
  estimateKhmerLunarDate,
  formatKhmerSolarDate,
  getLocalTodayIso,
} from './khmerDate';

export type PrintBorderStyle = 'solid' | 'dashed' | 'dotted' | 'double';

export type PaperSizeKey = 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7';

export interface PaperSizeDef {
  key: PaperSizeKey;
  label: string;
  widthMm: number;
  heightMm: number;
}

/** ISO 216 International A-series paper dimensions (portrait mm). */
export const PAPER_SIZE_DEFS: PaperSizeDef[] = [
  { key: 'A2', label: 'A2 (420×594mm)', widthMm: 420, heightMm: 594 },
  { key: 'A3', label: 'A3 (297×420mm)', widthMm: 297, heightMm: 420 },
  { key: 'A4', label: 'A4 (210×297mm)', widthMm: 210, heightMm: 297 },
  { key: 'A5', label: 'A5 (148×210mm)', widthMm: 148, heightMm: 210 },
  { key: 'A6', label: 'A6 (105×148mm)', widthMm: 105, heightMm: 148 },
  { key: 'A7', label: 'A7 (74×105mm)', widthMm: 74, heightMm: 105 },
];

export function getPaperDimensionsMm(
  paperSize: PaperSizeKey | undefined,
  orientation: 'portrait' | 'landscape'
): { widthMm: number; heightMm: number } {
  const def = PAPER_SIZE_DEFS.find((d) => d.key === paperSize) || PAPER_SIZE_DEFS[2]; // A4 fallback
  return orientation === 'landscape'
    ? { widthMm: def.heightMm, heightMm: def.widthMm }
    : { widthMm: def.widthMm, heightMm: def.heightMm };
}

export type PrintBorderPreset = 'all' | 'outer' | 'horizontal' | 'vertical' | 'none';
export type PrintTextWrapMode = 'wrap' | 'overflow' | 'clip';
export type PrintVerticalAlign = 'top' | 'middle' | 'bottom';
export type PrintNumberFormat = 'auto' | 'plain' | 'decimal' | 'percent' | 'usd' | 'khr' | 'accounting';

export interface PrintTableThemePreset {
  id: string;
  name: string;
  headerBg: string;
  headerColor: string;
  evenRowBg: string;
  oddRowBg: string;
  footerBg: string;
  borderColor: string;
}

export const TABLE_THEME_PRESETS: PrintTableThemePreset[] = [
  {
    id: 'indigo',
    name: 'ខៀវផ្លូវការ',
    headerBg: '#1e3a8a',
    headerColor: '#ffffff',
    evenRowBg: 'transparent',
    oddRowBg: '#eff6ff',
    footerBg: '#dbeafe',
    borderColor: '#93c5fd',
  },
  {
    id: 'slate',
    name: 'ប្រផេះទំនើប',
    headerBg: '#334155',
    headerColor: '#ffffff',
    evenRowBg: 'transparent',
    oddRowBg: '#f1f5f9',
    footerBg: '#e2e8f0',
    borderColor: '#cbd5e1',
  },
  {
    id: 'emerald',
    name: 'បៃតង',
    headerBg: '#047857',
    headerColor: '#ffffff',
    evenRowBg: 'transparent',
    oddRowBg: '#ecfdf5',
    footerBg: '#d1fae5',
    borderColor: '#6ee7b7',
  },
  {
    id: 'amber',
    name: 'មាស/ទឹកក្រូច',
    headerBg: '#b45309',
    headerColor: '#ffffff',
    evenRowBg: 'transparent',
    oddRowBg: '#fffbeb',
    footerBg: '#fef3c7',
    borderColor: '#fcd34d',
  },
  {
    id: 'rose',
    name: 'ក្រហមស្រាល',
    headerBg: '#be123c',
    headerColor: '#ffffff',
    evenRowBg: 'transparent',
    oddRowBg: '#fff1f2',
    footerBg: '#ffe4e6',
    borderColor: '#fda4af',
  },
  {
    id: 'purple',
    name: 'ស្វាយ',
    headerBg: '#6d28d9',
    headerColor: '#ffffff',
    evenRowBg: 'transparent',
    oddRowBg: '#f5f3ff',
    footerBg: '#ede9fe',
    borderColor: '#c4b5fd',
  },
];

export interface PrintMergedRange {
  id: string;
  tableIdx: number;
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface PrintInsertedRow {
  id: string;
  tableIdx: number;
  /** Row index where this row is inserted (relative to original table rows; Infinity = bottom) */
  anchorRow: number;
  position: 'above' | 'below' | 'bottom';
  cells: string[];
}

export interface PrintInsertedCol {
  id: string;
  tableIdx: number;
  anchorCol: number;
  position: 'left' | 'right';
  header: string;
  cells: Record<string, string>;
}

export interface PrintTableGroup {
  id: string;
  tableIdx: number;
  axis: 'row' | 'col';
  startIdx: number;
  endIdx: number;
  label: string;
  collapsed: boolean;
}

export interface PrintBorderSideRule {
  widthPx: number;
  style: PrintBorderStyle;
  color: string;
}

export interface PrintTableBorderRules {
  outerTop?: PrintBorderSideRule;
  outerBottom?: PrintBorderSideRule;
  outerLeft?: PrintBorderSideRule;
  outerRight?: PrintBorderSideRule;
  insideHorizontal?: PrintBorderSideRule;
  insideVertical?: PrintBorderSideRule;
  headerBottom?: PrintBorderSideRule;
  /** Editor-only faint gridlines when borders are hidden (never printed). */
  showGridlines?: boolean;
}

export interface PrintTableSheetConfig {
  /** True when "Convert to table" (Ctrl+Alt+T) has been activated */
  converted?: boolean;
  themeId?: string;
  alternatingEnabled?: boolean;
  headerBg?: string;
  headerColor?: string;
  evenRowBg?: string;
  oddRowBg?: string;
  footerBg?: string;
  borderPreset?: PrintBorderPreset;
  borderStyle?: PrintBorderStyle;
  /** Word-style per-side/inner/header border rules with independent thickness, style & color. */
  borderRules?: PrintTableBorderRules;
  verticalAlign?: PrintVerticalAlign;
  textWrap?: PrintTextWrapMode;
  numberFormat?: PrintNumberFormat;
  numberDecimals?: number;
  /** Extra blank rows appended to the bottom of the primary table */
  extraBottomRows?: number;
  /** Keys of cleared rows (`t{idx}_r{row}`) or cols (`t{idx}_c{col}`) */
  clearedRows?: string[];
  clearedCols?: string[];
  /** Custom user-typed text overrides keyed by `t{idx}_r{row}_c{col}` */
  cellOverrides?: Record<string, string>;
  /** Custom inserted rows / columns */
  insertedRows?: PrintInsertedRow[];
  insertedCols?: PrintInsertedCol[];
  /** Merged cell rectangles */
  mergedRanges?: PrintMergedRange[];
  /** Collapsible row / column groups */
  groups?: PrintTableGroup[];
}

export interface PrintElementStyle {
  fontFamily?: string;
  fontSizePt?: number;
  color?: string;
  bgColor?: string;
  bgOpacity?: number;
  borderColor?: string;
  borderWidthPx?: number;
  borderStyle?: PrintBorderStyle;
  borderTop?: PrintBorderSideRule;
  borderBottom?: PrintBorderSideRule;
  borderLeft?: PrintBorderSideRule;
  borderRight?: PrintBorderSideRule;
  borderRadiusPx?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  lineHeight?: number;
  letterSpacingPx?: number;
  align?: 'left' | 'center' | 'right';
  verticalAlign?: PrintVerticalAlign;
  textWrap?: PrintTextWrapMode;
  numberFormat?: PrintNumberFormat;
  numberDecimals?: number;
  widthMm?: number;
  heightMm?: number;
  paddingY?: number;
  paddingX?: number;
  hidden?: boolean;
  /** Hides the original block visually while keeping its exact layout slot (`visibility: hidden`), so nothing else shifts! */
  detached?: boolean;
}

export type PrintTextboxShape = 'rect' | 'rounded' | 'pill' | 'circle' | 'diamond' | 'arrow' | 'speech';
export type PrintTextboxFillMode = 'none' | 'solid' | 'gradient';
export type PrintTextboxDirection = 'horizontal' | 'vertical-rl' | 'rotate-90' | 'rotate-270';
export type PrintTextCase = 'none' | 'upper' | 'lower' | 'title';
export type PrintListStyle = 'none' | 'bullet' | 'number';
export type PrintTextPosition = 'normal' | 'super' | 'sub';

export interface PrintStyleSnapshot {
  fontFamily?: string;
  fontSizePt?: number;
  color?: string;
  highlightColor?: string;
  textOpacity?: number;
  bgColor?: string;
  fillMode?: PrintTextboxFillMode;
  gradientColor2?: string;
  gradientAngleDeg?: number;
  fillOpacity?: number;
  borderColor?: string;
  borderWidthPx?: number;
  strokeStyle?: PrintBorderStyle;
  strokeOpacity?: number;
  borderRadiusPx?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  textCase?: PrintTextCase;
  listStyle?: PrintListStyle;
  textPosition?: PrintTextPosition;
  kerning?: boolean;
  ligatures?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  lineHeight?: number;
  letterSpacingPx?: number;
}

export interface PrintTextboxObject {
  id: string;
  label?: string;
  text: string;
  /** Optional sanitized inline rich HTML (mixed fonts, colors, sizes, bold/italic/underline/strike & spacer lines inside one TextBox). */
  richHtml?: string;
  xPct: number;
  yPct: number;
  widthPct: number;
  /** Optional explicit box height in % of paper height (never alters font size when resized). */
  heightPct?: number;
  autoFitHeight?: boolean;
  verticalAlign?: 'top' | 'middle' | 'bottom';
  fontFamily: string;
  fontSizePt: number;
  color: string;
  highlightColor?: string;
  textStrokeWidthPx?: number;
  textStrokeColor?: string;
  textShadow?: 'none' | 'soft' | 'strong';
  textOpacity?: number;
  fillMode?: PrintTextboxFillMode;
  bgColor: string;
  gradientColor2?: string;
  gradientAngleDeg?: number;
  fillOpacity?: number;
  borderColor: string;
  borderWidthPx: number;
  strokeStyle?: PrintBorderStyle;
  strokeOpacity?: number;
  shape?: PrintTextboxShape;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  textCase?: PrintTextCase;
  listStyle?: PrintListStyle;
  textPosition?: PrintTextPosition;
  kerning?: boolean;
  ligatures?: boolean;
  lineHeight?: number;
  paragraphGapPx?: number;
  letterSpacingPx?: number;
  textDirection?: PrintTextboxDirection;
  shadow?: 'none' | 'soft' | 'strong';
  align: 'left' | 'center' | 'right' | 'justify';
  rotationDeg: number;
  paddingPx: number;
  paddingTopPx?: number;
  paddingRightPx?: number;
  paddingBottomPx?: number;
  paddingLeftPx?: number;
  zIndex: number;
  /** Layer wrap relative to main document flow: front (above document) or behind (watermark/background). */
  wrapLayer?: 'front' | 'behind';
  /** Optional group ID so multiple boxes move & align together. */
  groupId?: string;
  /** Flow anchoring: undefined/'page' (legacy absolute page %), or 'after_table' (flows directly below report table). */
  anchor?: 'page' | 'after_table';
  /** Optional vertical offset in unscaled CSS px relative to `.ks-after-table-anchor` when `anchor === 'after_table'`. */
  offsetYPx?: number;
  /** Original detached region ID (enables safe collapse of footer slots when backed by `after_table` textboxes). */
  sourceRegion?: PrintRegionId;
  borderRadiusPx: number;
  locked?: boolean;
  hidden?: boolean;
  autoHideInPrint?: boolean;
}

export type PrintElementCategory = 'frame' | 'corner' | 'badge' | 'logo' | 'divider' | 'other';

export interface PrintR2Asset {
  id: string;
  key: string;
  url: string;
  /** Signed same-origin proxy URL used as CORS-safe fallback & for PNG export. */
  proxyUrl?: string;
  label: string;
  category: PrintElementCategory;
  mimeType: string;
  bytes: number;
  naturalWidth?: number;
  naturalHeight?: number;
  createdAt: string;
  uploadedBy?: string;
}

export interface PrintElementObject {
  id: string;
  assetId?: string;
  assetKey?: string;
  url: string;
  /** Signed same-origin proxy URL fallback (avoids broken image / tainted canvas without R2 GET CORS). */
  proxyUrl?: string;
  mimeType: string;
  label: string;
  category?: PrintElementCategory;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  keepAspectRatio?: boolean;
  rotationDeg: number;
  naturalWidth?: number;
  naturalHeight?: number;
  /** Original defaults stored for 1-click Reset */
  defaultXPct?: number;
  defaultYPct?: number;
  defaultWidthPct?: number;
  defaultHeightPct?: number;
  opacity?: number;
  objectFit?: 'contain' | 'fill' | 'cover';
  flipX?: boolean;
  flipY?: boolean;
  grayscaleInBw?: boolean;
  borderColor?: string;
  borderWidthPx?: number;
  strokeStyle?: PrintBorderStyle;
  borderRadiusPx?: number;
  shadow?: 'none' | 'soft' | 'strong';
  zIndex: number;
  wrapLayer?: 'front' | 'behind';
  /** 'page' = fixed to page coordinate space (default); 'after_table' = flows directly beneath main table. */
  anchor?: 'page' | 'after_table';
  /** Vertical offset in px below the main table when anchor === 'after_table'. */
  offsetYPx?: number;
  groupId?: string;
  locked?: boolean;
  hidden?: boolean;
  autoHideInPrint?: boolean;
}

export function normalizePrintElement(raw: PrintElementObject): PrintElementObject {
  const anchor: 'page' | 'after_table' = raw.anchor === 'after_table' ? 'after_table' : 'page';
  const offsetYPx =
    raw.offsetYPx !== undefined && Number.isFinite(Number(raw.offsetYPx))
      ? Number(Math.max(0, Math.min(2000, Number(raw.offsetYPx))).toFixed(1))
      : anchor === 'after_table'
      ? 12
      : undefined;
  return {
    ...raw,
    anchor,
    ...(offsetYPx !== undefined ? { offsetYPx } : {}),
  };
}

export function createElementObjectFromAsset(
  asset: PrintR2Asset,
  existingElements: PrintElementObject[],
  paperW: number,
  paperH: number,
  mode: 'normal' | 'full_frame' | 'inner_frame' = 'normal',
  margins?: { top: number; right: number; bottom: number; left: number }
): PrintElementObject {
  const maxZ = existingElements.reduce((m, e) => Math.max(m, e.zIndex || 10), 10);
  const id = `pel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  if (mode === 'full_frame') {
    return {
      id,
      assetId: asset.id,
      assetKey: asset.key,
      url: asset.url,
      proxyUrl: asset.proxyUrl,
      mimeType: asset.mimeType,
      label: asset.label,
      category: asset.category,
      xPct: 0,
      yPct: 0,
      widthPct: 100,
      heightPct: 100,
      defaultXPct: 0,
      defaultYPct: 0,
      defaultWidthPct: 100,
      defaultHeightPct: 100,
      keepAspectRatio: false,
      objectFit: 'fill',
      rotationDeg: 0,
      naturalWidth: asset.naturalWidth,
      naturalHeight: asset.naturalHeight,
      opacity: 1,
      flipX: false,
      flipY: false,
      grayscaleInBw: true,
      borderColor: '#000000',
      borderWidthPx: 0,
      strokeStyle: 'solid',
      borderRadiusPx: 0,
      shadow: 'none',
      zIndex: 1,
      wrapLayer: 'behind',
      locked: false,
      hidden: false,
      autoHideInPrint: false,
    };
  }

  if (mode === 'inner_frame' && margins) {
    const xPct = Number(((margins.left / paperW) * 100).toFixed(2));
    const yPct = Number(((margins.top / paperH) * 100).toFixed(2));
    const wPct = Number((((paperW - margins.left - margins.right) / paperW) * 100).toFixed(2));
    const hPct = Number((((paperH - margins.top - margins.bottom) / paperH) * 100).toFixed(2));
    return {
      id,
      assetId: asset.id,
      assetKey: asset.key,
      url: asset.url,
      proxyUrl: asset.proxyUrl,
      mimeType: asset.mimeType,
      label: asset.label,
      category: asset.category,
      xPct,
      yPct,
      widthPct: wPct,
      heightPct: hPct,
      defaultXPct: xPct,
      defaultYPct: yPct,
      defaultWidthPct: wPct,
      defaultHeightPct: hPct,
      keepAspectRatio: false,
      objectFit: 'fill',
      rotationDeg: 0,
      naturalWidth: asset.naturalWidth,
      naturalHeight: asset.naturalHeight,
      opacity: 1,
      flipX: false,
      flipY: false,
      grayscaleInBw: true,
      borderColor: '#000000',
      borderWidthPx: 0,
      strokeStyle: 'solid',
      borderRadiusPx: 0,
      shadow: 'none',
      zIndex: 1,
      wrapLayer: 'behind',
      locked: false,
      hidden: false,
      autoHideInPrint: false,
    };
  }

  // Normal placement keeping exact natural aspect ratio
  const natW = asset.naturalWidth && asset.naturalWidth > 0 ? asset.naturalWidth : 400;
  const natH = asset.naturalHeight && asset.naturalHeight > 0 ? asset.naturalHeight : 400;
  const aspect = natW / natH;
  const widthPct = asset.category === 'divider' ? 50 : asset.category === 'logo' ? 14 : 22;
  const widthMm = (widthPct / 100) * paperW;
  const heightMm = widthMm / Math.max(0.1, aspect);
  const heightPct = Number(Math.max(4, Math.min(80, (heightMm / paperH) * 100)).toFixed(2));
  const xPct = Number(Math.max(2, Math.min(96 - widthPct, 50 - widthPct / 2)).toFixed(2));
  const yPct = Number(Math.max(2, Math.min(90 - heightPct, 12 + (existingElements.length % 4) * 5)).toFixed(2));

  return {
    id,
    assetId: asset.id,
    assetKey: asset.key,
    url: asset.url,
    proxyUrl: asset.proxyUrl,
    mimeType: asset.mimeType,
    label: asset.label,
    category: asset.category,
    xPct,
    yPct,
    widthPct,
    heightPct,
    defaultXPct: xPct,
    defaultYPct: yPct,
    defaultWidthPct: widthPct,
    defaultHeightPct: heightPct,
    keepAspectRatio: true,
    objectFit: 'contain',
    rotationDeg: 0,
    naturalWidth: natW,
    naturalHeight: natH,
    opacity: 1,
    flipX: false,
    flipY: false,
    grayscaleInBw: true,
    borderColor: '#000000',
    borderWidthPx: 0,
    strokeStyle: 'solid',
    borderRadiusPx: 0,
    shadow: 'none',
    zIndex: maxZ + 1,
    wrapLayer: 'front',
    locked: false,
    hidden: false,
    autoHideInPrint: false,
  };
}

export interface PrintLiveDataField {
  key: string;
  label: string;
  group: string;
  value: string;
}

export interface PrintCustomVar {
  key: string;
  label: string;
  value: string;
}

export type PrintRegionId =
  | 'dept'
  | 'motto'
  | 'title'
  | 'subtitle'
  | 'footer_summary'
  | 'footer_principal'
  | 'footer_teacher';

export type PrintFitMode = 'continue' | 'fit_width' | 'fit_height' | 'fit_page';

export interface PrintManualPageBreak {
  id: string;
  tableIdx: number;
  beforeRowIndex: number;
  label?: string;
}

export type PrintSelection =
  | null
  | {
      kind: 'region';
      id: PrintRegionId;
      label: string;
    }
  | {
      kind: 'cell';
      cellKey: string;
      tableIdx: number;
      rowIndex: number;
      colIndex: number;
      label: string;
      colIdFallback: string;
      colLabelFallback: string;
      rowIdFallback: string;
      rowLabelFallback: string;
    }
  | {
      kind: 'table';
      tableIdx: number;
      label: string;
    }
  | {
      kind: 'col';
      colId: string;
      /** Generic fallback selector metadata for reports without explicit data-ks-col-id */
      tableIdx?: number;
      colIndex?: number;
      label: string;
      rowIdFallback?: string;
      rowIndexFallback?: number;
      rowLabelFallback?: string;
    }
  | {
      kind: 'row';
      rowId: string;
      tableIdx?: number;
      rowIndex?: number;
      label: string;
      colIdFallback?: string;
      colIndexFallback?: number;
      colLabelFallback?: string;
    }
  | {
      kind: 'textbox';
      id: string;
    }
  | {
      kind: 'element';
      id: string;
      label?: string;
    }
  | {
      kind: 'chart';
      id: string;
      label?: string;
    };

export type PrintChartType = 'bar' | 'grouped_bar' | 'hbar' | 'pie' | 'donut';
export type PrintChartDataSource =
  | 'grades'
  | 'grades_percent'
  | 'pass_fail'
  | 'gender'
  | 'subject_avg'
  | 'manual';
export type PrintChartGenderScope =
  | 'total_vs_female'
  | 'male_vs_female'
  | 'total'
  | 'female'
  | 'male';
export type PrintChartPaletteId =
  | 'official'
  | 'emerald'
  | 'ocean'
  | 'sunset'
  | 'violet'
  | 'bw_pattern';
export type PrintChartLegendPosition = 'bottom' | 'top' | 'right';
export type PrintChartDonutCenterMode = 'pass_rate' | 'total' | 'female_pct' | 'none';

export interface PrintChartManualPoint {
  label: string;
  value: number;
  value2?: number;
  color?: string;
}

export interface PrintChartObject {
  id: string;
  title: string;
  label?: string;
  type: PrintChartType;
  dataSource: PrintChartDataSource;
  genderScope: PrintChartGenderScope;
  paletteId: PrintChartPaletteId;
  customColors?: string[];
  showTitle: boolean;
  showLegend: boolean;
  legendPosition: PrintChartLegendPosition;
  showValues: boolean;
  showPercentages: boolean;
  showGridlines: boolean;
  showAxisLabels: boolean;
  khmerDigits: boolean;
  donutCenterMode: PrintChartDonutCenterMode;
  barRadiusPx: number;
  donutThicknessPct: number;
  fontFamily: string;
  fontSizePt: number;
  bgColor: string;
  bgOpacity: number;
  borderColor: string;
  borderWidthPx: number;
  strokeStyle?: PrintBorderStyle;
  borderRadiusPx: number;
  shadow?: 'none' | 'soft' | 'strong';
  opacity: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  rotationDeg: number;
  zIndex: number;
  wrapLayer: 'front' | 'behind';
  anchor: 'page' | 'after_table';
  offsetYPx?: number;
  locked?: boolean;
  hidden?: boolean;
  autoHideInPrint?: boolean;
  manualPoints?: PrintChartManualPoint[];
}

const VALID_CHART_TYPES: ReadonlySet<string> = new Set([
  'bar',
  'grouped_bar',
  'hbar',
  'pie',
  'donut',
]);
const VALID_CHART_SOURCES: ReadonlySet<string> = new Set([
  'grades',
  'grades_percent',
  'pass_fail',
  'gender',
  'subject_avg',
  'manual',
]);
const VALID_CHART_GENDER_SCOPES: ReadonlySet<string> = new Set([
  'total_vs_female',
  'male_vs_female',
  'total',
  'female',
  'male',
]);
const VALID_CHART_PALETTES: ReadonlySet<string> = new Set([
  'official',
  'emerald',
  'ocean',
  'sunset',
  'violet',
  'bw_pattern',
]);
const VALID_CHART_LEGEND_POS: ReadonlySet<string> = new Set(['bottom', 'top', 'right']);
const VALID_CHART_DONUT_MODES: ReadonlySet<string> = new Set(['pass_rate', 'total', 'female_pct', 'none']);
const VALID_CHART_STROKE_STYLES: ReadonlySet<string> = new Set(['solid', 'dashed', 'dotted', 'double']);
const VALID_CHART_SHADOWS: ReadonlySet<string> = new Set(['none', 'soft', 'strong']);
const SAFE_CHART_COLOR_RE = /^(transparent|#[0-9a-f]{3,8})$/i;

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeChartColor(val: unknown, fallback: string): string {
  const s = String(val ?? '').trim();
  return SAFE_CHART_COLOR_RE.test(s) ? s : fallback;
}

function cleanChartText(val: unknown, maxLen = 120): string {
  return String(val ?? '')
    .replace(/[<>]/g, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function normalizePrintChart(raw: Partial<PrintChartObject>): PrintChartObject {
  const type = VALID_CHART_TYPES.has(String(raw.type)) ? (raw.type as PrintChartType) : 'bar';
  const dataSource = VALID_CHART_SOURCES.has(String(raw.dataSource))
    ? (raw.dataSource as PrintChartDataSource)
    : 'grades';
  const genderScope = VALID_CHART_GENDER_SCOPES.has(String(raw.genderScope))
    ? (raw.genderScope as PrintChartGenderScope)
    : 'total_vs_female';
  const paletteId = VALID_CHART_PALETTES.has(String(raw.paletteId))
    ? (raw.paletteId as PrintChartPaletteId)
    : 'official';
  const legendPosition = VALID_CHART_LEGEND_POS.has(String(raw.legendPosition))
    ? (raw.legendPosition as PrintChartLegendPosition)
    : 'bottom';
  const donutCenterMode = VALID_CHART_DONUT_MODES.has(String(raw.donutCenterMode))
    ? (raw.donutCenterMode as PrintChartDonutCenterMode)
    : 'pass_rate';
  const anchor = raw.anchor === 'page' ? 'page' : 'after_table';
  const wrapLayer = raw.wrapLayer === 'behind' ? 'behind' : 'front';
  const customColors = Array.isArray(raw.customColors)
    ? raw.customColors
        .slice(0, 12)
        .filter((c): c is string => typeof c === 'string' && SAFE_CHART_COLOR_RE.test(c.trim()))
    : undefined;
  const manualPoints = Array.isArray(raw.manualPoints)
    ? raw.manualPoints.slice(0, 20).map((pt) => {
        const cleanLabel = cleanChartText(pt?.label, 60) || 'ធាតុ';
        const val1 = clampFinite(pt?.value, -1_000_000, 1_000_000, 0);
        const hasVal2 = pt?.value2 !== undefined && pt?.value2 !== null && Number.isFinite(Number(pt.value2));
        const val2 = hasVal2 ? clampFinite(pt.value2, -1_000_000, 1_000_000, 0) : undefined;
        const ptColor =
          typeof pt?.color === 'string' && SAFE_CHART_COLOR_RE.test(pt.color.trim())
            ? pt.color.trim()
            : undefined;
        return {
          label: cleanLabel,
          value: val1,
          ...(val2 !== undefined ? { value2: val2 } : {}),
          ...(ptColor ? { color: ptColor } : {}),
        };
      })
    : undefined;

  return {
    id: cleanChartText(raw.id, 80) || `cht_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: cleanChartText(raw.title, 120) || 'ស្ថិតិលទ្ធផលសិក្សា',
    ...(raw.label ? { label: cleanChartText(raw.label, 80) } : {}),
    type,
    dataSource,
    genderScope,
    paletteId,
    ...(customColors && customColors.length > 0 ? { customColors } : {}),
    showTitle: raw.showTitle !== false,
    showLegend: raw.showLegend !== false,
    legendPosition,
    showValues: raw.showValues !== false,
    showPercentages: Boolean(raw.showPercentages),
    showGridlines: raw.showGridlines !== false,
    showAxisLabels: raw.showAxisLabels !== false,
    khmerDigits: Boolean(raw.khmerDigits),
    donutCenterMode,
    barRadiusPx: Math.round(clampFinite(raw.barRadiusPx, 0, 20, 4)),
    donutThicknessPct: Math.round(clampFinite(raw.donutThicknessPct, 15, 75, 42)),
    fontFamily: cleanChartText(raw.fontFamily, 80) || 'Kantumruy Pro',
    fontSizePt: Number(clampFinite(raw.fontSizePt, 6, 20, 8.5).toFixed(1)),
    bgColor: safeChartColor(raw.bgColor, '#ffffff'),
    bgOpacity: Math.round(clampFinite(raw.bgOpacity, 0, 100, 96)),
    borderColor: safeChartColor(raw.borderColor, '#cbd5e1'),
    borderWidthPx: Number(clampFinite(raw.borderWidthPx, 0, 6, 1).toFixed(1)),
    strokeStyle: VALID_CHART_STROKE_STYLES.has(String(raw.strokeStyle))
      ? (raw.strokeStyle as PrintBorderStyle)
      : 'solid',
    borderRadiusPx: Math.round(clampFinite(raw.borderRadiusPx, 0, 32, 8)),
    shadow: VALID_CHART_SHADOWS.has(String(raw.shadow))
      ? (raw.shadow as 'none' | 'soft' | 'strong')
      : 'none',
    opacity: Number(clampFinite(raw.opacity, 0.1, 1, 1).toFixed(2)),
    xPct: Number(clampFinite(raw.xPct, -20, 98, 2).toFixed(2)),
    yPct: Number(clampFinite(raw.yPct, -20, 145, 70).toFixed(2)),
    widthPct: Number(clampFinite(raw.widthPct, 14, 100, 48).toFixed(2)),
    heightPct: Number(clampFinite(raw.heightPct, 12, 90, 26).toFixed(2)),
    rotationDeg: Number(clampFinite(raw.rotationDeg, -180, 180, 0).toFixed(1)),
    zIndex: Math.round(clampFinite(raw.zIndex, 1, 200, 16)),
    wrapLayer,
    anchor,
    ...(raw.offsetYPx !== undefined ? { offsetYPx: Number(clampFinite(raw.offsetYPx, 0, 2000, 12).toFixed(1)) } : anchor === 'after_table' ? { offsetYPx: 12 } : {}),
    locked: Boolean(raw.locked),
    hidden: Boolean(raw.hidden),
    autoHideInPrint: Boolean(raw.autoHideInPrint),
    ...(manualPoints && manualPoints.length > 0 ? { manualPoints } : {}),
  };
}

export function createDefaultChartObject(
  existingCharts: PrintChartObject[],
  overrides?: Partial<PrintChartObject>
): PrintChartObject {
  const maxZ = existingCharts.reduce((m, c) => Math.max(m, c.zIndex || 15), 15);
  const offset = (existingCharts.length % 4) * 2;
  const maxOffsetY = existingCharts
    .filter((c) => c.anchor === 'after_table')
    .reduce((m, c) => Math.max(m, (c.offsetYPx ?? 12) + 210), 12);
  const isOddPair = existingCharts.length % 2 === 1;
  return normalizePrintChart({
    id: `cht_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'ក្រាបស្ថិតិលទ្ធផល',
    type: 'grouped_bar',
    dataSource: 'grades',
    genderScope: 'total_vs_female',
    paletteId: 'official',
    showTitle: true,
    showLegend: true,
    legendPosition: 'bottom',
    showValues: true,
    showPercentages: false,
    showGridlines: true,
    showAxisLabels: true,
    khmerDigits: false,
    donutCenterMode: 'pass_rate',
    barRadiusPx: 4,
    donutThicknessPct: 42,
    fontFamily: 'Kantumruy Pro',
    fontSizePt: 8.5,
    bgColor: '#ffffff',
    bgOpacity: 96,
    borderColor: '#cbd5e1',
    borderWidthPx: 1,
    borderRadiusPx: 8,
    opacity: 1,
    xPct: isOddPair ? 51 : 1,
    yPct: Math.min(72, 64 + offset),
    widthPct: 48,
    heightPct: 24,
    rotationDeg: 0,
    zIndex: maxZ + 1,
    wrapLayer: 'front',
    anchor: 'after_table',
    offsetYPx: existingCharts.filter((c) => c.anchor === 'after_table').length === 0 ? 12 : isOddPair ? Math.max(12, maxOffsetY - 210) : maxOffsetY,
    locked: false,
    hidden: false,
    autoHideInPrint: false,
    manualPoints: [
      { label: 'ធាតុ ១', value: 12, value2: 6 },
      { label: 'ធាតុ ២', value: 18, value2: 10 },
      { label: 'ធាតុ ៣', value: 9, value2: 4 },
    ],
    ...overrides,
  });
}

export type HonorRollThemeId =
  | 'rumduol'
  | 'prasat'
  | 'victory_laurel'
  | 'touk_ngo'
  | 'lotus'
  | 'krama'
  | 'palm_tree';

export type HonorRollFrameMode = 'builtin' | 'r2_only' | 'none';
export type HonorRollRankLimit = 5 | 10 | 'all_passed';
export type HonorRollEmptyPhotoStyle = 'placeholder' | 'avatar';

export interface HonorRollConfig {
  theme: HonorRollThemeId;
  showPhoto: boolean;
  rankLimit: HonorRollRankLimit;
  emptyPhotoStyle: HonorRollEmptyPhotoStyle;
  showAverage: boolean;
  showScore: boolean;
  frameMode: HonorRollFrameMode;
}

export const DEFAULT_HONOR_ROLL_CONFIG: HonorRollConfig = {
  theme: 'rumduol',
  showPhoto: true,
  rankLimit: 5,
  emptyPhotoStyle: 'placeholder',
  showAverage: true,
  showScore: false,
  frameMode: 'builtin',
};

const VALID_HONOR_THEMES: ReadonlySet<string> = new Set([
  'rumduol',
  'prasat',
  'victory_laurel',
  'touk_ngo',
  'lotus',
  'krama',
  'palm_tree',
]);

export function normalizeHonorRollConfig(
  raw?: Partial<HonorRollConfig> | null
): HonorRollConfig {
  const theme =
    raw?.theme && VALID_HONOR_THEMES.has(String(raw.theme))
      ? (raw.theme as HonorRollThemeId)
      : DEFAULT_HONOR_ROLL_CONFIG.theme;
  const frameMode: HonorRollFrameMode =
    raw?.frameMode === 'r2_only' || raw?.frameMode === 'none' ? raw.frameMode : 'builtin';
  const rankLimit: HonorRollRankLimit =
    raw?.rankLimit === 10 || raw?.rankLimit === 'all_passed' ? raw.rankLimit : 5;
  const emptyPhotoStyle: HonorRollEmptyPhotoStyle =
    raw?.emptyPhotoStyle === 'avatar' ? 'avatar' : 'placeholder';

  return {
    theme,
    showPhoto: raw?.showPhoto !== undefined ? Boolean(raw.showPhoto) : DEFAULT_HONOR_ROLL_CONFIG.showPhoto,
    rankLimit,
    emptyPhotoStyle,
    showAverage:
      raw?.showAverage !== undefined ? Boolean(raw.showAverage) : DEFAULT_HONOR_ROLL_CONFIG.showAverage,
    showScore:
      raw?.showScore !== undefined ? Boolean(raw.showScore) : DEFAULT_HONOR_ROLL_CONFIG.showScore,
    frameMode,
  };
}

export interface PrintPageNumberConfig {
  enabled: boolean;
  format: 'full' | 'short';
  align: 'left' | 'center' | 'right';
  khmerDigits: boolean;
  fontSizePt: number;
}

export const DEFAULT_PAGE_NUMBER_CONFIG: PrintPageNumberConfig = {
  enabled: false,
  format: 'full',
  align: 'right',
  khmerDigits: false,
  fontSizePt: 8,
};

export function normalizePageNumberConfig(
  raw?: Partial<PrintPageNumberConfig> | null
): PrintPageNumberConfig {
  const format: 'full' | 'short' = raw?.format === 'short' ? 'short' : 'full';
  const align: 'left' | 'center' | 'right' =
    raw?.align === 'left' || raw?.align === 'center' ? raw.align : 'right';
  const rawPt = Number(raw?.fontSizePt);
  const fontSizePt = Number.isFinite(rawPt)
    ? Math.max(6, Math.min(16, Number(rawPt.toFixed(1))))
    : DEFAULT_PAGE_NUMBER_CONFIG.fontSizePt;
  return {
    enabled: Boolean(raw?.enabled),
    format,
    align,
    khmerDigits: Boolean(raw?.khmerDigits),
    fontSizePt,
  };
}

export interface GlobalPrintConfig {
  // Page setup
  paperSize: PaperSizeKey;
  orientation: 'portrait' | 'landscape';
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  scalePct: number;
  /** Automatically scales wide content/tables to fit strictly inside printable paper width (prevents right-edge PDF clipping). */
  autoFitWidth: boolean;
  /** Page overflow mode: continue across pages, fit width, fit height, or fit entire report on 1 page. */
  fitMode?: PrintFitMode;
  /** Manual user-dragged page-break positions between table rows (synced to real CSS break-before: page). */
  manualPageBreaks?: PrintManualPageBreak[];
  columnMode: 'double' | 'single';
  /** Number of rows in left column when columnMode === 'double' (0 = auto balanced) */
  splitAt: number;

  // Typography
  titleFont: string;
  titleSizePt: number;
  titleColor: string;
  headerFont: string;
  headerSizePt: number;
  bodyFont: string;
  bodySizePt: number;
  bodyBold: boolean;
  lineHeight: number;
  letterSpacingPx: number;
  textAlign: 'left' | 'center' | 'right';
  colorMode: 'color' | 'bw';
  /** Keep all report backgrounds transparent by default so behind-layer frames & watermarks show through. */
  transparentReportBg?: boolean;

  // Table
  cellPaddingY: number;
  cellPaddingX: number;
  borderWidthPx: number;
  borderColor: string;
  verticalHeaders: boolean;
  showCodeCol: boolean;
  showSchoolRank: boolean;
  codeColLabel: string;
  fillBlankRows: boolean;
  nameColMinPx: number;

  // Word/Canva per-element overrides, floating TextBox objects, Google-Sheets table tools & user-defined live variables
  colStyles: Record<string, PrintElementStyle>;
  rowStyles: Record<string, PrintElementStyle>;
  cellStyles?: Record<string, PrintElementStyle>;
  tableStyles?: Record<string, PrintElementStyle>;
  regionStyles: Record<string, PrintElementStyle>;
  tableSheet?: PrintTableSheetConfig;
  textboxes: PrintTextboxObject[];
  elements?: PrintElementObject[];
  charts?: PrintChartObject[];
  customVars: PrintCustomVar[];
  honorRollConfig?: HonorRollConfig;
  /** Optional running page numbers footer (`ទំព័រ 1 / N` or `1 / N`) */
  pageNumberConfig?: PrintPageNumberConfig;

  // Official Khmer header / footer & dates
  deptLine1: string;
  deptLine2: string;
  schoolLine3: string;
  mottoLine1: string;
  mottoLine2: string;
  customTitle: string;
  customSubtitle: string;
  dateIso: string;
  placeName: string;
  teacherLunarDate: string;
  teacherSolarDate: string;
  principalLunarDate: string;
  principalSolarDate: string;
  showPrincipalDate: boolean;
  showSummaryFooter: boolean;
  showTeacherPhone: boolean;
  teacherNameOverride: string;
  teacherPhoneOverride: string;
  teacherRoleLabel: string;
  principalApprovalLine: string;
  principalRoleLabel: string;
  principalNameOverride: string;
}

export interface PrintPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  patch: Partial<GlobalPrintConfig>;
}

/** Full reusable print template (includes TextBoxes with live {{tokens}}, Table theme/borders, styles, margins & fonts). */
export interface PrintTemplate {
  id: string;
  name: string;
  /** Report type key (e.g. 'monthly_result', 'monthly_breakdown', 'semester_exam', 'global'). */
  docType: string;
  updatedAt: string;
  snapshot: Partial<GlobalPrintConfig>;
}

const PRINT_CONFIG_KEY = 'krou_smart_print_config_v1';
const PRINT_IDENTITY_KEY = 'krou_smart_print_identity_v2';
const PRINT_PRESETS_KEY = 'krou_smart_print_presets_v1';
const PRINT_TEMPLATES_KEY = 'krou_smart_print_templates_v1';
const PRINT_TEMPLATES_SYNC_META_KEY = 'krou_smart_print_templates_sync_v1';
const PRINT_DEFAULT_TEMPLATES_KEY = 'krou_smart_print_default_templates_v1';
const PRINT_ACTIVE_TEMPLATES_KEY = 'krou_smart_print_active_templates_v1';
const PRINT_PAGE_VIEW_MODE_KEY = 'ks_print_page_view_mode';
const PERIOD_REPORT_DATES_KEY = 'krou_smart_period_report_dates_v1';

/** Human-readable Khmer labels for per-report Print Templates. */
export const PRINT_DOC_TYPE_LABELS: Record<string, string> = {
  monthly_result: 'លទ្ធផលប្រចាំខែ',
  monthly_breakdown: 'លទ្ធផលរាយពិន្ទុប្រចាំខែ',
  semester_exam: 'ប្រឡងឆមាស',
  semester_breakdown: 'លទ្ធផលរាយពិន្ទុប្រឡងឆមាស',
  semester_summary: 'ប្រចាំឆមាស',
  attendance_daily: 'បញ្ជីស្រង់វត្តមាន (ថ្ងៃ)',
  attendance_weekly: 'បញ្ជីស្រង់វត្តមាន (សប្ដាហ៍)',
  attendance_monthly: 'បញ្ជីស្រង់វត្តមាន (ខែ)',
  homeroom_student_list: 'បញ្ជីរាយនាមសិស្ស',
  homeroom_cleaning_roster: 'វេនសម្អាត',
  homeroom_class_structure: 'រចនាសម្ព័ន្ធថ្នាក់',
  homeroom_inventory: 'បញ្ជីសារពើភ័ណ្ឌ',
  homeroom_ssc_committee: 'គគស',
  homeroom_teacher_plan: 'ផែនការគ្រូ',
  report_enrollment: 'ស្ថានភាពចូលរៀន',
  report_year_end: 'លទ្ធផលប្រចាំឆ្នាំ',
  report_homeroom_narrative: 'របាយការណ៍បន្ទុកថ្នាក់',
  report_age_social: 'ស្ថិតិអាយុ & សង្គម',
  honor_roll: 'តារាងកិត្តិយស (ប្រចាំខែ)',
  honor_roll_sem: 'តារាងកិត្តិយស (ឆមាស/ប្រចាំឆ្នាំ)',
};

export function getPrintDocTypeLabel(docType?: string): string {
  if (!docType) return 'របាយការណ៍នេះ';
  return PRINT_DOC_TYPE_LABELS[docType] || docType;
}

/** Saved report issue date keyed per academic year & monthly period (`{academicYearId}::{periodId}`). */
export interface PeriodReportDateEntry {
  dateIso: string;
  placeName?: string;
  lunarDate?: string;
  solarDate?: string;
  updatedAt: string;
}

export interface PeriodDateKey {
  academicYearId: string;
  periodId: string;
}

function formatPeriodDateStorageKey(academicYearId: string, periodId: string): string {
  return `${(academicYearId || 'default').trim()}::${(periodId || '').trim()}`;
}

export function loadAllPeriodReportDates(): Record<string, PeriodReportDateEntry> {
  try {
    const raw = localStorage.getItem(PERIOD_REPORT_DATES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PeriodReportDateEntry>) : {};
  } catch {
    return {};
  }
}

export function getPeriodReportDate(
  academicYearId: string,
  periodId: string
): PeriodReportDateEntry | null {
  if (!periodId) return null;
  const all = loadAllPeriodReportDates();
  return all[formatPeriodDateStorageKey(academicYearId, periodId)] || null;
}

export function savePeriodReportDate(
  academicYearId: string,
  periodId: string,
  entry: { dateIso: string; placeName?: string; lunarDate?: string; solarDate?: string }
): PeriodReportDateEntry {
  const cleanIso = (entry.dateIso || getLocalTodayIso()).trim();
  const cleanPlace = (entry.placeName ?? '').trim();
  const nextEntry: PeriodReportDateEntry = {
    dateIso: cleanIso,
    placeName: cleanPlace,
    lunarDate: (entry.lunarDate ?? estimateKhmerLunarDate(cleanIso)).trim(),
    solarDate: (entry.solarDate ?? formatKhmerSolarDate(cleanIso, cleanPlace)).trim(),
    updatedAt: new Date().toISOString(),
  };
  try {
    const all = loadAllPeriodReportDates();
    all[formatPeriodDateStorageKey(academicYearId, periodId)] = nextEntry;
    localStorage.setItem(PERIOD_REPORT_DATES_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
  return nextEntry;
}

export function clearPeriodReportDate(academicYearId: string, periodId: string): void {
  if (!periodId) return;
  try {
    const all = loadAllPeriodReportDates();
    delete all[formatPeriodDateStorageKey(academicYearId, periodId)];
    localStorage.setItem(PERIOD_REPORT_DATES_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

/** Maps a YYYY-MM calendar month string to its matching SCORE_PERIODS id. */
export function matchScorePeriodIdForYearMonth(yearMonth: string): string | null {
  const m = Number((yearMonth || '').split('-')[1]);
  switch (m) {
    case 10:
      return 'm_oct';
    case 11:
      return 'm_nov';
    case 12:
      return 'm_dec';
    case 1:
      return 'm_jan';
    case 2:
      return 'm_feb';
    case 3:
      return 'm_mar';
    case 4:
    case 5:
      return 'm_apr_may';
    case 6:
      return 'm_jun';
    case 7:
      return 'm_jul';
    case 8:
      return 'm_aug';
    default:
      return null;
  }
}

export const BUILT_IN_PRINT_PRESETS: PrintPreset[] = [
  {
    id: 'official_2col',
    name: 'A4 បញ្ឈរ ២ ជួរ (ផ្លូវការ)',
    builtIn: true,
    patch: {
      orientation: 'portrait',
      columnMode: 'double',
      splitAt: 0,
      marginTopMm: 8,
      marginRightMm: 8,
      marginBottomMm: 8,
      marginLeftMm: 8,
      scalePct: 100,
      bodySizePt: 8.5,
      headerSizePt: 8.5,
      cellPaddingY: 2,
      cellPaddingX: 3,
      verticalHeaders: true,
      fillBlankRows: true,
      colorMode: 'color',
    transparentReportBg: true,
      borderWidthPx: 1,
      borderColor: '#000000',
    },
  },
  {
    id: 'wide_1col',
    name: 'A4 បញ្ឈរ ១ ជួរ (ទូលាយ)',
    builtIn: true,
    patch: {
      orientation: 'portrait',
      columnMode: 'single',
      marginTopMm: 10,
      marginRightMm: 12,
      marginBottomMm: 10,
      marginLeftMm: 12,
      scalePct: 100,
      bodySizePt: 10,
      headerSizePt: 10,
      cellPaddingY: 4,
      cellPaddingX: 6,
      verticalHeaders: false,
      fillBlankRows: false,
      colorMode: 'color',
    transparentReportBg: true,
      borderWidthPx: 1,
      borderColor: '#000000',
    },
  },
  {
    id: 'bw_saver',
    name: 'ខ្មៅ-ស សន្សំទឹកថ្នាំ',
    builtIn: true,
    patch: {
      orientation: 'portrait',
      columnMode: 'double',
      colorMode: 'bw',
      titleColor: '#000000',
      borderWidthPx: 0.75,
      borderColor: '#000000',
    },
  },
  {
    id: 'landscape_wide',
    name: 'A4 ផ្ដេក (Landscape)',
    builtIn: true,
    patch: {
      orientation: 'landscape',
      columnMode: 'double',
      marginTopMm: 8,
      marginRightMm: 10,
      marginBottomMm: 8,
      marginLeftMm: 10,
      bodySizePt: 9.5,
      headerSizePt: 9.5,
      cellPaddingY: 3,
      cellPaddingX: 5,
      verticalHeaders: false,
      colorMode: 'color',
    transparentReportBg: true,
    },
  },
];

export function createDefaultPrintConfig(
  settings: SchoolSettings,
  overrides?: {
    customTitle?: string;
    customSubtitle?: string;
    homeroomTeacher?: string;
    teacherPhone?: string;
  }
): GlobalPrintConfig {
  const todayIso = getLocalTodayIso();
  const place = (settings.provinceOrCity || '').trim();
  const lunar = estimateKhmerLunarDate(todayIso);
  const solar = formatKhmerSolarDate(todayIso, place);

  return {
    paperSize: 'A4',
    orientation: 'portrait',
    marginTopMm: 8,
    marginRightMm: 8,
    marginBottomMm: 8,
    marginLeftMm: 8,
    scalePct: 100,
    autoFitWidth: true,
    fitMode: 'fit_width',
    manualPageBreaks: [],
    columnMode: 'double',
    splitAt: 0,

    titleFont: 'Moul',
    titleSizePt: 15,
    titleColor: '#1d4ed8',
    headerFont: 'Kantumruy Pro',
    headerSizePt: 8.5,
    bodyFont: 'Battambang',
    bodySizePt: 8.5,
    bodyBold: false,
    lineHeight: 1.45,
    letterSpacingPx: 0,
    textAlign: 'left',
    colorMode: 'color',
    transparentReportBg: true,

    cellPaddingY: 2,
    cellPaddingX: 3,
    borderWidthPx: 1,
    borderColor: '#000000',
    verticalHeaders: true,
    showCodeCol: true,
    showSchoolRank: true,
    codeColLabel: 'លេខកូដតេស្ត',
    fillBlankRows: true,
    nameColMinPx: 108,

    colStyles: {},
    rowStyles: {},
    cellStyles: {},
    tableStyles: {},
    regionStyles: {},
    tableSheet: {},
    textboxes: [],
    elements: [],
    charts: [],
    customVars: [],

    deptLine1: settings.departmentName || 'មន្ទីរអប់រំ យុវជន និងកីឡា',
    deptLine2: settings.departmentLine2 || '',
    schoolLine3: settings.schoolName || 'ឈ្មោះសាលារៀន',
    mottoLine1: 'ព្រះរាជាណាចក្រកម្ពុជា',
    mottoLine2: 'ជាតិ សាសនា ព្រះមហាក្សត្រ',
    customTitle: overrides?.customTitle || 'លទ្ធផលសិក្សា',
    customSubtitle: overrides?.customSubtitle || '',
    dateIso: todayIso,
    placeName: place,
    teacherLunarDate: lunar,
    teacherSolarDate: solar,
    principalLunarDate: lunar,
    principalSolarDate: solar,
    showPrincipalDate: true,
    showSummaryFooter: true,
    showTeacherPhone: true,
    teacherNameOverride: overrides?.homeroomTeacher || settings.teacherName || '',
    teacherPhoneOverride: overrides?.teacherPhone || settings.teacherPhone || '',
    teacherRoleLabel: 'គ្រូទទួលបន្ទុកថ្នាក់',
    principalApprovalLine: 'បានឃើញ និងឯកភាព',
    principalRoleLabel: 'នាយក',
    principalNameOverride: settings.principalName || '',
  };
}

function getScopedKey(base: string, scope?: string): string {
  return scope ? `${base}_${scope}` : base;
}

export function loadSavedPrintConfig(
  settings: SchoolSettings,
  scope?: string,
  overrides?: {
    docType?: string;
    periodDateKey?: PeriodDateKey;
    customTitle?: string;
    customSubtitle?: string;
    homeroomTeacher?: string;
    teacherPhone?: string;
    defaultPaperSize?: PaperSizeKey;
    defaultOrientation?: 'portrait' | 'landscape';
    defaultColumnMode?: 'double' | 'single';
    defaultVerticalHeaders?: boolean;
  }
): GlobalPrintConfig {
  const base = createDefaultPrintConfig(settings, overrides);
  const defaultPaper: PaperSizeKey = overrides?.defaultPaperSize || base.paperSize;
  const defaultOrient = overrides?.defaultOrientation || base.orientation;
  const defaultColMode = overrides?.defaultColumnMode || base.columnMode;
  const defaultVert = overrides?.defaultVerticalHeaders ?? base.verticalHeaders;

  try {
    // Only inherit shared school identity from global key (never leak another report's paper/orientation/font/margin/table layout!).
    const rawIdentity = localStorage.getItem(PRINT_IDENTITY_KEY);
    const idn = rawIdentity ? (JSON.parse(rawIdentity) as Partial<GlobalPrintConfig>) : {};
    const rawScoped = scope ? localStorage.getItem(getScopedKey(PRINT_CONFIG_KEY, scope)) : null;
    const hasScoped = Boolean(rawScoped);
    const s = rawScoped ? (JSON.parse(rawScoped) as Partial<GlobalPrintConfig>) : {};
    // Auto-apply Default Template strictly for THIS report docType (never global!) when no scoped custom edits exist yet.
    const defaultTpl = !hasScoped ? resolveDefaultTemplateForDoc(overrides?.docType) : null;
    const tplSnap = defaultTpl?.snapshot || {};
    const eff = hasScoped ? s : tplSnap;

    // Apply saved per-month report issue date when provided for this monthly period.
    const savedPeriodDate = overrides?.periodDateKey
      ? getPeriodReportDate(overrides.periodDateKey.academicYearId, overrides.periodDateKey.periodId)
      : null;
    const periodDatePatch: Partial<GlobalPrintConfig> = savedPeriodDate
      ? {
          dateIso: savedPeriodDate.dateIso,
          ...(savedPeriodDate.placeName ? { placeName: savedPeriodDate.placeName } : {}),
          teacherLunarDate: savedPeriodDate.lunarDate || estimateKhmerLunarDate(savedPeriodDate.dateIso),
          teacherSolarDate:
            savedPeriodDate.solarDate ||
            formatKhmerSolarDate(savedPeriodDate.dateIso, savedPeriodDate.placeName || idn.placeName || base.placeName),
          principalLunarDate: savedPeriodDate.lunarDate || estimateKhmerLunarDate(savedPeriodDate.dateIso),
          principalSolarDate:
            savedPeriodDate.solarDate ||
            formatKhmerSolarDate(savedPeriodDate.dateIso, savedPeriodDate.placeName || idn.placeName || base.placeName),
        }
      : {};

    const pickSharedIdentity = (
      key:
        | 'deptLine1'
        | 'deptLine2'
        | 'schoolLine3'
        | 'mottoLine1'
        | 'mottoLine2'
        | 'placeName'
        | 'principalNameOverride'
    ): string => {
      const idnVal =
        Object.prototype.hasOwnProperty.call(idn, key) && typeof idn[key] === 'string'
          ? (idn[key] as string)
          : undefined;
      const effVal = typeof eff[key] === 'string' ? (eff[key] as string) : undefined;
      const baseVal = base[key];

      if (idnVal && idnVal.trim().length > 0) return idnVal;
      if (effVal && effVal.trim().length > 0) return effVal;
      if (baseVal && baseVal.trim().length > 0) return baseVal;
      if (idnVal !== undefined) return idnVal;
      if (effVal !== undefined) return effVal;
      return baseVal;
    };

    return {
      ...base,
      // Apply ONLY this report's scoped edits OR its saved Default Template snapshot
      ...eff,
      // Shared school identity ALWAYS wins over stale scoped entries so setting
      // deptLine2 (ក្បាលស្ថាប័នទី២) or other header lines never gets wiped when opening another report.
      deptLine1: pickSharedIdentity('deptLine1'),
      deptLine2: pickSharedIdentity('deptLine2'),
      schoolLine3: pickSharedIdentity('schoolLine3'),
      mottoLine1: pickSharedIdentity('mottoLine1'),
      mottoLine2: pickSharedIdentity('mottoLine2'),
      placeName: pickSharedIdentity('placeName'),
      principalNameOverride: pickSharedIdentity('principalNameOverride'),
      // Apply the month's saved report issue date on top so monthly settings always stay in sync
      ...periodDatePatch,
      paperSize: eff.paperSize ?? defaultPaper,
      orientation: eff.orientation ?? defaultOrient,
      columnMode: eff.columnMode ?? defaultColMode,
      verticalHeaders: eff.verticalHeaders ?? defaultVert,
      autoFitWidth: eff.autoFitWidth ?? true,
      customTitle: eff.customTitle ?? overrides?.customTitle ?? base.customTitle,
      customSubtitle: eff.customSubtitle ?? overrides?.customSubtitle ?? base.customSubtitle,
      teacherNameOverride:
        eff.teacherNameOverride ?? overrides?.homeroomTeacher ?? base.teacherNameOverride,
      teacherPhoneOverride:
        eff.teacherPhoneOverride ?? overrides?.teacherPhone ?? base.teacherPhoneOverride,
      showSchoolRank: eff.showSchoolRank ?? base.showSchoolRank,
      transparentReportBg: eff.transparentReportBg ?? true,
      colStyles: eff.colStyles && typeof eff.colStyles === 'object' ? eff.colStyles : {},
      rowStyles: eff.rowStyles && typeof eff.rowStyles === 'object' ? eff.rowStyles : {},
      cellStyles: eff.cellStyles && typeof eff.cellStyles === 'object' ? eff.cellStyles : {},
      tableStyles: eff.tableStyles && typeof eff.tableStyles === 'object' ? eff.tableStyles : {},
      regionStyles: eff.regionStyles && typeof eff.regionStyles === 'object' ? eff.regionStyles : {},
      textboxes: Array.isArray(eff.textboxes) ? eff.textboxes.map(normalizePrintTextbox) : [],
      elements: Array.isArray(eff.elements) ? eff.elements.map(normalizePrintElement) : [],
      charts: Array.isArray(eff.charts) ? eff.charts.slice(0, 20).map(normalizePrintChart) : [],
      customVars: Array.isArray(eff.customVars) ? eff.customVars : [],
      ...(eff.pageNumberConfig
        ? { pageNumberConfig: normalizePageNumberConfig(eff.pageNumberConfig) }
        : {}),
    };
  } catch {
    return {
      ...base,
      paperSize: defaultPaper,
      orientation: defaultOrient,
      columnMode: defaultColMode,
      verticalHeaders: defaultVert,
    };
  }
}

export function savePrintConfig(cfg: GlobalPrintConfig, scope?: string): void {
  try {
    // Save ONLY shared school identity globally so editing one report's layout NEVER alters other reports' formats.
    const identitySubset: Partial<GlobalPrintConfig> = {
      deptLine1: cfg.deptLine1,
      deptLine2: cfg.deptLine2,
      schoolLine3: cfg.schoolLine3,
      mottoLine1: cfg.mottoLine1,
      mottoLine2: cfg.mottoLine2,
      placeName: cfg.placeName,
      principalNameOverride: cfg.principalNameOverride,
    };
    localStorage.setItem(PRINT_IDENTITY_KEY, JSON.stringify(identitySubset));
    if (scope) {
      localStorage.setItem(getScopedKey(PRINT_CONFIG_KEY, scope), JSON.stringify(cfg));
    }
  } catch {
    // ignore quota/private mode errors
  }
}

export function clearScopedPrintConfig(scope?: string): void {
  if (!scope) return;
  try {
    localStorage.removeItem(getScopedKey(PRINT_CONFIG_KEY, scope));
  } catch {
    // ignore
  }
}

export function hasScopedPrintConfig(scope?: string): boolean {
  if (!scope) return false;
  try {
    return Boolean(localStorage.getItem(getScopedKey(PRINT_CONFIG_KEY, scope)));
  } catch {
    return false;
  }
}

function getActiveTemplateMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PRINT_ACTIVE_TEMPLATES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getActiveTemplateIdForScope(scopeKey: string): string | null {
  if (!scopeKey) return null;
  const map = getActiveTemplateMap();
  const id = map[scopeKey];
  return typeof id === 'string' && id.trim() ? id : null;
}

export function setActiveTemplateIdForScope(
  scopeKey: string,
  templateId: string | null
): void {
  if (!scopeKey) return;
  try {
    const map = getActiveTemplateMap();
    if (!templateId) delete map[scopeKey];
    else map[scopeKey] = templateId;
    localStorage.setItem(PRINT_ACTIVE_TEMPLATES_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function clearActiveTemplateForTemplateId(templateId: string): void {
  if (!templateId) return;
  try {
    const map = getActiveTemplateMap();
    let changed = false;
    Object.keys(map).forEach((k) => {
      if (map[k] === templateId) {
        delete map[k];
        changed = true;
      }
    });
    if (changed) {
      localStorage.setItem(PRINT_ACTIVE_TEMPLATES_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

function canonicalizeSnapshotValue(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map((item) => canonicalizeSnapshotValue(item));
  }
  if (val && typeof val === 'object') {
    const src = val as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    Object.keys(src)
      .sort()
      .forEach((k) => {
        if (src[k] !== undefined) {
          out[k] = canonicalizeSnapshotValue(src[k]);
        }
      });
    return out;
  }
  return val;
}

export function serializeTemplateSnapshot(snapshot: Partial<GlobalPrintConfig>): string {
  const normalized: Record<string, unknown> = {
    ...snapshot,
    autoFitWidth: snapshot.autoFitWidth ?? true,
    fitMode: snapshot.fitMode ?? (snapshot.autoFitWidth === false ? 'continue' : 'fit_width'),
    transparentReportBg: snapshot.transparentReportBg ?? true,
    showSchoolRank: snapshot.showSchoolRank ?? true,
    showTeacherPhone: snapshot.showTeacherPhone ?? true,
    showPrincipalDate: snapshot.showPrincipalDate ?? true,
    colStyles: snapshot.colStyles && typeof snapshot.colStyles === 'object' ? snapshot.colStyles : {},
    rowStyles: snapshot.rowStyles && typeof snapshot.rowStyles === 'object' ? snapshot.rowStyles : {},
    cellStyles: snapshot.cellStyles && typeof snapshot.cellStyles === 'object' ? snapshot.cellStyles : {},
    tableStyles: snapshot.tableStyles && typeof snapshot.tableStyles === 'object' ? snapshot.tableStyles : {},
    regionStyles: snapshot.regionStyles && typeof snapshot.regionStyles === 'object' ? snapshot.regionStyles : {},
    tableSheet: snapshot.tableSheet && typeof snapshot.tableSheet === 'object' ? snapshot.tableSheet : {},
    textboxes: Array.isArray(snapshot.textboxes) ? snapshot.textboxes.map(normalizePrintTextbox) : [],
    elements: Array.isArray(snapshot.elements) ? snapshot.elements.map(normalizePrintElement) : [],
    charts: Array.isArray(snapshot.charts) ? snapshot.charts.slice(0, 20).map(normalizePrintChart) : [],
    customVars: Array.isArray(snapshot.customVars) ? snapshot.customVars : [],
    manualPageBreaks: Array.isArray(snapshot.manualPageBreaks) ? snapshot.manualPageBreaks : [],
    ...(snapshot.pageNumberConfig
      ? { pageNumberConfig: normalizePageNumberConfig(snapshot.pageNumberConfig) }
      : {}),
  };
  return JSON.stringify(canonicalizeSnapshotValue(normalized));
}

export function loadPrintPageViewMode(): 'lines' | 'pages' {
  try {
    return localStorage.getItem(PRINT_PAGE_VIEW_MODE_KEY) === 'pages' ? 'pages' : 'lines';
  } catch {
    return 'lines';
  }
}

export function savePrintPageViewMode(mode: 'lines' | 'pages'): void {
  try {
    localStorage.setItem(PRINT_PAGE_VIEW_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function loadCustomPrintPresets(): PrintPreset[] {
  try {
    const raw = localStorage.getItem(PRINT_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrintPreset[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomPrintPresets(presets: PrintPreset[]): void {
  try {
    localStorage.setItem(PRINT_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore
  }
}

/** Extracts a reusable template snapshot (keeps layout, fonts, borders, tableSheet, regionStyles, and live {{token}} TextBoxes — strips hardcoded class/date/teacher overrides). */
export function extractTemplateSnapshot(cfg: GlobalPrintConfig): Partial<GlobalPrintConfig> {
  return {
    paperSize: cfg.paperSize,
    orientation: cfg.orientation,
    columnMode: cfg.columnMode,
    splitAt: cfg.splitAt,
    marginTopMm: cfg.marginTopMm,
    marginBottomMm: cfg.marginBottomMm,
    marginLeftMm: cfg.marginLeftMm,
    marginRightMm: cfg.marginRightMm,
    scalePct: cfg.scalePct,
    autoFitWidth: cfg.autoFitWidth,
    fitMode: cfg.fitMode,
    titleFont: cfg.titleFont,
    titleSizePt: cfg.titleSizePt,
    titleColor: cfg.titleColor,
    headerFont: cfg.headerFont,
    headerSizePt: cfg.headerSizePt,
    bodyFont: cfg.bodyFont,
    bodySizePt: cfg.bodySizePt,
    bodyBold: cfg.bodyBold,
    lineHeight: cfg.lineHeight,
    letterSpacingPx: cfg.letterSpacingPx,
    textAlign: cfg.textAlign,
    cellPaddingY: cfg.cellPaddingY,
    cellPaddingX: cfg.cellPaddingX,
    borderWidthPx: cfg.borderWidthPx,
    borderColor: cfg.borderColor,
    nameColMinPx: cfg.nameColMinPx,
    verticalHeaders: cfg.verticalHeaders,
    showSchoolRank: cfg.showSchoolRank,
    colorMode: cfg.colorMode,
    transparentReportBg: cfg.transparentReportBg,
    showTeacherPhone: cfg.showTeacherPhone,
    showPrincipalDate: cfg.showPrincipalDate,
    deptLine1: cfg.deptLine1,
    deptLine2: cfg.deptLine2,
    schoolLine3: cfg.schoolLine3,
    mottoLine1: cfg.mottoLine1,
    mottoLine2: cfg.mottoLine2,
    placeName: cfg.placeName,
    principalNameOverride: cfg.principalNameOverride,
    principalApprovalLine: cfg.principalApprovalLine,
    principalRoleLabel: cfg.principalRoleLabel,
    colStyles: cfg.colStyles,
    rowStyles: cfg.rowStyles,
    cellStyles: cfg.cellStyles,
    tableStyles: cfg.tableStyles,
    regionStyles: cfg.regionStyles,
    tableSheet: cfg.tableSheet,
    textboxes: Array.isArray(cfg.textboxes) ? cfg.textboxes.map(normalizePrintTextbox) : [],
    elements: Array.isArray(cfg.elements) ? cfg.elements.map(normalizePrintElement) : [],
    charts: Array.isArray(cfg.charts) ? cfg.charts.slice(0, 20).map(normalizePrintChart) : [],
    customVars: Array.isArray(cfg.customVars) ? cfg.customVars : [],
    manualPageBreaks: Array.isArray(cfg.manualPageBreaks) ? cfg.manualPageBreaks : [],
    ...(cfg.honorRollConfig
      ? { honorRollConfig: normalizeHonorRollConfig(cfg.honorRollConfig) }
      : {}),
    ...(cfg.pageNumberConfig
      ? { pageNumberConfig: normalizePageNumberConfig(cfg.pageNumberConfig) }
      : {}),
  };
}

export type PrintTemplatePendingOp =
  | { type: 'upsert'; id: string; at: string }
  | { type: 'update'; id: string; at: string }
  | { type: 'set_default'; docType: string; templateId: string | null; at: string }
  | { type: 'delete'; id: string; at: string };

export interface PrintTemplateSyncMeta {
  lastSyncAt: string | null;
  syncedIds: string[];
  pendingOps: PrintTemplatePendingOp[];
}

export function loadPrintTemplatesSyncMeta(): PrintTemplateSyncMeta {
  try {
    const raw = localStorage.getItem(PRINT_TEMPLATES_SYNC_META_KEY);
    if (!raw) return { lastSyncAt: null, syncedIds: [], pendingOps: [] };
    const parsed = JSON.parse(raw) as Partial<PrintTemplateSyncMeta>;
    return {
      lastSyncAt: typeof parsed?.lastSyncAt === 'string' && parsed.lastSyncAt ? parsed.lastSyncAt : null,
      syncedIds: Array.isArray(parsed?.syncedIds)
        ? parsed.syncedIds.filter((x): x is string => typeof x === 'string' && Boolean(x.trim()))
        : [],
      pendingOps: Array.isArray(parsed?.pendingOps) ? parsed.pendingOps : [],
    };
  } catch {
    return { lastSyncAt: null, syncedIds: [], pendingOps: [] };
  }
}

export function savePrintTemplatesSyncMeta(meta: PrintTemplateSyncMeta): void {
  try {
    const clean: PrintTemplateSyncMeta = {
      lastSyncAt: meta.lastSyncAt || null,
      syncedIds: Array.from(new Set(meta.syncedIds.filter(Boolean))),
      pendingOps: Array.isArray(meta.pendingOps) ? meta.pendingOps : [],
    };
    localStorage.setItem(PRINT_TEMPLATES_SYNC_META_KEY, JSON.stringify(clean));
  } catch {
    // ignore quota/private mode errors
  }
}

/** Pure helper that strips ephemeral HMAC-signed `proxyUrl` values from snapshot elements without mutating input. */
export function stripProxyUrlsFromSnapshot(
  snapshot: Partial<GlobalPrintConfig>
): Partial<GlobalPrintConfig> {
  if (!snapshot || typeof snapshot !== 'object') return {};
  if (!Array.isArray(snapshot.elements)) return { ...snapshot };
  return {
    ...snapshot,
    elements: snapshot.elements.map((el) => {
      if (!el || typeof el !== 'object') return el;
      const { proxyUrl: _omit, ...rest } = el;
      return rest as PrintElementObject;
    }),
  };
}

export function loadPrintTemplates(): PrintTemplate[] {
  try {
    const raw = localStorage.getItem(PRINT_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrintTemplate[]) : [];
  } catch {
    return [];
  }
}

export function savePrintTemplates(templates: PrintTemplate[]): void {
  try {
    localStorage.setItem(PRINT_TEMPLATES_KEY, JSON.stringify(templates));
  } catch {
    // ignore quota/private mode errors
  }
}

export function getDefaultTemplateMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PRINT_DEFAULT_TEMPLATES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveDefaultTemplateMap(map: Record<string, string>): void {
  try {
    const clean: Record<string, string> = {};
    Object.entries(map || {}).forEach(([k, v]) => {
      if (k && k !== 'global' && typeof v === 'string' && v.trim()) {
        clean[k] = v;
      }
    });
    localStorage.setItem(PRINT_DEFAULT_TEMPLATES_KEY, JSON.stringify(clean));
  } catch {
    // ignore
  }
}

export function setDefaultTemplateForDoc(docType: string, templateId: string | null): void {
  try {
    const map = getDefaultTemplateMap();
    if (!templateId) delete map[docType];
    else map[docType] = templateId;
    localStorage.setItem(PRINT_DEFAULT_TEMPLATES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function resolveDefaultTemplateForDoc(docType?: string): PrintTemplate | null {
  if (!docType || docType === 'global') return null;
  const map = getDefaultTemplateMap();
  const list = loadPrintTemplates();
  if (list.length === 0) return null;
  const targetId = map[docType];
  if (!targetId) return null;
  const found = list.find((t) => t.id === targetId);
  if (!found || found.docType !== docType) return null;
  return found;
}

export function exportPrintTemplatesJson(): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      templates: loadPrintTemplates(),
      defaults: getDefaultTemplateMap(),
    },
    null,
    2
  );
}

export function importPrintTemplatesJson(rawJson: string): {
  imported: number;
  templates: PrintTemplate[];
} {
  const parsed = JSON.parse(rawJson) as {
    templates?: PrintTemplate[];
    defaults?: Record<string, string>;
  };
  const incoming = Array.isArray(parsed?.templates) ? parsed.templates : [];
  if (incoming.length === 0) {
    throw new Error('មិនមានគំរូក្នុងឯកសារ JSON នេះទេ');
  }
  const existing = loadPrintTemplates();
  const byId = new Map<string, PrintTemplate>(existing.map((t) => [t.id, t]));
  let imported = 0;
  incoming.forEach((tpl) => {
    if (tpl && typeof tpl.id === 'string' && typeof tpl.name === 'string' && tpl.snapshot) {
      byId.set(tpl.id, tpl);
      imported += 1;
    }
  });
  const merged = Array.from(byId.values());
  savePrintTemplates(merged);
  if (parsed.defaults && typeof parsed.defaults === 'object') {
    try {
      const cur = getDefaultTemplateMap();
      const filteredIncoming: Record<string, string> = {};
      Object.entries(parsed.defaults).forEach(([k, v]) => {
        if (k && k !== 'global' && typeof v === 'string') {
          filteredIncoming[k] = v;
        }
      });
      localStorage.setItem(
        PRINT_DEFAULT_TEMPLATES_KEY,
        JSON.stringify({ ...cur, ...filteredIncoming })
      );
    } catch {
      // ignore
    }
  }
  return { imported, templates: merged };
}

export function computeAutoFitPrintPatch(
  rowCount: number,
  current: GlobalPrintConfig
): Partial<GlobalPrintConfig> {
  if (current.columnMode === 'double') {
    const leftRows = Math.ceil(Math.max(rowCount, 1) / 2);
    // Keep roughly 30..36 rows comfortable on A4 portrait
    if (leftRows <= 24) {
      return { bodySizePt: 9.5, cellPaddingY: 3.5, scalePct: 100, splitAt: leftRows };
    }
    if (leftRows <= 30) {
      return { bodySizePt: 8.5, cellPaddingY: 2.5, scalePct: 100, splitAt: leftRows };
    }
    if (leftRows <= 36) {
      return { bodySizePt: 8, cellPaddingY: 1.5, scalePct: 98, splitAt: leftRows };
    }
    return { bodySizePt: 7.5, cellPaddingY: 1, scalePct: 92, splitAt: leftRows };
  }
  if (rowCount <= 28) {
    return { bodySizePt: 10, cellPaddingY: 4, scalePct: 100 };
  }
  if (rowCount <= 40) {
    return { bodySizePt: 9, cellPaddingY: 2.5, scalePct: 98 };
  }
  return { bodySizePt: 8, cellPaddingY: 1.5, scalePct: 92 };
}

export function colorWithOpacity(color: string, opacityPct = 100): string {
  const c = (color || '').trim();
  if (!c || c === 'transparent') return 'transparent';
  const alpha = Math.max(0, Math.min(1, opacityPct / 100));
  if (alpha >= 0.999) return c;
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
  }
  const rgbMatch = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(c);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha.toFixed(2)})`;
  }
  return c;
}

const FOOTER_REGION_IDS: PrintRegionId[] = ['footer_summary', 'footer_principal', 'footer_teacher'];
const VALID_REGION_IDS: ReadonlySet<string> = new Set<string>([
  'dept',
  'motto',
  'title',
  'subtitle',
  'footer_summary',
  'footer_principal',
  'footer_teacher',
]);

export function isFooterRegionId(regionId: PrintRegionId): boolean {
  return FOOTER_REGION_IDS.includes(regionId);
}

export function inferFooterSourceRegion(tb: PrintTextboxObject): PrintRegionId | undefined {
  if (tb.sourceRegion && isFooterRegionId(tb.sourceRegion)) return tb.sourceRegion;
  const label = (tb.label || '').trim();
  if (!label) return undefined;
  if (/សង្ខេប|summary/i.test(label)) return 'footer_summary';
  if (/នាយក|principal/i.test(label)) return 'footer_principal';
  if (/គ្រូ|teacher/i.test(label)) return 'footer_teacher';
  return undefined;
}

export function getVisibleFooterRegionIds(cfg: GlobalPrintConfig): PrintRegionId[] {
  return cfg.showSummaryFooter === false
    ? ['footer_principal', 'footer_teacher']
    : ['footer_summary', 'footer_principal', 'footer_teacher'];
}

export function hasAfterTableTextboxForRegion(
  cfg: GlobalPrintConfig,
  regionId: PrintRegionId
): boolean {
  return (cfg.textboxes || []).some(
    (tb) => !tb.hidden && tb.anchor === 'after_table' && tb.sourceRegion === regionId
  );
}

export function areAllVisibleFootersAfterTable(cfg: GlobalPrintConfig): boolean {
  const visible = getVisibleFooterRegionIds(cfg);
  return visible.every(
    (regId) => Boolean(cfg.regionStyles?.[regId]?.detached) && hasAfterTableTextboxForRegion(cfg, regId)
  );
}

export function normalizePrintTextbox(tb: PrintTextboxObject): PrintTextboxObject {
  const anchor =
    tb.anchor === 'after_table' || tb.anchor === 'page' ? tb.anchor : undefined;
  const offsetYPx =
    typeof tb.offsetYPx === 'number' && Number.isFinite(tb.offsetYPx)
      ? Math.max(0, Number(tb.offsetYPx.toFixed(1)))
      : undefined;
  const sourceRegion =
    typeof tb.sourceRegion === 'string' && VALID_REGION_IDS.has(tb.sourceRegion)
      ? (tb.sourceRegion as PrintRegionId)
      : undefined;
  return {
    ...tb,
    ...(anchor !== undefined ? { anchor } : {}),
    ...(offsetYPx !== undefined ? { offsetYPx } : {}),
    ...(sourceRegion !== undefined ? { sourceRegion } : {}),
  };
}

export function createDefaultTextbox(
  existingCount: number,
  overrides?: Partial<PrintTextboxObject>
): PrintTextboxObject {
  const offset = (existingCount % 5) * 3;
  return {
    id: `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: overrides?.label,
    text: 'អត្ថបទថ្មី (TextBox)',
    xPct: Math.min(60, 32 + offset),
    yPct: Math.min(72, 16 + offset),
    widthPct: 28,
    fontFamily: 'Kantumruy Pro',
    fontSizePt: 11,
    color: '#0f172a',
    textOpacity: 100,
    bgColor: 'transparent',
    fillOpacity: 100,
    borderColor: '#334155',
    borderWidthPx: 0,
    strokeStyle: 'solid',
    strokeOpacity: 100,
    bold: false,
    italic: false,
    underline: false,
    lineHeight: 1.45,
    letterSpacingPx: 0,
    shadow: 'none',
    align: 'center',
    rotationDeg: 0,
    paddingPx: 4,
    zIndex: 10 + existingCount,
    borderRadiusPx: 4,
    locked: false,
    hidden: false,
    autoHideInPrint: false,
    ...overrides,
  };
}

export function extractTokenKeys(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  if (!matches) return [];
  const set = new Set<string>();
  matches.forEach((m) => {
    const key = m.replace(/^\{\{\s*|\s*\}\}$/g, '').trim();
    if (key) set.add(key);
  });
  return Array.from(set);
}

export function resolveLiveTokens(text: string, liveMap: Record<string, string>): string {
  if (!text || !text.includes('{{')) return text;
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) => {
    return Object.prototype.hasOwnProperty.call(liveMap, key) ? liveMap[key] : match;
  });
}

export function buildBaseLiveDataFields(
  cfg: GlobalPrintConfig,
  settings: SchoolSettings,
  extraFields: PrintLiveDataField[] = []
): PrintLiveDataField[] {
  const base: PrintLiveDataField[] = [
    { key: 'school_name', label: 'ឈ្មោះសាលា', group: 'សាលា & ថ្នាក់', value: cfg.schoolLine3 || settings.schoolName || '' },
    { key: 'dept_line1', label: 'ក្បាលស្ថាប័ន ១', group: 'សាលា & ថ្នាក់', value: cfg.deptLine1 || settings.departmentName || '' },
    { key: 'dept_line2', label: 'ក្បាលស្ថាប័ន ២', group: 'សាលា & ថ្នាក់', value: cfg.deptLine2 || '' },
    { key: 'academic_year', label: 'ឆ្នាំសិក្សា', group: 'សាលា & ថ្នាក់', value: settings.academicYear || '' },
    { key: 'place_name', label: 'ទីកន្លែង', group: 'សាលា & ថ្នាក់', value: cfg.placeName || settings.provinceOrCity || '' },
    { key: 'motto_line1', label: 'បាវចនា ១', group: 'សាលា & ថ្នាក់', value: cfg.mottoLine1 || 'ព្រះរាជាណាចក្រកម្ពុជា' },
    { key: 'motto_line2', label: 'បាវចនា ២', group: 'សាលា & ថ្នាក់', value: cfg.mottoLine2 || 'ជាតិ សាសនា ព្រះមហាក្សត្រ' },
    { key: 'report_title', label: 'ចំណងជើង', group: 'របាយការណ៍ & ថ្ងៃខែ', value: cfg.customTitle || '' },
    { key: 'report_subtitle', label: 'ចំណងជើងរង', group: 'របាយការណ៍ & ថ្ងៃខែ', value: cfg.customSubtitle || '' },
    { key: 'khmer_lunar_date', label: 'ថ្ងៃចន្ទគតិខ្មែរ', group: 'របាយការណ៍ & ថ្ងៃខែ', value: cfg.teacherLunarDate || '' },
    { key: 'khmer_solar_date', label: 'ថ្ងៃសុរិយគតិខ្មែរ', group: 'របាយការណ៍ & ថ្ងៃខែ', value: cfg.teacherSolarDate || '' },
    { key: 'date_iso', label: 'កាលបរិច្ឆេទ (ISO)', group: 'របាយការណ៍ & ថ្ងៃខែ', value: cfg.dateIso || '' },
    { key: 'teacher_name', label: 'ឈ្មោះគ្រូបន្ទុក', group: 'គ្រូ & នាយក', value: cfg.teacherNameOverride || settings.teacherName || '' },
    { key: 'teacher_phone', label: 'លេខទូរស័ព្ទគ្រូ', group: 'គ្រូ & នាយក', value: cfg.teacherPhoneOverride || settings.teacherPhone || '' },
    { key: 'teacher_role', label: 'តួនាទីគ្រូ', group: 'គ្រូ & នាយក', value: cfg.teacherRoleLabel || 'គ្រូទទួលបន្ទុកថ្នាក់' },
    { key: 'principal_approval', label: 'ឃ្លាឯកភាព', group: 'គ្រូ & នាយក', value: cfg.principalApprovalLine || 'បានឃើញ និងឯកភាព' },
    { key: 'principal_role', label: 'តួនាទីនាយក', group: 'គ្រូ & នាយក', value: cfg.principalRoleLabel || 'នាយក' },
    { key: 'principal_name', label: 'ឈ្មោះនាយក', group: 'គ្រូ & នាយក', value: cfg.principalNameOverride || settings.principalName || '' },
  ];

  const byKey = new Map<string, PrintLiveDataField>();
  base.forEach((f) => byKey.set(f.key, f));
  extraFields.forEach((f) => byKey.set(f.key, f));
  (cfg.customVars || []).forEach((cv) => {
    const cleanKey = cv.key.trim().replace(/[^a-zA-Z0-9_]/g, '_');
    if (cleanKey) {
      byKey.set(cleanKey, {
        key: cleanKey,
        label: cv.label || cleanKey,
        group: 'អថេរផ្ទាល់ខ្លួន',
        value: cv.value,
      });
    }
  });
  return Array.from(byKey.values());
}

export function splitTextboxObjects(
  source: PrintTextboxObject,
  mode: 'lines' | 'paragraphs' | 'words' | 'delimiter',
  options?: {
    delimiter?: string;
    layout?: 'vertical' | 'horizontal';
    existingMaxZ?: number;
  }
): PrintTextboxObject[] | null {
  const raw = source.text || '';
  let parts: string[] = [];

  if (mode === 'lines') {
    parts = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } else if (mode === 'paragraphs') {
    parts = raw.split(/\r?\n\s*\r?\n/).map((s) => s.trim()).filter(Boolean);
  } else if (mode === 'words') {
    parts = raw.split(/\s+/).map((s) => s.trim()).filter(Boolean);
  } else {
    const d = options?.delimiter ?? ',';
    if (!d) return null;
    parts = raw.split(d).map((s) => s.trim()).filter(Boolean);
  }

  if (parts.length < 2) return null;

  const layout =
    options?.layout || (mode === 'words' || mode === 'delimiter' ? 'horizontal' : 'vertical');
  const baseZ = Math.max(source.zIndex || 10, options?.existingMaxZ || 10);
  const stamp = Date.now();
  const estLineStepYPct = Math.max(3.2, Math.min(12, source.fontSizePt * (source.lineHeight || 1.45) * 0.25));

  if (layout === 'horizontal') {
    const totalCols = parts.length;
    const gapPct = 1.2;
    const pieceW = Math.max(8, Math.min(source.widthPct, (Math.max(20, source.widthPct) - gapPct * (totalCols - 1)) / totalCols));
    let curX = source.xPct;
    let curY = source.yPct;
    let curOffsetY = source.offsetYPx ?? 0;

    return parts.map((text, idx) => {
      if (curX + pieceW > 96 && idx > 0) {
        curX = source.xPct;
        curY = source.anchor === 'after_table' ? curY : Math.min(145, curY + estLineStepYPct + 1.2);
        curOffsetY += Math.max(18, Math.round(source.fontSizePt * (source.lineHeight || 1.45) * 1.333 + 4));
      }
      const box: PrintTextboxObject = {
        ...source,
        id: `tb_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        label: source.label ? `${source.label} #${idx + 1}` : undefined,
        text,
        richHtml: undefined,
        heightPct: undefined,
        xPct: Number(curX.toFixed(2)),
        yPct: Number(curY.toFixed(2)),
        ...(source.anchor === 'after_table' ? { offsetYPx: Number(curOffsetY.toFixed(1)) } : {}),
        widthPct: Number(pieceW.toFixed(2)),
        zIndex: baseZ + idx + 1,
      };
      curX += pieceW + gapPct;
      return box;
    });
  }

  const estLineStepPx = Math.max(14, source.fontSizePt * (source.lineHeight || 1.45) * 1.333);
  return parts.map((text, idx) => ({
    ...source,
    id: `tb_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    label: source.label ? `${source.label} #${idx + 1}` : undefined,
    text,
    richHtml: undefined,
    heightPct: undefined,
    xPct: source.xPct,
    yPct:
      source.anchor === 'after_table'
        ? source.yPct
        : Number(Math.min(145, source.yPct + idx * estLineStepYPct).toFixed(2)),
    ...(source.anchor === 'after_table'
      ? { offsetYPx: Number(((source.offsetYPx ?? 0) + idx * estLineStepPx).toFixed(1)) }
      : {}),
    zIndex: baseZ + idx + 1,
  }));
}

export function buildDetachedRegionTextboxes(
  regionId: PrintRegionId,
  cfg: GlobalPrintConfig,
  existingCount: number,
  liveKeys: Set<string>
): PrintTextboxObject[] {
  const has = (k: string) => liveKeys.has(k);
  const mk = (
    offsetIdx: number,
    overrides: Partial<PrintTextboxObject>
  ): PrintTextboxObject => createDefaultTextbox(existingCount + offsetIdx, overrides);

  switch (regionId) {
    case 'dept':
      return [
        mk(0, {
          label: 'ក្បាលស្ថាប័ន (ឆ្វេង)',
          text: [
            cfg.deptLine1 ? '{{dept_line1}}' : '',
            cfg.deptLine2 ? '{{dept_line2}}' : '',
            cfg.schoolLine3 ? '{{school_name}}' : '',
          ]
            .filter(Boolean)
            .join('\n'),
          xPct: 4,
          yPct: 3,
          widthPct: 44,
          fontFamily: 'Moul',
          fontSizePt: Math.max(8, cfg.bodySizePt * 0.95),
          align: 'left',
          color: '#000000',
          lineHeight: 1.65,
        }),
      ];
    case 'motto':
      return [
        mk(0, {
          label: 'បាវចនាជាតិ (ស្ដាំ)',
          text: '{{motto_line1}}\n{{motto_line2}}',
          xPct: 54,
          yPct: 3,
          widthPct: 42,
          fontFamily: 'Moul',
          fontSizePt: Math.max(8.5, cfg.bodySizePt * 1.05),
          align: 'center',
          color: '#000000',
          lineHeight: 1.65,
        }),
      ];
    case 'title':
      return [
        mk(0, {
          label: 'ចំណងជើង',
          text: '{{report_title}}',
          xPct: 12,
          yPct: 11,
          widthPct: 76,
          fontFamily: cfg.titleFont,
          fontSizePt: cfg.titleSizePt,
          color: cfg.titleColor,
          align: 'center',
          lineHeight: 1.65,
        }),
      ];
    case 'subtitle':
      return [
        mk(0, {
          label: 'ចំណងជើងរង',
          text: '{{report_subtitle}}',
          xPct: 16,
          yPct: 15.5,
          widthPct: 68,
          fontFamily: 'Moul',
          fontSizePt: Math.max(8.5, cfg.bodySizePt * 1.05),
          color: '#000000',
          align: 'center',
        }),
      ];
    case 'footer_summary': {
      const lines: string[] = [];
      if (has('total_students')) {
        lines.push(
          has('female_students')
            ? '~ បញ្ចប់បញ្ជីត្រឹមចំនួន {{total_students}}នាក់ ក្នុងនោះ ស្រីចំនួន {{female_students}}នាក់ ។'
            : '~ សិស្សសរុបចំនួន {{total_students}} នាក់ ។'
        );
      }
      if (has('grade_a')) {
        lines.push('~ និទ្ទេសA ៖ {{grade_a}} នាក់ (ស្រី {{grade_a_female}})');
        lines.push('~ និទ្ទេសB ៖ {{grade_b}} នាក់ (ស្រី {{grade_b_female}})');
        lines.push('~ និទ្ទេសC ៖ {{grade_c}} នាក់ (ស្រី {{grade_c_female}})');
        lines.push('~ និទ្ទេសD ៖ {{grade_d}} នាក់ (ស្រី {{grade_d_female}})');
        lines.push('~ និទ្ទេសE ៖ {{grade_e}} នាក់ (ស្រី {{grade_e_female}})');
        lines.push('~ និទ្ទេសF ៖ {{grade_f}} នាក់ (ស្រី {{grade_f_female}})');
      }
      if (has('passed_total')) {
        lines.push('~ ជាប់ ៖ {{passed_total}} នាក់ (ស្រី {{passed_female}})  {{pass_rate}}');
      }
      if (has('failed_total')) {
        lines.push('~ ធ្លាក់ ៖ {{failed_total}} នាក់ (ស្រី {{failed_female}})  {{fail_rate}}');
      }
      return [
        mk(0, {
          label: 'សង្ខេបនិទ្ទេស & ជាប់/ធ្លាក់',
          text: lines.join('\n') || '~ សង្ខេបលទ្ធផល៖ {{class_name}}',
          anchor: 'after_table',
          offsetYPx: 8,
          sourceRegion: 'footer_summary',
          xPct: 0,
          yPct: 76,
          widthPct: 40,
          fontFamily: cfg.bodyFont,
          fontSizePt: cfg.bodySizePt,
          color: '#0f172a',
          align: 'left',
          lineHeight: 1.5,
        }),
      ];
    }
    case 'footer_principal':
      return [
        mk(0, {
          label: 'ហត្ថលេខានាយក',
          text: [
            cfg.showPrincipalDate ? '{{khmer_lunar_date}}' : '',
            cfg.showPrincipalDate ? '{{khmer_solar_date}}' : '',
            '{{principal_approval}}',
            '{{principal_role}}',
            cfg.principalNameOverride ? '\n{{principal_name}}' : '',
          ]
            .filter(Boolean)
            .join('\n'),
          anchor: 'after_table',
          offsetYPx: 34,
          sourceRegion: 'footer_principal',
          xPct: 38,
          yPct: 79,
          widthPct: 28,
          fontFamily: 'Moul',
          fontSizePt: Math.max(8, cfg.bodySizePt * 0.95),
          color: '#000000',
          align: 'center',
          lineHeight: 1.65,
        }),
      ];
    case 'footer_teacher':
      return [
        mk(0, {
          label: 'ហត្ថលេខាគ្រូបន្ទុក',
          text: [
            '{{khmer_lunar_date}}',
            '{{khmer_solar_date}}',
            '{{teacher_role}}',
            '',
            '{{teacher_name}}',
            cfg.showTeacherPhone ? 'លេខទូរស័ព្ទ ៖ {{teacher_phone}}' : '',
          ]
            .filter((x, i) => x !== '' || i === 3)
            .join('\n'),
          anchor: 'after_table',
          offsetYPx: 8,
          sourceRegion: 'footer_teacher',
          xPct: 68,
          yPct: 76,
          widthPct: 31,
          fontFamily: cfg.bodyFont,
          fontSizePt: Math.max(8, cfg.bodySizePt),
          color: '#1d4ed8',
          align: 'center',
          lineHeight: 1.55,
        }),
      ];
  }
}

function cssRulesFromElementStyle(
  st: PrintElementStyle,
  bw: boolean,
  isCol = false,
  collapseDetached = false
): string[] {
  const rules: string[] = [];
  if (st.detached) {
    rules.push(
      collapseDetached
        ? 'display: none !important; pointer-events: none !important;'
        : 'visibility: hidden !important; pointer-events: none !important;'
    );
    return rules;
  }
  if (st.hidden) {
    rules.push('display: none !important;');
    return rules;
  }
  if (st.fontFamily) rules.push(`font-family: "${st.fontFamily.replace(/"/g, '')}", sans-serif !important;`);
  if (typeof st.fontSizePt === 'number' && st.fontSizePt > 0) rules.push(`font-size: ${st.fontSizePt}pt !important;`);
  if (st.color) rules.push(`color: ${bw ? '#000000' : st.color} !important;`);
  if (st.bgColor === 'transparent') {
    rules.push('background-color: transparent !important;');
  } else if (st.bgColor) {
    const resolvedBg = colorWithOpacity(bw ? '#f1f5f9' : st.bgColor, st.bgOpacity ?? 100);
    rules.push(`background-color: ${resolvedBg} !important;`);
  }
  if (typeof st.borderWidthPx === 'number') {
    const bStyle = st.borderStyle || 'solid';
    const bColor = bw ? '#000000' : st.borderColor || '#000000';
    rules.push(
      st.borderWidthPx <= 0
        ? 'border-width: 0px !important;'
        : `border: ${st.borderWidthPx}px ${bStyle} ${bColor} !important;`
    );
  } else if (st.borderColor) {
    rules.push(`border-color: ${bw ? '#000000' : st.borderColor} !important;`);
  }
  if (typeof st.borderRadiusPx === 'number' && st.borderRadiusPx >= 0) {
    rules.push(`border-radius: ${st.borderRadiusPx}px !important;`);
  }
  const formatSide = (r: PrintBorderSideRule) =>
    r.widthPx <= 0 ? 'none' : `${r.widthPx}px ${r.style} ${bw ? '#000000' : r.color || '#000000'}`;
  if (st.borderTop) rules.push(`border-top: ${formatSide(st.borderTop)} !important;`);
  if (st.borderBottom) rules.push(`border-bottom: ${formatSide(st.borderBottom)} !important;`);
  if (st.borderLeft) rules.push(`border-left: ${formatSide(st.borderLeft)} !important;`);
  if (st.borderRight) rules.push(`border-right: ${formatSide(st.borderRight)} !important;`);
  if (typeof st.bold === 'boolean') rules.push(`font-weight: ${st.bold ? 700 : 400} !important;`);
  if (typeof st.italic === 'boolean') rules.push(`font-style: ${st.italic ? 'italic' : 'normal'} !important;`);
  if (typeof st.underline === 'boolean') {
    rules.push(`text-decoration: ${st.underline ? 'underline' : 'none'} !important;`);
  }
  if (typeof st.lineHeight === 'number' && st.lineHeight > 0) {
    rules.push(`line-height: ${st.lineHeight} !important;`);
  }
  if (typeof st.letterSpacingPx === 'number') {
    rules.push(`letter-spacing: ${st.letterSpacingPx}px !important;`);
  }
  if (st.align) rules.push(`text-align: ${st.align} !important;`);
  if (st.verticalAlign) rules.push(`vertical-align: ${st.verticalAlign} !important;`);
  if (st.textWrap === 'wrap') {
    rules.push('white-space: normal !important; word-break: break-word !important; overflow: visible !important;');
  } else if (st.textWrap === 'overflow') {
    rules.push('white-space: nowrap !important; overflow: visible !important;');
  } else if (st.textWrap === 'clip') {
    rules.push('white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;');
  }
  if (typeof st.widthMm === 'number' && st.widthMm > 0) {
    rules.push(`width: ${st.widthMm}mm !important;`);
    rules.push(`min-width: ${st.widthMm}mm !important;`);
    if (isCol) rules.push(`max-width: ${st.widthMm}mm !important;`);
  }
  if (typeof st.heightMm === 'number' && st.heightMm > 0) {
    rules.push(`height: ${st.heightMm}mm !important;`);
  }
  if (typeof st.paddingY === 'number') {
    rules.push(`padding-top: ${st.paddingY}px !important;`);
    rules.push(`padding-bottom: ${st.paddingY}px !important;`);
  }
  if (typeof st.paddingX === 'number') {
    rules.push(`padding-left: ${st.paddingX}px !important;`);
    rules.push(`padding-right: ${st.paddingX}px !important;`);
  }
  return rules;
}

function escapeCssAttr(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Generates scoped CSS targeting explicit `data-ks-col-id` / `data-ks-row-id` / `data-ks-region`
 * AND generic `t{idx}_c{col}` / `t{idx}_r{row}` fallback selectors for any table inside `.ks-a4-paper`.
 */
export function buildDynamicTableOverrideCss(cfg: GlobalPrintConfig): string {
  const bw = cfg.colorMode === 'bw';
  const chunks: string[] = [];

  for (const [colId, st] of Object.entries(cfg.colStyles || {})) {
    if (!st) continue;
    const rules = cssRulesFromElementStyle(st, bw, true);
    if (rules.length === 0) continue;
    const body = rules.join(' ');
    const genericMatch = /^t(\d+)_c(\d+)$/.exec(colId);
    if (genericMatch) {
      const tIdx = Number(genericMatch[1]);
      const cIdx = Number(genericMatch[2]) + 1;
      chunks.push(
        `.ks-a4-paper [data-ks-auto-table="${tIdx}"] tr > *:nth-child(${cIdx}) { ${body} }`
      );
    } else {
      chunks.push(`.ks-a4-paper [data-ks-col-id="${escapeCssAttr(colId)}"] { ${body} }`);
    }
  }

  for (const [rowId, st] of Object.entries(cfg.rowStyles || {})) {
    if (!st) continue;
    const rules = cssRulesFromElementStyle(st, bw, false);
    if (rules.length === 0) continue;
    const body = rules.join(' ');
    const genericMatch = /^t(\d+)_r(\d+)$/.exec(rowId);
    if (genericMatch) {
      const tIdx = Number(genericMatch[1]);
      const rIdx = Number(genericMatch[2]);
      chunks.push(
        `.ks-a4-paper [data-ks-auto-table="${tIdx}"] tr[data-ks-auto-row="${rIdx}"] > * { ${body} }`
      );
    } else {
      chunks.push(`.ks-a4-paper tr[data-ks-row-id="${escapeCssAttr(rowId)}"] > * { ${body} }`);
    }
  }

  const collapseAllFooters = areAllVisibleFootersAfterTable(cfg);
  for (const [regId, st] of Object.entries(cfg.regionStyles || {})) {
    if (!st) continue;
    const collapseThis = collapseAllFooters && isFooterRegionId(regId as PrintRegionId);
    const rules = cssRulesFromElementStyle(st, bw, false, collapseThis);
    if (rules.length === 0) continue;
    chunks.push(
      `.ks-a4-paper [data-ks-region="${escapeCssAttr(regId)}"], .ks-a4-paper [data-ks-region="${escapeCssAttr(regId)}"] p { ${rules.join(' ')} }`
    );
  }
  if (collapseAllFooters) {
    chunks.push(
      '.ks-a4-paper div.pt-2.break-inside-avoid:has(> div > [data-ks-region="footer_principal"]) { display: none !important; }'
    );
  }

  // Whole-table style overrides (selected via Table handle / switcher)
  for (const [tKey, st] of Object.entries(cfg.tableStyles || {})) {
    if (!st) continue;
    const tIdx = Number(tKey);
    if (!Number.isFinite(tIdx)) continue;
    const rules = cssRulesFromElementStyle(st, bw, false);
    if (rules.length === 0) continue;
    const body = rules.join(' ');
    chunks.push(`.ks-a4-paper table[data-ks-auto-table="${tIdx}"] { ${body} }`);
    chunks.push(`.ks-a4-paper table[data-ks-auto-table="${tIdx}"] th, .ks-a4-paper table[data-ks-auto-table="${tIdx}"] td { ${body} }`);
  }

  // Single-cell & custom multi-cell style overrides (highest specificity so cells override col/row/table/zebra!)
  const CELL_CHILD_TEXT_PROPS = /^(color|font-family|font-size|font-weight|font-style|text-decoration|letter-spacing|line-height)\s*:/i;
  for (const [cKey, st] of Object.entries(cfg.cellStyles || {})) {
    if (!st) continue;
    const m = /^t(\d+)_r(\d+)_c(\d+)$/.exec(cKey);
    if (!m) continue;
    const tIdx = Number(m[1]);
    const rIdx = Number(m[2]);
    const cNum = Number(m[3]) + 1;
    const rules = cssRulesFromElementStyle(st, bw, false);
    if (rules.length === 0) continue;
    const sel = `.ks-a4-paper table[data-ks-auto-table="${tIdx}"] tr[data-ks-auto-row="${rIdx}"] > *:nth-child(${cNum})`;
    chunks.push(`${sel} { ${rules.join(' ')} }`);
    const childTextRules = rules.filter((r) => CELL_CHILD_TEXT_PROPS.test(r.trim()));
    if (childTextRules.length > 0) {
      chunks.push(`${sel} * { ${childTextRules.join(' ')} }`);
    }
  }

  // Google Sheets-style table formatting rules (alternating colors, border presets, wrapping, vertical align, collapsed groups)
  const ts = cfg.tableSheet;
  if (ts) {
    const borderColor = bw ? '#000000' : cfg.borderColor || '#000000';
    const borderW = cfg.borderWidthPx ?? 1;
    const borderSt = ts.borderStyle || 'solid';
    const bDecl = `${borderW}px ${borderSt} ${borderColor}`;

    if (ts.borderPreset && ts.borderPreset !== 'all') {
      if (ts.borderPreset === 'none') {
        chunks.push('.ks-a4-paper table, .ks-a4-paper table th, .ks-a4-paper table td { border: none !important; }');
      } else if (ts.borderPreset === 'outer') {
        chunks.push(
          `.ks-a4-paper table { border: ${bDecl} !important; } .ks-a4-paper table th, .ks-a4-paper table td { border: none !important; }`
        );
      } else if (ts.borderPreset === 'horizontal') {
        chunks.push(
          `.ks-a4-paper table { border-top: ${bDecl} !important; border-bottom: ${bDecl} !important; border-left: none !important; border-right: none !important; } .ks-a4-paper table th, .ks-a4-paper table td { border-left: none !important; border-right: none !important; border-top: ${bDecl} !important; border-bottom: ${bDecl} !important; }`
        );
      } else if (ts.borderPreset === 'vertical') {
        chunks.push(
          `.ks-a4-paper table { border-left: ${bDecl} !important; border-right: ${bDecl} !important; border-top: none !important; border-bottom: none !important; } .ks-a4-paper table th, .ks-a4-paper table td { border-top: none !important; border-bottom: none !important; border-left: ${bDecl} !important; border-right: ${bDecl} !important; }`
        );
      }
    } else if (ts.borderStyle && ts.borderStyle !== 'solid') {
      chunks.push(`.ks-a4-paper table th, .ks-a4-paper table td { border-style: ${borderSt} !important; }`);
    }

    // Word-style per-side/inner/header border rules (different thickness, style & color per edge!)
    const br = ts.borderRules;
    if (br) {
      const fmtRule = (r: PrintBorderSideRule) =>
        r.widthPx <= 0 ? 'none' : `${r.widthPx}px ${r.style} ${bw ? '#000000' : r.color || '#000000'}`;
      if (br.insideHorizontal) {
        const d = fmtRule(br.insideHorizontal);
        chunks.push(
          `.ks-a4-paper table tr > * { border-top: ${d} !important; border-bottom: ${d} !important; }`
        );
      }
      if (br.insideVertical) {
        const d = fmtRule(br.insideVertical);
        chunks.push(
          `.ks-a4-paper table tr > * { border-left: ${d} !important; border-right: ${d} !important; }`
        );
      }
      if (br.headerBottom) {
        const d = fmtRule(br.headerBottom);
        chunks.push(
          `.ks-a4-paper table thead tr:last-child > * { border-bottom: ${d} !important; }`
        );
      }
      if (br.outerTop) {
        const d = fmtRule(br.outerTop);
        chunks.push(
          `.ks-a4-paper table { border-top: ${d} !important; } .ks-a4-paper table thead tr:first-child > *, .ks-a4-paper table tbody:first-child tr:first-child > * { border-top: ${d} !important; }`
        );
      }
      if (br.outerBottom) {
        const d = fmtRule(br.outerBottom);
        chunks.push(
          `.ks-a4-paper table { border-bottom: ${d} !important; } .ks-a4-paper table tbody:last-child tr:last-child > *, .ks-a4-paper table tfoot tr:last-child > * { border-bottom: ${d} !important; }`
        );
      }
      if (br.outerLeft) {
        const d = fmtRule(br.outerLeft);
        chunks.push(
          `.ks-a4-paper table { border-left: ${d} !important; } .ks-a4-paper table tr > *:first-child { border-left: ${d} !important; }`
        );
      }
      if (br.outerRight) {
        const d = fmtRule(br.outerRight);
        chunks.push(
          `.ks-a4-paper table { border-right: ${d} !important; } .ks-a4-paper table tr > *:last-child { border-right: ${d} !important; }`
        );
      }
      if (br.showGridlines) {
        chunks.push(
          `@media screen { .ks-a4-paper table th, .ks-a4-paper table td { outline: 0.75px dashed rgba(148, 163, 184, 0.7) !important; outline-offset: -0.75px !important; } }`
        );
      }
    }

    if (ts.verticalAlign) {
      chunks.push(`.ks-a4-paper table th, .ks-a4-paper table td { vertical-align: ${ts.verticalAlign} !important; }`);
    }

    if (ts.textWrap === 'wrap') {
      chunks.push('.ks-a4-paper table th, .ks-a4-paper table td { white-space: normal !important; word-break: break-word !important; overflow: visible !important; }');
    } else if (ts.textWrap === 'overflow') {
      chunks.push('.ks-a4-paper table td { white-space: nowrap !important; overflow: visible !important; }');
    } else if (ts.textWrap === 'clip') {
      chunks.push('.ks-a4-paper table td { white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; max-width: 140px; }');
    }

    if (ts.converted || ts.alternatingEnabled) {
      const theme = TABLE_THEME_PRESETS.find((t) => t.id === ts.themeId) || TABLE_THEME_PRESETS[0];
      const hdrBg = bw ? '#e2e8f0' : ts.headerBg || theme.headerBg;
      const hdrColor = bw ? '#000000' : ts.headerColor || theme.headerColor;
      const rawEvenBg = ts.evenRowBg ?? theme.evenRowBg;
      const evenBg =
        !rawEvenBg || rawEvenBg === 'transparent'
          ? 'transparent'
          : bw
          ? '#ffffff'
          : rawEvenBg;
      const oddBg = bw ? '#f1f5f9' : ts.oddRowBg || theme.oddRowBg;
      const footBg = bw ? '#e2e8f0' : ts.footerBg || theme.footerBg;

      if (ts.converted) {
        chunks.push(
          `.ks-a4-paper table thead th { background-color: ${hdrBg} !important; color: ${hdrColor} !important; font-weight: 700 !important; }`
        );
      }
      if (ts.alternatingEnabled || ts.converted) {
        chunks.push(
          `.ks-a4-paper table tbody tr:nth-child(odd) > td { background-color: ${evenBg} !important; }`
        );
        chunks.push(
          `.ks-a4-paper table tbody tr:nth-child(even) > td { background-color: ${oddBg} !important; }`
        );
        chunks.push(
          `.ks-a4-paper table tfoot > tr > * { background-color: ${footBg} !important; font-weight: 700 !important; }`
        );
      }
    }

    // Collapsed row & column groups
    (ts.groups || []).forEach((g) => {
      if (!g.collapsed) return;
      if (g.axis === 'row') {
        for (let r = g.startIdx; r <= g.endIdx; r++) {
          chunks.push(`.ks-a4-paper [data-ks-auto-table="${g.tableIdx}"] tr[data-ks-auto-row="${r}"] { display: none !important; }`);
        }
      } else {
        for (let c = g.startIdx; c <= g.endIdx; c++) {
          chunks.push(`.ks-a4-paper [data-ks-auto-table="${g.tableIdx}"] tr > *:nth-child(${c + 1}) { display: none !important; }`);
        }
      }
    });
  }

  return chunks.join('\n');
}

export function extractTextboxStyleSnapshot(tb: PrintTextboxObject): PrintStyleSnapshot {
  return {
    fontFamily: tb.fontFamily,
    fontSizePt: tb.fontSizePt,
    color: tb.color,
    highlightColor: tb.highlightColor,
    textOpacity: tb.textOpacity,
    bgColor: tb.bgColor,
    fillMode: tb.fillMode,
    gradientColor2: tb.gradientColor2,
    gradientAngleDeg: tb.gradientAngleDeg,
    fillOpacity: tb.fillOpacity,
    borderColor: tb.borderColor,
    borderWidthPx: tb.borderWidthPx,
    strokeStyle: tb.strokeStyle,
    strokeOpacity: tb.strokeOpacity,
    borderRadiusPx: tb.borderRadiusPx,
    bold: tb.bold,
    italic: tb.italic,
    underline: tb.underline,
    strikethrough: tb.strikethrough,
    textCase: tb.textCase,
    listStyle: tb.listStyle,
    align: tb.align,
    verticalAlign: tb.verticalAlign,
    lineHeight: tb.lineHeight,
    letterSpacingPx: tb.letterSpacingPx,
  };
}

export function extractElementStyleSnapshot(st: PrintElementStyle): PrintStyleSnapshot {
  return {
    fontFamily: st.fontFamily,
    fontSizePt: st.fontSizePt,
    color: st.color,
    bgColor: st.bgColor,
    fillOpacity: st.bgOpacity,
    borderColor: st.borderColor,
    borderWidthPx: st.borderWidthPx,
    borderStyle: st.borderStyle,
    strokeStyle: st.borderStyle,
    borderRadiusPx: st.borderRadiusPx,
    bold: st.bold,
    italic: st.italic,
    underline: st.underline,
    align: st.align,
    verticalAlign: st.verticalAlign,
    lineHeight: st.lineHeight,
    letterSpacingPx: st.letterSpacingPx,
  } as PrintStyleSnapshot;
}

export function snapshotToElementStylePatch(snap: PrintStyleSnapshot): Partial<PrintElementStyle> {
  const out: Partial<PrintElementStyle> = {};
  if (snap.fontFamily) out.fontFamily = snap.fontFamily;
  if (typeof snap.fontSizePt === 'number') out.fontSizePt = snap.fontSizePt;
  if (snap.color) out.color = snap.color;
  if (snap.bgColor) out.bgColor = snap.bgColor;
  if (typeof snap.fillOpacity === 'number') out.bgOpacity = snap.fillOpacity;
  if (snap.borderColor) out.borderColor = snap.borderColor;
  if (typeof snap.borderWidthPx === 'number') out.borderWidthPx = snap.borderWidthPx;
  if (snap.strokeStyle) out.borderStyle = snap.strokeStyle;
  if (typeof snap.borderRadiusPx === 'number') out.borderRadiusPx = snap.borderRadiusPx;
  if (typeof snap.bold === 'boolean') out.bold = snap.bold;
  if (typeof snap.italic === 'boolean') out.italic = snap.italic;
  if (typeof snap.underline === 'boolean') out.underline = snap.underline;
  if (snap.align && snap.align !== 'justify') out.align = snap.align;
  if (snap.verticalAlign) out.verticalAlign = snap.verticalAlign;
  if (typeof snap.lineHeight === 'number') out.lineHeight = snap.lineHeight;
  if (typeof snap.letterSpacingPx === 'number') out.letterSpacingPx = snap.letterSpacingPx;
  return out;
}

export function buildPrintCssVars(cfg: GlobalPrintConfig): React.CSSProperties {
  return {
    '--kp-title-font': `"${cfg.titleFont}", "Moul", serif`,
    '--kp-title-size': `${cfg.titleSizePt}pt`,
    '--kp-title-color': cfg.colorMode === 'bw' ? '#000000' : cfg.titleColor,
    '--kp-header-font': `"${cfg.headerFont}", "Kantumruy Pro", sans-serif`,
    '--kp-header-size': `${cfg.headerSizePt}pt`,
    '--kp-body-font': `"${cfg.bodyFont}", "Battambang", sans-serif`,
    '--kp-body-size': `${cfg.bodySizePt}pt`,
    '--kp-body-weight': cfg.bodyBold ? '700' : '400',
    '--kp-line-height': String(cfg.lineHeight),
    '--kp-letter-spacing': `${cfg.letterSpacingPx}px`,
    '--kp-text-align': cfg.textAlign,
    '--kp-pad-y': `${cfg.cellPaddingY}px`,
    '--kp-pad-x': `${cfg.cellPaddingX}px`,
    '--kp-border-w': `${cfg.borderWidthPx}px`,
    '--kp-border-color': cfg.colorMode === 'bw' ? '#000000' : cfg.borderColor,
    '--kp-name-min': `${cfg.nameColMinPx}px`,
  } as React.CSSProperties;
}
