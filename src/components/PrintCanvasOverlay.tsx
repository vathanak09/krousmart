import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bold,
  Check,
  Copy,
  Italic,
  Lock,
  Move,
  Pencil,
  Scissors,
  Trash2,
  Underline,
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
  stripInlineStylePropsFromHtml,
} from '../utils/printRichText';

export interface RichSelectionHandle {
  tbId: string;
  selectedText: string;
  applyStyle: (patch: RichTextStylePatch) => boolean;
  clearSelection: () => void;
}

interface PrintCanvasOverlayProps {
  textboxes: PrintTextboxObject[];
  selectedId: string | null;
  paperRef: React.RefObject<HTMLDivElement | null>;
  bw: boolean;
  hideChrome?: boolean;
  liveMap: Record<string, string>;
  showRawTokens?: boolean;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<PrintTextboxObject>, commitHistory?: boolean) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleLock: (id: string) => void;
  onQuickSplit?: (id: string) => void;
  onRichSelectionChange?: (handle: RichSelectionHandle | null) => void;
  onCommitDrag: () => void;
}

function renderTokenizedText(
  text: string,
  liveMap: Record<string, string>,
  showRawTokens: boolean,
  hideChrome: boolean
): React.ReactNode {
  if (!text) return ' ';
  if (hideChrome || !showRawTokens || !text.includes('{{')) {
    return resolveLiveTokens(text, liveMap);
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

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

const HANDLE_DEFS: Array<{ dir: ResizeDir; className: string; cursor: string; title: string }> = [
  { dir: 'n', className: '-top-1.5 left-1/2 -translate-x-1/2 h-2.5 w-6 rounded-full', cursor: 'ns-resize', title: 'ទាញកែកម្ពស់ខាងលើ' },
  { dir: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2 h-2.5 w-6 rounded-full', cursor: 'ns-resize', title: 'ទាញកែកម្ពស់ខាងក្រោម' },
  { dir: 'w', className: 'top-1/2 -left-1.5 -translate-y-1/2 h-6 w-2.5 rounded-full', cursor: 'ew-resize', title: 'ទាញកែទទឹងខាងឆ្វេង' },
  { dir: 'e', className: 'top-1/2 -right-1.5 -translate-y-1/2 h-6 w-2.5 rounded-full', cursor: 'ew-resize', title: 'ទាញកែទទឹងខាងស្ដាំ' },
  { dir: 'nw', className: '-top-2 -left-2 h-3.5 w-3.5 rounded-full', cursor: 'nwse-resize', title: 'ទាញជ្រុងលើ-ឆ្វេង' },
  { dir: 'ne', className: '-top-2 -right-2 h-3.5 w-3.5 rounded-full', cursor: 'nesw-resize', title: 'ទាញជ្រុងលើ-ស្ដាំ' },
  { dir: 'sw', className: '-bottom-2 -left-2 h-3.5 w-3.5 rounded-full', cursor: 'nesw-resize', title: 'ទាញជ្រុងក្រោម-ឆ្វេង' },
  { dir: 'se', className: '-bottom-2 -right-2 h-3.5 w-3.5 rounded-full', cursor: 'nwse-resize', title: 'ទាញជ្រុងក្រោម-ស្ដាំ' },
];

export const PrintCanvasOverlay: React.FC<PrintCanvasOverlayProps> = ({
  textboxes,
  selectedId,
  paperRef,
  bw,
  hideChrome = false,
  liveMap,
  showRawTokens = false,
  onSelect,
  onUpdate,
  onDuplicate,
  onDelete,
  onToggleLock,
  onQuickSplit,
  onRichSelectionChange,
  onCommitDrag,
}) => {
  const [snapX, setSnapX] = useState<number | null>(null);
  const [snapY, setSnapY] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localHasSelection, setLocalHasSelection] = useState(false);

  const editDivRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastHtmlRef = useRef<string>('');
  const editingTbRef = useRef<PrintTextboxObject | null>(null);

  const activeEditingBox = editingId ? textboxes.find((x) => x.id === editingId) || null : null;
  editingTbRef.current = activeEditingBox;

  const finishEditing = useCallback(() => {
    setEditingId(null);
    savedRangeRef.current = null;
    setLocalHasSelection(false);
    onRichSelectionChange?.(null);
    onCommitDrag();
  }, [onCommitDrag, onRichSelectionChange]);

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

  const clearSelection = useCallback(() => {
    savedRangeRef.current = null;
    setLocalHasSelection(false);
    window.getSelection()?.removeAllRanges();
    onRichSelectionChange?.(null);
  }, [onRichSelectionChange]);

  // Clear edit mode if selected TextBox changed externally
  useEffect(() => {
    if (editingId && selectedId !== editingId) {
      setEditingId(null);
      savedRangeRef.current = null;
      setLocalHasSelection(false);
      onRichSelectionChange?.(null);
    }
  }, [selectedId, editingId, onRichSelectionChange]);

  // Initialize contentEditable HTML once on entering edit mode (and sync external Undo/Redo or inspector edits)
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

  // Focus editor once when opening edit mode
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

  // Track highlighted text selection inside the inline canvas editor so sidebar Font/Color/B-I-U can apply directly!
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
          clearSelection,
        });
      } else {
        // Don't wipe savedRange when user clicks into the inspector panel or font picker modal
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl?.closest('[data-ks-keep-edit="1"]') || activeEl?.closest('.ks-editor-chrome')) {
          return;
        }
        savedRangeRef.current = null;
        setLocalHasSelection(false);
        onRichSelectionChange?.(null);
      }
    };
    document.addEventListener('selectionchange', handleSelChange);
    return () => document.removeEventListener('selectionchange', handleSelChange);
  }, [editingId, applySelectionStyle, clearSelection, onRichSelectionChange]);

  // Exit edit mode ONLY when clicking outside the textbox, floating toolbar, inspector sidebar, mobile sheet, and font picker modal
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
      finishEditing();
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => document.removeEventListener('pointerdown', handleOutside, true);
  }, [editingId, finishEditing]);

  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    dir?: ResizeDir;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    paperW: number;
    paperH: number;
    boxW: number;
    boxH: number;
    moved: boolean;
  } | null>(null);

  const visibleBoxes = (textboxes || []).filter((tb) => {
    if (tb.hidden) return false;
    if (hideChrome && tb.autoHideInPrint) return false;
    return true;
  });

  if (visibleBoxes.length === 0) return null;

  const applyQuickFormat = (tb: PrintTextboxObject, patch: RichTextStylePatch) => {
    // 1. If text is highlighted inside inline editor, apply strictly to the selection!
    if (editingId === tb.id && localHasSelection && applySelectionStyle(patch)) {
      return;
    }
    // 2. Otherwise apply to the whole box while stripping ONLY that single property from inner rich spans
    const stripProps: Array<
      'color' | 'font-family' | 'font-size' | 'font-weight' | 'font-style' | 'text-decoration' | 'background-color'
    > = [];
    const boxPatch: Partial<PrintTextboxObject> = {};
    if (patch.color) {
      boxPatch.color = patch.color;
      stripProps.push('color');
    }
    if (typeof patch.bold === 'boolean') {
      boxPatch.bold = patch.bold;
      stripProps.push('font-weight');
    }
    if (typeof patch.italic === 'boolean') {
      boxPatch.italic = patch.italic;
      stripProps.push('font-style');
    }
    if (typeof patch.underline === 'boolean') {
      boxPatch.underline = patch.underline;
      stripProps.push('text-decoration');
    }
    if (typeof patch.fontSizePt === 'number') {
      boxPatch.fontSizePt = patch.fontSizePt;
      stripProps.push('font-size');
    }
    if (patch.fontFamily) {
      boxPatch.fontFamily = patch.fontFamily;
      stripProps.push('font-family');
    }
    if (tb.richHtml && stripProps.length > 0) {
      const nextHtml = stripInlineStylePropsFromHtml(tb.richHtml, stripProps);
      boxPatch.richHtml = nextHtml;
      lastHtmlRef.current = nextHtml;
      if (editingId === tb.id && editDivRef.current) {
        editDivRef.current.innerHTML = nextHtml;
      }
    }
    onUpdate(tb.id, boxPatch, true);
  };

  const startPointer = (
    e: React.PointerEvent,
    tb: PrintTextboxObject,
    mode: 'move' | 'resize',
    dir?: ResizeDir
  ) => {
    if (hideChrome || editingId === tb.id) return;
    if (tb.locked) {
      e.stopPropagation();
      onSelect(tb.id);
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    const paperEl = paperRef.current;
    if (!paperEl) return;
    const pRect = paperEl.getBoundingClientRect();
    const targetBox = (e.currentTarget as HTMLElement).closest('[data-ks-textbox]') as HTMLElement | null;
    const bRect = targetBox?.getBoundingClientRect();
    const pW = Math.max(pRect.width, 1);
    const pH = Math.max(pRect.height, 1);
    const measuredHPct = bRect ? (bRect.height / pH) * 100 : 8;

    onSelect(tb.id);
    setDraggingId(tb.id);
    dragRef.current = {
      id: tb.id,
      mode,
      dir,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: tb.xPct,
      origY: tb.yPct,
      origW: tb.widthPct,
      origH: typeof tb.heightPct === 'number' && tb.heightPct > 0 ? tb.heightPct : measuredHPct,
      paperW: pW,
      paperH: pH,
      boxW: bRect?.width || 100,
      boxH: bRect?.height || 40,
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    const dxPct = ((e.clientX - d.startClientX) / d.paperW) * 100;
    const dyPct = ((e.clientY - d.startClientY) / d.paperH) * 100;
    if (Math.abs(dxPct) > 0.1 || Math.abs(dyPct) > 0.1) d.moved = true;

    if (d.mode === 'move') {
      let nextX = Math.max(0, Math.min(96, d.origX + dxPct));
      let nextY = Math.max(0, Math.min(96, d.origY + dyPct));

      const boxCenterXPct = nextX + d.origW / 2;
      const boxRightPct = nextX + d.origW;
      const boxHalfHPct = (d.boxH / d.paperH) * 50;
      const boxCenterYPct = nextY + boxHalfHPct;

      if (Math.abs(boxCenterXPct - 50) <= 1.4) {
        nextX = Math.max(0, 50 - d.origW / 2);
        setSnapX(50);
      } else if (Math.abs(nextX - 4) <= 1.1) {
        nextX = 4;
        setSnapX(4);
      } else if (Math.abs(boxRightPct - 96) <= 1.1) {
        nextX = Math.max(0, 96 - d.origW);
        setSnapX(96);
      } else {
        setSnapX(null);
      }

      if (Math.abs(boxCenterYPct - 50) <= 1.4) {
        nextY = Math.max(0, 50 - boxHalfHPct);
        setSnapY(50);
      } else {
        setSnapY(null);
      }

      onUpdate(
        d.id,
        {
          xPct: Number(nextX.toFixed(2)),
          yPct: Number(nextY.toFixed(2)),
        },
        false
      );
    } else {
      // 8-direction box resize — changes ONLY box geometry (xPct/yPct/widthPct/heightPct), NEVER fontSizePt!
      const dir = d.dir || 'e';
      let nextX = d.origX;
      let nextY = d.origY;
      let nextW = d.origW;
      let nextH = d.origH;
      const minW = 5;
      const minH = 2.2;
      const patch: Partial<PrintTextboxObject> = {};

      if (dir.includes('e')) {
        nextW = Math.max(minW, Math.min(99 - d.origX, d.origW + dxPct));
        patch.widthPct = Number(nextW.toFixed(2));
      }
      if (dir.includes('w')) {
        const clampedDx = Math.max(-d.origX, Math.min(d.origW - minW, dxPct));
        nextX = d.origX + clampedDx;
        nextW = d.origW - clampedDx;
        patch.xPct = Number(nextX.toFixed(2));
        patch.widthPct = Number(nextW.toFixed(2));
      }
      if (dir.includes('s')) {
        nextH = Math.max(minH, Math.min(99 - d.origY, d.origH + dyPct));
        patch.heightPct = Number(nextH.toFixed(2));
      }
      if (dir.includes('n')) {
        const clampedDy = Math.max(-d.origY, Math.min(d.origH - minH, dyPct));
        nextY = d.origY + clampedDy;
        nextH = d.origH - clampedDy;
        patch.yPct = Number(nextY.toFixed(2));
        patch.heightPct = Number(nextH.toFixed(2));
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
      {!hideChrome && snapY !== null && (
        <div
          style={{ top: `${snapY}%` }}
          className="ks-editor-chrome no-print pointer-events-none absolute left-0 right-0 -translate-y-1/2 h-[1px] border-t border-dashed border-fuchsia-500 z-[45]"
        />
      )}

      {visibleBoxes.map((tb) => {
        const isSelected = !hideChrome && selectedId === tb.id;
        const isEditing = !hideChrome && editingId === tb.id;
        const fillResolved = colorWithOpacity(
          bw ? (tb.bgColor === 'transparent' ? 'transparent' : '#f1f5f9') : tb.bgColor,
          tb.fillOpacity ?? 100
        );
        const strokeResolved = colorWithOpacity(
          bw ? '#000000' : tb.borderColor || '#000000',
          tb.strokeOpacity ?? 100
        );
        const textResolved = colorWithOpacity(
          bw ? '#000000' : tb.color || '#0f172a',
          tb.textOpacity ?? 100
        );
        const hasMultipleParts =
          /\r?\n/.test(tb.text || '') || (tb.text || '').trim().split(/\s+/).length >= 2;

        const baseSurfaceStyle: React.CSSProperties = {
          fontFamily: `"${(tb.fontFamily || 'Kantumruy Pro').replace(/"/g, '')}", sans-serif`,
          fontSize: `${tb.fontSizePt}pt`,
          color: textResolved,
          backgroundColor: isEditing && fillResolved === 'transparent' ? '#ffffff' : fillResolved,
          border: isEditing
            ? '1.5px solid #2563eb'
            : tb.borderWidthPx > 0
            ? `${tb.borderWidthPx}px ${tb.strokeStyle || 'solid'} ${strokeResolved}`
            : 'none',
          borderRadius: `${tb.borderRadiusPx || 0}px`,
          boxShadow: isEditing ? '0 0 0 3px rgba(37, 99, 235, 0.14)' : getShadowCss(tb.shadow, bw),
          fontWeight: tb.bold ? 700 : 400,
          fontStyle: tb.italic ? 'italic' : 'normal',
          textDecoration: tb.underline ? 'underline' : 'none',
          textAlign: tb.align,
          padding: `${tb.paddingPx}px`,
          lineHeight: tb.lineHeight ?? 1.45,
          letterSpacing: tb.letterSpacingPx ? `${tb.letterSpacingPx}px` : undefined,
          whiteSpace: tb.richHtml ? 'normal' : 'pre-wrap',
          wordBreak: 'break-word',
          height: typeof tb.heightPct === 'number' && tb.heightPct > 0 ? '100%' : undefined,
          display: !isEditing && typeof tb.heightPct === 'number' && tb.heightPct > 0 ? 'flex' : undefined,
          flexDirection: !isEditing && typeof tb.heightPct === 'number' && tb.heightPct > 0 ? 'column' : undefined,
          justifyContent:
            !isEditing && typeof tb.heightPct === 'number' && tb.heightPct > 0
              ? tb.verticalAlign === 'middle'
                ? 'center'
                : tb.verticalAlign === 'bottom'
                ? 'flex-end'
                : 'flex-start'
              : undefined,
          overflow: !isEditing && typeof tb.heightPct === 'number' && tb.heightPct > 0 ? 'hidden' : undefined,
          boxSizing: 'border-box',
          outline: 'none',
        };

        return (
          <div
            key={tb.id}
            data-ks-textbox={tb.id}
            onClick={(e) => {
              if (hideChrome) return;
              e.stopPropagation();
              onSelect(tb.id);
            }}
            style={{
              position: 'absolute',
              left: `${tb.xPct}%`,
              top: `${tb.yPct}%`,
              width: `${tb.widthPct}%`,
              height: typeof tb.heightPct === 'number' && tb.heightPct > 0 ? `${tb.heightPct}%` : undefined,
              zIndex: isEditing ? Math.max(46, tb.zIndex || 10) : tb.zIndex || 10,
              transform: tb.rotationDeg ? `rotate(${tb.rotationDeg}deg)` : undefined,
              transformOrigin: 'center center',
            }}
            className={`pointer-events-auto group ${
              hideChrome
                ? ''
                : isSelected
                ? tb.locked
                  ? 'ring-2 ring-amber-500 ring-offset-0'
                  : isEditing
                  ? ''
                  : 'ring-2 ring-blue-600 ring-offset-0'
                : 'hover:outline hover:outline-1 hover:outline-dashed hover:outline-indigo-500'
            }`}
          >
            {/* Actual TextBox printable surface (rich inline contentEditable when editing!) */}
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
                    finishEditing();
                  }
                }}
                style={{ ...baseSurfaceStyle, whiteSpace: 'normal', cursor: 'text' }}
                className="ks-rt-content block select-text min-h-[1.5em]"
              />
            ) : (
              <div
                onDoubleClick={(e) => {
                  if (hideChrome || tb.locked) return;
                  e.stopPropagation();
                  onSelect(tb.id);
                  setEditingId(tb.id);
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
                style={baseSurfaceStyle}
                className={
                  hideChrome
                    ? tb.richHtml
                      ? 'ks-rt-content'
                      : ''
                    : `${tb.richHtml ? 'ks-rt-content ' : ''}${
                        tb.locked ? 'cursor-pointer select-none' : 'cursor-move select-none'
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
                {tb.richHtml ? undefined : renderTokenizedText(tb.text, liveMap, showRawTokens, hideChrome)}
              </div>
            )}

            {/* Editor Chrome: Dedicated Move Handle, Quick Selection-Aware Format, Edit, Split Lines, Lock, Duplicate, Delete */}
            {isSelected && (
              <>
                <div
                  onMouseDown={(e) => {
                    // Keep highlighted text selection active inside contentEditable when clicking toolbar buttons!
                    if (isEditing && (e.target as HTMLElement).tagName !== 'INPUT') {
                      e.preventDefault();
                    }
                  }}
                  className="ks-editor-chrome no-print absolute -top-9 left-0 flex items-center gap-0.5 rounded-lg bg-slate-900/95 px-1.5 py-1 shadow-lg text-white z-[50] whitespace-nowrap"
                >
                  {isEditing ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        finishEditing();
                      }}
                      title="រួចរាល់ (Done Editing)"
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold hover:bg-emerald-500 mr-0.5"
                    >
                      <Check className="h-3 w-3" />
                      <span>រួច</span>
                    </button>
                  ) : (
                    !tb.locked && (
                      <button
                        type="button"
                        onPointerDown={(e) => startPointer(e, tb, 'move')}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        style={{ touchAction: 'none' }}
                        title="ចាប់ទាញផ្លាស់ទី (Drag)"
                        className="inline-flex items-center gap-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold cursor-grab active:cursor-grabbing mr-0.5"
                      >
                        <Move className="h-3 w-3" />
                        <span className="hidden sm:inline">ទាញ</span>
                      </button>
                    )
                  )}

                  {!tb.locked && (
                    <>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(tb.id);
                          }}
                          title="កែអក្សរផ្ទាល់ (Edit / Select ពាក្យ)"
                          className="rounded p-0.5 hover:bg-white/20"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          applyQuickFormat(tb, { bold: !tb.bold });
                        }}
                        title={localHasSelection ? 'ដិតលើផ្នែកជ្រើស (Bold Selection)' : 'ដិត (Bold)'}
                        className={`rounded p-0.5 ${
                          localHasSelection
                            ? 'bg-sky-500/80 hover:bg-sky-500 text-white'
                            : tb.bold
                            ? 'bg-indigo-500 text-white'
                            : 'hover:bg-white/20'
                        }`}
                      >
                        <Bold className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          applyQuickFormat(tb, { italic: !tb.italic });
                        }}
                        title={localHasSelection ? 'ទ្រេតលើផ្នែកជ្រើស (Italic Selection)' : 'ទ្រេត (Italic)'}
                        className={`rounded p-0.5 ${tb.italic && !localHasSelection ? 'bg-indigo-500 text-white' : 'hover:bg-white/20'}`}
                      >
                        <Italic className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          applyQuickFormat(tb, { underline: !tb.underline });
                        }}
                        title={localHasSelection ? 'គូសបន្ទាត់ក្រោមលើផ្នែកជ្រើស' : 'គូសបន្ទាត់ក្រោម'}
                        className={`rounded p-0.5 ${tb.underline && !localHasSelection ? 'bg-indigo-500 text-white' : 'hover:bg-white/20'}`}
                      >
                        <Underline className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          applyQuickFormat(tb, {
                            fontSizePt: Math.max(6, Number((tb.fontSizePt - 0.5).toFixed(1))),
                          });
                        }}
                        title="បង្រួមអក្សរ"
                        className="rounded px-1 py-0.5 text-[9.5px] font-extrabold hover:bg-white/20"
                      >
                        A-
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          applyQuickFormat(tb, {
                            fontSizePt: Math.min(48, Number((tb.fontSizePt + 0.5).toFixed(1))),
                          });
                        }}
                        title="ពង្រីកអក្សរ"
                        className="rounded px-1 py-0.5 text-[9.5px] font-extrabold hover:bg-white/20"
                      >
                        A+
                      </button>
                      <label
                        title={localHasSelection ? 'ពណ៌អក្សរ (ផ្នែកជ្រើស)' : 'ពណ៌អក្សរ'}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center justify-center rounded p-0.5 hover:bg-white/20 cursor-pointer"
                      >
                        <input
                          type="color"
                          value={/^#[0-9a-f]{6}$/i.test(tb.color) ? tb.color : '#000000'}
                          onChange={(e) => applyQuickFormat(tb, { color: e.target.value })}
                          className="h-3 w-3 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </>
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
                        title={tb.locked ? 'ដោះសោ (Unlock)' : 'ចាក់សោទីតាំង (Lock)'}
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
                        title="ចម្លង (Duplicate)"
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

                {/* Live coordinate pill during drag/resize */}
                {draggingId === tb.id && (
                  <div className="ks-editor-chrome no-print pointer-events-none absolute -bottom-6 left-0 rounded bg-blue-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white shadow tabular-nums whitespace-nowrap z-[50]">
                    X:{tb.xPct.toFixed(1)}% Y:{tb.yPct.toFixed(1)}% W:{tb.widthPct.toFixed(0)}%
                    {typeof tb.heightPct === 'number' && tb.heightPct > 0 ? ` H:${tb.heightPct.toFixed(0)}%` : ''}
                  </div>
                )}

                {/* Rich selection tip pill when highlighting text inside editor */}
                {isEditing && localHasSelection && (
                  <div className="ks-editor-chrome no-print pointer-events-none absolute -bottom-6 left-0 rounded bg-indigo-700 px-1.5 py-0.5 text-[9px] font-bold text-white shadow whitespace-nowrap z-[50]">
                    ✨ ជ្រើស Font / ពណ៌ ក្នុងផ្ទាំង «ជ្រើស» ដើម្បីកែតែផ្នែកនេះ
                  </div>
                )}

                {/* Guide-only badge */}
                {tb.autoHideInPrint && draggingId !== tb.id && !isEditing && (
                  <div className="ks-editor-chrome no-print pointer-events-none absolute -bottom-5 right-0 rounded bg-amber-100 border border-amber-300 px-1 py-0 text-[8.5px] font-extrabold text-amber-900 whitespace-nowrap">
                    មិន Print
                  </div>
                )}

                {/* 8-Direction Resize Handles: Top, Bottom, Left, Right + 4 Corners (resizes box ONLY, font size stays untouched!) */}
                {!tb.locked &&
                  !isEditing &&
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
