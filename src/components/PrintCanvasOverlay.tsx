import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Lock,
  Move,
  Pencil,
  RotateCw,
  Scissors,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  colorWithOpacity,
  PrintTextboxObject,
  resolveLiveTokens,
} from '../utils/printConfig';
import {
  applyStyleToRichRange,
  plainTextToRichHtml,
  resolveRichHtmlTokens,
  RichTextStylePatch,
  sanitizePrintRichHtml,
  stripHtmlToPlainText,
} from '../utils/printRichText';

export interface RichSelectionHandle {
  tbId: string;
  selectedText: string;
  applyStyle: (patch: RichTextStylePatch) => boolean;
  insertTokenAtCaret?: (token: string) => boolean;
  clearSelection: () => void;
}

interface PrintCanvasOverlayProps {
  textboxes: PrintTextboxObject[];
  selectedId: string | null;
  selectedIds?: string[];
  /** Incrementing trigger from parent (e.g. pressing Enter in Object Mode) enters Text Editing Mode on selectedId */
  enterEditSignal?: number;
  /** Optional filter to split rendering behind vs in front of main document content */
  layerFilter?: 'behind' | 'front';
  /** Anchor scope: 'page' (default, legacy absolute page %) or 'after_table' (flows below table in `.ks-after-table-anchor`). */
  anchorMode?: 'page' | 'after_table';
  /** Optional container ref for `after_table` drag/resize measurements (defaults to `paperRef`). */
  anchorRef?: React.RefObject<HTMLDivElement | null>;
  paperRef: React.RefObject<HTMLDivElement | null>;
  bw: boolean;
  hideChrome?: boolean;
  liveMap: Record<string, string>;
  showRawTokens?: boolean;
  onSelect: (id: string, opts?: { shiftKey?: boolean }) => void;
  onUpdate: (id: string, patch: Partial<PrintTextboxObject>, commitHistory?: boolean) => void;
  onBatchUpdate?: (updates: Array<{ id: string; patch: Partial<PrintTextboxObject> }>, commitHistory?: boolean) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleLock: (id: string) => void;
  onQuickSplit?: (id: string) => void;
  onRichSelectionChange?: (handle: RichSelectionHandle | null) => void;
  onEditingChange?: (editingId: string | null) => void;
  onCommitDrag: () => void;
}

function renderTokenizedText(
  text: string,
  liveMap: Record<string, string>,
  showRawTokens: boolean,
  hideChrome: boolean,
  listStyle?: PrintTextboxObject['listStyle']
): React.ReactNode {
  if (!text) return ' ';
  const formatPlainWithList = (raw: string): string => {
    if (!listStyle || listStyle === 'none') return raw;
    return raw
      .split(/\r?\n/)
      .map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        return listStyle === 'bullet' ? `• ${trimmed}` : `${idx + 1}. ${trimmed}`;
      })
      .join('\n');
  };
  if (hideChrome || !showRawTokens || !text.includes('{{')) {
    return formatPlainWithList(resolveLiveTokens(text, liveMap));
  }
  const parts = text.split(/(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/g);
  return parts.map((part, idx) => {
    const match = /^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/.exec(part);
    if (!match) return <React.Fragment key={idx}>{part}</React.Fragment>;
    const key = match[1];
    const resolved = Object.prototype.hasOwnProperty.call(liveMap, key);
    return (
      <span
        key={idx}
        className={`inline-block rounded px-1 py-0 text-[0.88em] font-bold border align-baseline ${
          resolved
            ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
            : 'bg-amber-100 text-amber-900 border-amber-400'
        }`}
        title={resolved ? `តម្លៃពិត៖ ${liveMap[key]}` : 'មិនស្គាល់អថេរនេះទេ'}
      >
        {`{{${key}}}`}
      </span>
    );
  });
}

function getShadowCss(shadow: PrintTextboxObject['shadow'], bw: boolean): string | undefined {
  if (bw || !shadow || shadow === 'none') return undefined;
  if (shadow === 'soft') return '0 3px 10px rgba(15, 23, 42, 0.16)';
  return '0 8px 20px rgba(15, 23, 42, 0.30)';
}

function getTextShadowCss(shadow: PrintTextboxObject['textShadow'], bw: boolean): string | undefined {
  if (bw || !shadow || shadow === 'none') return undefined;
  if (shadow === 'soft') return '0 1px 2px rgba(15, 23, 42, 0.32)';
  return '0 2px 5px rgba(15, 23, 42, 0.55)';
}

function getShapeClipPath(shape?: PrintTextboxObject['shape']): string | undefined {
  switch (shape) {
    case 'diamond':
      return 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)';
    case 'arrow':
      return 'polygon(0% 18%, 70% 18%, 70% 0%, 100% 50%, 70% 100%, 70% 82%, 0% 82%)';
    case 'speech':
      return 'polygon(0% 0%, 100% 0%, 100% 78%, 62% 78%, 48% 100%, 42% 78%, 0% 78%)';
    default:
      return undefined;
  }
}

function getShapeRadius(tb: PrintTextboxObject): string {
  switch (tb.shape) {
    case 'pill':
      return '9999px';
    case 'circle':
      return '50%';
    case 'rounded':
      return `${Math.max(10, tb.borderRadiusPx || 12)}px`;
    default:
      return `${tb.borderRadiusPx || 0}px`;
  }
}

function resolveBackgroundCss(tb: PrintTextboxObject, bw: boolean): string {
  const mode = tb.fillMode || (tb.bgColor && tb.bgColor !== 'transparent' ? 'solid' : 'none');
  if (mode === 'none') return 'transparent';
  if (mode === 'gradient') {
    const c1 = bw ? '#e2e8f0' : tb.bgColor === 'transparent' ? '#dbeafe' : tb.bgColor;
    const c2 = bw ? '#cbd5e1' : tb.gradientColor2 || '#c7d2fe';
    const angle = typeof tb.gradientAngleDeg === 'number' ? tb.gradientAngleDeg : 135;
    return `linear-gradient(${angle}deg, ${c1}, ${c2})`;
  }
  return bw ? (tb.bgColor === 'transparent' ? 'transparent' : '#f1f5f9') : tb.bgColor;
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

const HANDLE_DEFS: Array<{ dir: ResizeDir; className: string; cursor: string; title: string }> = [
  { dir: 'n', className: '-top-1.5 left-1/2 -translate-x-1/2 h-2.5 w-6 rounded-full', cursor: 'ns-resize', title: 'ទាញកែកម្ពស់ខាងលើ' },
  { dir: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2 h-2.5 w-6 rounded-full', cursor: 'ns-resize', title: 'ទាញកែកម្ពស់ខាងក្រោម' },
  { dir: 'w', className: 'top-1/2 -left-1.5 -translate-y-1/2 h-6 w-2.5 rounded-full', cursor: 'ew-resize', title: 'ទាញកែទទឹងខាងឆ្វេង' },
  { dir: 'e', className: 'top-1/2 -right-1.5 -translate-y-1/2 h-6 w-2.5 rounded-full', cursor: 'ew-resize', title: 'ទាញកែទទឹងខាងស្ដាំ' },
  { dir: 'nw', className: '-top-2 -left-2 h-3.5 w-3.5 rounded-full', cursor: 'nwse-resize', title: 'ទាញជ្រុងលើ-ឆ្វេង (Shift = រក្សាសមាមាត្រ)' },
  { dir: 'ne', className: '-top-2 -right-2 h-3.5 w-3.5 rounded-full', cursor: 'nesw-resize', title: 'ទាញជ្រុងលើ-ស្ដាំ (Shift = រក្សាសមាមាត្រ)' },
  { dir: 'sw', className: '-bottom-2 -left-2 h-3.5 w-3.5 rounded-full', cursor: 'nesw-resize', title: 'ទាញជ្រុងក្រោម-ឆ្វេង (Shift = រក្សាសមាមាត្រ)' },
  { dir: 'se', className: '-bottom-2 -right-2 h-3.5 w-3.5 rounded-full', cursor: 'nwse-resize', title: 'ទាញជ្រុងក្រោម-ស្ដាំ (Shift = រក្សាសមាមាត្រ)' },
];

export const PrintCanvasOverlay: React.FC<PrintCanvasOverlayProps> = ({
  textboxes,
  selectedId,
  selectedIds = [],
  enterEditSignal = 0,
  layerFilter,
  anchorMode = 'page',
  anchorRef,
  paperRef,
  bw,
  hideChrome = false,
  liveMap,
  showRawTokens = false,
  onSelect,
  onUpdate,
  onBatchUpdate,
  onDuplicate,
  onDelete,
  onToggleLock,
  onQuickSplit,
  onRichSelectionChange,
  onEditingChange,
  onCommitDrag,
}) => {
  const [snapX, setSnapX] = useState<number | null>(null);
  const [snapY, setSnapY] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragModeLabel, setDragModeLabel] = useState<'move' | 'resize' | 'rotate' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localHasSelection, setLocalHasSelection] = useState(false);

  const editDivRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastHtmlRef = useRef<string>('');
  const editingTbRef = useRef<PrintTextboxObject | null>(null);
  const prevEditSignalRef = useRef(enterEditSignal);

  const activeEditingBox = editingId ? textboxes.find((x) => x.id === editingId) || null : null;
  editingTbRef.current = activeEditingBox;

  const selectedSet = new Set(selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : []);

  const setEditing = useCallback(
    (id: string | null) => {
      setEditingId(id);
      onEditingChange?.(id);
    },
    [onEditingChange]
  );

  // Allow pressing Enter in Object Mode to enter Text Editing Mode
  useEffect(() => {
    if (enterEditSignal !== prevEditSignalRef.current) {
      prevEditSignalRef.current = enterEditSignal;
      if (selectedId && !hideChrome) {
        const tb = textboxes.find((x) => x.id === selectedId);
        const matchesAnchor =
          anchorMode === 'after_table'
            ? tb?.anchor === 'after_table'
            : tb?.anchor !== 'after_table';
        if (
          tb &&
          !tb.locked &&
          matchesAnchor &&
          (!layerFilter || (tb.wrapLayer || 'front') === layerFilter)
        ) {
          setEditing(tb.id);
        }
      }
    }
  }, [enterEditSignal, selectedId, hideChrome, textboxes, layerFilter, anchorMode, setEditing]);

  // Esc while in Editing Mode exits back to Object Mode (NOT Idle!)
  const exitToObjectMode = useCallback(() => {
    setEditing(null);
    savedRangeRef.current = null;
    setLocalHasSelection(false);
    onRichSelectionChange?.(null);
    onCommitDrag();
  }, [onCommitDrag, onRichSelectionChange, setEditing]);

  const applySelectionStyle = useCallback(
    (patch: RichTextStylePatch): boolean => {
      const el = editDivRef.current;
      const tb = editingTbRef.current;
      if (!el || !tb || !savedRangeRef.current || savedRangeRef.current.collapsed) return false;
      const result = applyStyleToRichRange(el, savedRangeRef.current, patch);
      if (!result) return false;
      lastHtmlRef.current = result.html;
      if (result.newRange) {
        savedRangeRef.current = result.newRange.cloneRange();
      }
      onUpdate(tb.id, { richHtml: result.html, text: result.text }, true);
      return true;
    },
    [onUpdate]
  );

  const insertTokenAtCaret = useCallback(
    (token: string): boolean => {
      const el = editDivRef.current;
      const tb = editingTbRef.current;
      if (!el || !tb || !token) return false;
      const range = savedRangeRef.current;
      if (!range || !el.contains(range.commonAncestorContainer)) return false;
      try {
        range.deleteContents();
        const tn = document.createTextNode(token);
        range.insertNode(tn);
        const nextRange = document.createRange();
        nextRange.setStartAfter(tn);
        nextRange.collapse(true);
        savedRangeRef.current = nextRange.cloneRange();
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
        const html = sanitizePrintRichHtml(el.innerHTML);
        lastHtmlRef.current = html;
        const text = stripHtmlToPlainText(html);
        onUpdate(tb.id, { richHtml: html, text }, true);
        return true;
      } catch {
        return false;
      }
    },
    [onUpdate]
  );

  const clearSelection = useCallback(() => {
    savedRangeRef.current = null;
    setLocalHasSelection(false);
    window.getSelection()?.removeAllRanges();
    onRichSelectionChange?.(null);
  }, [onRichSelectionChange]);

  // Clear edit mode if selected TextBox changed externally
  useEffect(() => {
    if (editingId && selectedId !== editingId) {
      setEditing(null);
      savedRangeRef.current = null;
      setLocalHasSelection(false);
      onRichSelectionChange?.(null);
    }
  }, [selectedId, editingId, onRichSelectionChange, setEditing]);

  // Initialize / sync contentEditable HTML without jumping caret
  useEffect(() => {
    if (!editingId || !editDivRef.current || !activeEditingBox) return;
    const targetHtml = sanitizePrintRichHtml(
      activeEditingBox.richHtml || plainTextToRichHtml(activeEditingBox.text)
    );
    if (targetHtml !== lastHtmlRef.current) {
      editDivRef.current.innerHTML = targetHtml;
      lastHtmlRef.current = targetHtml;
    }
  }, [editingId, activeEditingBox?.richHtml, activeEditingBox?.text]);

  useEffect(() => {
    if (!editingId) return;
    lastHtmlRef.current = '';
    const el = editDivRef.current;
    const tb = editingTbRef.current;
    if (el && tb) {
      const initHtml = sanitizePrintRichHtml(tb.richHtml || plainTextToRichHtml(tb.text));
      el.innerHTML = initHtml;
      lastHtmlRef.current = initHtml;
      window.setTimeout(() => {
        el.focus();
      }, 15);
    }
  }, [editingId]);

  // Track highlighted text selection inside inline editor so sidebar Font/Color/B-I-U-S apply directly!
  useEffect(() => {
    if (!editingId) return;
    const handleSelChange = () => {
      const el = editDivRef.current;
      if (!el) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) return;

      if (!range.collapsed && sel.toString().length > 0) {
        savedRangeRef.current = range.cloneRange();
        setLocalHasSelection(true);
        onRichSelectionChange?.({
          tbId: editingId,
          selectedText: sel.toString(),
          applyStyle: applySelectionStyle,
          insertTokenAtCaret,
          clearSelection,
        });
      } else {
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl?.closest('[data-ks-keep-edit="1"]') || activeEl?.closest('.ks-editor-chrome')) {
          return;
        }
        savedRangeRef.current = range.cloneRange();
        setLocalHasSelection(false);
        onRichSelectionChange?.({
          tbId: editingId,
          selectedText: '',
          applyStyle: applySelectionStyle,
          insertTokenAtCaret,
          clearSelection,
        });
      }
    };
    document.addEventListener('selectionchange', handleSelChange);
    return () => document.removeEventListener('selectionchange', handleSelChange);
  }, [editingId, applySelectionStyle, insertTokenAtCaret, clearSelection, onRichSelectionChange]);

  // Clicking outside exits Text Editing Mode cleanly back to Object Mode
  useEffect(() => {
    if (!editingId) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(`[data-ks-textbox="${editingId}"]`) ||
        target.closest('.ks-editor-chrome') ||
        target.closest('[data-ks-keep-edit="1"]')
      ) {
        return;
      }
      exitToObjectMode();
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => document.removeEventListener('pointerdown', handleOutside, true);
  }, [editingId, exitToObjectMode]);

  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize' | 'rotate';
    dir?: ResizeDir;
    isAfterTable: boolean;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origOffsetYPx: number;
    origW: number;
    origH: number;
    origRot: number;
    centerX: number;
    centerY: number;
    paperW: number;
    paperH: number;
    containerScale: number;
    boxW: number;
    boxH: number;
    multiOrigins: Array<{ id: string; xPct: number; yPct: number; offsetYPx: number }>;
    moved: boolean;
  } | null>(null);

  const visibleBoxes = (textboxes || []).filter((tb) => {
    if (tb.hidden) return false;
    if (hideChrome && tb.autoHideInPrint) return false;
    const isAfterTable = tb.anchor === 'after_table';
    if (anchorMode === 'after_table' ? !isAfterTable : isAfterTable) return false;
    if (layerFilter && (tb.wrapLayer || 'front') !== layerFilter) return false;
    return true;
  });

  if (visibleBoxes.length === 0) return null;

  const startPointer = (
    e: React.PointerEvent,
    tb: PrintTextboxObject,
    mode: 'move' | 'resize' | 'rotate',
    dir?: ResizeDir
  ) => {
    if (hideChrome) return;
    // Inside Text Editing Mode, disable drag-to-move on the text body (outer handles/move button still work!)
    if (mode === 'move' && editingId === tb.id && !(e.currentTarget as HTMLElement).hasAttribute('data-ks-move-btn')) {
      return;
    }
    if (tb.locked) return;

    e.stopPropagation();
    e.preventDefault();
    const isAfterTable = anchorMode === 'after_table';
    const hostEl = (isAfterTable ? anchorRef?.current : null) || paperRef.current;
    if (!hostEl) return;
    const pRect = hostEl.getBoundingClientRect();
    const targetBox = (e.currentTarget as HTMLElement).closest('[data-ks-textbox]') as HTMLElement | null;
    const bRect = targetBox?.getBoundingClientRect();
    const pW = Math.max(pRect.width, 1);
    const pH = Math.max(pRect.height, 1);
    const containerScale = pRect.width / Math.max(hostEl.offsetWidth || 1, 1) || 1;
    const measuredHPct = bRect ? (bRect.height / pH) * 100 : 8;

    // Multi-select drag moves ALL selected boxes (or same groupId!) together within same anchor scope
    let moveGroupIds = selectedSet.has(tb.id) ? Array.from(selectedSet) : [tb.id];
    if (tb.groupId) {
      const grouped = textboxes.filter((x) => x.groupId === tb.groupId && !x.locked).map((x) => x.id);
      moveGroupIds = Array.from(new Set([...moveGroupIds, ...grouped]));
    }
    const multiOrigins = textboxes
      .filter(
        (x) =>
          moveGroupIds.includes(x.id) &&
          !x.locked &&
          (isAfterTable ? x.anchor === 'after_table' : x.anchor !== 'after_table')
      )
      .map((x) => ({ id: x.id, xPct: x.xPct, yPct: x.yPct, offsetYPx: x.offsetYPx ?? 0 }));

    if (!e.shiftKey || !selectedSet.has(tb.id)) {
      onSelect(tb.id, { shiftKey: e.shiftKey });
    }

    setDraggingId(tb.id);
    setDragModeLabel(mode);
    dragRef.current = {
      id: tb.id,
      mode,
      dir,
      isAfterTable,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: tb.xPct,
      origY: tb.yPct,
      origOffsetYPx: tb.offsetYPx ?? 0,
      origW: tb.widthPct,
      origH: typeof tb.heightPct === 'number' && tb.heightPct > 0 ? tb.heightPct : measuredHPct,
      origRot: tb.rotationDeg || 0,
      centerX: bRect ? bRect.left + bRect.width / 2 : e.clientX,
      centerY: bRect ? bRect.top + bRect.height / 2 : e.clientY,
      paperW: pW,
      paperH: pH,
      containerScale,
      boxW: bRect?.width || 100,
      boxH: bRect?.height || 40,
      multiOrigins,
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();

    if (d.mode === 'rotate') {
      d.moved = true;
      // Exact rotation formula: θ = atan2(mouseY - cy, mouseX - cx) * (180/π) + 90°
      let angle = Math.atan2(e.clientY - d.centerY, e.clientX - d.centerX) * (180 / Math.PI) + 90;
      if (e.shiftKey) {
        angle = Math.round(angle / 15) * 15;
      }
      // Normalize to -180..180
      while (angle > 180) angle -= 360;
      while (angle < -180) angle += 360;
      onUpdate(d.id, { rotationDeg: Math.round(angle) }, false);
      return;
    }

    let dxPct = ((e.clientX - d.startClientX) / d.paperW) * 100;
    let dyPct = ((e.clientY - d.startClientY) / d.paperH) * 100;
    let dyPx = (e.clientY - d.startClientY) / Math.max(d.containerScale, 0.01);
    if (Math.abs(dxPct) > 0.1 || Math.abs(dyPct) > 0.1 || Math.abs(dyPx) > 0.5) d.moved = true;

    if (d.mode === 'move') {
      // Shift key = Axis Lock (strictly horizontal or vertical!)
      if (e.shiftKey) {
        if (Math.abs(dxPct) >= Math.abs(dyPct)) {
          dyPct = 0;
          dyPx = 0;
        } else {
          dxPct = 0;
        }
      }

      if (d.isAfterTable) {
        let nextX = Math.max(-10, Math.min(98, d.origX + dxPct));
        const nextOffsetY = Math.max(0, d.origOffsetYPx + dyPx);
        const snapTolX = Math.max(0.7, (5 / d.paperW) * 100);
        const xTargets: number[] = [0, 50, 100];
        visibleBoxes.forEach((other) => {
          if (other.id === d.id || other.hidden) return;
          xTargets.push(other.xPct, other.xPct + other.widthPct / 2, other.xPct + other.widthPct);
        });
        let snappedXLine: number | null = null;
        const myLeft = nextX;
        const myCenterX = nextX + d.origW / 2;
        const myRight = nextX + d.origW;
        for (const tx of xTargets) {
          if (Math.abs(myCenterX - tx) <= snapTolX) {
            nextX = tx - d.origW / 2;
            snappedXLine = tx;
            break;
          }
          if (Math.abs(myLeft - tx) <= snapTolX) {
            nextX = tx;
            snappedXLine = tx;
            break;
          }
          if (Math.abs(myRight - tx) <= snapTolX) {
            nextX = tx - d.origW;
            snappedXLine = tx;
            break;
          }
        }
        setSnapX(snappedXLine);
        setSnapY(null);

        const finalDx = nextX - d.origX;
        const finalDyPx = nextOffsetY - d.origOffsetYPx;
        if (d.multiOrigins.length > 1 && onBatchUpdate) {
          onBatchUpdate(
            d.multiOrigins.map((m) => ({
              id: m.id,
              patch: {
                xPct: Number(Math.max(-10, Math.min(98, m.xPct + finalDx)).toFixed(2)),
                offsetYPx: Number(Math.max(0, m.offsetYPx + finalDyPx).toFixed(1)),
              },
            })),
            false
          );
        } else {
          onUpdate(
            d.id,
            {
              xPct: Number(nextX.toFixed(2)),
              offsetYPx: Number(nextOffsetY.toFixed(1)),
            },
            false
          );
        }
        return;
      }

      // Page-anchored bounds match PrintElementsOverlay (-50..120 X, -50..150 Y) so multi-page textboxes never snap back
      let nextX = Math.max(-50, Math.min(120, d.origX + dxPct));
      let nextY = Math.max(-50, Math.min(150, d.origY + dyPct));

      // Smart snapping to page center/margins + OTHER visible TextBoxes' edges/centers (~5px threshold)
      const snapTolX = Math.max(0.7, (5 / d.paperW) * 100);
      const snapTolY = Math.max(0.6, (5 / d.paperH) * 100);
      const boxHPct = (d.boxH / d.paperH) * 100;

      const xTargets: number[] = [4, 50, 96];
      const yTargets: number[] = [4, 50, 96];
      visibleBoxes.forEach((other) => {
        if (other.id === d.id || other.hidden) return;
        xTargets.push(other.xPct, other.xPct + other.widthPct / 2, other.xPct + other.widthPct);
        yTargets.push(other.yPct);
      });

      let snappedXLine: number | null = null;
      const myLeft = nextX;
      const myCenterX = nextX + d.origW / 2;
      const myRight = nextX + d.origW;
      for (const tx of xTargets) {
        if (Math.abs(myCenterX - tx) <= snapTolX) {
          nextX = tx - d.origW / 2;
          snappedXLine = tx;
          break;
        }
        if (Math.abs(myLeft - tx) <= snapTolX) {
          nextX = tx;
          snappedXLine = tx;
          break;
        }
        if (Math.abs(myRight - tx) <= snapTolX) {
          nextX = tx - d.origW;
          snappedXLine = tx;
          break;
        }
      }
      setSnapX(snappedXLine);

      let snappedYLine: number | null = null;
      const myTop = nextY;
      const myCenterY = nextY + boxHPct / 2;
      for (const ty of yTargets) {
        if (Math.abs(myCenterY - ty) <= snapTolY) {
          nextY = ty - boxHPct / 2;
          snappedYLine = ty;
          break;
        }
        if (Math.abs(myTop - ty) <= snapTolY) {
          nextY = ty;
          snappedYLine = ty;
          break;
        }
      }
      setSnapY(snappedYLine);

      const finalDx = nextX - d.origX;
      const finalDy = nextY - d.origY;

      if (d.multiOrigins.length > 1 && onBatchUpdate) {
        onBatchUpdate(
          d.multiOrigins.map((m) => ({
            id: m.id,
            patch: {
              xPct: Number(Math.max(-50, Math.min(120, m.xPct + finalDx)).toFixed(2)),
              yPct: Number(Math.max(-50, Math.min(150, m.yPct + finalDy)).toFixed(2)),
            },
          })),
          false
        );
      } else {
        onUpdate(
          d.id,
          {
            xPct: Number(nextX.toFixed(2)),
            yPct: Number(nextY.toFixed(2)),
          },
          false
        );
      }
    } else {
      // 8-direction box resize — NEVER changes fontSizePt! Minimum 24px bounds + Shift aspect-ratio lock on corners!
      const dir = d.dir || 'e';
      const minW = Math.max(3.5, (24 / d.paperW) * 100);
      const minH = Math.max(2.2, (24 / d.paperH) * 100);
      const isCorner = dir.length === 2;
      let effDx = dxPct;
      let effDy = dyPct;

      if (isCorner && e.shiftKey && d.origH > 0) {
        const ratio = (d.origW * d.paperW) / Math.max(1, d.origH * d.paperH);
        const signedW = dir.includes('e') ? effDx : -effDx;
        const nextWPx = Math.max(24, (d.origW + signedW) * (d.paperW / 100));
        const targetHPx = nextWPx / Math.max(0.1, ratio);
        const targetHPct = (targetHPx / d.paperH) * 100;
        effDy = dir.includes('s') ? targetHPct - d.origH : d.origH - targetHPct;
      }

      const patch: Partial<PrintTextboxObject> = {};
      if (dir.includes('e')) {
        patch.widthPct = Number(Math.max(minW, Math.min(120 - d.origX, d.origW + effDx)).toFixed(2));
      }
      if (dir.includes('w')) {
        const clampedDx = Math.max(-50 - d.origX, Math.min(d.origW - minW, effDx));
        patch.xPct = Number((d.origX + clampedDx).toFixed(2));
        patch.widthPct = Number((d.origW - clampedDx).toFixed(2));
      }
      if (d.isAfterTable) {
        if (dir.includes('n')) {
          patch.offsetYPx = Number(Math.max(0, d.origOffsetYPx + dyPx).toFixed(1));
        }
      } else {
        if (dir.includes('s')) {
          patch.heightPct = Number(Math.max(minH, Math.min(150 - d.origY, d.origH + effDy)).toFixed(2));
          patch.autoFitHeight = false;
        }
        if (dir.includes('n')) {
          const clampedDy = Math.max(-50 - d.origY, Math.min(d.origH - minH, effDy));
          patch.yPct = Number((d.origY + clampedDy).toFixed(2));
          patch.heightPct = Number((d.origH - clampedDy).toFixed(2));
          patch.autoFitHeight = false;
        }
      }

      onUpdate(d.id, patch, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    const hadMove = d.moved;
    dragRef.current = null;
    setDraggingId(null);
    setDragModeLabel(null);
    setSnapX(null);
    setSnapY(null);
    if (hadMove) onCommitDrag();
  };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible">
      {/* Smart alignment snap guides (editor only) */}
      {!hideChrome && snapX !== null && (
        <div
          style={{ left: `${snapX}%` }}
          className="ks-editor-chrome no-print pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 w-[1px] border-l border-dashed border-fuchsia-500 z-[45]"
        />
      )}
      {!hideChrome && anchorMode !== 'after_table' && snapY !== null && (
        <div
          style={{ top: `${snapY}%` }}
          className="ks-editor-chrome no-print pointer-events-none absolute left-0 right-0 -translate-y-1/2 h-[1px] border-t border-dashed border-fuchsia-500 z-[45]"
        />
      )}

      {visibleBoxes.map((tb) => {
        const isPrimarySelected = !hideChrome && selectedId === tb.id;
        const isInSelection = !hideChrome && selectedSet.has(tb.id);
        const isEditing = !hideChrome && editingId === tb.id;
        const isAfterTableBox = anchorMode === 'after_table';
        const useExplicitHeight =
          !isAfterTableBox &&
          !tb.autoFitHeight &&
          typeof tb.heightPct === 'number' &&
          tb.heightPct > 0;
        const shapeClip = getShapeClipPath(tb.shape);
        const shapeRadius = getShapeRadius(tb);

        const bgCss = resolveBackgroundCss(tb, bw);
        const bgOpacity = Math.max(0, Math.min(1, (tb.fillOpacity ?? 100) / 100));
        const strokeResolved = colorWithOpacity(
          bw ? '#000000' : tb.borderColor || '#000000',
          tb.strokeOpacity ?? 100
        );
        const textResolved = colorWithOpacity(
          bw ? '#000000' : tb.color || '#0f172a',
          tb.textOpacity ?? 100
        );

        const padT = tb.paddingTopPx ?? tb.paddingPx ?? 4;
        const padR = tb.paddingRightPx ?? tb.paddingPx ?? 4;
        const padB = tb.paddingBottomPx ?? tb.paddingPx ?? 4;
        const padL = tb.paddingLeftPx ?? tb.paddingPx ?? 4;

        const decoParts: string[] = [];
        if (tb.underline) decoParts.push('underline');
        if (tb.strikethrough) decoParts.push('line-through');

        const isVerticalRl = tb.textDirection === 'vertical-rl';
        const innerRotateDeg =
          tb.textDirection === 'rotate-90' ? 90 : tb.textDirection === 'rotate-270' ? -90 : 0;

        const hasMultipleParts =
          /\r?\n/.test(tb.text || '') || (tb.text || '').trim().split(/\s+/).length >= 2;

        const textSurfaceStyle: React.CSSProperties = {
          position: 'relative',
          zIndex: 1,
          fontFamily: `"${(tb.fontFamily || 'Kantumruy Pro').replace(/"/g, '')}", sans-serif`,
          fontSize: `${tb.fontSizePt}pt`,
          color: textResolved,
          backgroundColor: tb.highlightColor && !bw ? tb.highlightColor : undefined,
          WebkitTextStroke:
            tb.textStrokeWidthPx && tb.textStrokeWidthPx > 0
              ? `${tb.textStrokeWidthPx}px ${bw ? '#000000' : tb.textStrokeColor || '#000000'}`
              : undefined,
          textShadow: getTextShadowCss(tb.textShadow, bw),
          fontWeight: tb.bold ? 700 : 400,
          fontStyle: tb.italic ? 'italic' : 'normal',
          textDecoration: decoParts.length > 0 ? decoParts.join(' ') : 'none',
          textTransform:
            tb.textCase === 'upper'
              ? 'uppercase'
              : tb.textCase === 'lower'
              ? 'lowercase'
              : tb.textCase === 'title'
              ? 'capitalize'
              : undefined,
          textAlign: tb.align,
          padding: `${padT}px ${padR}px ${padB}px ${padL}px`,
          lineHeight: tb.lineHeight ?? 1.45,
          letterSpacing: tb.letterSpacingPx ? `${tb.letterSpacingPx}px` : undefined,
          fontKerning: tb.kerning === false ? 'none' : 'normal',
          fontVariantLigatures: tb.ligatures === false ? 'none' : 'normal',
          verticalAlign:
            tb.textPosition === 'super'
              ? 'super'
              : tb.textPosition === 'sub'
              ? 'sub'
              : undefined,
          writingMode: isVerticalRl ? 'vertical-rl' : undefined,
          transform: innerRotateDeg ? `rotate(${innerRotateDeg}deg)` : undefined,
          whiteSpace: tb.richHtml ? 'normal' : 'pre-wrap',
          wordBreak: 'break-word',
          width: '100%',
          height: useExplicitHeight ? '100%' : undefined,
          display: !isEditing && useExplicitHeight ? 'flex' : undefined,
          flexDirection: !isEditing && useExplicitHeight ? 'column' : undefined,
          justifyContent:
            !isEditing && useExplicitHeight
              ? tb.verticalAlign === 'middle'
                ? 'center'
                : tb.verticalAlign === 'bottom'
                ? 'flex-end'
                : 'flex-start'
              : undefined,
          overflow: 'visible',
          boxSizing: 'border-box',
          outline: 'none',
        };

        return (
          <div
            key={tb.id}
            data-ks-textbox={tb.id}
            onClick={(e) => {
              if (hideChrome || tb.locked) return;
              e.stopPropagation();
              onSelect(tb.id, { shiftKey: e.shiftKey });
            }}
            style={{
              position: 'absolute',
              left: `${tb.xPct}%`,
              top: isAfterTableBox
                ? `${Number((tb.offsetYPx ?? 0).toFixed(1))}px`
                : `calc(var(--ks-overlay-h, 100%) * ${Number((tb.yPct / 100).toFixed(6))})`,
              width: `${tb.widthPct}%`,
              height: useExplicitHeight
                ? `calc(var(--ks-overlay-h, 100%) * ${Number((tb.heightPct! / 100).toFixed(6))})`
                : undefined,
              zIndex: isEditing ? Math.max(46, tb.zIndex || 10) : tb.zIndex || 10,
              transform: tb.rotationDeg ? `rotate(${tb.rotationDeg}deg)` : undefined,
              transformOrigin: 'center center',
              pointerEvents: !hideChrome && tb.locked && !isPrimarySelected ? 'none' : 'auto',
            }}
            className={`group ${
              hideChrome
                ? ''
                : isEditing
                ? 'outline-[1.5px] outline-dashed outline-blue-600/75'
                : isInSelection
                ? tb.locked
                  ? 'ring-[1.5px] ring-amber-500 ring-offset-0'
                  : 'ring-[1.5px] ring-blue-600 ring-offset-0'
                : 'hover:outline hover:outline-1 hover:outline-blue-400/75'
            }`}
          >
            {/* Separate Background Layer (opacity applies ONLY to fill/shape, text stays 100% crisp!) */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background: isEditing && bgCss === 'transparent' ? 'rgba(255,255,255,0.92)' : bgCss,
                opacity: isEditing && bgCss === 'transparent' ? 1 : bgOpacity,
                border:
                  !shapeClip && tb.borderWidthPx > 0
                    ? `${tb.borderWidthPx}px ${tb.strokeStyle || 'solid'} ${strokeResolved}`
                    : 'none',
                borderRadius: shapeClip ? undefined : shapeRadius,
                clipPath: shapeClip,
                boxShadow: getShadowCss(tb.shadow, bw),
                pointerEvents: 'none',
                zIndex: 0,
              }}
            />

            {/* State C: Text Editing Mode (contentEditable rich editor) */}
            {isEditing ? (
              <div
                ref={editDivRef}
                contentEditable
                suppressContentEditableWarning
                onClick={(e) => e.stopPropagation()}
                onInput={(e) => {
                  const html = sanitizePrintRichHtml((e.currentTarget as HTMLDivElement).innerHTML);
                  lastHtmlRef.current = html;
                  const text = stripHtmlToPlainText(html);
                  onUpdate(tb.id, { richHtml: html, text }, false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    exitToObjectMode();
                  }
                }}
                style={{ ...textSurfaceStyle, whiteSpace: 'normal', cursor: 'text' }}
                className="ks-rt-content block select-text min-h-[1.5em]"
              />
            ) : (
              /* State A (Idle) / State B (Object Mode) */
              <div
                onDoubleClick={(e) => {
                  if (hideChrome || tb.locked) return;
                  e.stopPropagation();
                  onSelect(tb.id);
                  setEditing(tb.id);
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && !tb.locked && !hideChrome) {
                    startPointer(e, tb, 'move');
                  }
                }}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse') handlePointerMove(e);
                }}
                onPointerUp={(e) => {
                  if (e.pointerType === 'mouse') handlePointerUp(e);
                }}
                onPointerCancel={(e) => {
                  if (e.pointerType === 'mouse') handlePointerUp(e);
                }}
                style={textSurfaceStyle}
                className={
                  hideChrome
                    ? tb.richHtml
                      ? 'ks-rt-content'
                      : ''
                    : `${tb.richHtml ? 'ks-rt-content ' : ''}${
                        tb.locked ? 'cursor-default select-none' : 'cursor-move select-none'
                      }`
                }
                {...(tb.richHtml
                  ? {
                      dangerouslySetInnerHTML: {
                        __html: resolveRichHtmlTokens(tb.richHtml, liveMap, showRawTokens, hideChrome),
                      },
                    }
                  : {})}
              >
                {tb.richHtml ? undefined : renderTokenizedText(tb.text, liveMap, showRawTokens, hideChrome, tb.listStyle)}
              </div>
            )}

            {/* Editor Chrome on Primary Selected Box */}
            {isPrimarySelected && (
              <>
                {/* Floating Rotation Handle (24px above top-center!) */}
                {!tb.locked && !isEditing && (
                  <div className="ks-editor-chrome no-print absolute -top-7 left-1/2 -translate-x-1/2 flex flex-col items-center z-[51]">
                    <button
                      type="button"
                      onPointerDown={(e) => startPointer(e, tb, 'rotate')}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      style={{ touchAction: 'none' }}
                      title="ទាញបង្វិល (Shift = ម្ដង 15°)"
                      aria-label="បង្វិល TextBox"
                      className="h-5 w-5 rounded-full bg-white border-2 border-blue-600 shadow flex items-center justify-center text-blue-700 hover:bg-blue-50 cursor-grab active:cursor-grabbing"
                    >
                      <RotateCw className="h-2.5 w-2.5" />
                    </button>
                    <div className="w-[1.5px] h-2 bg-blue-600 pointer-events-none" />
                  </div>
                )}

                {/* Slim Micro-Pill above TextBox (formatting moved to the Canva White Pill Toolbar!) */}
                <div
                  onMouseDown={(e) => {
                    if (isEditing && (e.target as HTMLElement).tagName !== 'INPUT') {
                      e.preventDefault();
                    }
                  }}
                  className="ks-editor-chrome no-print absolute -top-14 left-0 flex items-center gap-0.5 rounded-full bg-slate-900/95 px-1.5 py-0.5 shadow-lg text-white z-[52] whitespace-nowrap"
                >
                  {isEditing ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        exitToObjectMode();
                      }}
                      title="រួចរាល់ / Object Mode (Esc)"
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold hover:bg-emerald-500"
                    >
                      <Check className="h-3 w-3" />
                      <span>រួច</span>
                    </button>
                  ) : (
                    !tb.locked && (
                      <button
                        type="button"
                        data-ks-move-btn="1"
                        onPointerDown={(e) => startPointer(e, tb, 'move')}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        style={{ touchAction: 'none' }}
                        title="ចាប់ទាញផ្លាស់ទី (Shift = ត្រង់ដេក/ឈរ)"
                        className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold cursor-grab active:cursor-grabbing"
                      >
                        <Move className="h-3 w-3" />
                        <span className="hidden sm:inline">ទាញ</span>
                      </button>
                    )
                  )}

                  {!tb.locked && !isEditing && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditing(tb.id);
                      }}
                      title="កែអក្សរផ្ទាល់ (Enter / Double-click)"
                      className="rounded-full p-1 hover:bg-white/20"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                  {!isEditing && onQuickSplit && hasMultipleParts && !tb.locked && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickSplit(tb.id);
                      }}
                      title="បំបែកជួរជាប្រអប់តូច"
                      className="rounded p-0.5 hover:bg-indigo-500/50 text-indigo-200"
                    >
                      <Scissors className="h-3 w-3" />
                    </button>
                  )}
                  {!isEditing && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLock(tb.id);
                        }}
                        title={tb.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                        className={`rounded p-0.5 ${
                          tb.locked ? 'bg-amber-500 text-slate-950' : 'hover:bg-white/20'
                        }`}
                      >
                        {tb.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicate(tb.id);
                        }}
                        title="ចម្លង (Ctrl+D)"
                        className="rounded p-0.5 hover:bg-white/20"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(tb.id);
                        }}
                        title="លុប TextBox"
                        className="rounded p-0.5 text-rose-300 hover:bg-rose-500/30 hover:text-rose-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>

                {/* Live coordinate / angle pill during drag/resize/rotate */}
                {draggingId === tb.id && (
                  <div className="ks-editor-chrome no-print pointer-events-none absolute -bottom-6 left-0 rounded bg-blue-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white shadow tabular-nums whitespace-nowrap z-[50]">
                    {dragModeLabel === 'rotate'
                      ? `↻ ${tb.rotationDeg || 0}°`
                      : isAfterTableBox
                      ? `X:${tb.xPct.toFixed(1)}% Y:${(tb.offsetYPx ?? 0).toFixed(0)}px W:${tb.widthPct.toFixed(0)}%`
                      : `X:${tb.xPct.toFixed(1)}% Y:${tb.yPct.toFixed(1)}% W:${tb.widthPct.toFixed(0)}%${
                          useExplicitHeight ? ` H:${tb.heightPct!.toFixed(0)}%` : ''
                        }`}
                  </div>
                )}

                {isEditing && localHasSelection && (
                  <div className="ks-editor-chrome no-print pointer-events-none absolute -bottom-6 left-0 rounded bg-indigo-700 px-1.5 py-0.5 text-[9px] font-bold text-white shadow whitespace-nowrap z-[50]">
                    ✨ ជ្រើស Font / ពណ៌ ក្នុងផ្ទាំង «ជ្រើស» ដើម្បីកែតែផ្នែកនេះ
                  </div>
                )}

                {tb.autoHideInPrint && draggingId !== tb.id && !isEditing && (
                  <div className="ks-editor-chrome no-print pointer-events-none absolute -bottom-5 right-0 rounded bg-amber-100 border border-amber-300 px-1 py-0 text-[8.5px] font-extrabold text-amber-900 whitespace-nowrap">
                    មិន Print
                  </div>
                )}

                {/* 8-Direction Resize Handles — stay usable on BOTH Object Mode AND Text Editing Mode! */}
                {!tb.locked &&
                  HANDLE_DEFS.map((hd) => (
                    <button
                      key={hd.dir}
                      type="button"
                      onPointerDown={(e) => startPointer(e, tb, 'resize', hd.dir)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      style={{ touchAction: 'none', cursor: hd.cursor }}
                      aria-label={hd.title}
                      title={hd.title}
                      className={`ks-editor-chrome no-print absolute bg-blue-600 border-2 border-white shadow ${hd.className}`}
                    />
                  ))}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
