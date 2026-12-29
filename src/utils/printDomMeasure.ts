import {
  createDefaultTextbox,
  GlobalPrintConfig,
  isFooterRegionId,
  PrintRegionId,
  PrintTextboxObject,
  splitTextboxObjects,
} from './printConfig';
import {
  escapeHtml,
  sanitizePrintRichHtml,
  splitRichHtmlLines,
} from './printRichText';

function rgbToHex(color: string): string {
  const clean = (color || '').trim();
  if (/^#[0-9a-f]{3,6}$/i.test(clean)) return clean;
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(clean);
  if (!m) return '#0f172a';
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(Number(m[1]))}${toHex(Number(m[2]))}${toHex(Number(m[3]))}`;
}

function firstFontFamily(cssFontFamily: string, fallback: string): string {
  const first = (cssFontFamily || '').split(',')[0]?.replace(/["']/g, '').trim();
  return first || fallback;
}

function normalizeAlign(cssAlign: string): 'left' | 'center' | 'right' {
  if (cssAlign === 'center') return 'center';
  if (cssAlign === 'right' || cssAlign === 'end') return 'right';
  return 'left';
}

function extractTypographyStyle(el: HTMLElement, zoomFactor: number, fallbackFont: string): {
  cssText: string;
  fontFamily: string;
  fontSizePt: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
} {
  const cs = window.getComputedStyle(el);
  const rawFontPx = parseFloat(cs.fontSize) || 12;
  const fontSizePt = Math.max(6, Math.min(48, Number((rawFontPx * 0.75 * zoomFactor).toFixed(1))));
  const rawLineH = parseFloat(cs.lineHeight);
  const lineHeight =
    Number.isFinite(rawLineH) && rawFontPx > 0
      ? Math.max(1, Math.min(2.4, Number((rawLineH / rawFontPx).toFixed(2))))
      : 1.4;
  const fontWeightNum = parseInt(cs.fontWeight, 10);
  const bold = cs.fontWeight === 'bold' || (Number.isFinite(fontWeightNum) && fontWeightNum >= 600);
  const fontFamily = firstFontFamily(cs.fontFamily, fallbackFont);
  const color = rgbToHex(cs.color);
  const italic = cs.fontStyle === 'italic';
  const underline = cs.textDecorationLine.includes('underline');
  const align = normalizeAlign(cs.textAlign);

  const cssParts = [
    `font-family: '${fontFamily.replace(/["']/g, '')}', sans-serif`,
    `font-size: ${fontSizePt}pt`,
    `color: ${color}`,
    `font-weight: ${Number.isFinite(fontWeightNum) ? fontWeightNum : bold ? 700 : 400}`,
    italic ? 'font-style: italic' : 'font-style: normal',
    underline ? 'text-decoration: underline' : 'text-decoration: none',
    `line-height: ${lineHeight}`,
    `text-align: ${align}`,
  ];

  const padTop = (parseFloat(cs.paddingTop) || 0) * zoomFactor;
  const padBottom = (parseFloat(cs.paddingBottom) || 0) * zoomFactor;
  const marTop = (parseFloat(cs.marginTop) || 0) * zoomFactor;
  const marBottom = (parseFloat(cs.marginBottom) || 0) * zoomFactor;
  if (padTop >= 0.5) cssParts.push(`padding-top: ${padTop.toFixed(1)}px`);
  if (padBottom >= 0.5) cssParts.push(`padding-bottom: ${padBottom.toFixed(1)}px`);
  if (marTop >= 0.5) cssParts.push(`margin-top: ${marTop.toFixed(1)}px`);
  if (marBottom >= 0.5) cssParts.push(`margin-bottom: ${marBottom.toFixed(1)}px`);

  return {
    cssText: cssParts.join('; '),
    fontFamily,
    fontSizePt,
    color,
    bold,
    italic,
    underline,
    lineHeight,
    align,
  };
}

const REGION_TOKEN_KEYS: Record<PrintRegionId, string[]> = {
  dept: ['dept_line1', 'dept_line2', 'school_name'],
  motto: ['motto_line1', 'motto_line2'],
  title: ['report_title', 'class_name', 'period_label', 'academic_year'],
  subtitle: ['report_subtitle', 'class_name', 'period_label', 'academic_year'],
  footer_principal: ['khmer_lunar_date', 'khmer_solar_date', 'principal_approval', 'principal_role', 'principal_name'],
  footer_teacher: ['khmer_lunar_date', 'khmer_solar_date', 'teacher_role', 'teacher_name', 'teacher_phone'],
  footer_summary: [],
};

/**
 * Safely converts rendered region text back into live `{{token}}` placeholders (without touching HTML tags or styles!)
 * so detached TextBoxes stay 100% LIVE when dates, teacher info, school name, or student stats change later.
 */
function tokenizeTextForRegion(
  rawText: string,
  regionId: PrintRegionId,
  liveMap?: Record<string, string>
): { text: string; count: number } {
  if (!rawText || !liveMap || rawText.includes('{{')) return { text: rawText, count: 0 };

  let out = rawText;
  let count = 0;

  if (regionId === 'footer_summary') {
    const has = (k: string) => Object.prototype.hasOwnProperty.call(liveMap, k);

    if (has('total_students') && /បញ្ចប់បញ្ជីត្រឹមចំនួន\s*\d+\s*នាក់/.test(out)) {
      out = out.replace(
        /(បញ្ចប់បញ្ជីត្រឹមចំនួន\s*)(\d+)(\s*នាក់)/,
        (_, p1: string, _num: string, p3: string) => {
          count += 1;
          return `${p1}{{total_students}}${p3}`;
        }
      );
      if (has('female_students')) {
        out = out.replace(
          /(ក្នុងនោះ\s*ស្រីចំនួន\s*)(\d+)(\s*នាក់)/,
          (_, p1: string, _num: string, p3: string) => {
            count += 1;
            return `${p1}{{female_students}}${p3}`;
          }
        );
      }
    }

    const gradeMatch = /និទ្ទេស\s*([A-F])\s*[៖:]/.exec(out);
    if (gradeMatch) {
      const letter = gradeMatch[1].toLowerCase();
      const totalKey = `grade_${letter}`;
      const femaleKey = `grade_${letter}_female`;
      if (has(totalKey)) {
        out = out.replace(
          /(និទ្ទេស\s*[A-F]\s*[៖:]\s*)(\d+)(\s*នាក់)/,
          (_, p1: string, _num: string, p3: string) => {
            count += 1;
            return `${p1}{{${totalKey}}}${p3}`;
          }
        );
      }
      if (has(femaleKey)) {
        out = out.replace(
          /(ក្នុងនោះ\s*ស្រីចំនួន\s*)(\d+)(\s*នាក់)/,
          (_, p1: string, _num: string, p3: string) => {
            count += 1;
            return `${p1}{{${femaleKey}}}${p3}`;
          }
        );
      }
    }

    if (/ជាប់\s*[៖:]/.test(out)) {
      if (has('passed_total')) {
        out = out.replace(
          /(ជាប់\s*[៖:]\s*)(\d+)(\s*នាក់)/,
          (_, p1: string, _num: string, p3: string) => {
            count += 1;
            return `${p1}{{passed_total}}${p3}`;
          }
        );
      }
      if (has('passed_female')) {
        out = out.replace(
          /(ស្រីចំនួន\s*)(\d+)(\s*នាក់)/,
          (_, p1: string, _num: string, p3: string) => {
            count += 1;
            return `${p1}{{passed_female}}${p3}`;
          }
        );
      }
      if (has('pass_rate')) {
        const rateVal = (liveMap.pass_rate || '').trim();
        if (rateVal && out.includes(rateVal)) {
          out = out.replace(rateVal, '{{pass_rate}}');
          count += 1;
        }
      }
    }

    if (/ធ្លាក់\s*[៖:]/.test(out)) {
      if (has('failed_total')) {
        out = out.replace(
          /(ធ្លាក់\s*[៖:]\s*)(\d+)(\s*នាក់)/,
          (_, p1: string, _num: string, p3: string) => {
            count += 1;
            return `${p1}{{failed_total}}${p3}`;
          }
        );
      }
      if (has('failed_female')) {
        out = out.replace(
          /(ស្រីចំនួន\s*)(\d+)(\s*នាក់)/,
          (_, p1: string, _num: string, p3: string) => {
            count += 1;
            return `${p1}{{failed_female}}${p3}`;
          }
        );
      }
      if (has('fail_rate')) {
        const rateVal = (liveMap.fail_rate || '').trim();
        if (rateVal && out.includes(rateVal)) {
          out = out.replace(rateVal, '{{fail_rate}}');
          count += 1;
        }
      }
    }

    return { text: out, count };
  }

  // Exact/longest-value-first matching for header/motto/title/subtitle/signature fields (skip short single chars)
  const keys = REGION_TOKEN_KEYS[regionId] || [];
  const candidates = keys
    .map((key) => ({ key, val: (liveMap[key] || '').trim() }))
    .filter((c) => c.val.length >= 2)
    .sort((a, b) => b.val.length - a.val.length);

  for (const { key, val } of candidates) {
    if (out.includes(`{{${key}}}`)) continue;
    const idx = out.indexOf(val);
    if (idx !== -1) {
      // Avoid replacing a substring inside an already-inserted {{token}}
      const before = out.slice(0, idx);
      const after = out.slice(idx + val.length);
      if (before.lastIndexOf('{{') <= before.lastIndexOf('}}')) {
        out = `${before}{{${key}}}${after}`;
        count += 1;
      }
    }
  }

  return { text: out, count };
}

/**
 * Serializes inline children of a text block (`<p>` / `<div>` / `<span>`), preserving per-span
 * computed font/color/size/weight/italic/underline differences inside a single line!
 */
function serializeInlineChildren(
  el: HTMLElement,
  parentStyle: { color: string; fontFamily: string; fontSizePt: number; bold: boolean; italic: boolean; underline: boolean },
  zoomFactor: number,
  fallbackFont: string,
  transformText?: (raw: string) => string
): { html: string; hasNestedStyles: boolean } {
  let out = '';
  let hasNestedStyles = false;

  Array.from(el.childNodes).forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const raw = child.textContent || '';
      out += escapeHtml(transformText ? transformText(raw) : raw);
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const childEl = child as HTMLElement;
    const tag = childEl.tagName.toUpperCase();
    if (tag === 'BR') {
      out += '<br>';
      return;
    }

    const cs = window.getComputedStyle(childEl);
    const cFont = firstFontFamily(cs.fontFamily, fallbackFont);
    const cRawPx = parseFloat(cs.fontSize) || 12;
    const cSizePt = Math.max(6, Math.min(48, Number((cRawPx * 0.75 * zoomFactor).toFixed(1))));
    const cColor = rgbToHex(cs.color);
    const cWeightNum = parseInt(cs.fontWeight, 10);
    const cBold = cs.fontWeight === 'bold' || (Number.isFinite(cWeightNum) && cWeightNum >= 600);
    const cItalic = cs.fontStyle === 'italic';
    const cUnderline = cs.textDecorationLine.includes('underline');

    const diffParts: string[] = [];
    if (cFont !== parentStyle.fontFamily) diffParts.push(`font-family: '${cFont.replace(/["']/g, '')}', sans-serif`);
    if (Math.abs(cSizePt - parentStyle.fontSizePt) >= 0.2) diffParts.push(`font-size: ${cSizePt}pt`);
    if (cColor.toLowerCase() !== parentStyle.color.toLowerCase()) diffParts.push(`color: ${cColor}`);
    if (cBold !== parentStyle.bold) diffParts.push(`font-weight: ${Number.isFinite(cWeightNum) ? cWeightNum : cBold ? 700 : 400}`);
    if (cItalic !== parentStyle.italic) diffParts.push(`font-style: ${cItalic ? 'italic' : 'normal'}`);
    if (cUnderline !== parentStyle.underline) diffParts.push(`text-decoration: ${cUnderline ? 'underline' : 'none'}`);

    const nested = serializeInlineChildren(
      childEl,
      { color: cColor, fontFamily: cFont, fontSizePt: cSizePt, bold: cBold, italic: cItalic, underline: cUnderline },
      zoomFactor,
      fallbackFont,
      transformText
    );
    if (nested.hasNestedStyles) hasNestedStyles = true;

    if (diffParts.length > 0) {
      hasNestedStyles = true;
      out += `<span style="${escapeHtml(diffParts.join('; '))}">${nested.html}</span>`;
    } else {
      out += nested.html;
    }
  });

  return { html: out, hasNestedStyles };
}

/**
 * Recursively collects ordered visual block lines (text elements + empty spacer divs like `h-11`)
 * from an official header/footer region so detached TextBoxes match the original 1:1.
 */
function collectVisualBlocks(
  root: HTMLElement
): Array<{ kind: 'text'; el: HTMLElement } | { kind: 'spacer'; el: HTMLElement }> {
  const blocks: Array<{ kind: 'text'; el: HTMLElement } | { kind: 'spacer'; el: HTMLElement }> = [];
  const children = Array.from(root.children) as HTMLElement[];
  if (children.length === 0) {
    const txt = (root.innerText || root.textContent || '').trim();
    if (txt) blocks.push({ kind: 'text', el: root });
    return blocks;
  }

  children.forEach((child) => {
    const tag = child.tagName.toUpperCase();
    const rect = child.getBoundingClientRect();
    const txt = (child.innerText || child.textContent || '').trim();

    if (rect.height <= 0 && !txt) return;

    const hasBlockChildren = Array.from(child.children).some((gc) => {
      const gt = gc.tagName.toUpperCase();
      return gt === 'P' || gt === 'DIV';
    });

    if (hasBlockChildren) {
      blocks.push(...collectVisualBlocks(child));
      return;
    }

    if (!txt) {
      if ((tag === 'DIV' || tag === 'P') && rect.height >= 4) {
        blocks.push({ kind: 'spacer', el: child });
      }
      return;
    }

    blocks.push({ kind: 'text', el: child });
  });

  return blocks;
}

function buildBoxFromElement(
  el: HTMLElement,
  paperRect: DOMRect,
  cfg: GlobalPrintConfig,
  zIndex: number,
  effectiveZoom: number,
  label?: string,
  textOverride?: string,
  richHtmlOverride?: string,
  padPctSymmetrical = 0.6,
  anchorOptions?: {
    anchor: 'page' | 'after_table';
    sourceRegion?: PrintRegionId;
    anchorRect?: DOMRect;
    footerTopPx?: number;
    paperCssScale?: number;
  }
): PrintTextboxObject | null {
  const text = (textOverride ?? el.innerText ?? el.textContent ?? '').trim();
  if (!text) return null;

  const r = el.getBoundingClientRect();
  if (paperRect.width <= 0 || paperRect.height <= 0 || r.width <= 0 || r.height <= 0) {
    return null;
  }

  const zoomFactor = effectiveZoom > 0 ? effectiveZoom : cfg.scalePct / 100 || 1;
  const typo = extractTypographyStyle(el, zoomFactor, cfg.bodyFont);
  const isAfterTable = anchorOptions?.anchor === 'after_table';
  const refRect = isAfterTable && anchorOptions.anchorRect && anchorOptions.anchorRect.width > 0
    ? anchorOptions.anchorRect
    : paperRect;
  const cssScale = anchorOptions?.paperCssScale && anchorOptions.paperCssScale > 0
    ? anchorOptions.paperCssScale
    : 1;

  // Measure slightly generously symmetrically so centered/wrapped Khmer text breaks the exact same way
  const rawXPct = ((r.left - refRect.left) / refRect.width) * 100;
  const rawWPct = (r.width / refRect.width) * 100;
  const shiftLeft = typo.align === 'center' ? padPctSymmetrical / 2 : 0;
  const xPct = Math.max(0, Math.min(94, Number((rawXPct - shiftLeft).toFixed(2))));
  const yPct = Math.max(0, Math.min(148, Number((((r.top - paperRect.top) / paperRect.height) * 100).toFixed(2))));
  const widthPct = Math.max(
    6,
    Math.min(100 - xPct, Number((rawWPct + padPctSymmetrical).toFixed(2)))
  );
  const offsetYPx =
    isAfterTable && typeof anchorOptions.footerTopPx === 'number'
      ? Math.max(0, Number(((r.top - anchorOptions.footerTopPx) / cssScale).toFixed(1)))
      : undefined;

  return createDefaultTextbox(zIndex, {
    label,
    text,
    richHtml: richHtmlOverride ? sanitizePrintRichHtml(richHtmlOverride) : undefined,
    ...(isAfterTable
      ? {
          anchor: 'after_table' as const,
          offsetYPx: offsetYPx ?? 0,
          sourceRegion: anchorOptions.sourceRegion,
        }
      : {
          anchor: 'page' as const,
          ...(anchorOptions?.sourceRegion ? { sourceRegion: anchorOptions.sourceRegion } : {}),
        }),
    xPct,
    yPct,
    widthPct,
    fontFamily: typo.fontFamily,
    fontSizePt: typo.fontSizePt,
    color: typo.color,
    textOpacity: 100,
    bgColor: 'transparent',
    fillOpacity: 100,
    borderColor: '#334155',
    borderWidthPx: 0,
    strokeStyle: 'solid',
    strokeOpacity: 100,
    bold: typo.bold,
    italic: typo.italic,
    underline: typo.underline,
    lineHeight: typo.lineHeight,
    letterSpacingPx: 0,
    shadow: 'none',
    align: typo.align,
    rotationDeg: 0,
    paddingPx: 0,
    zIndex,
    borderRadiusPx: 0,
    locked: false,
    hidden: false,
    autoHideInPrint: false,
  });
}

/**
 * Measures the EXACT rendered screen position, per-line typography (fonts, colors, sizes, weights),
 * nested inline spans, AND blank spacer gaps (like `h-11` signature space) of an official header/footer
 * region relative to `.ks-a4-paper`. Detaching or splitting preserves 100% of formatting with zero shift!
 */
export function captureRegionAsTextboxes(
  paperEl: HTMLElement | null,
  regionId: PrintRegionId,
  cfg: GlobalPrintConfig,
  existingMaxZ: number,
  effectiveZoom?: number,
  liveMap?: Record<string, string>
): {
  wholeBox: PrintTextboxObject | null;
  lineBoxes: PrintTextboxObject[];
  hasMultipleLines: boolean;
  tokenizedCount: number;
} {
  if (!paperEl) return { wholeBox: null, lineBoxes: [], hasMultipleLines: false, tokenizedCount: 0 };
  const regEl = paperEl.querySelector(`[data-ks-region="${regionId}"]`) as HTMLElement | null;
  if (!regEl) return { wholeBox: null, lineBoxes: [], hasMultipleLines: false, tokenizedCount: 0 };

  const paperRect = paperEl.getBoundingClientRect();
  const paperCssScale = paperRect.width / Math.max(paperEl.offsetWidth || 1, 1) || 1;
  const regLabel = regEl.getAttribute('data-ks-region-label') || regionId;
  const zoomFactor = effectiveZoom && effectiveZoom > 0 ? effectiveZoom : cfg.scalePct / 100 || 1;
  const useAfterTableAnchor = isFooterRegionId(regionId);
  const shellEl = paperEl.querySelector('.ks-a4-content-shell') as HTMLElement | null;
  const footerGridEl = useAfterTableAnchor ? regEl.parentElement : null;
  const anchorOptions = useAfterTableAnchor
    ? {
        anchor: 'after_table' as const,
        sourceRegion: regionId,
        anchorRect: shellEl ? shellEl.getBoundingClientRect() : paperRect,
        footerTopPx: footerGridEl ? footerGridEl.getBoundingClientRect().top : regEl.getBoundingClientRect().top,
        paperCssScale,
      }
    : {
        anchor: 'page' as const,
        sourceRegion: regionId,
      };

  const blocks = collectVisualBlocks(regEl);
  const lineBoxes: PrintTextboxObject[] = [];
  const wholeHtmlParts: string[] = [];
  const wholeTextParts: string[] = [];
  let textCount = 0;
  let tokenizedCount = 0;

  blocks.forEach((blk) => {
    if (blk.kind === 'spacer') {
      const hPx = Math.max(4, blk.el.getBoundingClientRect().height / paperCssScale);
      wholeHtmlParts.push(`<div style="height: ${hPx.toFixed(1)}px"></div>`);
      return;
    }

    const txt = (blk.el.innerText || blk.el.textContent || '').trim();
    if (!txt) return;
    textCount += 1;

    const typo = extractTypographyStyle(blk.el, zoomFactor, cfg.bodyFont);
    let lineTokCount = 0;
    const inline = serializeInlineChildren(blk.el, typo, zoomFactor, cfg.bodyFont, (raw) => {
      const res = tokenizeTextForRegion(raw, regionId, liveMap);
      lineTokCount += res.count;
      return res.text;
    });
    const tokenizedLineText = tokenizeTextForRegion(txt, regionId, liveMap);
    tokenizedCount += Math.max(lineTokCount, tokenizedLineText.count);

    wholeHtmlParts.push(`<div style="${escapeHtml(typo.cssText)}">${inline.html}</div>`);
    wholeTextParts.push(tokenizedLineText.text);

    const lineRichHtml = inline.hasNestedStyles
      ? `<div style="${escapeHtml(typo.cssText)}">${inline.html}</div>`
      : undefined;

    const box = buildBoxFromElement(
      blk.el,
      paperRect,
      cfg,
      existingMaxZ + textCount,
      zoomFactor,
      regLabel,
      tokenizedLineText.text,
      lineRichHtml,
      0.6,
      anchorOptions
    );
    if (box) lineBoxes.push(box);
  });

  // Update labels when split into multiple lines
  if (lineBoxes.length > 1) {
    lineBoxes.forEach((b, i) => {
      b.label = `${regLabel} #${i + 1}`;
    });
  }

  const wholeRichHtml = wholeHtmlParts.length > 0 ? sanitizePrintRichHtml(wholeHtmlParts.join('')) : undefined;
  const wholeBox = buildBoxFromElement(
    regEl,
    paperRect,
    cfg,
    existingMaxZ + 1,
    zoomFactor,
    regLabel,
    wholeTextParts.length > 0 ? wholeTextParts.join('\n') : undefined,
    wholeRichHtml,
    0.8,
    anchorOptions
  );

  return {
    wholeBox,
    lineBoxes,
    hasMultipleLines: lineBoxes.length >= 2,
    tokenizedCount,
  };
}

/**
 * Splits an existing TextBox (plain OR rich HTML with mixed fonts/colors/spacers) into small
 * independent line boxes positioned at each line's EXACT rendered Y coordinate on `.ks-a4-paper`.
 */
export function captureSplitTextboxLines(
  paperEl: HTMLElement | null,
  source: PrintTextboxObject,
  existingMaxZ: number
): PrintTextboxObject[] | null {
  // 1. Rich HTML TextBox: preserve every line's exact font, color, bold, inline spans & spacer gap offset!
  if (source.richHtml) {
    const entries = splitRichHtmlLines(source.richHtml);
    const nonSpacerEntries = entries
      .map((entry, domIdx) => ({ entry, domIdx }))
      .filter((x) => !x.entry.isSpacer && x.entry.text.length > 0);

    if (nonSpacerEntries.length < 2) return null;

    const boxEl = paperEl?.querySelector(`[data-ks-textbox="${source.id}"]`) as HTMLElement | null;
    const rtEl = boxEl?.querySelector('.ks-rt-content') as HTMLElement | null;
    const domChildren = rtEl ? Array.from(rtEl.children) : [];
    const paperRect = paperEl?.getBoundingClientRect();
    const boxRect = boxEl?.getBoundingClientRect();
    const paperCssScale =
      paperEl && paperRect ? paperRect.width / Math.max(paperEl.offsetWidth || 1, 1) || 1 : 1;
    const isAfterTable = source.anchor === 'after_table';
    const stamp = Date.now();

    return nonSpacerEntries.map(({ entry, domIdx }, idx) => {
      let yPct = source.yPct + idx * Math.max(3.2, source.fontSizePt * (source.lineHeight || 1.45) * 0.25);
      let offsetYPx =
        (source.offsetYPx ?? 0) + idx * Math.max(14, source.fontSizePt * (source.lineHeight || 1.45) * 1.333);
      const matchedDom = domChildren[domIdx] as HTMLElement | undefined;
      if (paperRect && paperRect.height > 0 && matchedDom) {
        const lineRect = matchedDom.getBoundingClientRect();
        if (lineRect.height > 0) {
          yPct = ((lineRect.top - paperRect.top) / paperRect.height) * 100;
          if (isAfterTable && boxRect) {
            offsetYPx = (source.offsetYPx ?? 0) + (lineRect.top - boxRect.top) / paperCssScale;
          }
        }
      }

      const promoted = entry.topStyle;
      return {
        ...source,
        id: `tb_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        label: source.label ? `${source.label} #${idx + 1}` : entry.text.slice(0, 24),
        text: entry.text,
        richHtml: sanitizePrintRichHtml(entry.html),
        fontFamily: promoted.fontFamily || source.fontFamily,
        fontSizePt: promoted.fontSizePt || source.fontSizePt,
        color: promoted.color || source.color,
        bold: typeof promoted.bold === 'boolean' ? promoted.bold : source.bold,
        italic: typeof promoted.italic === 'boolean' ? promoted.italic : source.italic,
        underline: typeof promoted.underline === 'boolean' ? promoted.underline : source.underline,
        xPct: source.xPct,
        yPct: isAfterTable ? source.yPct : Number(Math.max(0, Math.min(148, yPct)).toFixed(2)),
        ...(isAfterTable ? { offsetYPx: Number(Math.max(0, offsetYPx).toFixed(1)) } : {}),
        heightPct: undefined,
        paddingPx: source.borderWidthPx > 0 || source.bgColor !== 'transparent' ? Math.min(source.paddingPx, 2) : 0,
        zIndex: existingMaxZ + idx + 1,
      };
    });
  }

  // 2. Plain text TextBox
  const rawLines = (source.text || '').split(/\r?\n/);
  const nonEmptyEntries = rawLines
    .map((txt, lineIdx) => ({ text: txt.trim(), lineIdx }))
    .filter((entry) => entry.text.length > 0);

  if (nonEmptyEntries.length < 2) return null;

  const boxEl = paperEl?.querySelector(`[data-ks-textbox="${source.id}"]`) as HTMLElement | null;
  if (paperEl && boxEl) {
    const paperRect = paperEl.getBoundingClientRect();
    const boxRect = boxEl.getBoundingClientRect();
    const paperCssScale = paperRect.width / Math.max(paperEl.offsetWidth || 1, 1) || 1;
    const isAfterTable = source.anchor === 'after_table';
    if (paperRect.height > 0 && boxRect.height > 0 && rawLines.length > 0) {
      const topPaddingPx = source.paddingPx || 0;
      const topPaddingPct =
        (topPaddingPx / Math.max(paperRect.height / paperCssScale, 1)) * 100;
      const totalBoxHeightPx = boxRect.height / paperCssScale;
      const innerHeightPx = Math.max(6, totalBoxHeightPx - topPaddingPx * 2);
      const stepYPx = innerHeightPx / rawLines.length;
      const totalBoxHeightPct = (boxRect.height / paperRect.height) * 100;
      const innerHeightPct = Math.max(0.5, totalBoxHeightPct - topPaddingPct * 2);
      const stepYPct = innerHeightPct / rawLines.length;
      const stamp = Date.now();

      return nonEmptyEntries.map((entry, idx) => ({
        ...source,
        id: `tb_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        label: source.label ? `${source.label} #${idx + 1}` : entry.text.slice(0, 24),
        text: entry.text,
        richHtml: undefined,
        xPct: source.xPct,
        yPct: isAfterTable
          ? source.yPct
          : Number(Math.min(148, source.yPct + topPaddingPct + entry.lineIdx * stepYPct).toFixed(2)),
        ...(isAfterTable
          ? {
              offsetYPx: Number(
                Math.max(0, (source.offsetYPx ?? 0) + topPaddingPx + entry.lineIdx * stepYPx).toFixed(1)
              ),
            }
          : {}),
        heightPct: undefined,
        paddingPx: source.borderWidthPx > 0 || source.bgColor !== 'transparent' ? Math.min(source.paddingPx, 2) : 0,
        zIndex: existingMaxZ + idx + 1,
      }));
    }
  }

  return splitTextboxObjects(source, 'lines', { layout: 'vertical', existingMaxZ });
}
