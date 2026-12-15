import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Crop,
  Loader2,
  Move,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface AvatarCropModalProps {
  open: boolean;
  /** File or data URL to crop into a 256x256 profile thumbnail (original photo stays untouched!) */
  source: File | string | null;
  title?: string;
  saving?: boolean;
  onCancel: () => void;
  onConfirm: (croppedThumbDataUrl: string) => void | Promise<void>;
}

const FRAME_SIZE = 264; // Fits cleanly on 360px mobile screens
const OUTPUT_SIZE = 256;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.15;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Interactive Mobile-Safe Avatar Thumbnail Cropper (z-[65] above modals z-[60], below toasts z-[70]).
 * Lets users zoom, move, and center a person's face for the small profile thumbnail
 * while keeping the untouched full-resolution original photo intact for viewing & downloading.
 */
export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  open,
  source,
  title = 'កាត់ និងកំណត់ទីតាំងមុខសម្រាប់ Profile',
  saving = false,
  onCancel,
  onConfirm,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [loadErr, setLoadErr] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const onCancelRef = useRef(onCancel);
  const savingRef = useRef(saving);
  const wheelStateRef = useRef<{ natSize: { w: number; h: number } | null; zoom: number; saving: boolean }>({
    natSize: null,
    zoom: 1,
    saving: false,
  });

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    savingRef.current = saving;
  }, [saving]);

  useEffect(() => {
    wheelStateRef.current = { natSize, zoom, saving };
  }, [natSize, zoom, saving]);

  useEffect(() => {
    if (!open || !source) {
      setPreviewUrl('');
      setNatSize(null);
      setLoadErr(false);
      return;
    }

    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setNatSize(null);
    setLoadErr(false);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    let objectUrl: string | null = null;
    if (typeof source === 'string') {
      setPreviewUrl(source);
    } else {
      objectUrl = URL.createObjectURL(source);
      setPreviewUrl(objectUrl);
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingRef.current) onCancelRef.current();
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, source]);

  useEffect(() => {
    const el = stageRef.current;
    if (!open || !el) return;
    const onNativeWheel = (e: WheelEvent) => {
      const { natSize: ns, zoom: curZoom, saving: isSaving } = wheelStateRef.current;
      if (!ns || isSaving) return;
      e.preventDefault();
      const next = clamp(
        Math.round((curZoom + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP)) * 100) / 100,
        MIN_ZOOM,
        MAX_ZOOM
      );
      setZoom(next);
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [open, loadErr, source]);

  const metrics = useMemo(() => {
    if (!natSize) {
      return { baseScale: 1, scale: 1, dispW: FRAME_SIZE, dispH: FRAME_SIZE, maxX: 0, maxY: 0 };
    }
    const baseScale = Math.max(FRAME_SIZE / natSize.w, FRAME_SIZE / natSize.h);
    const scale = baseScale * zoom;
    const dispW = natSize.w * scale;
    const dispH = natSize.h * scale;
    const maxX = Math.max(0, (dispW - FRAME_SIZE) / 2);
    const maxY = Math.max(0, (dispH - FRAME_SIZE) / 2);
    return { baseScale, scale, dispW, dispH, maxX, maxY };
  }, [natSize, zoom]);

  const clampedOffset = useMemo(
    () => ({
      x: clamp(offset.x, -metrics.maxX, metrics.maxX),
      y: clamp(offset.y, -metrics.maxY, metrics.maxY),
    }),
    [offset, metrics.maxX, metrics.maxY]
  );

  // Keep offset inside bounds whenever zoom shrinks
  useEffect(() => {
    if (offset.x !== clampedOffset.x || offset.y !== clampedOffset.y) {
      setOffset(clampedOffset);
    }
  }, [clampedOffset, offset]);

  if (!open || !source || typeof document === 'undefined') return null;

  const setSafeZoom = (nextRaw: number) => {
    const next = clamp(Math.round(nextRaw * 100) / 100, MIN_ZOOM, MAX_ZOOM);
    setZoom(next);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!natSize || saving) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: clampedOffset.x,
      oy: clampedOffset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !dragRef.current) return;
    const nextX = dragRef.current.ox + (e.clientX - dragRef.current.x);
    const nextY = dragRef.current.oy + (e.clientY - dragRef.current.y);
    setOffset({
      x: clamp(nextX, -metrics.maxX, metrics.maxX),
      y: clamp(nextY, -metrics.maxY, metrics.maxY),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragRef.current = null;
  };

  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !natSize || saving) return;

    const imgLeft = (FRAME_SIZE - metrics.dispW) / 2 + clampedOffset.x;
    const imgTop = (FRAME_SIZE - metrics.dispH) / 2 + clampedOffset.y;

    const sx = clamp(-imgLeft / metrics.scale, 0, Math.max(0, natSize.w - 1));
    const sy = clamp(-imgTop / metrics.scale, 0, Math.max(0, natSize.h - 1));
    const rawSide = FRAME_SIZE / metrics.scale;
    const sSize = Math.max(1, Math.min(rawSide, natSize.w - sx, natSize.h - sy));

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sSize, sSize, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    const webp = canvas.toDataURL('image/webp', 0.78);
    const thumbDataUrl = webp.startsWith('data:image/webp')
      ? webp
      : canvas.toDataURL('image/jpeg', 0.8);
    await onConfirm(thumbDataUrl);
  };

  const imgLeft = (FRAME_SIZE - metrics.dispW) / 2 + clampedOffset.x;
  const imgTop = (FRAME_SIZE - metrics.dispH) / 2 + clampedOffset.y;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4 no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel();
      }}
    >
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-100 flex flex-col">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 shrink-0">
              <Crop className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">{title}</h3>
              <p className="text-[10.5px] text-slate-500 truncate">
                អូសផ្លាស់ទី & ពង្រីកឱ្យចំផ្ទៃមុខ (រូបដើមរក្សាទុកពេញដដែល)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            aria-label="បិទ"
            className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 shrink-0 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive Crop Stage */}
        <div className="p-4 flex flex-col items-center gap-3.5">
          {loadErr ? (
            <div className="w-full rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-xs font-bold text-rose-800">
              មិនអាចបើករូបភាពនេះបានទេ។ សូមជ្រើសរូបភាព JPEG, PNG ឬ WebP។
            </div>
          ) : (
            <div
              ref={stageRef}
              className={`relative overflow-hidden rounded-3xl bg-slate-900 shadow-inner ring-2 ring-indigo-500/30 touch-none select-none ${
                dragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
              style={{ width: FRAME_SIZE, height: FRAME_SIZE }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {previewUrl && (
                <img
                  ref={imgRef}
                  src={previewUrl}
                  alt="crop source"
                  draggable={false}
                  onLoad={(e) => {
                    const el = e.currentTarget;
                    if (el.naturalWidth && el.naturalHeight) {
                      setNatSize({ w: el.naturalWidth, h: el.naturalHeight });
                    }
                  }}
                  onError={() => setLoadErr(true)}
                  style={{
                    width: metrics.dispW,
                    height: metrics.dispH,
                    left: imgLeft,
                    top: imgTop,
                    maxWidth: 'none',
                    maxHeight: 'none',
                  }}
                  className="pointer-events-none absolute"
                />
              )}

              {!natSize && (
                <div className="absolute inset-0 flex items-center justify-center text-white/80">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              )}

              {/* Subtle Face-Centering Guides (Rule of Thirds + Oval/Rounded Frame) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 border-2 border-white/75 rounded-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[56%] h-[70%] rounded-full border border-dashed border-amber-300/75"
              />

              <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-slate-950/65 px-2.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                <Move className="h-3 w-3" /> អូសដើម្បីរំកិលរូប
              </span>
            </div>
          )}

          {/* Zoom Controls */}
          <div className="w-full flex items-center gap-2">
            <button
              type="button"
              disabled={saving || zoom <= MIN_ZOOM}
              onClick={() => setSafeZoom(zoom - ZOOM_STEP)}
              aria-label="បង្រួម"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-40 shrink-0"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.05}
              value={zoom}
              disabled={!natSize || saving}
              onChange={(e) => setSafeZoom(Number(e.target.value))}
              aria-label="ពង្រីក ឬបង្រួមរូបភាព"
              className="flex-1 min-w-0 accent-indigo-600 cursor-pointer"
            />
            <button
              type="button"
              disabled={saving || zoom >= MAX_ZOOM}
              onClick={() => setSafeZoom(zoom + ZOOM_STEP)}
              aria-label="ពង្រីក"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-40 shrink-0"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleReset}
              title="កំណត់ឡើងវិញ"
              aria-label="កំណត់ឡើងវិញ"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          <div className="w-full flex items-center justify-between text-[11px] text-slate-500 px-0.5">
            <span>Thumbnail៖ <strong className="text-slate-800">{OUTPUT_SIZE}×{OUTPUT_SIZE}px WebP</strong></span>
            <span className="font-mono font-bold text-indigo-700">{Math.round(zoom * 100)}%</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            បោះបង់
          </button>
          <button
            type="button"
            disabled={!natSize || loadErr || saving}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>កំពុងរក្សាទុក...</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>រក្សាទុក Thumbnail</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
