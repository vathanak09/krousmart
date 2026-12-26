import {
  createDefaultTextbox,
  GlobalPrintConfig,
  PrintRegionId,
  PrintTextboxObject,
  splitTextboxObjects,
} from './printConfig';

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

function buildBoxFromElement(
  el: HTMLElement,
  paperRect: DOMRect,
  cfg: GlobalPrintConfig,
  zIndex: number,
  effectiveZoom: number,
  label?: string,
  textOverride?: string
): PrintTextboxObject | null {
  const text = (textOverride ?? el.innerText ?? el.textContent ?? '').trim();
  if (!text) return null;

  const r = el.getBoundingClientRect();
  if (paperRect.width <= 0 || paperRect.height <= 0 || r.width <= 0 || r.height <= 0) {
    return null;
  }

  const cs = window.getComputedStyle(el);
  const scaleFactor = effectiveZoom > 0 ? effectiveZoom : cfg.scalePct / 100 || 1;
  const rawFontPx = parseFloat(cs.fontSize) || 12;
  const fontSizePt = Math.max(6, Math.min(48, Number((rawFontPx * 0.75 * scaleFactor).toFixed(1))));
  const rawLineH = parseFloat(cs.lineHeight);
  const lineHeight =
    Number.isFinite(rawLineH) && rawFontPx > 0
      ? Math.max(1, Math.min(2.4, Number((rawLineH / rawFontPx).toFixed(2))))
      : cfg.lineHeight || 1.45;
  const fontWeightNum = parseInt(cs.fontWeight, 10);
  const bold = cs.fontWeight === 'bold' || (Number.isFinite(fontWeightNum) && fontWeightNum >= 600);

  // Measure slightly generously horizontally (+0.6%) so wrapped Khmer text never breaks differently
  const xPct = Math.max(0, Math.min(94, Number((((r.left - paperRect.left) / paperRect.width) * 100).toFixed(2))));
  const yPct = Math.max(0, Math.min(95, Number((((r.top - paperRect.top) / paperRect.height) * 100).toFixed(2))));
  const widthPct = Math.max(
    6,
    Math.min(100 - xPct, Number((((r.width / paperRect.width) * 100) + 0.6).toFixed(2)))
  );

  return createDefaultTextbox(zIndex, {
    label,
    text,
    xPct,
    yPct,
    widthPct,
    fontFamily: firstFontFamily(cs.fontFamily, cfg.bodyFont),
    fontSizePt,
    color: rgbToHex(cs.color),
    textOpacity: 100,
    bgColor: 'transparent',
    fillOpacity: 100,
    borderColor: '#334155',
    borderWidthPx: 0,
    strokeStyle: 'solid',
    strokeOpacity: 100,
    bold,
    italic: cs.fontStyle === 'italic',
    underline: cs.textDecorationLine.includes('underline'),
    lineHeight,
    letterSpacingPx: 0,
    shadow: 'none',
    align: normalizeAlign(cs.textAlign),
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
 * Measures the EXACT rendered screen position/typography of an official header/footer region
 * relative to `.ks-a4-paper`. When `splitLines` is true, each visible `<p>` line becomes its own
 * independent small TextBox sitting at its exact pixel-for-pixel spot (zero shift!).
 */
export function captureRegionAsTextboxes(
  paperEl: HTMLElement | null,
  regionId: PrintRegionId,
  cfg: GlobalPrintConfig,
  existingMaxZ: number,
  effectiveZoom?: number
): { wholeBox: PrintTextboxObject | null; lineBoxes: PrintTextboxObject[]; hasMultipleLines: boolean } {
  if (!paperEl) return { wholeBox: null, lineBoxes: [], hasMultipleLines: false };
  const regEl = paperEl.querySelector(`[data-ks-region="${regionId}"]`) as HTMLElement | null;
  if (!regEl) return { wholeBox: null, lineBoxes: [], hasMultipleLines: false };

  const paperRect = paperEl.getBoundingClientRect();
  const regLabel = regEl.getAttribute('data-ks-region-label') || regionId;
  const zoomFactor = effectiveZoom && effectiveZoom > 0 ? effectiveZoom : cfg.scalePct / 100 || 1;
  const pEls = Array.from(regEl.querySelectorAll('p')).filter((p) => {
    const txt = (p.innerText || p.textContent || '').trim();
    const rect = p.getBoundingClientRect();
    return Boolean(txt) && rect.width > 0 && rect.height > 0;
  });

  const lineBoxes: PrintTextboxObject[] = [];
  pEls.forEach((p, idx) => {
    const box = buildBoxFromElement(
      p,
      paperRect,
      cfg,
      existingMaxZ + idx + 1,
      zoomFactor,
      pEls.length > 1 ? `${regLabel} #${idx + 1}` : regLabel
    );
    if (box) lineBoxes.push(box);
  });

  const wholeBox = buildBoxFromElement(
    regEl,
    paperRect,
    cfg,
    existingMaxZ + 1,
    zoomFactor,
    regLabel,
    pEls.length > 0 ? pEls.map((p) => (p.innerText || p.textContent || '').trim()).join('\n') : undefined
  );

  return {
    wholeBox,
    lineBoxes,
    hasMultipleLines: lineBoxes.length >= 2,
  };
}

/**
 * Splits an existing TextBox into small independent line boxes positioned at the EXACT
 * vertical coordinates of each line inside the original box (preserving blank-line gaps).
 * Everything else on the A4 sheet stays in the exact same place.
 */
export function captureSplitTextboxLines(
  paperEl: HTMLElement | null,
  source: PrintTextboxObject,
  existingMaxZ: number
): PrintTextboxObject[] | null {
  const rawLines = (source.text || '').split(/\r?\n/);
  const nonEmptyEntries = rawLines
    .map((txt, lineIdx) => ({ text: txt.trim(), lineIdx }))
    .filter((entry) => entry.text.length > 0);

  if (nonEmptyEntries.length < 2) return null;

  // Try measuring the actual rendered box height on `.ks-a4-paper` for exact per-line Y steps
  const boxEl = paperEl?.querySelector(`[data-ks-textbox="${source.id}"]`) as HTMLElement | null;
  if (paperEl && boxEl) {
    const paperRect = paperEl.getBoundingClientRect();
    const boxRect = boxEl.getBoundingClientRect();
    if (paperRect.height > 0 && boxRect.height > 0 && rawLines.length > 0) {
      const topPaddingPct = ((source.paddingPx || 0) / Math.max(paperRect.height / ((paperRect.width / (paperEl.offsetWidth || 1)) || 1), 1)) * 100;
      const totalBoxHeightPct = (boxRect.height / paperRect.height) * 100;
      const innerHeightPct = Math.max(0.5, totalBoxHeightPct - topPaddingPct * 2);
      const stepYPct = innerHeightPct / rawLines.length;
      const stamp = Date.now();

      return nonEmptyEntries.map((entry, idx) => ({
        ...source,
        id: `tb_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        label: source.label ? `${source.label} #${idx + 1}` : entry.text.slice(0, 24),
        text: entry.text,
        xPct: source.xPct,
        yPct: Number(Math.min(96, source.yPct + topPaddingPct + entry.lineIdx * stepYPct).toFixed(2)),
        heightPct: undefined,
        paddingPx: source.borderWidthPx > 0 || source.bgColor !== 'transparent' ? Math.min(source.paddingPx, 2) : 0,
        zIndex: existingMaxZ + idx + 1,
      }));
    }
  }

  return splitTextboxObjects(source, 'lines', { layout: 'vertical', existingMaxZ });
}
