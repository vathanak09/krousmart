import type React from 'react';
import { SchoolSettings } from '../types';
import {
  estimateKhmerLunarDate,
  formatKhmerSolarDate,
  getLocalTodayIso,
} from './khmerDate';

export interface PrintElementStyle {
  fontFamily?: string;
  fontSizePt?: number;
  color?: string;
  bgColor?: string;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  widthMm?: number;
  heightMm?: number;
  paddingY?: number;
  paddingX?: number;
  hidden?: boolean;
}

export interface PrintTextboxObject {
  id: string;
  text: string;
  xPct: number;
  yPct: number;
  widthPct: number;
  fontFamily: string;
  fontSizePt: number;
  color: string;
  bgColor: string;
  borderColor: string;
  borderWidthPx: number;
  bold: boolean;
  italic: boolean;
  align: 'left' | 'center' | 'right';
  rotationDeg: number;
  paddingPx: number;
  zIndex: number;
  borderRadiusPx: number;
}

export type PrintSelection =
  | null
  | {
      kind: 'region';
      id:
        | 'dept'
        | 'motto'
        | 'title'
        | 'subtitle'
        | 'footer_summary'
        | 'footer_principal'
        | 'footer_teacher';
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
    };

export interface GlobalPrintConfig {
  // Page setup
  orientation: 'portrait' | 'landscape';
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  scalePct: number;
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

  // Word/Canva per-element overrides & floating TextBox objects
  colStyles: Record<string, PrintElementStyle>;
  rowStyles: Record<string, PrintElementStyle>;
  regionStyles: Record<string, PrintElementStyle>;
  textboxes: PrintTextboxObject[];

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

const PRINT_CONFIG_KEY = 'krou_smart_print_config_v1';
const PRINT_PRESETS_KEY = 'krou_smart_print_presets_v1';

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
    orientation: 'portrait',
    marginTopMm: 8,
    marginRightMm: 8,
    marginBottomMm: 8,
    marginLeftMm: 8,
    scalePct: 100,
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
    regionStyles: {},
    textboxes: [],

    deptLine1: settings.departmentName || 'មន្ទីរអប់រំ យុវជន និងកីឡា',
    deptLine2: '',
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
    customTitle?: string;
    customSubtitle?: string;
    homeroomTeacher?: string;
    teacherPhone?: string;
    defaultOrientation?: 'portrait' | 'landscape';
    defaultColumnMode?: 'double' | 'single';
    defaultVerticalHeaders?: boolean;
  }
): GlobalPrintConfig {
  const base = createDefaultPrintConfig(settings, overrides);
  try {
    const rawGlobal = localStorage.getItem(PRINT_CONFIG_KEY);
    const rawScoped = scope ? localStorage.getItem(getScopedKey(PRINT_CONFIG_KEY, scope)) : null;
    const g = rawGlobal ? (JSON.parse(rawGlobal) as Partial<GlobalPrintConfig>) : {};
    const s = rawScoped ? (JSON.parse(rawScoped) as Partial<GlobalPrintConfig>) : {};
    return {
      ...base,
      ...g,
      ...s,
      orientation:
        s.orientation ?? overrides?.defaultOrientation ?? g.orientation ?? base.orientation,
      columnMode:
        s.columnMode ?? overrides?.defaultColumnMode ?? g.columnMode ?? base.columnMode,
      verticalHeaders:
        s.verticalHeaders ??
        overrides?.defaultVerticalHeaders ??
        g.verticalHeaders ??
        base.verticalHeaders,
      // Always keep report-specific defaults unless explicitly overridden inside scoped config
      customTitle: s.customTitle ?? overrides?.customTitle ?? base.customTitle,
      customSubtitle: s.customSubtitle ?? overrides?.customSubtitle ?? base.customSubtitle,
      teacherNameOverride:
        s.teacherNameOverride ?? overrides?.homeroomTeacher ?? base.teacherNameOverride,
      teacherPhoneOverride:
        s.teacherPhoneOverride ?? overrides?.teacherPhone ?? base.teacherPhoneOverride,
      showSchoolRank: s.showSchoolRank ?? g.showSchoolRank ?? base.showSchoolRank,
      // Scoped per-report layout overrides (do not leak table col widths or floating textboxes across unrelated reports)
      colStyles: s.colStyles && typeof s.colStyles === 'object' ? s.colStyles : {},
      rowStyles: s.rowStyles && typeof s.rowStyles === 'object' ? s.rowStyles : {},
      regionStyles: s.regionStyles && typeof s.regionStyles === 'object' ? s.regionStyles : {},
      textboxes: Array.isArray(s.textboxes) ? s.textboxes : [],
    };
  } catch {
    return base;
  }
}

export function savePrintConfig(cfg: GlobalPrintConfig, scope?: string): void {
  try {
    // Persist global visual/header preferences for reuse across all reports
    const globalSubset: Partial<GlobalPrintConfig> = {
      orientation: cfg.orientation,
      marginTopMm: cfg.marginTopMm,
      marginRightMm: cfg.marginRightMm,
      marginBottomMm: cfg.marginBottomMm,
      marginLeftMm: cfg.marginLeftMm,
      scalePct: cfg.scalePct,
      columnMode: cfg.columnMode,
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
      colorMode: cfg.colorMode,
      cellPaddingY: cfg.cellPaddingY,
      cellPaddingX: cfg.cellPaddingX,
      borderWidthPx: cfg.borderWidthPx,
      borderColor: cfg.borderColor,
      verticalHeaders: cfg.verticalHeaders,
      showCodeCol: cfg.showCodeCol,
      showSchoolRank: cfg.showSchoolRank,
      codeColLabel: cfg.codeColLabel,
      fillBlankRows: cfg.fillBlankRows,
      nameColMinPx: cfg.nameColMinPx,
      deptLine1: cfg.deptLine1,
      deptLine2: cfg.deptLine2,
      schoolLine3: cfg.schoolLine3,
      mottoLine1: cfg.mottoLine1,
      mottoLine2: cfg.mottoLine2,
      placeName: cfg.placeName,
      showPrincipalDate: cfg.showPrincipalDate,
      showSummaryFooter: cfg.showSummaryFooter,
      showTeacherPhone: cfg.showTeacherPhone,
      teacherRoleLabel: cfg.teacherRoleLabel,
      principalApprovalLine: cfg.principalApprovalLine,
      principalRoleLabel: cfg.principalRoleLabel,
      principalNameOverride: cfg.principalNameOverride,
    };
    localStorage.setItem(PRINT_CONFIG_KEY, JSON.stringify(globalSubset));
    if (scope) {
      localStorage.setItem(getScopedKey(PRINT_CONFIG_KEY, scope), JSON.stringify(cfg));
    }
  } catch {
    // ignore quota/private mode errors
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

export function createDefaultTextbox(existingCount: number): PrintTextboxObject {
  const offset = (existingCount % 5) * 3;
  return {
    id: `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text: 'អត្ថបទថ្មី (TextBox)',
    xPct: Math.min(60, 32 + offset),
    yPct: Math.min(72, 16 + offset),
    widthPct: 28,
    fontFamily: 'Kantumruy Pro',
    fontSizePt: 11,
    color: '#0f172a',
    bgColor: 'transparent',
    borderColor: '#64748b',
    borderWidthPx: 0,
    bold: false,
    italic: false,
    align: 'center',
    rotationDeg: 0,
    paddingPx: 4,
    zIndex: 10 + existingCount,
    borderRadiusPx: 4,
  };
}

function cssRulesFromElementStyle(
  st: PrintElementStyle,
  bw: boolean,
  isCol = false
): string[] {
  const rules: string[] = [];
  if (st.hidden) {
    rules.push('display: none !important;');
    return rules;
  }
  if (st.fontFamily) rules.push(`font-family: "${st.fontFamily.replace(/"/g, '')}", sans-serif !important;`);
  if (typeof st.fontSizePt === 'number' && st.fontSizePt > 0) rules.push(`font-size: ${st.fontSizePt}pt !important;`);
  if (st.color) rules.push(`color: ${bw ? '#000000' : st.color} !important;`);
  if (st.bgColor && st.bgColor !== 'transparent') {
    rules.push(`background-color: ${bw ? '#f1f5f9' : st.bgColor} !important;`);
  }
  if (typeof st.bold === 'boolean') rules.push(`font-weight: ${st.bold ? 700 : 400} !important;`);
  if (typeof st.italic === 'boolean') rules.push(`font-style: ${st.italic ? 'italic' : 'normal'} !important;`);
  if (st.align) rules.push(`text-align: ${st.align} !important;`);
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

  for (const [regId, st] of Object.entries(cfg.regionStyles || {})) {
    if (!st) continue;
    const rules = cssRulesFromElementStyle(st, bw, false);
    if (rules.length === 0) continue;
    chunks.push(
      `.ks-a4-paper [data-ks-region="${escapeCssAttr(regId)}"], .ks-a4-paper [data-ks-region="${escapeCssAttr(regId)}"] p { ${rules.join(' ')} }`
    );
  }

  return chunks.join('\n');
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
