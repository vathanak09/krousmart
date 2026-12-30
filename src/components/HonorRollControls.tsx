import React, { useEffect, useState } from 'react';
import {
  Frame,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  HonorRollConfig,
  HonorRollEmptyPhotoStyle,
  HonorRollFrameMode,
  HonorRollRankLimit,
  PrintR2Asset,
} from '../utils/printConfig';
import { fetchR2Elements } from '../utils/printElementsApi';
import { HONOR_ROLL_THEME_LIST } from './HonorRollSheet';
import { R2ElementImg } from './R2ElementImg';

interface HonorRollControlsProps {
  config: HonorRollConfig;
  onChange: (patch: Partial<HonorRollConfig>) => void;
  /** Optional callback to apply a selected R2 frame directly inside Print Studio (full_frame behind layer). */
  onSelectR2Frame?: (asset: PrintR2Asset) => void;
  /** Compact spacing when embedded inside Print Studio side panel */
  compact?: boolean;
}

export const HonorRollControls: React.FC<HonorRollControlsProps> = ({
  config,
  onChange,
  onSelectR2Frame,
  compact = false,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [frames, setFrames] = useState<PrintR2Asset[]>([]);
  const [loadingFrames, setLoadingFrames] = useState(false);
  const [frameError, setFrameError] = useState('');

  const loadFrames = async () => {
    setLoadingFrames(true);
    setFrameError('');
    const res = await fetchR2Elements('frame');
    if (res.ok) {
      if (res.items.length > 0) {
        setFrames(res.items);
      } else {
        // Fallback to listing all elements if none specifically tagged as 'frame'
        const allRes = await fetchR2Elements('all');
        setFrames(allRes.ok ? allRes.items : []);
      }
    } else {
      setFrameError(res.error || 'មិនអាចទាញបញ្ជីស៊ុមពី R2 បានទេ។');
    }
    setLoadingFrames(false);
  };

  useEffect(() => {
    if (pickerOpen) {
      void loadFrames();
    }
  }, [pickerOpen]);

  return (
    <div className={`space-y-2.5 ${compact ? '' : 'rounded-2xl border border-slate-200 bg-white p-3 shadow-xs'} no-print`}>
      {/* Large 2-button Photo Toggle */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onChange({ showPhoto: true })}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold border-2 transition ${
            config.showPhoto
              ? 'border-amber-400 bg-amber-400 text-slate-900 shadow-xs'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5 shrink-0" />
          <span>មានរូបថត</span>
        </button>
        <button
          type="button"
          onClick={() => onChange({ showPhoto: false })}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold border-2 transition ${
            !config.showPhoto
              ? 'border-amber-400 bg-amber-400 text-slate-900 shadow-xs'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ImageOff className="h-3.5 w-3.5 shrink-0" />
          <span>អត់រូបថត</span>
        </button>
      </div>

      {/* Horizontal scrollable theme strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {HONOR_ROLL_THEME_LIST.map((t) => {
          const active = config.theme === t.id && config.frameMode !== 'none';
          return (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                onChange({
                  theme: t.id,
                  ...(config.frameMode === 'none' ? { frameMode: 'builtin' } : {}),
                })
              }
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                active
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-950 shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0 border border-black/10"
                style={{ background: `linear-gradient(135deg, ${t.swatch} 50%, ${t.swatch2} 50%)` }}
              />
              <span className="whitespace-nowrap">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Compact options row */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {/* Rank limit */}
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {(
            [
              { val: 5 as HonorRollRankLimit, label: 'Top 5' },
              { val: 10 as HonorRollRankLimit, label: 'Top 10' },
              { val: 'all_passed' as HonorRollRankLimit, label: 'ទាំងអស់' },
            ]
          ).map((opt) => (
            <button
              key={String(opt.val)}
              type="button"
              onClick={() => onChange({ rankLimit: opt.val })}
              className={`rounded-md px-2 py-1 font-bold transition ${
                config.rankLimit === opt.val
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Empty photo style (only when showPhoto is true) */}
        {config.showPhoto && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {(
              [
                { val: 'placeholder' as HonorRollEmptyPhotoStyle, label: 'ប្រអប់ទទេ' },
                { val: 'avatar' as HonorRollEmptyPhotoStyle, label: 'Avatar' },
              ]
            ).map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => onChange({ emptyPhotoStyle: opt.val })}
                className={`rounded-md px-2 py-1 font-bold transition ${
                  config.emptyPhotoStyle === opt.val
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Metric toggles */}
        <button
          type="button"
          onClick={() => onChange({ showAverage: !config.showAverage })}
          className={`rounded-lg border px-2 py-1 font-bold transition ${
            config.showAverage
              ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
              : 'border-slate-200 bg-white text-slate-500'
          }`}
        >
          មធ្យមភាគ
        </button>
        <button
          type="button"
          onClick={() => onChange({ showScore: !config.showScore })}
          className={`rounded-lg border px-2 py-1 font-bold transition ${
            config.showScore
              ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
              : 'border-slate-200 bg-white text-slate-500'
          }`}
        >
          ពិន្ទុ
        </button>

        {/* Frame mode */}
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {(
            [
              { val: 'builtin' as HonorRollFrameMode, label: 'ស៊ុម SVG' },
              { val: 'r2_only' as HonorRollFrameMode, label: 'R2 Frame' },
              { val: 'none' as HonorRollFrameMode, label: 'គ្មានស៊ុម' },
            ]
          ).map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => onChange({ frameMode: opt.val })}
              className={`rounded-md px-2 py-1 font-bold transition ${
                config.frameMode === opt.val
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* 1-tap R2 Frame Picker button */}
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-extrabold text-amber-900 hover:bg-amber-100 transition"
        >
          <Frame className="h-3.5 w-3.5 shrink-0" />
          <span>ជ្រើសស៊ុម R2</span>
        </button>
      </div>

      {/* R2 Element Frame Picker Modal (z-[65] mobile-safe) */}
      {pickerOpen && (
        <div
          className="ks-picker-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerOpen(false);
          }}
        >
          <div className="ks-modal-card w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 truncate">
                  ជ្រើសស៊ុមតារាងកិត្តិយស (R2 Frame)
                </h3>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadFrames()}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  title="Refresh"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingFrames ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  title="បិទ"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-4 min-h-0 flex-1">
              {loadingFrames ? (
                <div className="flex flex-col items-center justify-center py-10 text-slate-500 gap-2">
                  <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
                  <p className="text-xs font-semibold">កំពុងទាញស៊ុមពី Cloudflare R2...</p>
                </div>
              ) : frameError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-xs text-rose-700 font-semibold">
                  {frameError}
                </div>
              ) : frames.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-1.5">
                  <Frame className="h-8 w-8 text-slate-400 mx-auto" />
                  <p className="text-xs font-bold text-slate-700">មិនទាន់មានស៊ុម R2 ទេ</p>
                  <p className="text-[11px] text-slate-500">
                    Admin អាច Upload ស៊ុម PNG/SVG នៅក្នុង Print Studio &gt; Elements ។
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {frames.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        onChange({ frameMode: 'r2_only' });
                        onSelectR2Frame?.(asset);
                        setPickerOpen(false);
                      }}
                      className="group flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-2 text-left hover:border-indigo-500 hover:bg-indigo-50/40 transition"
                    >
                      <div className="aspect-[3/4] w-full rounded-lg overflow-hidden bg-white border border-slate-200 mb-1.5 flex items-center justify-center">
                        <R2ElementImg
                          url={asset.url}
                          proxyUrl={asset.proxyUrl}
                          alt={asset.label}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <p className="text-[11px] font-bold text-slate-800 truncate w-full">
                        {asset.label}
                      </p>
                    </button>
                  ))}
                </div>
              )}
              {!onSelectR2Frame && frames.length > 0 && (
                <p className="mt-3 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                  ចំណាំ៖ សូមចុច «កំណត់ &amp; Print A4» ដើម្បីដាក់ស៊ុម R2 លើក្រដាស A4 ផ្ទាល់ និងរក្សាទុកជា Cloud Template។
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
