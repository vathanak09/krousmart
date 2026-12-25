import React, { useRef, useState } from 'react';
import { Copy, Move, Trash2 } from 'lucide-react';
import { PrintTextboxObject } from '../utils/printConfig';

interface PrintCanvasOverlayProps {
  textboxes: PrintTextboxObject[];
  selectedId: string | null;
  paperRef: React.RefObject<HTMLDivElement | null>;
  bw: boolean;
  hideChrome?: boolean;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<PrintTextboxObject>, commitHistory?: boolean) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onCommitDrag: () => void;
}

export const PrintCanvasOverlay: React.FC<PrintCanvasOverlayProps> = ({
  textboxes,
  selectedId,
  paperRef,
  bw,
  hideChrome = false,
  onSelect,
  onUpdate,
  onDuplicate,
  onDelete,
  onCommitDrag,
}) => {
  const [snapX, setSnapX] = useState(false);
  const [snapY, setSnapY] = useState(false);
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    paperW: number;
    paperH: number;
    boxW: number;
    boxH: number;
    moved: boolean;
  } | null>(null);

  if (!textboxes || textboxes.length === 0) return null;

  const startPointer = (
    e: React.PointerEvent,
    tb: PrintTextboxObject,
    mode: 'move' | 'resize'
  ) => {
    if (hideChrome) return;
    e.stopPropagation();
    e.preventDefault();
    const paperEl = paperRef.current;
    if (!paperEl) return;
    const pRect = paperEl.getBoundingClientRect();
    const targetBox = (e.currentTarget as HTMLElement).closest('[data-ks-textbox]') as HTMLElement | null;
    const bRect = targetBox?.getBoundingClientRect();

    onSelect(tb.id);
    dragRef.current = {
      id: tb.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: tb.xPct,
      origY: tb.yPct,
      origW: tb.widthPct,
      paperW: Math.max(pRect.width, 1),
      paperH: Math.max(pRect.height, 1),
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

      // Smart center snap guide (within ±1.4% of paper center)
      const boxCenterXPct = nextX + d.origW / 2;
      const boxHalfHPct = (d.boxH / d.paperH) * 50;
      const boxCenterYPct = nextY + boxHalfHPct;

      if (Math.abs(boxCenterXPct - 50) <= 1.4) {
        nextX = Math.max(0, 50 - d.origW / 2);
        setSnapX(true);
      } else {
        setSnapX(false);
      }

      if (Math.abs(boxCenterYPct - 50) <= 1.4) {
        nextY = Math.max(0, 50 - boxHalfHPct);
        setSnapY(true);
      } else {
        setSnapY(false);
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
      const nextW = Math.max(8, Math.min(96 - d.origX, d.origW + dxPct));
      onUpdate(d.id, { widthPct: Number(nextW.toFixed(2)) }, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    const hadMove = d.moved;
    dragRef.current = null;
    setSnapX(false);
    setSnapY(false);
    if (hadMove) onCommitDrag();
  };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible">
      {/* Snap-to-center alignment guides (editor only) */}
      {!hideChrome && snapX && (
        <div className="ks-editor-chrome no-print pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] border-l border-dashed border-fuchsia-500 z-[45]" />
      )}
      {!hideChrome && snapY && (
        <div className="ks-editor-chrome no-print pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1px] border-t border-dashed border-fuchsia-500 z-[45]" />
      )}

      {textboxes.map((tb) => {
        const isSelected = !hideChrome && selectedId === tb.id;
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
              zIndex: tb.zIndex || 10,
              transform: tb.rotationDeg ? `rotate(${tb.rotationDeg}deg)` : undefined,
              transformOrigin: 'center center',
            }}
            className={`pointer-events-auto group ${
              hideChrome
                ? ''
                : isSelected
                ? 'ring-2 ring-blue-600 ring-offset-0'
                : 'hover:outline hover:outline-1 hover:outline-dashed hover:outline-indigo-500'
            }`}
          >
            {/* Actual TextBox printable surface */}
            <div
              style={{
                fontFamily: `"${tb.fontFamily.replace(/"/g, '')}", sans-serif`,
                fontSize: `${tb.fontSizePt}pt`,
                color: bw ? '#000000' : tb.color,
                backgroundColor: bw
                  ? tb.bgColor === 'transparent'
                    ? 'transparent'
                    : '#f1f5f9'
                  : tb.bgColor,
                border:
                  tb.borderWidthPx > 0
                    ? `${tb.borderWidthPx}px solid ${bw ? '#000000' : tb.borderColor}`
                    : 'none',
                borderRadius: `${tb.borderRadiusPx || 0}px`,
                fontWeight: tb.bold ? 700 : 400,
                fontStyle: tb.italic ? 'italic' : 'normal',
                textAlign: tb.align,
                padding: `${tb.paddingPx}px`,
                lineHeight: 1.45,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
              className={hideChrome ? '' : 'cursor-pointer select-none'}
            >
              {tb.text || ' '}
            </div>

            {/* Editor Chrome: Dedicated Move Handle (mobile-safe touch-action:none), Resize Handle, Quick Actions */}
            {isSelected && (
              <>
                <div className="ks-editor-chrome no-print absolute -top-8 left-0 flex items-center gap-1 rounded-lg bg-slate-900/95 px-1.5 py-1 shadow-lg text-white z-[50]">
                  <button
                    type="button"
                    onPointerDown={(e) => startPointer(e, tb, 'move')}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{ touchAction: 'none' }}
                    title="ចាប់ទាញផ្លាស់ទី (Drag)"
                    className="inline-flex items-center gap-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold cursor-grab active:cursor-grabbing"
                  >
                    <Move className="h-3 w-3" />
                    <span className="hidden sm:inline">ទាញ</span>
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
                </div>

                {/* Right-edge Width Resize handle */}
                <button
                  type="button"
                  onPointerDown={(e) => startPointer(e, tb, 'resize')}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ touchAction: 'none' }}
                  aria-label="ពង្រីក-បង្រួមទទឹង"
                  title="ទាញកែទទឹង"
                  className="ks-editor-chrome no-print absolute top-1/2 -right-2 -translate-y-1/2 h-5 w-3 rounded-full bg-blue-600 border-2 border-white shadow cursor-ew-resize"
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
