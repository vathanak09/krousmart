import { buildElementProxyUrl } from '../_lib/elementProxy.js';
import {
  assertSameOrigin,
  getSupabaseAdmin,
  jsonError,
  verifyLiveStaffSession,
} from '../_lib/staffServer.js';

const TABLE = 'print_templates';
const OWNER_SCOPE = 'school';
const MAX_SNAPSHOT_BYTES = 262_144; // 256 KB
const MAX_BULK_BATCH = 50;
const MAX_ID_LEN = 100;
const MAX_NAME_LEN = 120;
const MAX_DOC_TYPE_LEN = 80;
const SAFE_DOC_TYPE_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const DATA_IMAGE_RE = /data\s*:\s*image\//i;

/** Exact key whitelist matching extractTemplateSnapshot() in src/utils/printConfig.ts */
export const TEMPLATE_SNAPSHOT_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'paperSize',
  'orientation',
  'columnMode',
  'splitAt',
  'marginTopMm',
  'marginBottomMm',
  'marginLeftMm',
  'marginRightMm',
  'scalePct',
  'autoFitWidth',
  'fitMode',
  'titleFont',
  'titleSizePt',
  'titleColor',
  'headerFont',
  'headerSizePt',
  'bodyFont',
  'bodySizePt',
  'bodyBold',
  'lineHeight',
  'letterSpacingPx',
  'textAlign',
  'cellPaddingY',
  'cellPaddingX',
  'borderWidthPx',
  'borderColor',
  'nameColMinPx',
  'verticalHeaders',
  'showSchoolRank',
  'colorMode',
  'transparentReportBg',
  'showTeacherPhone',
  'showPrincipalDate',
  'deptLine1',
  'deptLine2',
  'schoolLine3',
  'mottoLine1',
  'mottoLine2',
  'placeName',
  'principalNameOverride',
  'principalApprovalLine',
  'principalRoleLabel',
  'colStyles',
  'rowStyles',
  'cellStyles',
  'tableStyles',
  'regionStyles',
  'tableSheet',
  'textboxes',
  'elements',
  'charts',
  'customVars',
  'manualPageBreaks',
  'honorRollConfig',
  'pageNumberConfig',
]);

const ALLOWED_RICH_TAGS: ReadonlySet<string> = new Set([
  'span',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'br',
  'div',
  'p',
  'font',
]);

const ALLOWED_RICH_STYLE_PROPS: ReadonlySet<string> = new Set([
  'font-family',
  'font-size',
  'color',
  'background-color',
  'font-weight',
  'font-style',
  'text-decoration',
  'line-height',
  'letter-spacing',
  'text-align',
  'vertical-align',
  'height',
  'margin-top',
  'margin-bottom',
  'padding-top',
  'padding-bottom',
  'display',
]);

const DANGEROUS_STYLE_VALUE_RE = /url\s*\(|expression\s*\(|javascript\s*:|vbscript\s*:|@import|data\s*:|<|>/i;
const DANGEROUS_PAIRED_TAG_RE = /<(script|style|iframe|object|embed|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const DANGEROUS_SINGLE_TAG_RE = /<\/?(?:script|style|iframe|object|embed|svg)\b[^>]*\/?>/gi;
const HTML_TAG_TOKEN_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)(\s[^>]*)?>/g;
const ATTR_STYLE_RE = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const ATTR_COLOR_RE = /\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const ATTR_FACE_RE = /\bface\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const ATTR_SIZE_RE = /\bsize\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

const LEGACY_FONT_SIZE_PT: Record<string, string> = {
  '1': '7.5pt',
  '2': '9pt',
  '3': '10.5pt',
  '4': '12pt',
  '5': '15pt',
  '6': '18pt',
  '7': '24pt',
};

const CHART_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'id',
  'title',
  'label',
  'type',
  'dataSource',
  'genderScope',
  'paletteId',
  'customColors',
  'showTitle',
  'showLegend',
  'legendPosition',
  'showValues',
  'showPercentages',
  'showGridlines',
  'showAxisLabels',
  'khmerDigits',
  'donutCenterMode',
  'barRadiusPx',
  'donutThicknessPct',
  'fontFamily',
  'fontSizePt',
  'bgColor',
  'bgOpacity',
  'borderColor',
  'borderWidthPx',
  'strokeStyle',
  'borderRadiusPx',
  'shadow',
  'opacity',
  'xPct',
  'yPct',
  'widthPct',
  'heightPct',
  'rotationDeg',
  'zIndex',
  'wrapLayer',
  'anchor',
  'offsetYPx',
  'locked',
  'hidden',
  'autoHideInPrint',
  'manualPoints',
]);

const CHART_TYPE_ALLOWLIST: ReadonlySet<string> = new Set([
  'bar',
  'grouped_bar',
  'hbar',
  'pie',
  'donut',
]);
const CHART_SOURCE_ALLOWLIST: ReadonlySet<string> = new Set([
  'grades',
  'grades_percent',
  'pass_fail',
  'gender',
  'subject_avg',
  'manual',
]);
const CHART_GENDER_SCOPE_ALLOWLIST: ReadonlySet<string> = new Set([
  'total_vs_female',
  'male_vs_female',
  'total',
  'female',
  'male',
]);
const CHART_PALETTE_ALLOWLIST: ReadonlySet<string> = new Set([
  'official',
  'emerald',
  'ocean',
  'sunset',
  'violet',
  'bw_pattern',
]);
const CHART_LEGEND_POS_ALLOWLIST: ReadonlySet<string> = new Set(['bottom', 'top', 'right']);
const CHART_DONUT_MODE_ALLOWLIST: ReadonlySet<string> = new Set(['pass_rate', 'total', 'female_pct', 'none']);
const CHART_STROKE_STYLE_ALLOWLIST: ReadonlySet<string> = new Set(['solid', 'dashed', 'dotted', 'double']);
const CHART_SHADOW_ALLOWLIST: ReadonlySet<string> = new Set(['none', 'soft', 'strong']);
const CHART_COLOR_RE = /^(transparent|#[0-9a-f]{3,8})$/i;

function sanitizeChartText(raw: unknown, maxLen = 120): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, maxLen);
}

function clampChartNumber(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeChartColor(raw: unknown, fallback: string): string {
  const s = String(raw ?? '').trim();
  return CHART_COLOR_RE.test(s) ? s : fallback;
}

function sanitizePrintChartItem(raw: Record<string, unknown>, idx: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!CHART_ALLOWED_KEYS.has(k) || v === undefined) continue;
    out[k] = v;
  }

  const safeId = sanitizeChartText(out.id, 80) || `cht_${idx + 1}`;
  const safeTitle = sanitizeChartText(out.title, 120) || 'ក្រាបស្ថិតិលទ្ធផល';
  const safeLabel = out.label !== undefined ? sanitizeChartText(out.label, 120) : undefined;
  const safeFontFamily = sanitizeChartText(out.fontFamily, 120) || 'Kantumruy Pro';

  const safeCustomColors = Array.isArray(out.customColors)
    ? out.customColors
        .slice(0, 12)
        .filter((c): c is string => typeof c === 'string' && CHART_COLOR_RE.test(c.trim()))
        .map((c) => c.trim())
    : undefined;

  const safeManualPoints = Array.isArray(out.manualPoints)
    ? out.manualPoints
        .filter((pt): pt is Record<string, unknown> => Boolean(pt && typeof pt === 'object' && !Array.isArray(pt)))
        .slice(0, 20)
        .map((pt, ptIdx) => {
          const clean: Record<string, unknown> = {
            label: sanitizeChartText(pt.label, 120) || `ធាតុ ${ptIdx + 1}`,
            value: clampChartNumber(pt.value, -1_000_000, 1_000_000, 0),
          };
          if (pt.value2 !== undefined && pt.value2 !== null && Number.isFinite(Number(pt.value2))) {
            clean.value2 = clampChartNumber(pt.value2, -1_000_000, 1_000_000, 0);
          }
          if (typeof pt.color === 'string' && CHART_COLOR_RE.test(pt.color.trim())) {
            clean.color = pt.color.trim();
          }
          return clean;
        })
    : undefined;

  const anchor = out.anchor === 'page' ? 'page' : 'after_table';
  const result: Record<string, unknown> = {
    id: safeId,
    title: safeTitle,
    ...(safeLabel ? { label: safeLabel } : {}),
    type: CHART_TYPE_ALLOWLIST.has(String(out.type)) ? String(out.type) : 'bar',
    dataSource: CHART_SOURCE_ALLOWLIST.has(String(out.dataSource)) ? String(out.dataSource) : 'grades',
    genderScope: CHART_GENDER_SCOPE_ALLOWLIST.has(String(out.genderScope))
      ? String(out.genderScope)
      : 'total_vs_female',
    paletteId: CHART_PALETTE_ALLOWLIST.has(String(out.paletteId)) ? String(out.paletteId) : 'official',
    ...(safeCustomColors && safeCustomColors.length > 0 ? { customColors: safeCustomColors } : {}),
    showTitle: out.showTitle !== false,
    showLegend: out.showLegend !== false,
    legendPosition: CHART_LEGEND_POS_ALLOWLIST.has(String(out.legendPosition))
      ? String(out.legendPosition)
      : 'bottom',
    showValues: out.showValues !== false,
    showPercentages: Boolean(out.showPercentages),
    showGridlines: out.showGridlines !== false,
    showAxisLabels: out.showAxisLabels !== false,
    khmerDigits: Boolean(out.khmerDigits),
    donutCenterMode: CHART_DONUT_MODE_ALLOWLIST.has(String(out.donutCenterMode))
      ? String(out.donutCenterMode)
      : 'pass_rate',
    barRadiusPx: Math.round(clampChartNumber(out.barRadiusPx, 0, 20, 4)),
    donutThicknessPct: Math.round(clampChartNumber(out.donutThicknessPct, 15, 75, 42)),
    fontFamily: safeFontFamily,
    fontSizePt: Number(clampChartNumber(out.fontSizePt, 6, 20, 8.5).toFixed(1)),
    bgColor: sanitizeChartColor(out.bgColor, '#ffffff'),
    bgOpacity: Math.round(clampChartNumber(out.bgOpacity, 0, 100, 96)),
    borderColor: sanitizeChartColor(out.borderColor, '#cbd5e1'),
    borderWidthPx: Number(clampChartNumber(out.borderWidthPx, 0, 6, 1).toFixed(1)),
    strokeStyle: CHART_STROKE_STYLE_ALLOWLIST.has(String(out.strokeStyle))
      ? String(out.strokeStyle)
      : 'solid',
    borderRadiusPx: Math.round(clampChartNumber(out.borderRadiusPx, 0, 32, 8)),
    shadow: CHART_SHADOW_ALLOWLIST.has(String(out.shadow))
      ? String(out.shadow)
      : 'none',
    opacity: Number(clampChartNumber(out.opacity, 0.1, 1, 1).toFixed(2)),
    xPct: Number(clampChartNumber(out.xPct, -20, 98, 2).toFixed(2)),
    yPct: Number(clampChartNumber(out.yPct, -20, 145, 70).toFixed(2)),
    widthPct: Number(clampChartNumber(out.widthPct, 14, 100, 48).toFixed(2)),
    heightPct: Number(clampChartNumber(out.heightPct, 12, 90, 26).toFixed(2)),
    rotationDeg: Number(clampChartNumber(out.rotationDeg, -180, 180, 0).toFixed(1)),
    zIndex: Math.round(clampChartNumber(out.zIndex, 1, 200, 16)),
    wrapLayer: out.wrapLayer === 'behind' ? 'behind' : 'front',
    anchor,
    ...(out.offsetYPx !== undefined
      ? { offsetYPx: Number(clampChartNumber(out.offsetYPx, 0, 2000, 12).toFixed(1)) }
      : anchor === 'after_table'
      ? { offsetYPx: 12 }
      : {}),
    locked: Boolean(out.locked),
    hidden: Boolean(out.hidden),
    autoHideInPrint: Boolean(out.autoHideInPrint),
    ...(safeManualPoints && safeManualPoints.length > 0 ? { manualPoints: safeManualPoints } : {}),
  };
  return result;
}

interface TemplateDbRow {
  teacher_id: string;
  owner_scope: string;
  id: string;
  name: string;
  doc_type: string;
  snapshot: Record<string, unknown>;
  is_default: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ApiPrintTemplate {
  id: string;
  name: string;
  docType: string;
  snapshot: Record<string, unknown>;
  isDefault: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

type AuthOutcome =
  | { kind: 'ok'; ownerTeacherId: string; isAdmin: boolean; createdBy: string }
  | { kind: 'unauthorized' }
  | { kind: 'forbidden' };

const SELECT_COLUMNS =
  'id, name, doc_type, snapshot, is_default, created_by, created_at, updated_at, deleted_at';

function isMissingTableErr(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('does not exist') && msg.includes(TABLE))
  );
}

function isSafeRichStyleValue(prop: string, val: string): boolean {
  const v = val.trim();
  if (!v || v.length > 140) return false;
  if (DANGEROUS_STYLE_VALUE_RE.test(v)) return false;
  if (prop === 'font-family') return /^[a-zA-Z0-9\s,'"_.-]+$/.test(v);
  if (
    prop === 'font-size' ||
    prop === 'height' ||
    prop === 'margin-top' ||
    prop === 'margin-bottom' ||
    prop === 'padding-top' ||
    prop === 'padding-bottom' ||
    prop === 'letter-spacing'
  ) {
    return /^-?\d+(\.\d+)?(px|pt|em|rem|%)?$/.test(v);
  }
  if (prop === 'line-height') return /^(normal|\d+(\.\d+)?(px|pt|em|%)?)$/.test(v);
  if (prop === 'color' || prop === 'background-color') {
    return /^(transparent|inherit|#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(v);
  }
  if (prop === 'font-weight') return /^(normal|bold|bolder|lighter|[1-9]00)$/i.test(v);
  if (prop === 'font-style') return /^(normal|italic|oblique)$/i.test(v);
  if (prop === 'text-decoration') {
    return /^(none|underline|line-through|underline line-through|line-through underline)$/i.test(v);
  }
  if (prop === 'text-align') return /^(left|center|right|justify)$/i.test(v);
  if (prop === 'vertical-align') return /^(baseline|super|sub|middle|top|bottom)$/i.test(v);
  if (prop === 'display') return /^(inline|block|inline-block)$/i.test(v);
  return false;
}

function sanitizeInlineStyleServer(rawStyle: string): string {
  const safeParts = new Map<string, string>();
  rawStyle.split(';').forEach((decl) => {
    const colon = decl.indexOf(':');
    if (colon <= 0) return;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    let val = decl.slice(colon + 1).trim();
    if (prop === 'font-family') val = val.replace(/"/g, "'");
    if (ALLOWED_RICH_STYLE_PROPS.has(prop) && isSafeRichStyleValue(prop, val)) {
      safeParts.set(prop, val);
    }
  });
  const out: string[] = [];
  safeParts.forEach((v, k) => out.push(`${k}: ${v}`));
  return out.join('; ');
}

function decodeHtmlAttrValue(m: RegExpExecArray | null): string {
  if (!m) return '';
  return (m[1] ?? m[2] ?? m[3] ?? '').trim();
}

/**
 * Pure Node HTML sanitizer for print textbox `richHtml`.
 * Strips script/style/iframe/object/embed/svg blocks, event handlers (on*=),
 * javascript:/vbscript:/expression()/url()/@import, and disallowed tags/attributes.
 */
export function sanitizeRichHtmlServer(rawHtml: string): string {
  if (!rawHtml) return '';
  let clean = String(rawHtml).replace(/\0/g, '').replace(/<!--[\s\S]*?-->/g, '');

  // Repeatedly strip dangerous element blocks to defeat nested tag obfuscation
  for (let i = 0; i < 6; i++) {
    const next = clean
      .replace(DANGEROUS_PAIRED_TAG_RE, '')
      .replace(DANGEROUS_SINGLE_TAG_RE, '');
    if (next === clean) break;
    clean = next;
  }

  clean = clean.replace(HTML_TAG_TOKEN_RE, (_full, slash: string, rawTag: string, rawAttrs?: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_RICH_TAGS.has(tag)) return '';
    const isClosing = slash === '/';
    const outTag = tag === 'font' ? 'span' : tag;
    if (isClosing) {
      return outTag === 'br' ? '' : `</${outTag}>`;
    }
    if (outTag === 'br') return '<br>';

    const attrs = rawAttrs || '';
    const styleMap = new Map<string, string>();
    const rawStyle = decodeHtmlAttrValue(ATTR_STYLE_RE.exec(attrs));
    if (rawStyle) {
      sanitizeInlineStyleServer(rawStyle)
        .split(';')
        .forEach((part) => {
          const idx = part.indexOf(':');
          if (idx > 0) {
            styleMap.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
          }
        });
    }

    if (tag === 'font') {
      const fColor = decodeHtmlAttrValue(ATTR_COLOR_RE.exec(attrs));
      const fFace = decodeHtmlAttrValue(ATTR_FACE_RE.exec(attrs)).replace(/["';]/g, '').trim();
      const fSize = decodeHtmlAttrValue(ATTR_SIZE_RE.exec(attrs));
      if (fColor && isSafeRichStyleValue('color', fColor)) styleMap.set('color', fColor);
      if (fFace && isSafeRichStyleValue('font-family', fFace)) styleMap.set('font-family', fFace);
      if (fSize && LEGACY_FONT_SIZE_PT[fSize]) styleMap.set('font-size', LEGACY_FONT_SIZE_PT[fSize]);
    }

    const serializedParts: string[] = [];
    styleMap.forEach((v, k) => serializedParts.push(`${k}: ${v}`));
    const styleAttr =
      serializedParts.length > 0
        ? ` style="${serializedParts.join('; ').replace(/"/g, '&quot;')}"`
        : '';
    return `<${outTag}${styleAttr}>`;
  });

  // Final defense: scrub any leftover unclosed dangerous opening tag markers
  clean = clean.replace(/<\s*(?:script|style|iframe|object|embed|svg)\b/gi, '&lt;blocked');
  return clean;
}

function containsDataImageUrl(value: unknown, depth = 0): boolean {
  if (depth > 16 || value === null || value === undefined) return false;
  if (typeof value === 'string') {
    return DATA_IMAGE_RE.test(value);
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsDataImageUrl(item, depth + 1));
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DATA_IMAGE_RE.test(k) || containsDataImageUrl(v, depth + 1)) return true;
    }
  }
  return false;
}

export type SanitizeSnapshotResult =
  | { ok: true; snapshot: Record<string, unknown>; byteLength: number }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Pure Node snapshot validator & sanitizer:
 * - Whitelists strictly extractTemplateSnapshot() keys
 * - Rejects data:image/ base64 strings anywhere in snapshot (400)
 * - Enforces <= 256 KB UTF-8 JSON byte cap (413)
 * - Sanitizes textboxes[].richHtml
 * - Strips ephemeral elements[].proxyUrl before storage
 */
export function sanitizeTemplateSnapshot(raw: unknown): SanitizeSnapshotResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'ទិន្នន័យ snapshot មិនត្រឹមត្រូវទេ។' };
  }

  let rawJson: string;
  try {
    rawJson = JSON.stringify(raw);
  } catch {
    return { ok: false, status: 400, error: 'មិនអាចអាន JSON snapshot បានទេ។' };
  }
  if (Buffer.byteLength(rawJson, 'utf8') > MAX_SNAPSHOT_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'ទំហំគំរូធំពេក (អតិបរមា 256 KB)។ សូមកាត់បន្ថយទិន្នន័យឬប្រើ R2 Element។',
    };
  }

  const src = raw as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (!TEMPLATE_SNAPSHOT_ALLOWED_KEYS.has(k) || v === undefined) continue;
    cleaned[k] = v;
  }

  if (containsDataImageUrl(cleaned)) {
    return {
      ok: false,
      status: 400,
      error: 'គំរូ Cloud មិនអនុញ្ញាតឱ្យមានរូបភាព base64 (data:image/) ទេ។ សូមប្រើ R2 Library ជំនួស។',
    };
  }

  for (const key of [
    'deptLine1',
    'deptLine2',
    'schoolLine3',
    'mottoLine1',
    'mottoLine2',
    'placeName',
    'principalNameOverride',
  ] as const) {
    if (!(key in cleaned)) continue;
    if (typeof cleaned[key] !== 'string') {
      delete cleaned[key];
      continue;
    }
    cleaned[key] = (cleaned[key] as string).replace(/[\x00-\x1f\x7f]/g, '').slice(0, 200);
  }

  if (Array.isArray(cleaned.textboxes)) {
    cleaned.textboxes = cleaned.textboxes
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
      .map((tb) => {
        const next: Record<string, unknown> = { ...tb };
        if (typeof next.richHtml === 'string') {
          next.richHtml = sanitizeRichHtmlServer(next.richHtml);
        }
        return next;
      });
  }

  if (Array.isArray(cleaned.elements)) {
    cleaned.elements = cleaned.elements
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
      .map((el) => {
        const next: Record<string, unknown> = { ...el };
        delete next.proxyUrl;
        if (next.anchor !== undefined) {
          next.anchor = next.anchor === 'after_table' ? 'after_table' : 'page';
        }
        if (next.offsetYPx !== undefined) {
          next.offsetYPx = Number(clampChartNumber(next.offsetYPx, 0, 2000, 12).toFixed(1));
        } else if (next.anchor === 'after_table') {
          next.offsetYPx = 12;
        }
        return next;
      });
  }

  if (cleaned.pageNumberConfig !== undefined) {
    const rawPn = cleaned.pageNumberConfig;
    if (!rawPn || typeof rawPn !== 'object' || Array.isArray(rawPn)) {
      delete cleaned.pageNumberConfig;
    } else {
      const pn = rawPn as Record<string, unknown>;
      cleaned.pageNumberConfig = {
        enabled: Boolean(pn.enabled),
        format: pn.format === 'short' ? 'short' : 'full',
        align: pn.align === 'left' || pn.align === 'center' ? pn.align : 'right',
        khmerDigits: Boolean(pn.khmerDigits),
        fontSizePt: Number(clampChartNumber(pn.fontSizePt, 6, 16, 8).toFixed(1)),
      };
    }
  }

  if (Array.isArray(cleaned.charts)) {
    cleaned.charts = cleaned.charts
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
      .slice(0, 20)
      .map((ch, idx) => sanitizePrintChartItem(ch, idx));
  } else if (cleaned.charts !== undefined) {
    delete cleaned.charts;
  }

  if (cleaned.honorRollConfig !== undefined) {
    const rawHr = cleaned.honorRollConfig;
    if (!rawHr || typeof rawHr !== 'object' || Array.isArray(rawHr)) {
      delete cleaned.honorRollConfig;
    } else {
      const hr = rawHr as Record<string, unknown>;
      const validThemes = new Set([
        'rumduol',
        'prasat',
        'victory_laurel',
        'touk_ngo',
        'lotus',
        'krama',
        'palm_tree',
      ]);
      const theme = typeof hr.theme === 'string' && validThemes.has(hr.theme) ? hr.theme : 'rumduol';
      const frameMode =
        hr.frameMode === 'r2_only' || hr.frameMode === 'none' ? hr.frameMode : 'builtin';
      const rankLimit =
        hr.rankLimit === 10 || hr.rankLimit === 'all_passed' ? hr.rankLimit : 5;
      const emptyPhotoStyle = hr.emptyPhotoStyle === 'avatar' ? 'avatar' : 'placeholder';
      cleaned.honorRollConfig = {
        theme,
        showPhoto: hr.showPhoto !== false,
        rankLimit,
        emptyPhotoStyle,
        showAverage: hr.showAverage !== false,
        showScore: Boolean(hr.showScore),
        frameMode,
      };
    }
  }

  const finalJson = JSON.stringify(cleaned);
  const byteLength = Buffer.byteLength(finalJson, 'utf8');
  if (byteLength > MAX_SNAPSHOT_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'ទំហំគំរូធំពេក (អតិបរមា 256 KB)។',
    };
  }

  return { ok: true, snapshot: JSON.parse(finalJson) as Record<string, unknown>, byteLength };
}

export function attachFreshElementProxyUrls(
  snapshot: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return {};
  if (!Array.isArray(snapshot.elements)) return snapshot;
  return {
    ...snapshot,
    elements: snapshot.elements.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
      const el = item as Record<string, unknown>;
      const next: Record<string, unknown> = { ...el };
      delete next.proxyUrl;
      if (typeof el.assetKey === 'string' && el.assetKey.trim()) {
        const freshProxy = buildElementProxyUrl(el.assetKey.trim());
        if (freshProxy) next.proxyUrl = freshProxy;
      }
      return next;
    }),
  };
}

function formatDbRow(row: TemplateDbRow): ApiPrintTemplate {
  return {
    id: row.id,
    name: row.name,
    docType: row.doc_type,
    snapshot: attachFreshElementProxyUrls(row.snapshot),
    isDefault: Boolean(row.is_default),
    createdBy: row.created_by || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at || null,
  };
}

function normalizeId(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s || s.length > MAX_ID_LEN) return null;
  if (/[\x00-\x1f\x7f]/.test(s)) return null;
  return s;
}

function normalizeName(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  return s.slice(0, MAX_NAME_LEN);
}

function normalizeDocType(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s || s.length > MAX_DOC_TYPE_LEN || !SAFE_DOC_TYPE_RE.test(s)) return null;
  return s;
}

function parseIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ms = Date.parse(raw.trim());
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

async function resolveAuth(request: Request): Promise<AuthOutcome> {
  const authHeader = request.headers.get('authorization') || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data, error } = await supabase.auth.getUser(bearerMatch[1].trim());
      if (!error && data?.user?.id) {
        return {
          kind: 'ok',
          ownerTeacherId: data.user.id,
          isAdmin: true,
          createdBy: `admin:${data.user.id}`,
        };
      }
    }
  }

  const ctx = await verifyLiveStaffSession(request);
  if (!ctx) return { kind: 'unauthorized' };
  if (ctx.payload.role !== 'teacher') {
    return { kind: 'forbidden' };
  }
  return {
    kind: 'ok',
    ownerTeacherId: ctx.payload.ownerTeacherId,
    isAdmin: false,
    createdBy: `teacher:${ctx.payload.accountId}`,
  };
}

function authErrorResponse(outcome: Exclude<AuthOutcome, { kind: 'ok' }>): Response {
  if (outcome.kind === 'forbidden') {
    return jsonError('មុខងារគំរូ Cloud សម្រាប់តែ Admin និងគ្រូបង្រៀនប៉ុណ្ណោះ។', 403, {
      'Cache-Control': 'no-store',
    });
  }
  return jsonError('សូមចូលប្រើប្រាស់ម្ដងទៀត។', 401, {
    'Cache-Control': 'no-store',
  });
}

function requireSupabaseAdmin() {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  return supabase;
}

export async function GET(request: Request): Promise<Response> {
  const auth = await resolveAuth(request);
  if (auth.kind !== 'ok') return authErrorResponse(auth);

  const supabase = requireSupabaseAdmin();
  if (!supabase) return jsonError('Database is not configured.', 503, { 'Cache-Control': 'no-store' });

  const url = new URL(request.url);
  const sinceRaw = url.searchParams.get('since');
  let sinceIso: string | null = null;
  if (sinceRaw !== null && sinceRaw.trim() !== '') {
    sinceIso = parseIsoTimestamp(sinceRaw);
    if (!sinceIso) {
      return jsonError('Invalid since timestamp.', 400, { 'Cache-Control': 'no-store' });
    }
  }

  const serverTime = new Date().toISOString();

  try {
    let query = supabase
      .from(TABLE)
      .select(SELECT_COLUMNS)
      .eq('teacher_id', auth.ownerTeacherId)
      .eq('owner_scope', OWNER_SCOPE)
      .order('updated_at', { ascending: false })
      .limit(500);

    if (sinceIso) {
      query = query.gte('updated_at', sinceIso);
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: true, missingTable: true, templates: [], serverTime },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    const templates = ((data || []) as TemplateDbRow[]).map(formatDbRow);
    return Response.json(
      { ok: true, missingTable: false, templates, serverTime },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load print templates';
    console.error('GET /api/staff/templates failed:', msg);
    return jsonError(`មិនអាចទាញគំរូពី Cloud បានទេ៖ ${msg}`, 500, {
      'Cache-Control': 'no-store',
    });
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!assertSameOrigin(request)) {
    return jsonError('Invalid request origin', 403);
  }

  const auth = await resolveAuth(request);
  if (auth.kind !== 'ok') return authErrorResponse(auth);

  const supabase = requireSupabaseAdmin();
  if (!supabase) return jsonError('Database is not configured.', 503, { 'Cache-Control': 'no-store' });

  let body: {
    action?: string;
    id?: unknown;
    name?: unknown;
    docType?: unknown;
    snapshot?: unknown;
    clientUpdatedAt?: unknown;
    updatedAt?: unknown;
    template?: {
      id?: unknown;
      name?: unknown;
      docType?: unknown;
      snapshot?: unknown;
      clientUpdatedAt?: unknown;
      updatedAt?: unknown;
    };
    templates?: Array<{
      id?: unknown;
      name?: unknown;
      docType?: unknown;
      snapshot?: unknown;
      clientUpdatedAt?: unknown;
      updatedAt?: unknown;
    }>;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError('ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវទេ។', 400);
  }

  const serverTime = new Date().toISOString();

  // Case 1: 1-click Bulk Upsert (migration from localStorage to Cloud)
  if (body?.action === 'bulk_upsert') {
    const rawList = body.templates;
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return jsonError('មិនមានគំរូសម្រាប់ Upload ទេ។', 400);
    }
    if (rawList.length > MAX_BULK_BATCH) {
      return jsonError(`អាច Upload ម្តងបានច្រើនបំផុត ${MAX_BULK_BATCH} គំរូប៉ុណ្ណោះ។`, 400);
    }

    const deduped = new Map<
      string,
      {
        id: string;
        name: string;
        docType: string;
        snapshot: Record<string, unknown>;
        clientUpdatedAt: string | null;
      }
    >();

    for (const item of rawList) {
      const id = normalizeId(item?.id);
      const name = normalizeName(item?.name);
      const docType = normalizeDocType(item?.docType);
      if (!id || !name || !docType) {
        return jsonError('គំរូខ្លះខ្វះ id, name ឬ docType ត្រឹមត្រូវ។', 400);
      }
      const san = sanitizeTemplateSnapshot(item?.snapshot);
      if (!san.ok) {
        return jsonError(`«${name}»: ${san.error}`, san.status);
      }
      const clientUpdatedAt = parseIsoTimestamp(item?.clientUpdatedAt ?? item?.updatedAt);
      deduped.set(id, { id, name, docType, snapshot: san.snapshot, clientUpdatedAt });
    }

    const ids = Array.from(deduped.keys());

    try {
      const { data: existingRows, error: exErr } = await supabase
        .from(TABLE)
        .select(SELECT_COLUMNS)
        .eq('teacher_id', auth.ownerTeacherId)
        .eq('owner_scope', OWNER_SCOPE)
        .in('id', ids);

      if (exErr) {
        if (isMissingTableErr(exErr)) {
          return Response.json(
            { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
            { status: 200, headers: { 'Cache-Control': 'no-store' } }
          );
        }
        throw new Error(exErr.message);
      }

      const existingById = new Map<string, TemplateDbRow>(
        ((existingRows || []) as TemplateDbRow[]).map((r) => [r.id, r])
      );

      const skippedIds: string[] = [];
      const toUpsert: Array<{
        teacher_id: string;
        owner_scope: string;
        id: string;
        name: string;
        doc_type: string;
        snapshot: Record<string, unknown>;
        is_default: boolean;
        created_by: string;
        updated_at: string;
        deleted_at: null;
      }> = [];

      for (const item of deduped.values()) {
        const existing = existingById.get(item.id);
        if (existing) {
          // Never resurrect tombstoned rows during bulk upload
          if (existing.deleted_at !== null) {
            skippedIds.push(item.id);
            continue;
          }
          // Skip overwriting newer server rows (LWW)
          if (item.clientUpdatedAt) {
            const srvMs = Date.parse(existing.updated_at);
            const cliMs = Date.parse(item.clientUpdatedAt);
            if (Number.isFinite(srvMs) && Number.isFinite(cliMs) && srvMs > cliMs) {
              skippedIds.push(item.id);
              continue;
            }
          }
        }
        toUpsert.push({
          teacher_id: auth.ownerTeacherId,
          owner_scope: OWNER_SCOPE,
          id: item.id,
          name: item.name,
          doc_type: item.docType,
          snapshot: item.snapshot,
          is_default: existing ? Boolean(existing.is_default) : false,
          created_by: existing?.created_by || auth.createdBy,
          updated_at: serverTime,
          deleted_at: null,
        });
      }

      let savedRows: TemplateDbRow[] = [];
      if (toUpsert.length > 0) {
        const { data: upData, error: upErr } = await supabase
          .from(TABLE)
          .upsert(toUpsert, { onConflict: 'teacher_id,owner_scope,id' })
          .select(SELECT_COLUMNS);
        if (upErr) {
          if (isMissingTableErr(upErr)) {
            return Response.json(
              { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
              { status: 200, headers: { 'Cache-Control': 'no-store' } }
            );
          }
          throw new Error(upErr.message);
        }
        savedRows = (upData || []) as TemplateDbRow[];
      }

      return Response.json(
        {
          ok: true,
          missingTable: false,
          templates: savedRows.map(formatDbRow),
          skippedIds,
          serverTime,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bulk upload failed';
      console.error('POST /api/staff/templates bulk_upsert failed:', msg);
      return jsonError(`មិនអាច Upload គំរូទៅ Cloud បានទេ៖ ${msg}`, 500, {
        'Cache-Control': 'no-store',
      });
    }
  }

  // Case 2: Single Create / Upsert
  const src = body?.template && typeof body.template === 'object' ? body.template : body;
  const id = normalizeId(src?.id);
  const name = normalizeName(src?.name);
  const docType = normalizeDocType(src?.docType);
  if (!id || !name || !docType) {
    return jsonError('ខ្វះ id, ឈ្មោះគំរូ ឬប្រភេទរបាយការណ៍ត្រឹមត្រូវ។', 400);
  }
  const san = sanitizeTemplateSnapshot(src?.snapshot);
  if (!san.ok) {
    return jsonError(san.error, san.status);
  }

  try {
    const { data: existing, error: exErr } = await supabase
      .from(TABLE)
      .select(SELECT_COLUMNS)
      .eq('teacher_id', auth.ownerTeacherId)
      .eq('owner_scope', OWNER_SCOPE)
      .eq('id', id)
      .maybeSingle();

    if (exErr) {
      if (isMissingTableErr(exErr)) {
        return Response.json(
          { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(exErr.message);
    }

    const exRow = existing as TemplateDbRow | null;
    if (exRow && exRow.deleted_at !== null) {
      return Response.json(
        { ok: false, deleted: true, error: 'គំរូនេះត្រូវបានលុបរួចហើយនៅលើ Cloud។' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const row = {
      teacher_id: auth.ownerTeacherId,
      owner_scope: OWNER_SCOPE,
      id,
      name,
      doc_type: exRow ? exRow.doc_type : docType,
      snapshot: san.snapshot,
      is_default: exRow ? Boolean(exRow.is_default) : false,
      created_by: exRow?.created_by || auth.createdBy,
      updated_at: serverTime,
      deleted_at: null,
    };

    const { data, error } = await supabase
      .from(TABLE)
      .upsert(row, { onConflict: 'teacher_id,owner_scope,id' })
      .select(SELECT_COLUMNS)
      .single();

    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    return Response.json(
      { ok: true, missingTable: false, template: formatDbRow(data as TemplateDbRow), serverTime },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to save print template';
    console.error('POST /api/staff/templates failed:', msg);
    return jsonError(`មិនអាចរក្សាទុកគំរូទៅ Cloud បានទេ៖ ${msg}`, 500, {
      'Cache-Control': 'no-store',
    });
  }
}

export async function PATCH(request: Request): Promise<Response> {
  if (!assertSameOrigin(request)) {
    return jsonError('Invalid request origin', 403);
  }

  const auth = await resolveAuth(request);
  if (auth.kind !== 'ok') return authErrorResponse(auth);

  const supabase = requireSupabaseAdmin();
  if (!supabase) return jsonError('Database is not configured.', 503, { 'Cache-Control': 'no-store' });

  let body: {
    action?: string;
    id?: unknown;
    name?: unknown;
    docType?: unknown;
    isDefault?: unknown;
    snapshot?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError('ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវទេ។', 400);
  }

  const serverTime = new Date().toISOString();

  // Case 1: Set / clear Default template for a specific docType
  if (body?.action === 'set_default') {
    const docType = normalizeDocType(body.docType);
    if (!docType || docType === 'global') {
      return jsonError('ប្រភេទរបាយការណ៍មិនត្រឹមត្រូវសម្រាប់ Default Template។', 400);
    }
    const targetId = body.id === null || body.id === undefined || body.id === '' ? null : normalizeId(body.id);
    if (body.id !== null && body.id !== undefined && body.id !== '' && !targetId) {
      return jsonError('Invalid template id.', 400);
    }
    const wantDefault = body.isDefault !== false && targetId !== null;

    try {
      if (!wantDefault && targetId) {
        const { data, error } = await supabase
          .from(TABLE)
          .update({ is_default: false, updated_at: serverTime })
          .eq('teacher_id', auth.ownerTeacherId)
          .eq('owner_scope', OWNER_SCOPE)
          .eq('id', targetId)
          .is('deleted_at', null)
          .select(SELECT_COLUMNS)
          .maybeSingle();

        if (error) {
          if (isMissingTableErr(error)) {
            return Response.json(
              { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
              { status: 200, headers: { 'Cache-Control': 'no-store' } }
            );
          }
          throw new Error(error.message);
        }
        return Response.json(
          {
            ok: true,
            missingTable: false,
            docType,
            defaultTemplateId: null,
            template: data ? formatDbRow(data as TemplateDbRow) : null,
            serverTime,
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      if (!wantDefault && !targetId) {
        const { error } = await supabase
          .from(TABLE)
          .update({ is_default: false, updated_at: serverTime })
          .eq('teacher_id', auth.ownerTeacherId)
          .eq('owner_scope', OWNER_SCOPE)
          .eq('doc_type', docType)
          .eq('is_default', true);

        if (error) {
          if (isMissingTableErr(error)) {
            return Response.json(
              { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
              { status: 200, headers: { 'Cache-Control': 'no-store' } }
            );
          }
          throw new Error(error.message);
        }
        return Response.json(
          { ok: true, missingTable: false, docType, defaultTemplateId: null, template: null, serverTime },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      // Setting targetId as default: verify target exists and is not deleted
      const { data: targetRow, error: targetErr } = await supabase
        .from(TABLE)
        .select(SELECT_COLUMNS)
        .eq('teacher_id', auth.ownerTeacherId)
        .eq('owner_scope', OWNER_SCOPE)
        .eq('id', targetId!)
        .maybeSingle();

      if (targetErr) {
        if (isMissingTableErr(targetErr)) {
          return Response.json(
            { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
            { status: 200, headers: { 'Cache-Control': 'no-store' } }
          );
        }
        throw new Error(targetErr.message);
      }
      const existing = targetRow as TemplateDbRow | null;
      if (!existing) {
        return jsonError('រកមិនឃើញគំរូនេះនៅលើ Cloud ទេ។', 404);
      }
      if (existing.deleted_at !== null) {
        return jsonError('មិនអាចដាក់គំរូដែលបានលុបជា Default បានទេ។', 409);
      }
      if (existing.doc_type !== docType) {
        return jsonError('គំរូនេះមិនត្រូវនឹងប្រភេទរបាយការណ៍នេះទេ។', 400);
      }

      // Clear previous default first, then set new default (retry once on unique race 23505)
      let updatedRow: TemplateDbRow | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const { error: clearErr } = await supabase
          .from(TABLE)
          .update({ is_default: false, updated_at: serverTime })
          .eq('teacher_id', auth.ownerTeacherId)
          .eq('owner_scope', OWNER_SCOPE)
          .eq('doc_type', docType)
          .eq('is_default', true)
          .neq('id', targetId!);
        if (clearErr) throw new Error(clearErr.message);

        const { data: setRow, error: setErr } = await supabase
          .from(TABLE)
          .update({ is_default: true, updated_at: serverTime })
          .eq('teacher_id', auth.ownerTeacherId)
          .eq('owner_scope', OWNER_SCOPE)
          .eq('id', targetId!)
          .is('deleted_at', null)
          .select(SELECT_COLUMNS)
          .maybeSingle();

        if (!setErr) {
          updatedRow = setRow as TemplateDbRow | null;
          break;
        }
        if (setErr.code === '23505' && attempt === 0) continue;
        throw new Error(setErr.message);
      }

      if (!updatedRow) {
        return jsonError('មិនអាចដាក់ Default បានទេ (គំរូអាចត្រូវបានលុប)។', 409);
      }

      return Response.json(
        {
          ok: true,
          missingTable: false,
          docType,
          defaultTemplateId: updatedRow.id,
          template: formatDbRow(updatedRow),
          serverTime,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to set default template';
      console.error('PATCH /api/staff/templates set_default failed:', msg);
      return jsonError(`មិនអាចកំណត់ Default បានទេ៖ ${msg}`, 500, {
        'Cache-Control': 'no-store',
      });
    }
  }

  // Case 2: Update template snapshot and/or name (preserve id, name if omitted, doc_type, is_default)
  const id = normalizeId(body?.id);
  if (!id) return jsonError('Missing template id.', 400);

  const patch: Record<string, unknown> = { updated_at: serverTime };
  if (body.name !== undefined) {
    const cleanName = normalizeName(body.name);
    if (!cleanName) return jsonError('ឈ្មោះគំរូមិនអាចទទេបានទេ។', 400);
    patch.name = cleanName;
  }
  if (body.snapshot !== undefined) {
    const san = sanitizeTemplateSnapshot(body.snapshot);
    if (!san.ok) return jsonError(san.error, san.status);
    patch.snapshot = san.snapshot;
  }
  if (body.name === undefined && body.snapshot === undefined) {
    return jsonError('គ្មានទិន្នន័យត្រូវ Update ទេ។', 400);
  }

  try {
    const { data: existing, error: exErr } = await supabase
      .from(TABLE)
      .select('id, deleted_at')
      .eq('teacher_id', auth.ownerTeacherId)
      .eq('owner_scope', OWNER_SCOPE)
      .eq('id', id)
      .maybeSingle();

    if (exErr) {
      if (isMissingTableErr(exErr)) {
        return Response.json(
          { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(exErr.message);
    }
    if (!existing) return jsonError('រកមិនឃើញគំរូនេះនៅលើ Cloud ទេ។', 404);
    if ((existing as { deleted_at: string | null }).deleted_at !== null) {
      return jsonError('គំរូនេះត្រូវបានលុបរួចហើយ។', 409);
    }

    const { data, error } = await supabase
      .from(TABLE)
      .update(patch)
      .eq('teacher_id', auth.ownerTeacherId)
      .eq('owner_scope', OWNER_SCOPE)
      .eq('id', id)
      .is('deleted_at', null)
      .select(SELECT_COLUMNS)
      .single();

    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: false, missingTable: true, error: 'print_templates table not migrated yet' },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    return Response.json(
      { ok: true, missingTable: false, template: formatDbRow(data as TemplateDbRow), serverTime },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to update print template';
    console.error('PATCH /api/staff/templates failed:', msg);
    return jsonError(`មិនអាច Update គំរូទៅ Cloud បានទេ៖ ${msg}`, 500, {
      'Cache-Control': 'no-store',
    });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (!assertSameOrigin(request)) {
    return jsonError('Invalid request origin', 403);
  }

  const auth = await resolveAuth(request);
  if (auth.kind !== 'ok') return authErrorResponse(auth);

  const supabase = requireSupabaseAdmin();
  if (!supabase) return jsonError('Database is not configured.', 503, { 'Cache-Control': 'no-store' });

  const url = new URL(request.url);
  const id = normalizeId(url.searchParams.get('id'));
  if (!id) return jsonError('Missing template id.', 400);

  const serverTime = new Date().toISOString();

  try {
    const { data, error } = await supabase
      .from(TABLE)
      .update({ deleted_at: serverTime, is_default: false, updated_at: serverTime })
      .eq('teacher_id', auth.ownerTeacherId)
      .eq('owner_scope', OWNER_SCOPE)
      .eq('id', id)
      .select('id, deleted_at, updated_at')
      .maybeSingle();

    if (error) {
      if (isMissingTableErr(error)) {
        return Response.json(
          { ok: true, missingTable: true, deletedId: id, deletedAt: null, serverTime },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw new Error(error.message);
    }

    const row = data as { id: string; deleted_at: string | null; updated_at: string } | null;
    return Response.json(
      {
        ok: true,
        missingTable: false,
        deletedId: id,
        deletedAt: row?.deleted_at ?? null,
        updatedAt: row?.updated_at ?? serverTime,
        serverTime,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to delete print template';
    console.error('DELETE /api/staff/templates failed:', msg);
    return jsonError(`មិនអាចលុបគំរូពី Cloud បានទេ៖ ${msg}`, 500, {
      'Cache-Control': 'no-store',
    });
  }
}
