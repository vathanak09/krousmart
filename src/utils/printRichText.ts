export interface RichTextStylePatch {
  fontFamily?: string;
  fontSizePt?: number;
  color?: string;
  bgColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  textPosition?: 'normal' | 'super' | 'sub';
}

const ALLOWED_TAGS = new Set([
  'SPAN',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'BR',
  'DIV',
  'P',
  'FONT',
]);

const ALLOWED_STYLE_PROPS = new Set([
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

export function escapeHtml(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeStyleValue(prop: string, val: string): boolean {
  const v = val.trim();
  if (!v || v.length > 140) return false;
  if (/url\s*\(|expression\s*\(|javascript:|@import|<|>/i.test(v)) return false;
  if (prop === 'font-family') return /^[a-zA-Z0-9\s,'"_.-]+$/.test(v);
  if (prop === 'font-size' || prop === 'height' || prop === 'margin-top' || prop === 'margin-bottom' || prop === 'padding-top' || prop === 'padding-bottom' || prop === 'letter-spacing') {
    return /^-?\d+(\.\d+)?(px|pt|em|rem|%)?$/.test(v);
  }
  if (prop === 'line-height') return /^(normal|\d+(\.\d+)?(px|pt|em|%)?)$/.test(v);
  if (prop === 'color' || prop === 'background-color') {
    return /^(transparent|inherit|#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(v);
  }
  if (prop === 'font-weight') return /^(normal|bold|bolder|lighter|[1-9]00)$/i.test(v);
  if (prop === 'font-style') return /^(normal|italic|oblique)$/i.test(v);
  if (prop === 'text-decoration') return /^(none|underline|line-through|underline line-through|line-through underline)$/i.test(v);
  if (prop === 'text-align') return /^(left|center|right|justify)$/i.test(v);
  if (prop === 'vertical-align') return /^(baseline|super|sub|middle|top|bottom)$/i.test(v);
  if (prop === 'display') return /^(inline|block|inline-block)$/i.test(v);
  return false;
}

function sanitizeInlineStyle(rawStyle: string): string {
  const safeParts: string[] = [];
  rawStyle.split(';').forEach((decl) => {
    const colon = decl.indexOf(':');
    if (colon <= 0) return;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    let val = decl.slice(colon + 1).trim();
    if (prop === 'font-family') val = val.replace(/"/g, "'");
    if (ALLOWED_STYLE_PROPS.has(prop) && isSafeStyleValue(prop, val)) {
      safeParts.push(`${prop}: ${val}`);
    }
  });
  return safeParts.join('; ');
}

function parseStyleMap(rawStyle: string): Map<string, string> {
  const map = new Map<string, string>();
  rawStyle.split(';').forEach((decl) => {
    const colon = decl.indexOf(':');
    if (colon <= 0) return;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    let val = decl.slice(colon + 1).trim();
    if (prop === 'font-family') val = val.replace(/"/g, "'");
    if (ALLOWED_STYLE_PROPS.has(prop) && isSafeStyleValue(prop, val)) {
      map.set(prop, val);
    }
  });
  return map;
}

function serializeStyleMap(map: Map<string, string>): string {
  const parts: string[] = [];
  map.forEach((v, k) => {
    const safeVal = k === 'font-family' ? v.replace(/"/g, "'") : v;
    if (isSafeStyleValue(k, safeVal)) parts.push(`${k}: ${safeVal}`);
  });
  return parts.join('; ');
}

function legacyFontSizeToPt(sizeAttr: string): string | null {
  const map: Record<string, string> = {
    '1': '7.5pt',
    '2': '9pt',
    '3': '10.5pt',
    '4': '12pt',
    '5': '15pt',
    '6': '18pt',
    '7': '24pt',
  };
  return map[sizeAttr.trim()] || null;
}

function sanitizeNode(src: Node, outDoc: Document): Node | null {
  if (src.nodeType === Node.TEXT_NODE) {
    return outDoc.createTextNode(src.textContent || '');
  }
  if (src.nodeType !== Node.ELEMENT_NODE) return null;

  const el = src as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (!ALLOWED_TAGS.has(tag)) {
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'SVG') {
      return null;
    }
    const frag = outDoc.createDocumentFragment();
    Array.from(el.childNodes).forEach((child) => {
      const cleaned = sanitizeNode(child, outDoc);
      if (cleaned) frag.appendChild(cleaned);
    });
    return frag;
  }

  if (tag === 'BR') {
    return outDoc.createElement('br');
  }

  const outTag = tag === 'FONT' ? 'span' : tag.toLowerCase();
  const cleanEl = outDoc.createElement(outTag);
  const styleMap = parseStyleMap(el.getAttribute('style') || '');

  if (tag === 'FONT') {
    const fColor = el.getAttribute('color');
    const fFace = el.getAttribute('face');
    const fSize = el.getAttribute('size');
    if (fColor && isSafeStyleValue('color', fColor)) styleMap.set('color', fColor);
    if (fFace) {
      const safeFace = fFace.replace(/["';]/g, '').trim();
      if (safeFace && isSafeStyleValue('font-family', safeFace)) {
        styleMap.set('font-family', safeFace);
      }
    }
    if (fSize) {
      const pt = legacyFontSizeToPt(fSize);
      if (pt) styleMap.set('font-size', pt);
    }
  }

  const serializedStyle = serializeStyleMap(styleMap);
  if (serializedStyle) {
    cleanEl.setAttribute('style', serializedStyle);
  }

  Array.from(el.childNodes).forEach((child) => {
    const cleaned = sanitizeNode(child, outDoc);
    if (cleaned) cleanEl.appendChild(cleaned);
  });

  return cleanEl;
}

/**
 * Strict XSS-safe sanitizer for TextBox inline rich HTML.
 * Preserves fonts, colors, sizes, weights, italics, underlines, line heights, alignments, and spacer divs.
 */
export function sanitizePrintRichHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(rawHtml.replace(/<[^>]*>/g, ''));
  }
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return '';

  const outDoc = document.implementation.createHTMLDocument('');
  const holder = outDoc.createElement('div');
  Array.from(root.childNodes).forEach((child) => {
    const cleaned = sanitizeNode(child, outDoc);
    if (cleaned) holder.appendChild(cleaned);
  });
  return holder.innerHTML;
}

export function plainTextToRichHtml(text: string): string {
  const lines = (text || '').split(/\r?\n/);
  return lines
    .map((line) => (line.length > 0 ? `<div>${escapeHtml(line)}</div>` : '<div><br></div>'))
    .join('');
}

function isSpacerElement(el: HTMLElement): boolean {
  const tag = el.tagName.toUpperCase();
  if (tag !== 'DIV' && tag !== 'P') return false;
  const txt = (el.textContent || '').replace(/\u00a0/g, '').trim();
  if (txt.length > 0) return false;
  const hMatch = /height:\s*(\d+(\.\d+)?)/i.exec(el.getAttribute('style') || '');
  return Boolean(hMatch && parseFloat(hMatch[1]) >= 4);
}

export function stripHtmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return html.replace(/<[^>]*>/g, '');
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return '';

  const lines: string[] = [];
  let buf = '';

  const flush = () => {
    lines.push(buf);
    buf = '';
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      buf += node.textContent || '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'BR') {
      flush();
      return;
    }
    const isBlock = tag === 'DIV' || tag === 'P';
    if (isBlock && isSpacerElement(el)) {
      if (buf.length > 0) flush();
      return;
    }
    if (isBlock && buf.length > 0) flush();
    Array.from(el.childNodes).forEach(walk);
    if (isBlock) flush();
  };

  Array.from(root.childNodes).forEach(walk);
  if (buf.length > 0) lines.push(buf);

  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/**
 * Resolves `{{token}}` placeholders inside HTML text nodes only (never breaks HTML tags or inline styles).
 */
export function resolveRichHtmlTokens(
  rawHtml: string,
  liveMap: Record<string, string>,
  showRawTokens: boolean,
  hideChrome: boolean
): string {
  const safeHtml = sanitizePrintRichHtml(rawHtml);
  if (!safeHtml || !safeHtml.includes('{{') || typeof DOMParser === 'undefined') {
    return safeHtml;
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${safeHtml}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return safeHtml;

  const walker = parsed.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let cur = walker.nextNode();
  while (cur) {
    if (cur.textContent && cur.textContent.includes('{{')) {
      textNodes.push(cur as Text);
    }
    cur = walker.nextNode();
  }

  textNodes.forEach((tn) => {
    const src = tn.textContent || '';
    if (hideChrome || !showRawTokens) {
      tn.textContent = src.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) =>
        Object.prototype.hasOwnProperty.call(liveMap, key) ? liveMap[key] : match
      );
      return;
    }

    const frag = parsed.createDocumentFragment();
    const parts = src.split(/(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/g);
    parts.forEach((part) => {
      const m = /^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/.exec(part);
      if (!m) {
        if (part) frag.appendChild(parsed.createTextNode(part));
        return;
      }
      const key = m[1];
      const resolved = Object.prototype.hasOwnProperty.call(liveMap, key);
      const badge = parsed.createElement('span');
      badge.className = resolved
        ? 'inline-block rounded px-1 py-0 text-[0.88em] font-bold border align-baseline bg-emerald-100 text-emerald-900 border-emerald-400'
        : 'inline-block rounded px-1 py-0 text-[0.88em] font-bold border align-baseline bg-amber-100 text-amber-900 border-amber-400';
      badge.setAttribute('title', resolved ? `តម្លៃពិត៖ ${liveMap[key]}` : 'មិនស្គាល់អថេរនេះទេ');
      badge.textContent = `{{${key}}}`;
      frag.appendChild(badge);
    });
    tn.parentNode?.replaceChild(frag, tn);
  });

  return root.innerHTML;
}

/**
 * Removes ONLY the specified CSS property (or semantic tag) from inner spans/tags when a user edits
 * a whole-box setting without selecting text, keeping all other mixed formatting & spacer gaps intact!
 */
export function stripInlineStylePropsFromHtml(
  rawHtml: string,
  props: Array<
    | 'color'
    | 'font-family'
    | 'font-size'
    | 'font-weight'
    | 'font-style'
    | 'text-decoration'
    | 'background-color'
  >
): string {
  if (!rawHtml || props.length === 0 || typeof DOMParser === 'undefined') return rawHtml;
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return rawHtml;

  const propSet = new Set<string>(props);
  const unwrapTags = new Set<string>();
  if (propSet.has('font-weight')) {
    unwrapTags.add('B');
    unwrapTags.add('STRONG');
  }
  if (propSet.has('font-style')) {
    unwrapTags.add('I');
    unwrapTags.add('EM');
  }
  if (propSet.has('text-decoration')) {
    unwrapTags.add('U');
    unwrapTags.add('S');
    unwrapTags.add('STRIKE');
  }

  const allEls = Array.from(root.querySelectorAll('*')).reverse();
  allEls.forEach((node) => {
    const el = node as HTMLElement;
    const styleStr = el.getAttribute('style');
    if (styleStr) {
      const map = parseStyleMap(styleStr);
      propSet.forEach((p) => map.delete(p));
      const next = serializeStyleMap(map);
      if (next) el.setAttribute('style', next);
      else el.removeAttribute('style');
    }
    if (unwrapTags.has(el.tagName.toUpperCase()) && !el.getAttribute('style')) {
      const parent = el.parentNode;
      if (parent) {
        while (el.firstChild) parent.insertBefore(el.firstChild, el);
        parent.removeChild(el);
      }
    }
  });

  return sanitizePrintRichHtml(root.innerHTML);
}

function patchToCssEntries(patch: RichTextStylePatch): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  if (patch.fontFamily) {
    const fam = patch.fontFamily.replace(/["';]/g, '').trim();
    if (fam) entries.push(['font-family', `'${fam}', sans-serif`]);
  }
  if (typeof patch.fontSizePt === 'number' && patch.fontSizePt > 0) {
    entries.push(['font-size', `${patch.fontSizePt}pt`]);
  }
  if (patch.color) entries.push(['color', patch.color]);
  if (patch.bgColor) entries.push(['background-color', patch.bgColor]);
  if (typeof patch.bold === 'boolean') entries.push(['font-weight', patch.bold ? '700' : '400']);
  if (typeof patch.italic === 'boolean') entries.push(['font-style', patch.italic ? 'italic' : 'normal']);
  if (typeof patch.underline === 'boolean' || typeof patch.strikethrough === 'boolean') {
    const parts: string[] = [];
    if (patch.underline) parts.push('underline');
    if (patch.strikethrough) parts.push('line-through');
    entries.push(['text-decoration', parts.length > 0 ? parts.join(' ') : 'none']);
  }
  if (patch.textPosition) {
    if (patch.textPosition === 'super') {
      entries.push(['vertical-align', 'super']);
      entries.push(['font-size', '0.72em']);
    } else if (patch.textPosition === 'sub') {
      entries.push(['vertical-align', 'sub']);
      entries.push(['font-size', '0.72em']);
    } else {
      entries.push(['vertical-align', 'baseline']);
    }
  }
  return entries;
}

/**
 * Applies font/color/size/bold/italic/underline strictly to the selected Range inside a contentEditable
 * TextBox (supports single-line AND multi-line selections, nested overrides, and preserves selection
 * so multiple styles can be chained in a row).
 */
export function applyStyleToRichRange(
  rootEl: HTMLElement,
  range: Range | null,
  patch: RichTextStylePatch
): { html: string; text: string; newRange: Range | null } | null {
  if (!range || range.collapsed) return null;
  if (!rootEl.contains(range.commonAncestorContainer)) return null;

  const entries = patchToCssEntries(patch);
  if (entries.length === 0) return null;
  const propKeys = entries.map(([k]) => k);

  const frag = range.extractContents();

  // Strip conflicting styles/tags from descendants inside the extracted fragment so the new style always wins
  const propSet = new Set(propKeys);
  const descendants = Array.from(frag.querySelectorAll('*')).reverse();
  descendants.forEach((node) => {
    const el = node as HTMLElement;
    const style = el.getAttribute('style');
    if (style) {
      const map = parseStyleMap(style);
      propSet.forEach((p) => map.delete(p));
      const next = serializeStyleMap(map);
      if (next) el.setAttribute('style', next);
      else el.removeAttribute('style');
    }
    const tag = el.tagName.toUpperCase();
    const shouldUnwrap =
      (propSet.has('font-weight') && (tag === 'B' || tag === 'STRONG')) ||
      (propSet.has('font-style') && (tag === 'I' || tag === 'EM')) ||
      (propSet.has('text-decoration') && tag === 'U');
    if (shouldUnwrap && el.parentNode) {
      while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el);
      el.parentNode.removeChild(el);
    }
  });

  // Collect every non-empty text node inside the extracted fragment (works across multi-line blocks!)
  const walker = document.createTreeWalker(frag, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let cur = walker.nextNode();
  while (cur) {
    if (cur.textContent && cur.textContent.length > 0) {
      textNodes.push(cur as Text);
    }
    cur = walker.nextNode();
  }
  if (textNodes.length === 0) return null;

  const createdSpans: HTMLElement[] = [];
  textNodes.forEach((tn) => {
    const parent = tn.parentNode;
    if (
      parent instanceof HTMLElement &&
      parent.tagName.toUpperCase() === 'SPAN' &&
      parent.childNodes.length === 1
    ) {
      const map = parseStyleMap(parent.getAttribute('style') || '');
      entries.forEach(([k, v]) => map.set(k, v));
      const cleaned = sanitizeInlineStyle(serializeStyleMap(map));
      if (cleaned) parent.setAttribute('style', cleaned);
      createdSpans.push(parent);
    } else if (parent) {
      const span = document.createElement('span');
      const map = new Map<string, string>();
      entries.forEach(([k, v]) => map.set(k, v));
      const cleaned = sanitizeInlineStyle(serializeStyleMap(map));
      if (cleaned) span.setAttribute('style', cleaned);
      parent.replaceChild(span, tn);
      span.appendChild(tn);
      createdSpans.push(span);
    }
  });

  const firstChild = frag.firstChild;
  const lastChild = frag.lastChild;
  range.insertNode(frag);

  let newRange: Range | null = null;
  if (firstChild && lastChild) {
    newRange = document.createRange();
    try {
      const startTarget = createdSpans[0] || firstChild;
      const endTarget = createdSpans[createdSpans.length - 1] || lastChild;
      newRange.setStartBefore(startTarget);
      newRange.setEndAfter(endTarget);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(newRange);
      }
    } catch {
      newRange = null;
    }
  }

  const html = sanitizePrintRichHtml(rootEl.innerHTML);
  const text = stripHtmlToPlainText(html);
  return { html, text, newRange };
}

export interface RichLineEntry {
  html: string;
  text: string;
  isSpacer: boolean;
  topStyle: {
    fontFamily?: string;
    fontSizePt?: number;
    color?: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
  };
}

function extractLineTopStyle(el: HTMLElement): RichLineEntry['topStyle'] {
  const map = parseStyleMap(el.getAttribute('style') || '');
  const out: RichLineEntry['topStyle'] = {};
  const fam = map.get('font-family');
  if (fam) {
    const first = fam.split(',')[0]?.replace(/["']/g, '').trim();
    if (first) out.fontFamily = first;
  }
  const sz = map.get('font-size');
  if (sz) {
    const m = /^(\d+(\.\d+)?)pt$/i.exec(sz);
    if (m) out.fontSizePt = Number(m[1]);
  }
  const color = map.get('color');
  if (color) out.color = color;
  const fw = map.get('font-weight');
  if (fw) out.bold = fw === 'bold' || parseInt(fw, 10) >= 600;
  const fs = map.get('font-style');
  if (fs) out.italic = fs === 'italic';
  const td = map.get('text-decoration');
  if (td) out.underline = td.includes('underline');
  return out;
}

/**
 * Splits a rich HTML block into top-level line entries while preserving inline styles & spacer divs.
 */
export function splitRichHtmlLines(richHtml: string): RichLineEntry[] {
  if (!richHtml || typeof DOMParser === 'undefined') return [];
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${sanitizePrintRichHtml(richHtml)}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return [];

  const entries: RichLineEntry[] = [];
  Array.from(root.childNodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) {
        entries.push({ html: escapeHtml(txt), text: txt, isSpacer: false, topStyle: {} });
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'BR') {
      entries.push({ html: '', text: '', isSpacer: true, topStyle: {} });
      return;
    }
    if (isSpacerElement(el)) {
      entries.push({ html: el.outerHTML, text: '', isSpacer: true, topStyle: {} });
      return;
    }
    const text = (el.textContent || '').trim();
    if (!text) {
      entries.push({ html: el.outerHTML, text: '', isSpacer: true, topStyle: {} });
      return;
    }
    entries.push({
      html: el.outerHTML,
      text,
      isSpacer: false,
      topStyle: extractLineTopStyle(el),
    });
  });

  return entries;
}
