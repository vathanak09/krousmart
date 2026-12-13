import { AppTypographySettings, DeviceTypographyConfig, FontRoleStyle } from '../types';

export interface KhmerGoogleFontDef {
  family: string;
  labelKm: string;
  category: 'Sans-Serif' | 'Serif' | 'Moul / Title' | 'Display' | 'Handwriting';
  css2Spec: string;
}

/**
 * Complete catalog of all 27 Khmer-script fonts hosted on Google Fonts (fonts.google.com).
 * Each `css2Spec` matches Google Fonts CSS2 v2 valid axes/weights.
 */
export const KHMER_GOOGLE_FONTS: KhmerGoogleFontDef[] = [
  {
    family: 'Kantumruy Pro',
    labelKm: 'Kantumruy Pro (ទំនើប / UI ស្អាត)',
    category: 'Sans-Serif',
    css2Spec: 'Kantumruy+Pro:wght@300;400;500;600;700',
  },
  {
    family: 'Moul',
    labelKm: 'Moul (អក្សរមូល / ចំណងជើងផ្លូវការ)',
    category: 'Moul / Title',
    css2Spec: 'Moul',
  },
  {
    family: 'Battambang',
    labelKm: 'Battambang (បាត់ដំបង / អានច្បាស់)',
    category: 'Serif',
    css2Spec: 'Battambang:wght@400;700',
  },
  {
    family: 'Noto Sans Khmer',
    labelKm: 'Noto Sans Khmer (ទំនើប Google)',
    category: 'Sans-Serif',
    css2Spec: 'Noto+Sans+Khmer:wght@400;600;700',
  },
  {
    family: 'Noto Serif Khmer',
    labelKm: 'Noto Serif Khmer (សៀវភៅ Google)',
    category: 'Serif',
    css2Spec: 'Noto+Serif+Khmer:wght@400;600;700',
  },
  {
    family: 'Hanuman',
    labelKm: 'Hanuman (ហនុមាន / ឯកសារ)',
    category: 'Serif',
    css2Spec: 'Hanuman:wght@400;700',
  },
  {
    family: 'Siemreap',
    labelKm: 'Siemreap (សៀមរាប / អក្សរជ្រៀងស្អាត)',
    category: 'Sans-Serif',
    css2Spec: 'Siemreap',
  },
  {
    family: 'Koh Santepheap',
    labelKm: 'Koh Santepheap (កោះសន្តិភាព)',
    category: 'Serif',
    css2Spec: 'Koh+Santepheap:wght@400;700',
  },
  {
    family: 'Suwannaphum',
    labelKm: 'Suwannaphum (សុវណ្ណភូមិ)',
    category: 'Serif',
    css2Spec: 'Suwannaphum:wght@400;700',
  },
  {
    family: 'Nokora',
    labelKm: 'Nokora (នគរ / ក្រាស់ច្បាស់)',
    category: 'Sans-Serif',
    css2Spec: 'Nokora:wght@400;700',
  },
  {
    family: 'Kdam Thmor Pro',
    labelKm: 'Kdam Thmor Pro (ក្ដាមថ្មប្រូ)',
    category: 'Display',
    css2Spec: 'Kdam+Thmor+Pro',
  },
  {
    family: 'Konkhmer Sleokchher',
    labelKm: 'Konkhmer Sleokchher (កូនខ្មែរស្លឹកឈើ)',
    category: 'Display',
    css2Spec: 'Konkhmer+Sleokchher',
  },
  {
    family: 'Preahvihear',
    labelKm: 'Preahvihear (ព្រះវិហារ / ចំណងជើង)',
    category: 'Display',
    css2Spec: 'Preahvihear',
  },
  {
    family: 'Koulen',
    labelKm: 'Koulen (គូលែន / ចំណងជើងក្រាស់)',
    category: 'Display',
    css2Spec: 'Koulen',
  },
  {
    family: 'Angkor',
    labelKm: 'Angkor (អង្គរ / បុរាណ)',
    category: 'Display',
    css2Spec: 'Angkor',
  },
  {
    family: 'Bayon',
    labelKm: 'Bayon (បាយ័ន / ខ្ពស់ស្អាត)',
    category: 'Display',
    css2Spec: 'Bayon',
  },
  {
    family: 'Bokor',
    labelKm: 'Bokor (បូកគោ)',
    category: 'Display',
    css2Spec: 'Bokor',
  },
  {
    family: 'Chenla',
    labelKm: 'Chenla (ចេនឡា)',
    category: 'Display',
    css2Spec: 'Chenla',
  },
  {
    family: 'Content',
    labelKm: 'Content (អក្សរទូលាយអានស្រួល)',
    category: 'Serif',
    css2Spec: 'Content',
  },
  {
    family: 'Dangrek',
    labelKm: 'Dangrek (ដងរែក)',
    category: 'Display',
    css2Spec: 'Dangrek',
  },
  {
    family: 'Fasthand',
    labelKm: 'Fasthand (អក្សរដៃរហ័ស)',
    category: 'Handwriting',
    css2Spec: 'Fasthand',
  },
  {
    family: 'Freehand',
    labelKm: 'Freehand (អក្សរដៃទន់)',
    category: 'Handwriting',
    css2Spec: 'Freehand',
  },
  {
    family: 'Khmer',
    labelKm: 'Khmer (អក្សរខ្មែរស្តង់ដារ)',
    category: 'Sans-Serif',
    css2Spec: 'Khmer',
  },
  {
    family: 'Metal',
    labelKm: 'Metal (អក្សរជ្រុង)',
    category: 'Display',
    css2Spec: 'Metal',
  },
  {
    family: 'Moulpali',
    labelKm: 'Moulpali (មូលបាលី)',
    category: 'Moul / Title',
    css2Spec: 'Moulpali',
  },
  {
    family: 'Odor Mean Chey',
    labelKm: 'Odor Mean Chey (ឧត្តរមានជ័យ)',
    category: 'Serif',
    css2Spec: 'Odor+Mean+Chey',
  },
  {
    family: 'Taprom',
    labelKm: 'Taprom (តាព្រហ្ម)',
    category: 'Display',
    css2Spec: 'Taprom',
  },
];

export const ALL_KHMER_GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?' +
  KHMER_GOOGLE_FONTS.map((f) => `family=${f.css2Spec}`).join('&') +
  '&display=swap';

export const DEFAULT_APP_TYPOGRAPHY: AppTypographySettings = {
  pc: {
    h1: { fontFamily: 'Moul', fontSizePx: 20 },
    h2: { fontFamily: 'Kantumruy Pro', fontSizePx: 15 },
    normal: { fontFamily: 'Kantumruy Pro', fontSizePx: 14 },
  },
  mobile: {
    h1: { fontFamily: 'Moul', fontSizePx: 17 },
    h2: { fontFamily: 'Kantumruy Pro', fontSizePx: 14 },
    normal: { fontFamily: 'Kantumruy Pro', fontSizePx: 13 },
  },
};

function clampPx(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeRoleStyle(
  raw: Partial<FontRoleStyle> | undefined,
  fallback: FontRoleStyle,
  minPx: number,
  maxPx: number
): FontRoleStyle {
  const family =
    typeof raw?.fontFamily === 'string' && raw.fontFamily.trim()
      ? raw.fontFamily.trim()
      : fallback.fontFamily;
  return {
    fontFamily: family,
    fontSizePx: clampPx(raw?.fontSizePx, fallback.fontSizePx, minPx, maxPx),
  };
}

function normalizeDeviceTypography(
  raw: Partial<DeviceTypographyConfig> | undefined,
  fallback: DeviceTypographyConfig
): DeviceTypographyConfig {
  return {
    h1: normalizeRoleStyle(raw?.h1, fallback.h1, 12, 42),
    h2: normalizeRoleStyle(raw?.h2, fallback.h2, 11, 32),
    normal: normalizeRoleStyle(raw?.normal, fallback.normal, 10, 22),
  };
}

export function normalizeAppTypography(
  raw?: Partial<AppTypographySettings> | null
): AppTypographySettings {
  return {
    pc: normalizeDeviceTypography(raw?.pc, DEFAULT_APP_TYPOGRAPHY.pc),
    mobile: normalizeDeviceTypography(raw?.mobile, DEFAULT_APP_TYPOGRAPHY.mobile),
  };
}

function quoteFontFamily(family: string): string {
  const clean = family.replace(/["'\\]/g, '').trim() || 'Kantumruy Pro';
  return `"${clean}"`;
}

export function ensureKhmerFontsLoaded(families: string[], loadAllCatalog = false): void {
  if (typeof document === 'undefined') return;

  if (loadAllCatalog) {
    const id = 'ks-gfont-all-khmer';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = ALL_KHMER_GOOGLE_FONTS_URL;
      document.head.appendChild(link);
    }
    return;
  }

  const wanted = Array.from(new Set(families.map((f) => f.trim()).filter(Boolean)));
  const specs = wanted
    .map((fam) => KHMER_GOOGLE_FONTS.find((g) => g.family === fam)?.css2Spec)
    .filter((s): s is string => Boolean(s));
  if (specs.length === 0) return;

  const id = 'ks-gfont-active-khmer';
  const href = `https://fonts.googleapis.com/css2?${specs
    .map((s) => `family=${s}`)
    .join('&')}&display=swap`;
  let existing = document.getElementById(id) as HTMLLinkElement | null;
  if (!existing) {
    existing = document.createElement('link');
    existing.id = id;
    existing.rel = 'stylesheet';
    document.head.appendChild(existing);
  }
  if (existing.href !== href) {
    existing.href = href;
  }
}

export function applyTypographyCssVariables(raw?: AppTypographySettings | null): void {
  if (typeof document === 'undefined') return;
  const typo = normalizeAppTypography(raw);
  const root = document.documentElement.style;

  root.setProperty('--ks-pc-h1-font', quoteFontFamily(typo.pc.h1.fontFamily));
  root.setProperty('--ks-pc-h1-size', `${typo.pc.h1.fontSizePx}px`);
  root.setProperty('--ks-pc-h2-font', quoteFontFamily(typo.pc.h2.fontFamily));
  root.setProperty('--ks-pc-h2-size', `${typo.pc.h2.fontSizePx}px`);
  root.setProperty('--ks-pc-normal-font', quoteFontFamily(typo.pc.normal.fontFamily));
  root.setProperty('--ks-pc-normal-size', `${typo.pc.normal.fontSizePx}px`);
  root.setProperty(
    '--ks-pc-normal-scale',
    String(Math.max(0.75, Math.min(1.5, typo.pc.normal.fontSizePx / 14)).toFixed(3))
  );

  root.setProperty('--ks-mobile-h1-font', quoteFontFamily(typo.mobile.h1.fontFamily));
  root.setProperty('--ks-mobile-h1-size', `${typo.mobile.h1.fontSizePx}px`);
  root.setProperty('--ks-mobile-h2-font', quoteFontFamily(typo.mobile.h2.fontFamily));
  root.setProperty('--ks-mobile-h2-size', `${typo.mobile.h2.fontSizePx}px`);
  root.setProperty('--ks-mobile-normal-font', quoteFontFamily(typo.mobile.normal.fontFamily));
  root.setProperty('--ks-mobile-normal-size', `${typo.mobile.normal.fontSizePx}px`);
  root.setProperty(
    '--ks-mobile-normal-scale',
    String(Math.max(0.75, Math.min(1.5, typo.mobile.normal.fontSizePx / 13)).toFixed(3))
  );

  ensureKhmerFontsLoaded([
    typo.pc.h1.fontFamily,
    typo.pc.h2.fontFamily,
    typo.pc.normal.fontFamily,
    typo.mobile.h1.fontFamily,
    typo.mobile.h2.fontFamily,
    typo.mobile.normal.fontFamily,
  ]);
}
