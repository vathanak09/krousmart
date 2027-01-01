import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Layers,
  Lock,
  Move,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { PrintElementObject } from '../utils/printConfig';
import { R2ElementImg } from './R2ElementImg';

interface PrintElementsOverlayProps {
  elements: PrintElementObject[];
  selectedId: string | null;
  layerFilter?: 'behind' | 'front';
  anchorMode?: 'page' | 'after_table';
  paperHeightMm?: number;
  paperRef: React.RefObject<HTMLDivElement | null>;
  bw: boolean;
  hideChrome?: boolean;
  preferProxy?: boolean;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<PrintElementObject>, commitHistory?: boolean) => void;
  onReset: (id: string, scope?: 'all' | 'pos' | 'size' | 'rot' | 'style') => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleLock: (id: string) => void;
  onToggleLayer: (id: string) => void;
  onCommitDrag: () => void;
}

const PX_PER_MM = 96 / 25.4;

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface DragState {
  id: string;
  mode: 'move' | 'resize' | 'rotate';
  isAfterTable: boolean;
  handle?: ResizeHandle;
  startX: number;
  startY: number;
  startXPct: number;
  startYPct: number;
  startOffsetYPx: number;
  startWPct: number;
  startHPct: number;
  aspectRatio: number; // widthPx / heightPx
  centerX: number;
  centerY: number;
  paperW: number;
  paperH: number;
  containerScale: number;
  keepAspect: boolean;
  moved: boolean;
}

interface SnapGuides {
  xPct: number | null;
  yPct: number | null;
}

const RESIZE_HANDLES: Array<{ key: ResizeHandle; className: string; cursor: string }> = [
  { key: 'nw', className: '-top-1.5 -left-1.5', cursor: 'nwse-resize' },
  { key: 'n', className: '-top-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  { key: 'ne', className: '-top-1.5 -right-1.5', cursor: 'nesw-resize' },
  { key: 'e', className: 'top-1/2 -right-1.5 -translate-y-1/2', cursor: 'ew-resize' },
  { key: 'se', className: '-bottom-1.5 -right-1.5', cursor: 'nwse-resize' },
  { key: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  { key: 'sw', className: '-bottom-1.5 -left-1.5', cursor: 'nesw-resize' },
  { key: 'w', className: 'top-1/2 -left-1.5 -translate-y-1/2', cursor: 'ew-resize' },
];

export const PrintElementsOverlay: React.FC<PrintElementsOverlayProps> = ({
  elements,
  selectedId,
  layerFilter,
  anchorMode = 'page',
  paperHeightMm = 297,
  paperRef,
  bw,
  hideChrome = false,
  preferProxy = false,
  onSelect,
  onUpdate,
  onReset,
  onDuplicate,
  onDelete,
  onToggleLock,
  onToggleLayer,
  onCommitDrag,
}) => {
  const dragRef = useRef<DragState | null>(null);
  const [guides, setGuides] = useState<SnapGuides>({ xPct: null, yPct: null });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [liveCoordId, setLiveCoordId] = useState<string | null>(null);

  const visibleElements = elements.filter((el) => {
    if (el.hidden) return false;
    if (hideChrome && el.autoHideInPrint) return false;
    const elAnchor = el.anchor === 'after_table' ? 'after_table' : 'page';
    if (elAnchor !== anchorMode) return false;
    const layer = el.wrapLayer === 'behind' ? 'behind' : 'front';
    if (layerFilter && layer !== layerFilter) return false;
    return true;
  });

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) d.moved = true;

      if (d.mode === 'move') {
        let adjDx = dx;
        let adjDy = dy;
        if (e.shiftKey) {
          if (Math.abs(adjDx) >= Math.abs(adjDy)) adjDy = 0;
          else adjDx = 0;
        }
        let nextX = d.startXPct + (adjDx / d.paperW) * 100;
        let nextY = d.startYPct + (adjDy / d.paperH) * 100;

        // Smart snap to page center & edges (5px threshold)
        const snapXPx = 5;
        const snapYPx = 5;
        const xThresh = (snapXPx / d.paperW) * 100;
        const yThresh = (snapYPx / d.paperH) * 100;
        let gx: number | null = null;
        let gy: number | null = null;
        const cx = nextX + d.startWPct / 2;
        const cy = nextY + d.startHPct / 2;

        if (Math.abs(cx - 50) <= xThresh) {
          nextX = 50 - d.startWPct / 2;
          gx = 50;
        } else if (Math.abs(nextX) <= xThresh) {
          nextX = 0;
          gx = 0;
        } else if (Math.abs(nextX + d.startWPct - 100) <= xThresh) {
          nextX = 100 - d.startWPct;
          gx = 100;
        }

        if (d.isAfterTable) {
          setGuides({ xPct: gx, yPct: null });
          const nextOffsetY = Math.max(0, Math.min(2000, d.startOffsetYPx + adjDy / (d.containerScale || 1)));
          onUpdate(
            d.id,
            {
              xPct: Number(Math.max(-50, Math.min(120, nextX)).toFixed(2)),
              offsetYPx: Number(nextOffsetY.toFixed(1)),
            },
            false
          );
          return;
        }

        if (Math.abs(cy - 50) <= yThresh) {
          nextY = 50 - d.startHPct / 2;
          gy = 50;
        } else if (Math.abs(nextY) <= yThresh) {
          nextY = 0;
          gy = 0;
        } else if (Math.abs(nextY + d.startHPct - 100) <= yThresh) {
          nextY = 100 - d.startHPct;
          gy = 100;
        }

        setGuides({ xPct: gx, yPct: gy });
        onUpdate(
          d.id,
          {
            xPct: Math.max(-50, Math.min(120, nextX)),
            yPct: Math.max(-50, Math.min(150, nextY)),
          },
          false
        );
        return;
      }

      if (d.mode === 'rotate') {
        const rad = Math.atan2(e.clientY - d.centerY, e.clientX - d.centerX);
        let deg = (rad * 180) / Math.PI + 90;
        if (deg > 180) deg -= 360;
        if (deg < -180) deg += 360;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        onUpdate(d.id, { rotationDeg: Math.round(deg * 10) / 10 }, false);
        return;
      }

      if (d.mode === 'resize' && d.handle) {
        const dxPct = (dx / d.paperW) * 100;
        const dyPct = (dy / d.paperH) * 100;
        const minWPct = Math.max(2, (24 / d.paperW) * 100);
        const minHPct = Math.max(2, (24 / d.paperH) * 100);
        const isCorner = d.handle.length === 2;
        // Shift toggles aspect ratio lock during corner drag
        const lockRatio = isCorner && (e.shiftKey ? !d.keepAspect : d.keepAspect);

        let x = d.startXPct;
        let y = d.startYPct;
        let w = d.startWPct;
        let h = d.startHPct;

        if (d.handle.includes('e')) w = Math.max(minWPct, d.startWPct + dxPct);
        if (d.handle.includes('w')) {
          const nextW = Math.max(minWPct, d.startWPct - dxPct);
          x = d.startXPct + (d.startWPct - nextW);
          w = nextW;
        }
        if (d.handle.includes('s')) h = Math.max(minHPct, d.startHPct + dyPct);
        if (d.handle.includes('n')) {
          const nextH = Math.max(minHPct, d.startHPct - dyPct);
          y = d.startYPct + (d.startHPct - nextH);
          h = nextH;
        }

        if (lockRatio && d.aspectRatio > 0) {
          const widthPx = (w / 100) * d.paperW;
          const heightPx = widthPx / d.aspectRatio;
          const nextHPct = Math.max(minHPct, (heightPx / d.paperH) * 100);
          if (d.handle.includes('n')) {
            y = d.startYPct + (d.startHPct - nextHPct);
          }
          h = nextHPct;
        }

        onUpdate(
          d.id,
          {
            xPct: Math.round(x * 100) / 100,
            yPct: Math.round(y * 100) / 100,
            widthPct: Math.round(w * 100) / 100,
            heightPct: Math.round(h * 100) / 100,
          },
          false
        );
      }
    };

    const onPointerUp = () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setGuides({ xPct: null, yPct: null });
      setLiveCoordId(null);
      if (d.moved) onCommitDrag();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [onCommitDrag, onUpdate]);

  const getPaperRect = () => {
    const paper = paperRef.current;
    if (!paper) return null;
    const rect = paper.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return rect;
  };

  const beginMove = (e: React.PointerEvent, el: PrintElementObject) => {
    if (hideChrome) return;
    e.stopPropagation();
    onSelect(el.id);
    if (el.locked) return;
    const rect = getPaperRect();
    if (!rect) return;
    const logicalPaperW = paperRef.current?.offsetWidth || rect.width;
    const containerScale = logicalPaperW > 0 ? rect.width / logicalPaperW : 1;
    const effectiveH = anchorMode === 'after_table' ? Math.max(200, paperHeightMm * PX_PER_MM * containerScale) : rect.height;
    const wPx = (el.widthPct / 100) * rect.width;
    const hPx = (el.heightPct / 100) * effectiveH;
    setLiveCoordId(el.id);
    dragRef.current = {
      id: el.id,
      mode: 'move',
      isAfterTable: anchorMode === 'after_table',
      startX: e.clientX,
      startY: e.clientY,
      startXPct: el.xPct,
      startYPct: el.yPct,
      startOffsetYPx: el.offsetYPx ?? 12,
      startWPct: el.widthPct,
      startHPct: el.heightPct,
      aspectRatio: hPx > 0 ? wPx / hPx : 1,
      centerX: 0,
      centerY: 0,
      paperW: rect.width,
      paperH: effectiveH,
      containerScale,
      keepAspect: el.keepAspectRatio !== false,
      moved: false,
    };
  };

  const beginResize = (e: React.PointerEvent, el: PrintElementObject, handle: ResizeHandle) => {
    if (hideChrome || el.locked) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = getPaperRect();
    if (!rect) return;
    const logicalPaperW = paperRef.current?.offsetWidth || rect.width;
    const containerScale = logicalPaperW > 0 ? rect.width / logicalPaperW : 1;
    const effectiveH = anchorMode === 'after_table' ? Math.max(200, paperHeightMm * PX_PER_MM * containerScale) : rect.height;
    const wPx = (el.widthPct / 100) * rect.width;
    const hPx = (el.heightPct / 100) * effectiveH;
    setLiveCoordId(el.id);
    dragRef.current = {
      id: el.id,
      mode: 'resize',
      isAfterTable: anchorMode === 'after_table',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startXPct: el.xPct,
      startYPct: el.yPct,
      startOffsetYPx: el.offsetYPx ?? 12,
      startWPct: el.widthPct,
      startHPct: el.heightPct,
      aspectRatio: hPx > 0 ? wPx / hPx : 1,
      centerX: 0,
      centerY: 0,
      paperW: rect.width,
      paperH: effectiveH,
      containerScale,
      keepAspect: el.keepAspectRatio !== false,
      moved: false,
    };
  };

  const beginRotate = (e: React.PointerEvent, el: PrintElementObject, boxEl: HTMLDivElement | null) => {
    if (hideChrome || el.locked || !boxEl) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = getPaperRect();
    if (!rect) return;
    const bRect = boxEl.getBoundingClientRect();
    setLiveCoordId(el.id);
    dragRef.current = {
      id: el.id,
      mode: 'rotate',
      isAfterTable: anchorMode === 'after_table',
      startX: e.clientX,
      startY: e.clientY,
      startXPct: el.xPct,
      startYPct: el.yPct,
      startOffsetYPx: el.offsetYPx ?? 12,
      startWPct: el.widthPct,
      startHPct: el.heightPct,
      aspectRatio: 1,
      centerX: bRect.left + bRect.width / 2,
      centerY: bRect.top + bRect.height / 2,
      paperW: rect.width,
      paperH: rect.height,
      containerScale: 1,
      keepAspect: false,
      moved: false,
    };
  };

  if (visibleElements.length === 0) return null;

  const isAfterTable = anchorMode === 'after_table';
  const paperHeightPx = Math.max(200, paperHeightMm * PX_PER_MM);

  return (
    <>
      {!hideChrome && guides.xPct !== null && (
        <div
          className="ks-editor-chrome pointer-events-none absolute top-0 bottom-0 w-px bg-fuchsia-500/80 z-30"
          style={{ left: `${guides.xPct}%` }}
        />
      )}
      {!hideChrome && !isAfterTable && guides.yPct !== null && (
        <div
          className="ks-editor-chrome pointer-events-none absolute left-0 right-0 h-px bg-fuchsia-500/80 z-30"
          style={{ top: `calc(var(--ks-overlay-h, 100%) * ${guides.yPct / 100})` }}
        />
      )}

      {visibleElements.map((el) => {
        const isSelected = !hideChrome && selectedId === el.id;
        const isHovered = !hideChrome && hoveredId === el.id && !isSelected;
        const borderW = el.borderWidthPx ?? 0;
        const shadowCss =
          el.shadow === 'strong'
            ? 'drop-shadow(0 8px 16px rgba(15,23,42,0.32))'
            : el.shadow === 'soft'
            ? 'drop-shadow(0 3px 8px rgba(15,23,42,0.18))'
            : '';
        const bwFilter = bw && el.grayscaleInBw !== false ? 'grayscale(100%)' : '';
        const filterVal = [bwFilter, shadowCss].filter(Boolean).join(' ') || undefined;
        const scaleX = el.flipX ? -1 : 1;
        const scaleY = el.flipY ? -1 : 1;
        const isBehind = el.wrapLayer === 'behind';

        return (
          <div
            key={el.id}
            data-ks-element={el.id}
            onPointerEnter={() => setHoveredId(el.id)}
            onPointerLeave={() => setHoveredId((prev) => (prev === el.id ? null : prev))}
            onPointerDown={(e) => beginMove(e, el)}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              left: `${el.xPct}%`,
              width: `${el.widthPct}%`,
              ...(isAfterTable
                ? {
                    top: `${el.offsetYPx ?? 12}px`,
                    height: `${Math.max(24, Math.round((paperHeightPx * Math.max(2, el.heightPct)) / 100))}px`,
                  }
                : {
                    top: `calc(var(--ks-overlay-h, 100%) * ${Number((el.yPct / 100).toFixed(6))})`,
                    height: `calc(var(--ks-overlay-h, 100%) * ${Number((el.heightPct / 100).toFixed(6))})`,
                  }),
              transform: el.rotationDeg ? `rotate(${el.rotationDeg}deg)` : undefined,
              transformOrigin: 'center center',
              zIndex: el.zIndex ?? (isBehind ? 1 : 25),
              pointerEvents: hideChrome ? 'none' : 'auto',
              cursor: el.locked ? 'default' : 'move',
              touchAction: 'none',
            }}
            className={`group select-none ${
              isSelected
                ? 'outline outline-[1.5px] outline-indigo-600'
                : isHovered
                ? 'outline outline-1 outline-indigo-400/70'
                : ''
            }`}
          >
            {/* Inner image wrapper — ALWAYS <img> for SVG XSS safety; NO crossOrigin so R2 works without GET CORS */}
            <div
              className={`w-full h-full pointer-events-none ${
                el.objectFit === 'cover' || (el.borderRadiusPx ?? 0) > 0
                  ? 'overflow-hidden'
                  : 'overflow-visible'
              }`}
              style={{
                opacity: Math.max(
                  0.05,
                  Math.min(1, (el.opacity ?? 1) > 1 ? (el.opacity ?? 100) / 100 : el.opacity ?? 1)
                ),
                borderRadius: el.borderRadiusPx ? `${el.borderRadiusPx}px` : undefined,
                border:
                  borderW > 0
                    ? `${borderW}px ${el.strokeStyle || 'solid'} ${el.borderColor || '#334155'}`
                    : undefined,
                boxSizing: 'border-box',
              }}
            >
              <R2ElementImg
                url={el.url}
                proxyUrl={el.proxyUrl}
                alt={el.label}
                preferProxy={preferProxy}
                draggable={false}
                className="w-full h-full block pointer-events-none"
                fallbackClassName="w-full h-full"
                style={{
                  objectFit: el.objectFit || 'contain',
                  transform:
                    scaleX !== 1 || scaleY !== 1 ? `scale(${scaleX}, ${scaleY})` : undefined,
                  filter: filterVal,
                }}
              />
            </div>

            {/* Editor Chrome: Handles + micro pill */}
            {isSelected && (
              <>
                {!el.locked &&
                  RESIZE_HANDLES.map((h) => (
                    <div
                      key={h.key}
                      onPointerDown={(e) => beginResize(e, el, h.key)}
                      style={{ cursor: h.cursor }}
                      className={`ks-editor-chrome absolute ${h.className} w-3 h-3 rounded-full bg-white border-2 border-indigo-600 shadow-sm z-20`}
                      title="ទាញប្ដូរទំហំ (Shift = ដោះ/ចាក់សោសមាមាត្រ)"
                    />
                  ))}

                {!el.locked && (
                  <div
                    onPointerDown={(e) =>
                      beginRotate(e, el, e.currentTarget.parentElement as HTMLDivElement | null)
                    }
                    className="ks-editor-chrome absolute -top-7 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border border-indigo-500 shadow flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                    title="បង្វិល (Shift = 15°)"
                  >
                    <RotateCw className="w-3 h-3 text-indigo-600" />
                  </div>
                )}

                {/* Live Coordinate Pill while dragging/resizing */}
                {liveCoordId === el.id && (
                  <div className="ks-editor-chrome pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 rounded-md bg-slate-900/95 px-1.5 py-0.5 text-[9.5px] font-mono font-bold text-white shadow whitespace-nowrap z-30">
                    X:{el.xPct.toFixed(1)}% ·{' '}
                    {isAfterTable
                      ? `↓${Math.round(el.offsetYPx ?? 12)}px`
                      : `Y:${el.yPct.toFixed(1)}%`}{' '}
                    · {el.widthPct.toFixed(0)}×{el.heightPct.toFixed(0)}%
                  </div>
                )}

                <div
                  className="ks-editor-chrome absolute -bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-full bg-slate-900/95 text-white px-1.5 py-0.5 shadow-lg whitespace-nowrap z-30"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <span className="inline-flex items-center gap-0.5 px-1 text-[10px] font-medium text-slate-200">
                    <Move className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">ទាញ</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onReset(el.id, 'all')}
                    className="p-1 rounded-full hover:bg-white/15"
                    title="Reset ទីតាំង & ទំហំដើម"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLayer(el.id)}
                    className={`p-1 rounded-full hover:bg-white/15 ${
                      isBehind ? 'text-amber-300' : 'text-sky-300'
                    }`}
                    title={isBehind ? 'កំពុងនៅក្រោយតារាង (ចុចដើម្បីដាក់មុខ)' : 'កំពុងនៅមុខ (ចុចដើម្បីដាក់ក្រោយ)'}
                  >
                    <Layers className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLock(el.id)}
                    className={`p-1 rounded-full hover:bg-white/15 ${
                      el.locked ? 'text-amber-300' : ''
                    }`}
                    title={el.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                  >
                    {el.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(el.id)}
                    className="p-1 rounded-full hover:bg-white/15"
                    title="ចម្លង (Ctrl+D)"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(el.id)}
                    className="p-1 rounded-full hover:bg-rose-500/80 text-rose-200"
                    title="លុប (Delete)"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
};
