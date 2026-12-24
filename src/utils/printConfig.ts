import type React from 'react';
import { SchoolSettings } from '../types';
import {
  estimateKhmerLunarDate,
  formatKhmerSolarDate,
  getLocalTodayIso,
} from './khmerDate';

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
  codeColLabel: string;
  fillBlankRows: boolean;
  nameColMinPx: number;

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
    codeColLabel: 'លេខកូដ',
    fillBlankRows: true,
    nameColMinPx: 108,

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
