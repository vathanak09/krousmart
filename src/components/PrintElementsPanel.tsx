import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Maximize2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import type {
  PrintElementCategory,
  PrintElementObject,
  PrintR2Asset,
} from '../utils/printConfig';
import {
  deleteR2Element,
  ELEMENT_FILE_ACCEPT,
  fetchR2Elements,
  formatElementBytes,
  formatElementMimeLabel,
  probeImageDimensions,
  updateR2Element,
  uploadR2Element,
} from '../utils/printElementsApi';
import { R2ElementImg } from './R2ElementImg';
import { FileDropZone } from './ui/FileDropZone';

const MAX_UPLOAD_BATCH = 20;

interface UploadQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  label: string;
  width?: number;
  height?: number;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progressText?: string;
  error?: string;
}

const CATEGORIES: Array<{ id: PrintElementCategory | 'all'; label: string }> = [
  { id: 'all', label: 'ទាំងអស់' },
  { id: 'frame', label: 'ស៊ុម' },
  { id: 'corner', label: 'ក្បាច់ជ្រុង' },
  { id: 'badge', label: 'ត្រា' },
  { id: 'logo', label: 'ឡូហ្គោ' },
  { id: 'divider', label: 'បន្ទាត់' },
  { id: 'other', label: 'ផ្សេងៗ' },
];

const UPLOAD_CATEGORIES = CATEGORIES.filter((c): c is { id: PrintElementCategory; label: string } => c.id !== 'all');

interface PrintElementsPanelProps {
  elements: PrintElementObject[];
  selectedElementId: string | null;
  canEdit: boolean;
  onAddElement: (asset: PrintR2Asset, mode: 'normal' | 'full_frame' | 'inner_frame') => void;
  onSelectElement: (id: string) => void;
  onToggleHide: (id: string) => void;
  onToggleLock: (id: string) => void;
  onResetElement: (id: string, scope?: 'all' | 'pos' | 'size' | 'rot' | 'style') => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
}

export const PrintElementsPanel: React.FC<PrintElementsPanelProps> = ({
  elements,
  selectedElementId,
  canEdit,
  onAddElement,
  onSelectElement,
  onToggleHide,
  onToggleLock,
  onResetElement,
  onDuplicateElement,
  onDeleteElement,
}) => {
  const [assets, setAssets] = useState<PrintR2Asset[]>([]);
  const [configured, setConfigured] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<PrintElementCategory | 'all'>('all');

  // Upload drawer state (Admin only — Drag & Drop + Multiple Files sequential queue)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const queueRef = useRef<UploadQueueItem[]>([]);
  queueRef.current = queue;
  const [uploadCategory, setUploadCategory] = useState<PrintElementCategory>('frame');
  const [uploading, setUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Admin inline rename/category edit
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editCategory, setEditCategory] = useState<PrintElementCategory>('other');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyAssetId, setBusyAssetId] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchR2Elements();
    setLoading(false);
    setConfigured(res.configured);
    setCanManage(res.canManage);
    if (res.ok) {
      setAssets(res.items);
    } else {
      setError(res.error || 'មិនអាចទាញបញ្ជី Element បានទេ។');
    }
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  // Cleanup any remaining preview object URLs on unmount
  useEffect(() => {
    return () => {
      queueRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const addFilesToQueue = useCallback((incoming: File[]) => {
    if (incoming.length === 0) return;
    setUploadOpen(true);
    setUploadError(null);

    const existingKeys = new Set(
      queueRef.current.map((q) => `${q.file.name}_${q.file.size}_${q.file.lastModified}`)
    );
    const room = Math.max(0, MAX_UPLOAD_BATCH - queueRef.current.length);
    const accepted: UploadQueueItem[] = [];

    for (const f of incoming) {
      const dedupKey = `${f.name}_${f.size}_${f.lastModified}`;
      if (existingKeys.has(dedupKey)) continue;
      if (accepted.length >= room) {
        setUploadError(`អាចបន្ថែមអតិបរមា ${MAX_UPLOAD_BATCH} ឯកសារក្នុងមួយលើក។`);
        break;
      }
      existingKeys.add(dedupKey);
      accepted.push({
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        previewUrl: URL.createObjectURL(f),
        label: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Element',
        status: 'pending',
      });
    }

    if (accepted.length === 0) return;
    setQueue((prev) => [...prev, ...accepted]);

    // Probe dimensions asynchronously without blocking drop/selection UI
    accepted.forEach((item) => {
      void probeImageDimensions(item.file).then((dims) => {
        if (!dims.width || !dims.height) return;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, width: dims.width, height: dims.height } : q
          )
        );
      });
    });
  }, []);

  const removeQueueItem = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  };

  const clearQueue = () => {
    if (uploading) return;
    queueRef.current.forEach((q) => URL.revokeObjectURL(q.previewUrl));
    setQueue([]);
    setUploadError(null);
    setBatchProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUploadQueue = async (onlyErrors = false) => {
    if (uploading) return;
    const targets = queueRef.current.filter((q) =>
      onlyErrors ? q.status === 'error' : q.status === 'pending' || q.status === 'error'
    );
    if (targets.length === 0) return;

    setUploading(true);
    setUploadError(null);
    setBatchProgress({ current: 0, total: targets.length });

    let successCount = 0;
    let errorCount = 0;
    const succeededIds: string[] = [];

    // Sequential upload strictly prevents concurrent manifest.json overwrite race conditions in R2
    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      setBatchProgress({ current: i + 1, total: targets.length });
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, status: 'uploading', progressText: 'កំពុងរៀបចំ...', error: undefined }
            : q
        )
      );

      const res = await uploadR2Element(item.file, {
        label: item.label.trim() || item.file.name.replace(/\.[^.]+$/, '') || 'Element',
        category: uploadCategory,
        onProgress: (msg) => {
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, progressText: msg } : q))
          );
        },
      });

      if (res.ok && res.item) {
        successCount += 1;
        succeededIds.push(item.id);
        setAssets((prev) => [res.item!, ...prev]);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'done', progressText: 'រួចរាល់' } : q
          )
        );
      } else {
        errorCount += 1;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'error', progressText: undefined, error: res.error || 'Upload បរាជ័យ។' }
              : q
          )
        );
      }
    }

    setUploading(false);
    setBatchProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    // Remove succeeded items from queue and revoke their blob URLs
    if (succeededIds.length > 0) {
      const doneSet = new Set(succeededIds);
      setQueue((prev) => {
        prev.forEach((q) => {
          if (doneSet.has(q.id)) URL.revokeObjectURL(q.previewUrl);
        });
        return prev.filter((q) => !doneSet.has(q.id));
      });
    }

    if (errorCount > 0) {
      setUploadError(
        `ជោគជ័យ ${successCount} • បរាជ័យ ${errorCount} — សូមពិនិត្យ ឬចុច «Upload ម្ដងទៀត»`
      );
    } else if (successCount > 0) {
      setUploadOpen(false);
    }
  };

  const handleSaveAssetEdit = async (id: string) => {
    if (!editLabel.trim()) return;
    setBusyAssetId(id);
    const res = await updateR2Element(id, {
      label: editLabel.trim(),
      category: editCategory,
    });
    setBusyAssetId(null);
    if (res.ok && res.item) {
      setAssets((prev) => prev.map((a) => (a.id === id ? res.item! : a)));
      setEditingAssetId(null);
    } else {
      setError(res.error || 'កែមិនបានសម្រេចទេ។');
    }
  };

  const handleDeleteAsset = async (id: string) => {
    setBusyAssetId(id);
    const res = await deleteR2Element(id);
    setBusyAssetId(null);
    setConfirmDeleteId(null);
    if (res.ok) {
      setAssets((prev) => prev.filter((a) => a.id !== id));
    } else {
      setError(res.error || 'លុបមិនបានសម្រេចទេ។');
    }
  };

  const filteredAssets = assets.filter((a) => {
    if (category !== 'all' && a.category !== category) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return a.label.toLowerCase().includes(q) || a.category.toLowerCase().includes(q);
    }
    return true;
  });

  const checkerboardStyle: React.CSSProperties = {
    backgroundImage:
      'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
    backgroundSize: '12px 12px',
    backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
    backgroundColor: '#f8fafc',
  };

  const pendingCount = queue.filter((q) => q.status === 'pending' || q.status === 'error').length;
  const errorCountInQueue = queue.filter((q) => q.status === 'error').length;

  return (
    <FileDropZone
      overlayMode
      multiple
      accept={ELEMENT_FILE_ACCEPT}
      disabled={!canManage || !canEdit || uploading}
      onFiles={addFilesToQueue}
      activeOverlayLabel="ទម្លាក់រូបភាពទីនេះដើម្បី Upload (ច្រើនឯកសារបាន)"
      className="space-y-3 text-xs"
    >
      {/* Header + refresh */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span className="font-semibold text-slate-800 truncate">បណ្ណាល័យធាតុ (R2)</span>
        </div>
        <button
          type="button"
          onClick={loadLibrary}
          disabled={loading}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px]"
          title="ផ្ទុកឡើងវិញ"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>ផ្ទុក</span>
        </button>
      </div>

      {/* Admin-only Upload Accordion */}
      {canManage && canEdit ? (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 overflow-hidden">
          <button
            type="button"
            onClick={() => setUploadOpen((o) => !o)}
            className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
          >
            <span className="inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload ទៅ R2 (Admin)</span>
            </span>
            {uploadOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {uploadOpen && (
            <div className="p-2.5 pt-2 space-y-2 border-t border-indigo-100 bg-white">
              {/* Clickable + Drag-and-Drop Multi-File Zone */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ELEMENT_FILE_ACCEPT}
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) addFilesToQueue(files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50 hover:border-indigo-500 transition px-3 py-3 flex flex-col items-center justify-center gap-1 text-center disabled:opacity-50"
              >
                <Upload className="w-5 h-5 text-indigo-600" />
                <span className="text-[11px] font-bold text-indigo-800">
                  ទាញរូបភាពមកដាក់ទីនេះ ឬចុចជ្រើស
                </span>
                <span className="text-[9.5px] text-slate-500">
                  អាចជ្រើសច្រើនឯកសារព្រមគ្នា (អតិបរមា {MAX_UPLOAD_BATCH}) • PNG, JPG, SVG, WebP, GIF...
                </span>
              </button>

              {/* Shared Category Pills for this batch */}
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-slate-500">ប្រភេទសម្រាប់ឯកសារទាំងអស់៖</div>
                <div className="flex flex-wrap gap-1">
                  {UPLOAD_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      disabled={uploading}
                      onClick={() => setUploadCategory(c.id)}
                      className={`px-2 py-0.5 rounded-full text-[10px] border transition-colors ${
                        uploadCategory === c.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Queue Preview List */}
              {queue.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                    <span>ជួរ Upload ({queue.length})</span>
                    {!uploading && (
                      <button
                        type="button"
                        onClick={clearQueue}
                        className="text-rose-600 hover:underline"
                      >
                        សម្អាតទាំងអស់
                      </button>
                    )}
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                    {queue.map((item) => (
                      <div
                        key={item.id}
                        className={`rounded-lg border p-1.5 flex items-center gap-2 min-w-0 ${
                          item.status === 'error'
                            ? 'border-rose-300 bg-rose-50/50'
                            : item.status === 'done'
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : item.status === 'uploading'
                            ? 'border-indigo-300 bg-indigo-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div
                          className="w-10 h-10 rounded border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden"
                          style={checkerboardStyle}
                        >
                          <img
                            src={item.previewUrl}
                            alt={item.label}
                            className="max-w-full max-h-full object-contain"
                            onError={() =>
                              setQueue((prev) =>
                                prev.map((q) =>
                                  q.id === item.id
                                    ? {
                                        ...q,
                                        status: 'error',
                                        error: 'Browser មិនអាចបើកទម្រង់នេះបានទេ',
                                      }
                                    : q
                                )
                              )
                            }
                          />
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <input
                            type="text"
                            disabled={uploading || item.status === 'done'}
                            value={item.label}
                            onChange={(e) =>
                              setQueue((prev) =>
                                prev.map((q) =>
                                  q.id === item.id ? { ...q, label: e.target.value } : q
                                )
                              )
                            }
                            placeholder="ឈ្មោះធាតុ"
                            className="w-full min-w-0 px-1.5 py-0.5 rounded border border-slate-200 text-[10.5px] font-medium focus:outline-none focus:border-indigo-500 disabled:bg-slate-50"
                          />
                          <div className="flex flex-wrap items-center gap-x-2 text-[9.5px] text-slate-500">
                            <span>{formatElementBytes(item.file.size)}</span>
                            {item.width && item.height && (
                              <span>
                                {item.width}×{item.height}px
                              </span>
                            )}
                            {item.status === 'uploading' && (
                              <span className="inline-flex items-center gap-1 text-indigo-700 font-semibold">
                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                {item.progressText || 'កំពុង Upload...'}
                              </span>
                            )}
                            {item.status === 'done' && (
                              <span className="text-emerald-700 font-semibold">✓ រួចរាល់</span>
                            )}
                            {item.status === 'error' && (
                              <span className="text-rose-600 font-semibold truncate max-w-full" title={item.error}>
                                {item.error || 'បរាជ័យ'}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={item.status === 'uploading'}
                          onClick={() => removeQueueItem(item.id)}
                          className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 shrink-0 disabled:opacity-30"
                          title="ដកចេញ"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Overall Batch Progress Bar */}
              {batchProgress && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-semibold text-indigo-700">
                    <span>កំពុង Upload ជាលំដាប់...</span>
                    <span>
                      {batchProgress.current} / {batchProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-indigo-100 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-200"
                      style={{
                        width: `${Math.round((batchProgress.current / Math.max(1, batchProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="text-[10px] text-rose-600 bg-rose-50 border border-rose-200 rounded px-2 py-1">
                  {uploadError}
                </div>
              )}

              <button
                type="button"
                disabled={pendingCount === 0 || uploading}
                onClick={() => void handleUploadQueue(false)}
                className="w-full py-1.5 rounded-md bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      កំពុង Upload {batchProgress ? `${batchProgress.current}/${batchProgress.total}` : '...'}
                    </span>
                  </>
                ) : errorCountInQueue > 0 && pendingCount === errorCountInQueue ? (
                  <span>Upload ម្ដងទៀត ({errorCountInQueue} ឯកសារ)</span>
                ) : (
                  <span>
                    Upload {pendingCount > 0 ? `${pendingCount} ឯកសារ` : '& រក្សាទុក'}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-500">
          គ្រូបង្រៀនអាចជ្រើសប្រើធាតុទាំងអស់បាន។ តែ Admin ប៉ុណ្ណោះដែលអាច Upload/លុប។
        </div>
      )}

      {/* Search & Category filter */}
      <div className="space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ស្វែងរក ស៊ុម, ត្រា, ឡូហ្គោ..."
            className="w-full pl-7 pr-2 py-1.5 rounded-md border border-slate-200 text-[11px] focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] border transition-colors ${
                category === c.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Config / Error banner */}
      {!configured && (
        <div className="rounded-md bg-amber-50 border border-amber-200 p-2 text-[10px] text-amber-800">
          មិនទាន់បានកំណត់ Cloudflare R2 នៅលើ Server ទេ។ សូមពិនិត្យ env vars (`R2_*`)។
        </div>
      )}
      {error && (
        <div className="rounded-md bg-rose-50 border border-rose-200 p-2 text-[10px] text-rose-700">
          {error}
        </div>
      )}

      {/* Library Grid */}
      {loading && assets.length === 0 ? (
        <div className="py-6 text-center text-slate-400 text-[11px]">កំពុងទាញធាតុពី R2...</div>
      ) : filteredAssets.length === 0 ? (
        <div className="py-6 text-center text-slate-400 text-[11px] border border-dashed border-slate-200 rounded-lg">
          {assets.length === 0 ? 'មិនទាន់មាន Element ក្នុង R2 នៅឡើយទេ' : 'រកមិនឃើញ Element ត្រូវនឹងពាក្យស្វែងរក'}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredAssets.map((asset) => {
            const isEditing = editingAssetId === asset.id;
            const isConfirmDel = confirmDeleteId === asset.id;
            const isBusy = busyAssetId === asset.id;
            const isFrame = asset.category === 'frame';

            return (
              <div
                key={asset.id}
                className="rounded-lg border border-slate-200 bg-white overflow-hidden flex flex-col hover:border-indigo-300 transition-colors"
              >
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => onAddElement(asset, isFrame ? 'full_frame' : 'normal')}
                  className="relative h-20 w-full flex items-center justify-center p-1.5 disabled:opacity-60"
                  style={checkerboardStyle}
                  title={isFrame ? 'ចុចដើម្បីដាក់ជាស៊ុមពេញទំព័រ' : 'ចុចដើម្បីបញ្ចូលទៅទំព័រ'}
                >
                  <R2ElementImg
                    url={asset.url}
                    proxyUrl={asset.proxyUrl}
                    alt={asset.label}
                    loading="lazy"
                    className="max-h-full max-w-full object-contain pointer-events-none"
                    fallbackClassName="h-full w-full"
                  />
                  <span className="absolute top-1 left-1 px-1 rounded bg-slate-900/65 text-white text-[9px] uppercase">
                    {formatElementMimeLabel(asset.mimeType)}
                  </span>
                </button>

                <div className="p-1.5 space-y-1 flex-1 flex flex-col">
                  {isEditing ? (
                    <div className="space-y-1">
                      <input
                        type="text"
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="w-full px-1.5 py-0.5 text-[10px] border border-indigo-300 rounded"
                      />
                      <div className="flex flex-wrap gap-0.5">
                        {UPLOAD_CATEGORIES.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setEditCategory(c.id)}
                            className={`px-1 py-0 text-[9px] rounded border ${
                              editCategory === c.id
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveAssetEdit(asset.id)}
                          className="flex-1 py-0.5 rounded bg-indigo-600 text-white text-[10px] inline-flex items-center justify-center gap-0.5"
                        >
                          <Check className="w-2.5 h-2.5" /> រក្សា
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAssetId(null)}
                          className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]"
                        >
                          បិទ
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="text-[10px] font-medium text-slate-700 truncate" title={asset.label}>
                        {asset.label}
                      </div>

                      {canEdit && isFrame && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => onAddElement(asset, 'full_frame')}
                            className="flex-1 py-0.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[9px] font-medium inline-flex items-center justify-center gap-0.5"
                            title="ពេញទំព័រ"
                          >
                            <Maximize2 className="w-2.5 h-2.5" /> ពេញ
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddElement(asset, 'inner_frame')}
                            className="flex-1 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 text-[9px] font-medium"
                            title="ក្នុងគែម"
                          >
                            ក្នុងគែម
                          </button>
                        </div>
                      )}

                      {canManage && canEdit && (
                        <div className="flex items-center justify-end gap-1 pt-0.5 border-t border-slate-100 mt-auto">
                          {isConfirmDel ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteAsset(asset.id)}
                                className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-semibold"
                              >
                                លុបពិត
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px]"
                              >
                                ទេ
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAssetId(asset.id);
                                  setEditLabel(asset.label);
                                  setEditCategory(asset.category);
                                }}
                                className="p-1 rounded hover:bg-slate-100 text-slate-500"
                                title="កែឈ្មោះ/ប្រភេទ"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(asset.id)}
                                className="p-1 rounded hover:bg-rose-50 text-rose-500"
                                title="លុបពី R2"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active elements on current report */}
      <div className="pt-2 border-t border-slate-200 space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-700 flex items-center justify-between">
          <span>ធាតុលើទំព័រនេះ ({elements.length})</span>
        </div>

        {elements.length === 0 ? (
          <div className="text-[10px] text-slate-400">មិនទាន់បានដាក់ធាតុលើទំព័រទេ។</div>
        ) : (
          <div className="space-y-1">
            {elements.map((el) => {
              const isSel = selectedElementId === el.id;
              return (
                <div
                  key={el.id}
                  onClick={() => onSelectElement(el.id)}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md border cursor-pointer transition-colors ${
                    isSel
                      ? 'border-indigo-500 bg-indigo-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <R2ElementImg
                    url={el.url}
                    proxyUrl={el.proxyUrl}
                    alt={el.label}
                    className="w-6 h-6 object-contain rounded bg-slate-100 shrink-0"
                    fallbackClassName="w-6 h-6 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-medium text-slate-800 truncate">{el.label}</div>
                    <div className="text-[9px] text-slate-400">
                      {el.wrapLayer === 'behind' ? 'ក្រោយតារាង' : 'មុខ'}
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleHide(el.id)}
                      className="p-1 rounded hover:bg-slate-200/70 text-slate-500"
                      title={el.hidden ? 'បង្ហាញ' : 'លាក់'}
                    >
                      {el.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLock(el.id)}
                      className={`p-1 rounded hover:bg-slate-200/70 ${
                        el.locked ? 'text-amber-600' : 'text-slate-500'
                      }`}
                      title={el.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                    >
                      {el.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetElement(el.id, 'all')}
                      className="p-1 rounded hover:bg-slate-200/70 text-slate-500"
                      title="Reset ទីតាំង & ទំហំ"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateElement(el.id)}
                      className="p-1 rounded hover:bg-slate-200/70 text-slate-500"
                      title="ចម្លង"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteElement(el.id)}
                      className="p-1 rounded hover:bg-rose-100 text-rose-500"
                      title="លុប"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </FileDropZone>
  );
};
