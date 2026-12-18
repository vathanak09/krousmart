import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Loader2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { resolveOriginalPhotoUrl } from '../../utils/constants';

interface PhotoViewerModalProps {
  open: boolean;
  src: string;
  /** Optional explicit full-resolution URL; defaults to sibling original via `resolveOriginalPhotoUrl(src)` */
  originalSrc?: string;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

function buildSafeFilename(title: string | undefined, src: string, contentType?: string): string {
  const base =
    (title || 'profile-photo')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .slice(0, 60) || 'profile-photo';

  const mime = (contentType || '').toLowerCase();
  if (mime.includes('webp') || src.startsWith('data:image/webp') || /\.webp(\?|$)/i.test(src)) {
    return `${base}.webp`;
  }
  if (mime.includes('png') || src.startsWith('data:image/png') || /\.png(\?|$)/i.test(src)) {
    return `${base}.png`;
  }
  if (mime.includes('svg') || src.startsWith('data:image/svg+xml')) {
    return `${base}.svg`;
  }
  return `${base}.jpg`;
}

/**
 * Full-screen mobile-safe Photo Lightbox Modal (z-[65] above primary modals z-[60], below toasts z-[70]).
 * Displays the thumbnail immediately while preloading the full untouched original resolution photo
 * for crisp zooming and full-quality downloads.
 */
export const PhotoViewerModal: React.FC<PhotoViewerModalProps> = ({
  open,
  src,
  originalSrc,
  title,
  subtitle,
  onClose,
}) => {
  const resolvedOriginal = originalSrc || resolveOriginalPhotoUrl(src) || src;
  const hasSeparateOriginal = Boolean(resolvedOriginal && resolvedOriginal !== src);

  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [hdLoaded, setHdLoaded] = useState(false);
  const [hdFailed, setHdFailed] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setHdLoaded(false);
    setHdFailed(false);
    setNaturalSize(null);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    let cancelled = false;
    if (hasSeparateOriginal) {
      const preloader = new Image();
      preloader.onload = () => {
        if (!cancelled) {
          setHdLoaded(true);
          if (preloader.naturalWidth && preloader.naturalHeight) {
            setNaturalSize({ w: preloader.naturalWidth, h: preloader.naturalHeight });
          }
        }
      };
      preloader.onerror = () => {
        if (!cancelled) setHdFailed(true);
      };
      preloader.src = resolvedOriginal;
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => {
          const next = Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100);
          if (next <= 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
        setOffset({ x: 0, y: 0 });
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => {
      cancelled = true;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, src, resolvedOriginal, hasSeparateOriginal, onClose]);

  if (!open || !src || typeof document === 'undefined') return null;

  const displaySrc = hasSeparateOriginal && hdLoaded && !hdFailed ? resolvedOriginal : src;
  const downloadSrc = hasSeparateOriginal && !hdFailed ? resolvedOriginal : src;

  const zoomIn = () =>
    setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100));

  const zoomOut = () =>
    setZoom((z) => {
      const next = Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });

  const resetZoom = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.deltaY < 0) zoomIn();
    else zoomOut();
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !dragStartRef.current) return;
    setOffset({
      x: dragStartRef.current.ox + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.oy + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const triggerDownloadUrl = async (targetUrl: string): Promise<boolean> => {
    if (targetUrl.startsWith('data:')) {
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = buildSafeFilename(title, targetUrl);
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    }

    const res = await fetch(targetUrl, { mode: 'cors' });
    if (!res.ok) return false;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = buildSafeFilename(title, targetUrl, blob.type);
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
    return true;
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const ok = await triggerDownloadUrl(downloadSrc);
      if (!ok && downloadSrc !== src) {
        await triggerDownloadUrl(src);
      }
    } catch {
      const a = document.createElement('a');
      a.href = downloadSrc;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = buildSafeFilename(title, downloadSrc);
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloading(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'មើលរូបភាព'}
      className="fixed inset-0 z-[65] flex flex-col bg-slate-950/92 backdrop-blur-sm text-white select-none no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Bar */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 pb-3 ks-safe-top-overlay bg-gradient-to-b from-black/60 to-transparent">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-sm font-extrabold truncate">{title || 'រូបភាពប្រូហ្វាល'}</p>
            {hasSeparateOriginal && !hdFailed && (
              <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-200 shrink-0">
                {hdLoaded ? (
                  <>ដើម{naturalSize ? ` ${naturalSize.w}×${naturalSize.h}` : ''}</>
                ) : (
                  <>
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    កំពុងផ្ទុករូបដើម
                  </>
                )}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-[11px] text-slate-300 truncate">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="បិទ"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white shrink-0 transition"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Image Stage */}
      <div
        className={`flex-1 min-h-0 flex items-center justify-center overflow-hidden p-4 ${
          zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
        onWheel={handleWheel}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <img
          src={displaySrc}
          alt={title || 'profile photo'}
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            if ((!hasSeparateOriginal || hdLoaded) && img.naturalWidth && img.naturalHeight) {
              setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          onDoubleClick={() => (zoom > 1 ? resetZoom() : setZoom(2))}
          onClick={(e) => {
            e.stopPropagation();
            if (zoom <= 1) zoomIn();
          }}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
          }}
          className={`max-h-[72dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl bg-white/5 ${
            dragging ? '' : 'transition-transform duration-150 ease-out'
          }`}
        />
      </div>

      {/* Bottom Zoom & Download Toolbar */}
      <div className="shrink-0 flex justify-center px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2">
        <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-slate-900/90 border border-white/15 px-2.5 py-2 shadow-2xl max-w-full">
          <button
            type="button"
            disabled={zoom <= MIN_ZOOM}
            onClick={zoomOut}
            aria-label="បង្រួម"
            title="បង្រួម (-)"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 transition"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={resetZoom}
            title="កំណត់ 100% ឡើងវិញ (0)"
            className="inline-flex h-9 min-w-[58px] items-center justify-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 px-2.5 text-xs font-extrabold tabular-nums transition"
          >
            <span>{Math.round(zoom * 100)}%</span>
          </button>

          <button
            type="button"
            disabled={zoom >= MAX_ZOOM}
            onClick={zoomIn}
            aria-label="ពង្រីក"
            title="ពង្រីក (+)"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 transition"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={resetZoom}
            aria-label="កំណត់ឡើងវិញ"
            title="កំណត់ឡើងវិញ"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 transition"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <span className="h-5 w-px bg-white/15 mx-0.5 hidden sm:inline-block" />

          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownload()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-3.5 text-xs font-extrabold text-white transition"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>ទាញយក</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
