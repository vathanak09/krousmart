import React, { useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  X,
} from 'lucide-react';
import {
  getPaperDimensionsMm,
  GlobalPrintConfig,
  PrintTextboxObject,
} from '../utils/printConfig';

interface PrintPositionPopoverProps {
  cfg: GlobalPrintConfig;
  tb: PrintTextboxObject;
  selectedTextboxIds?: string[];
  onClose: () => void;
  onUpdateTextbox: (id: string, patch: Partial<PrintTextboxObject>, commit?: boolean) => void;
  onSelectTextbox: (id: string) => void;
  onReorderTextbox: (id: string, dir: 'front' | 'forward' | 'backward' | 'back') => void;
  onToggleLockTextbox: (id: string) => void;
  onToggleHideTextbox: (id: string) => void;
  onAlignSelectedTextboxes?: (
    mode: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'dist_h' | 'dist_v'
  ) => void;
}

/**
 * Canva-style Position popover (Arrange | Layers) with Forward/Backward/To front/To back,
 * Align to page (6 positions), Advanced W/H/Ratio/X/Y/Rotate in mm, and Layers list.
 */
export const PrintPositionPopover: React.FC<PrintPositionPopoverProps> = ({
  cfg,
  tb,
  selectedTextboxIds = [],
  onClose,
  onUpdateTextbox,
  onSelectTextbox,
  onReorderTextbox,
  onToggleLockTextbox,
  onToggleHideTextbox,
  onAlignSelectedTextboxes,
}) => {
  const [subTab, setSubTab] = useState<'arrange' | 'layers'>('arrange');
  const [lockRatio, setLockRatio] = useState(true);

  const dims = getPaperDimensionsMm(cfg.paperSize, cfg.orientation);
  const paperW = dims.widthMm;
  const paperH = dims.heightMm;

  const sortedLayers = useMemo(
    () => [...(cfg.textboxes || [])].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0)),
    [cfg.textboxes]
  );

  const myIndex = sortedLayers.findIndex((x) => x.id === tb.id);
  const isTop = myIndex === 0;
  const isBottom = myIndex === sortedLayers.length - 1;
  const multiSelected = selectedTextboxIds.length >= 2;

  const xMm = Number(((tb.xPct / 100) * paperW).toFixed(1));
  const yMm = Number(((tb.yPct / 100) * paperH).toFixed(1));
  const wMm = Number(((tb.widthPct / 100) * paperW).toFixed(1));
  const hMm =
    typeof tb.heightPct === 'number' && tb.heightPct > 0
      ? Number(((tb.heightPct / 100) * paperH).toFixed(1))
      : null;

  const handleAlign = (mode: 'top' | 'middle' | 'bottom' | 'left' | 'center' | 'right') => {
    if (multiSelected && onAlignSelectedTextboxes) {
      onAlignSelectedTextboxes(mode);
      return;
    }
    const patch: Partial<PrintTextboxObject> = {};
    const hPct = tb.heightPct && tb.heightPct > 0 ? tb.heightPct : 8;
    if (mode === 'left') patch.xPct = Number(((cfg.marginLeftMm / paperW) * 100).toFixed(2));
    if (mode === 'right') {
      patch.xPct = Number(
        Math.max(0, 100 - tb.widthPct - (cfg.marginRightMm / paperW) * 100).toFixed(2)
      );
    }
    if (mode === 'center') patch.xPct = Number(((100 - tb.widthPct) / 2).toFixed(2));
    if (mode === 'top') patch.yPct = Number(((cfg.marginTopMm / paperH) * 100).toFixed(2));
    if (mode === 'bottom') {
      patch.yPct = Number(
        Math.max(0, 100 - hPct - (cfg.marginBottomMm / paperH) * 100).toFixed(2)
      );
    }
    if (mode === 'middle') patch.yPct = Number(Math.max(0, (100 - hPct) / 2).toFixed(2));
    onUpdateTextbox(tb.id, patch, true);
  };

  const handleWidthMm = (nextW: number) => {
    if (!Number.isFinite(nextW) || nextW <= 5) return;
    const clampedW = Math.min(paperW, nextW);
    const nextWPct = Number(((clampedW / paperW) * 100).toFixed(2));
    const patch: Partial<PrintTextboxObject> = { widthPct: nextWPct };
    if (lockRatio && hMm && wMm > 0) {
      const nextH = (clampedW / wMm) * hMm;
      patch.heightPct = Number(Math.max(2, Math.min(98, (nextH / paperH) * 100)).toFixed(2));
      patch.autoFitHeight = false;
    }
    onUpdateTextbox(tb.id, patch, true);
  };

  const handleHeightMm = (nextH: number) => {
    if (!Number.isFinite(nextH) || nextH <= 4) return;
    const clampedH = Math.min(paperH, nextH);
    const nextHPct = Number(((clampedH / paperH) * 100).toFixed(2));
    const patch: Partial<PrintTextboxObject> = { heightPct: nextHPct, autoFitHeight: false };
    if (lockRatio && hMm && hMm > 0) {
      const nextW = (clampedH / hMm) * wMm;
      patch.widthPct = Number(Math.max(3, Math.min(100, (nextW / paperW) * 100)).toFixed(2));
    }
    onUpdateTextbox(tb.id, patch, true);
  };

  return (
    <div className="flex flex-col max-h-[75dvh] sm:max-h-full min-h-0 flex-1 overflow-hidden">
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100">
        <span className="text-[12.5px] font-extrabold text-slate-900">ទីតាំង (Position)</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="បិទ"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Sub-tabs: Arrange | Layers */}
      <div className="shrink-0 grid grid-cols-2 border-b border-slate-100 px-2">
        {(
          [
            { id: 'arrange', label: 'រៀបចំ' },
            { id: 'layers', label: `Layers (${sortedLayers.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`py-2 text-[11.5px] font-extrabold border-b-2 transition ${
              subTab === t.id
                ? 'border-violet-600 text-violet-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'arrange' ? (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-3">
          {/* Layer order (2x2 grid) */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={isTop}
              onClick={() => onReorderTextbox(tb.id, 'forward')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white h-8 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              ឡើង ១ ជាន់
            </button>
            <button
              type="button"
              disabled={isBottom}
              onClick={() => onReorderTextbox(tb.id, 'backward')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white h-8 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              ចុះ ១ ជាន់
            </button>
            <button
              type="button"
              disabled={isTop}
              onClick={() => onReorderTextbox(tb.id, 'front')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white h-8 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              មកមុខបំផុត
            </button>
            <button
              type="button"
              disabled={isBottom}
              onClick={() => onReorderTextbox(tb.id, 'back')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white h-8 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              ទៅក្រោយបំផុត
            </button>
          </div>

          {/* Align to page (2x3 grid) */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold text-slate-800">
              {multiSelected ? `តម្រឹមធាតុជ្រើស (${selectedTextboxIds.length})` : 'តម្រឹមធៀបទំព័រ'}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'top', label: 'ខាងលើ', icon: <AlignStartHorizontal className="h-3.5 w-3.5" /> },
                  { id: 'left', label: 'ឆ្វេង', icon: <AlignStartVertical className="h-3.5 w-3.5" /> },
                  { id: 'middle', label: 'កណ្ដាលឈរ', icon: <AlignCenterHorizontal className="h-3.5 w-3.5" /> },
                  { id: 'center', label: 'កណ្ដាលដេក', icon: <AlignCenterVertical className="h-3.5 w-3.5" /> },
                  { id: 'bottom', label: 'ខាងក្រោម', icon: <AlignEndHorizontal className="h-3.5 w-3.5" /> },
                  { id: 'right', label: 'ស្ដាំ', icon: <AlignEndVertical className="h-3.5 w-3.5" /> },
                ] as const
              ).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => handleAlign(al.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white h-8 text-[11px] font-semibold text-slate-800 hover:bg-indigo-50 hover:border-indigo-200"
                >
                  {al.icon}
                  <span>{al.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Advanced (Width / Height / Ratio / X / Y / Rotate in mm) */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <p className="text-[11px] font-extrabold text-slate-800">កម្រិតខ្ពស់ (mm)</p>
            <div className="grid grid-cols-3 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[9.5px] font-bold text-slate-500">ទទឹង</span>
                <input
                  type="number"
                  step={0.5}
                  value={wMm}
                  onChange={(e) => handleWidthMm(parseFloat(e.target.value))}
                  className="w-full h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-bold tabular-nums focus:outline-none focus:border-indigo-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[9.5px] font-bold text-slate-500">កម្ពស់</span>
                <input
                  type="number"
                  step={0.5}
                  placeholder="ស្វ័យ"
                  value={hMm ?? ''}
                  onChange={(e) => handleHeightMm(parseFloat(e.target.value))}
                  className="w-full h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-bold tabular-nums focus:outline-none focus:border-indigo-400"
                />
              </label>
              <div className="space-y-0.5">
                <span className="text-[9.5px] font-bold text-slate-500 block">សមាមាត្រ</span>
                <button
                  type="button"
                  onClick={() => setLockRatio((v) => !v)}
                  title={lockRatio ? 'ចាក់សោសមាមាត្រ' : 'ដោះសោសមាមាត្រ'}
                  className={`w-full h-7 rounded-lg border flex items-center justify-center transition ${
                    lockRatio
                      ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-400'
                  }`}
                >
                  {lockRatio ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
              </div>
              <label className="space-y-0.5">
                <span className="text-[9.5px] font-bold text-slate-500">X (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  value={xMm}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      onUpdateTextbox(tb.id, { xPct: Number(((v / paperW) * 100).toFixed(2)) }, true);
                    }
                  }}
                  className="w-full h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-bold tabular-nums focus:outline-none focus:border-indigo-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[9.5px] font-bold text-slate-500">Y (mm)</span>
                <input
                  type="number"
                  step={0.5}
                  value={yMm}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      onUpdateTextbox(tb.id, { yPct: Number(((v / paperH) * 100).toFixed(2)) }, true);
                    }
                  }}
                  className="w-full h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-bold tabular-nums focus:outline-none focus:border-indigo-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[9.5px] font-bold text-slate-500">បង្វិល °</span>
                <input
                  type="number"
                  step={1}
                  min={-180}
                  max={180}
                  value={tb.rotationDeg || 0}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      onUpdateTextbox(tb.id, { rotationDeg: Math.max(-180, Math.min(180, v)) }, true);
                    }
                  }}
                  className="w-full h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-bold tabular-nums focus:outline-none focus:border-indigo-400"
                />
              </label>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-1">
          {sortedLayers.length === 0 ? (
            <p className="text-[11px] text-slate-500 text-center py-6">គ្មាន Layer TextBox</p>
          ) : (
            sortedLayers.map((item, idx) => {
              const active = item.id === tb.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectTextbox(item.id)}
                  className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 cursor-pointer transition ${
                    active
                      ? 'border-violet-400 bg-violet-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-slate-900 truncate">
                      {item.label || item.text.slice(0, 20) || 'TextBox'}
                    </p>
                    <p className="text-[9px] text-slate-400">z:{item.zIndex || 10}</p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onReorderTextbox(item.id, 'forward')}
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                      title="ឡើងលើ"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedLayers.length - 1}
                      onClick={() => onReorderTextbox(item.id, 'backward')}
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                      title="ចុះក្រោម"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleHideTextbox(item.id)}
                      className="p-1 rounded hover:bg-slate-100 text-slate-500"
                      title={item.hidden ? 'បង្ហាញ' : 'លាក់'}
                    >
                      {item.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLockTextbox(item.id)}
                      className={`p-1 rounded hover:bg-slate-100 ${
                        item.locked ? 'text-amber-600' : 'text-slate-500'
                      }`}
                      title={item.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                    >
                      {item.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
