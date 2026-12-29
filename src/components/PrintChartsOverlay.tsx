import React, { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Copy,
  Layers,
  Lock,
  Move,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { PrintChartObject } from '../utils/printConfig';
import type { PrintLiveChartDataset } from '../utils/printResultData';
import { PrintChartSvg } from './PrintChartSvg';

const PX_PER_MM = 3.7795275591;

interface PrintChartsOverlayProps {
  charts: PrintChartObject[];
  dataset?: PrintLiveChartDataset;
  selectedId: string | null;
  layerFilter?: 'behind' | 'front';
  anchorMode?: 'page' | 'after_table';
  anchorRef?: React.RefObject<HTMLDivElement | null>;
  paperRef: React.RefObject<HTMLDivElement | null>;
  paperHeightMm: number;
  bw: boolean;
  hideChrome?: boolean;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<PrintChartObject>, commitHistory?: boolean) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleLock: (id: string) => void;
  onToggleLayer: (id: string) => void;
  onToggleAnchor: (id: string, nextAnchor: 'page' | 'after_table') => void;
  onCommitDrag: () => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface DragState {
  id: string;
  mode: 'move' | 'resize' | 'rotate';
  handle?: ResizeHandle;
  isAfterTable: boolean;
  startX: number;
  startY: number;
  startXPct: number;
  startYPct: number;
  startOffsetYPx: number;
  startWPct: number;
  startHPct: number;
  centerX: number;
  centerY: number;
  hostW: number;
  paperH: number;
  containerScale: number;
  moved: boolean;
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

export const PrintChartsOverlay: React.FC<PrintChartsOverlayProps> = ({
  charts,
  dataset,
  selectedId,
  layerFilter,
  anchorMode = 'page',
  anchorRef,
  paperRef,
  paperHeightMm,
  bw,
  hideChrome = false,
  onSelect,
  onUpdate,
  onDuplicate,
  onDelete,
  onToggleLock,
  onToggleLayer,
  onToggleAnchor,
  onCommitDrag,
}) => {
  const dragRef = useRef<DragState | null>(null);
  const [snapX, setSnapX] = useState<number | null>(null);
  const [snapY, setSnapY] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const visibleCharts = (charts || []).filter((ch) => {
    if (ch.hidden) return false;
    if (hideChrome && ch.autoHideInPrint) return false;
    const isAfterTable = ch.anchor === 'after_table';
    if (anchorMode === 'after_table' ? !isAfterTable : isAfterTable) return false;
    const layer = ch.wrapLayer === 'behind' ? 'behind' : 'front';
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
        let nextX = d.startXPct + (adjDx / d.hostW) * 100;
        const snapTolX = (5 / d.hostW) * 100;
        let gx: number | null = null;
        const cx = nextX + d.startWPct / 2;
        if (Math.abs(cx - 50) <= snapTolX) {
          nextX = 50 - d.startWPct / 2;
          gx = 50;
        } else if (Math.abs(nextX) <= snapTolX) {
          nextX = 0;
          gx = 0;
        } else if (Math.abs(nextX + d.startWPct - 100) <= snapTolX) {
          nextX = 100 - d.startWPct;
          gx = 100;
        }
        setSnapX(gx);

        if (d.isAfterTable) {
          setSnapY(null);
          const dyUnscaled = adjDy / Math.max(0.01, d.containerScale);
          onUpdate(
            d.id,
            {
              xPct: Number(Math.max(-10, Math.min(96, nextX)).toFixed(2)),
              offsetYPx: Number(Math.max(0, Math.min(2000, d.startOffsetYPx + dyUnscaled)).toFixed(1)),
            },
            false
          );
          return;
        }

        let nextY = d.startYPct + (adjDy / d.paperH) * 100;
        const snapTolY = (5 / d.paperH) * 100;
        let gy: number | null = null;
        const cy = nextY + d.startHPct / 2;
        if (Math.abs(cy - 50) <= snapTolY) {
          nextY = 50 - d.startHPct / 2;
          gy = 50;
        } else if (Math.abs(nextY) <= snapTolY) {
          nextY = 0;
          gy = 0;
        } else if (Math.abs(nextY + d.startHPct - 100) <= snapTolY) {
          nextY = 100 - d.startHPct;
          gy = 100;
        }
        setSnapY(gy);
        onUpdate(
          d.id,
          {
            xPct: Number(Math.max(-20, Math.min(98, nextX)).toFixed(2)),
            yPct: Number(Math.max(-20, Math.min(145, nextY)).toFixed(2)),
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
        const dxPct = (dx / d.hostW) * 100;
        const dyPct = (dy / d.paperH) * 100;
        const minW = 14;
        const minH = 12;

        let x = d.startXPct;
        let y = d.startYPct;
        let w = d.startWPct;
        let h = d.startHPct;
        let offsetY = d.startOffsetYPx;

        if (d.handle.includes('e')) w = Math.max(minW, Math.min(100, d.startWPct + dxPct));
        if (d.handle.includes('w')) {
          const nextW = Math.max(minW, Math.min(100, d.startWPct - dxPct));
          x = d.startXPct + (d.startWPct - nextW);
          w = nextW;
        }
        if (d.handle.includes('s')) h = Math.max(minH, Math.min(90, d.startHPct + dyPct));
        if (d.handle.includes('n')) {
          const nextH = Math.max(minH, Math.min(90, d.startHPct - dyPct));
          if (d.isAfterTable) {
            const dhPx = ((d.startHPct - nextH) / 100) * (paperHeightMm * PX_PER_MM);
            offsetY = Math.max(0, d.startOffsetYPx + dhPx);
          } else {
            y = d.startYPct + (d.startHPct - nextH);
          }
          h = nextH;
        }

        onUpdate(
          d.id,
          {
            xPct: Number(x.toFixed(2)),
            widthPct: Number(w.toFixed(2)),
            heightPct: Number(h.toFixed(2)),
            ...(d.isAfterTable
              ? { offsetYPx: Number(offsetY.toFixed(1)) }
              : { yPct: Number(y.toFixed(2)) }),
          },
          false
        );
      }
    };

    const onPointerUp = () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setSnapX(null);
      setSnapY(null);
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
  }, [onCommitDrag, onUpdate, paperHeightMm]);

  const getHostMetrics = () => {
    const isAfterTable = anchorMode === 'after_table';
    const hostEl = (isAfterTable ? anchorRef?.current : null) || paperRef.current;
    const paperEl = paperRef.current;
    if (!hostEl || !paperEl) return null;
    const hostRect = hostEl.getBoundingClientRect();
    const paperRect = paperEl.getBoundingClientRect();
    if (hostRect.width <= 0 || paperRect.height <= 0) return null;
    const containerScale = hostRect.width / Math.max(hostEl.offsetWidth || 1, 1) || 1;
    const unscaledPaperH = Math.max(100, paperHeightMm * PX_PER_MM);
    return {
      hostW: hostRect.width,
      paperH: isAfterTable ? unscaledPaperH * containerScale : paperRect.height,
      containerScale,
    };
  };

  const beginMove = (e: React.PointerEvent, ch: PrintChartObject) => {
    if (hideChrome) return;
    e.stopPropagation();
    onSelect(ch.id);
    if (ch.locked) return;
    const m = getHostMetrics();
    if (!m) return;
    dragRef.current = {
      id: ch.id,
      mode: 'move',
      isAfterTable: anchorMode === 'after_table',
      startX: e.clientX,
      startY: e.clientY,
      startXPct: ch.xPct,
      startYPct: ch.yPct,
      startOffsetYPx: ch.offsetYPx ?? 12,
      startWPct: ch.widthPct,
      startHPct: ch.heightPct,
      centerX: 0,
      centerY: 0,
      hostW: m.hostW,
      paperH: m.paperH,
      containerScale: m.containerScale,
      moved: false,
    };
  };

  const beginResize = (e: React.PointerEvent, ch: PrintChartObject, handle: ResizeHandle) => {
    if (hideChrome || ch.locked) return;
    e.stopPropagation();
    e.preventDefault();
    const m = getHostMetrics();
    if (!m) return;
    dragRef.current = {
      id: ch.id,
      mode: 'resize',
      handle,
      isAfterTable: anchorMode === 'after_table',
      startX: e.clientX,
      startY: e.clientY,
      startXPct: ch.xPct,
      startYPct: ch.yPct,
      startOffsetYPx: ch.offsetYPx ?? 12,
      startWPct: ch.widthPct,
      startHPct: ch.heightPct,
      centerX: 0,
      centerY: 0,
      hostW: m.hostW,
      paperH: m.paperH,
      containerScale: m.containerScale,
      moved: false,
    };
  };

  const beginRotate = (e: React.PointerEvent, ch: PrintChartObject, boxEl: HTMLDivElement | null) => {
    if (hideChrome || ch.locked || !boxEl) return;
    e.stopPropagation();
    e.preventDefault();
    const m = getHostMetrics();
    if (!m) return;
    const bRect = boxEl.getBoundingClientRect();
    dragRef.current = {
      id: ch.id,
      mode: 'rotate',
      isAfterTable: anchorMode === 'after_table',
      startX: e.clientX,
      startY: e.clientY,
      startXPct: ch.xPct,
      startYPct: ch.yPct,
      startOffsetYPx: ch.offsetYPx ?? 12,
      startWPct: ch.widthPct,
      startHPct: ch.heightPct,
      centerX: bRect.left + bRect.width / 2,
      centerY: bRect.top + bRect.height / 2,
      hostW: m.hostW,
      paperH: m.paperH,
      containerScale: m.containerScale,
      moved: false,
    };
  };

  if (visibleCharts.length === 0) return null;

  const isAfterTable = anchorMode === 'after_table';
  const paperHeightPx = Math.max(200, paperHeightMm * PX_PER_MM);

  return (
    <>
      {!hideChrome && snapX !== null && (
        <div
          className="ks-editor-chrome pointer-events-none absolute top-0 bottom-0 w-px bg-emerald-500/80 z-30"
          style={{ left: `${snapX}%` }}
        />
      )}
      {!hideChrome && !isAfterTable && snapY !== null && (
        <div
          className="ks-editor-chrome pointer-events-none absolute left-0 right-0 h-px bg-emerald-500/80 z-30"
          style={{ top: `calc(var(--ks-overlay-h, 100%) * ${snapY / 100})` }}
        />
      )}

      {visibleCharts.map((ch) => {
        const isSelected = !hideChrome && selectedId === ch.id;
        const isHovered = !hideChrome && hoveredId === ch.id && !isSelected;
        const isBehind = ch.wrapLayer === 'behind';
        const afterTableHeightPx = Math.max(
          96,
          Math.round((paperHeightPx * Math.max(12, ch.heightPct)) / 100)
        );

        return (
          <div
            key={ch.id}
            data-ks-chart={ch.id}
            onPointerEnter={() => setHoveredId(ch.id)}
            onPointerLeave={() => setHoveredId((prev) => (prev === ch.id ? null : prev))}
            onPointerDown={(e) => beginMove(e, ch)}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              left: `${ch.xPct}%`,
              width: `${ch.widthPct}%`,
              ...(isAfterTable
                ? {
                    top: `${ch.offsetYPx ?? 12}px`,
                    height: `${afterTableHeightPx}px`,
                  }
                : {
                    top: `calc(var(--ks-overlay-h, 100%) * ${Number((ch.yPct / 100).toFixed(6))})`,
                    height: `calc(var(--ks-overlay-h, 100%) * ${Number((ch.heightPct / 100).toFixed(6))})`,
                  }),
              transform: ch.rotationDeg ? `rotate(${ch.rotationDeg}deg)` : undefined,
              transformOrigin: 'center center',
              zIndex: ch.zIndex ?? (isBehind ? 2 : 18),
              pointerEvents: hideChrome ? 'none' : 'auto',
              cursor: ch.locked ? 'default' : 'move',
              touchAction: 'none',
            }}
            className={`group select-none ${
              isSelected
                ? 'outline outline-[1.5px] outline-emerald-600'
                : isHovered
                ? 'outline outline-1 outline-emerald-400/75'
                : ''
            }`}
          >
            <div className="w-full h-full pointer-events-none overflow-hidden">
              <PrintChartSvg chart={ch} dataset={dataset} bw={bw} />
            </div>

            {isSelected && (
              <>
                {!ch.locked &&
                  RESIZE_HANDLES.map((h) => (
                    <div
                      key={h.key}
                      onPointerDown={(e) => beginResize(e, ch, h.key)}
                      style={{ cursor: h.cursor }}
                      className={`ks-editor-chrome absolute ${h.className} w-3 h-3 rounded-full bg-white border-2 border-emerald-600 shadow-sm z-20`}
                      title="ទាញប្ដូរទំហំ"
                    />
                  ))}

                {!ch.locked && (
                  <div
                    onPointerDown={(e) =>
                      beginRotate(e, ch, e.currentTarget.parentElement as HTMLDivElement | null)
                    }
                    className="ks-editor-chrome absolute -top-7 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border border-emerald-500 shadow flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                    title="បង្វិល (Shift = 15°)"
                  >
                    <RotateCw className="w-3 h-3 text-emerald-600" />
                  </div>
                )}

                <div
                  className="ks-editor-chrome absolute -bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-full bg-slate-900/95 text-white px-1.5 py-0.5 shadow-lg whitespace-nowrap z-30"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <span className="inline-flex items-center gap-0.5 px-1 text-[10px] font-medium text-emerald-200">
                    <Move className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">ទាញ</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleLayer(ch.id)}
                    className={`p-1 rounded-full hover:bg-white/15 ${
                      isBehind ? 'text-amber-300' : 'text-sky-300'
                    }`}
                    title={isBehind ? 'នៅក្រោយតារាង (ដាក់មុខ)' : 'នៅមុខតារាង (ដាក់ក្រោយ)'}
                  >
                    <Layers className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleAnchor(ch.id, ch.anchor === 'after_table' ? 'page' : 'after_table')
                    }
                    className={`p-1 rounded-full hover:bg-white/15 ${
                      ch.anchor === 'after_table' ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                    title={
                      ch.anchor === 'after_table'
                        ? 'កំពុងភ្ជាប់ក្រោមតារាង (ប្ដូរទៅលើទំព័រ)'
                        : 'កំពុងភ្ជាប់លើទំព័រ (ប្ដូរទៅក្រោមតារាង)'
                    }
                  >
                    <Anchor className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLock(ch.id)}
                    className={`p-1 rounded-full hover:bg-white/15 ${ch.locked ? 'text-amber-300' : ''}`}
                    title={ch.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                  >
                    {ch.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(ch.id)}
                    className="p-1 rounded-full hover:bg-white/15"
                    title="ចម្លង (Ctrl+D)"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(ch.id)}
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
