import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPng } from 'html-to-image';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookmarkPlus,
  Bold,
  Calendar,
  Eye,
  FileText,
  ImageDown,
  Maximize2,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Table2,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { SchoolSettings } from '../types';
import {
  ensureKhmerFontsLoaded,
  KHMER_GOOGLE_FONTS,
} from '../utils/khmerFonts';
import {
  estimateKhmerLunarDate,
  formatKhmerSolarDate,
} from '../utils/khmerDate';
import {
  BUILT_IN_PRINT_PRESETS,
  buildPrintCssVars,
  computeAutoFitPrintPatch,
  createDefaultPrintConfig,
  GlobalPrintConfig,
  loadCustomPrintPresets,
  loadSavedPrintConfig,
  PrintPreset,
  saveCustomPrintPresets,
  savePrintConfig,
} from '../utils/printConfig';
import { AppDatePicker, AppSelect } from './ui/SystemControls';

interface GlobalPrintModalProps {
  open: boolean;
  onClose: () => void;
  settings: SchoolSettings;
  /** Scope key for remembering report-specific overrides (e.g. 'monthly_result_m_oct') */
  scope?: string;
  /** Number of data rows (used by the smart "Fit 1 Page" button) */
  rowCount?: number;
  defaultTitle?: string;
  defaultSubtitle?: string;
  defaultOrientation?: 'portrait' | 'landscape';
  defaultColumnMode?: 'single' | 'double';
  defaultVerticalHeaders?: boolean;
  hideColumnMode?: boolean;
  homeroomTeacher?: string;
  teacherPhone?: string;
  /** Download filename prefix when exporting PNG */
  exportFileName?: string;
  renderContent: (cfg: GlobalPrintConfig) => React.ReactNode;
}

type PrintTab = 'page' | 'font' | 'table' | 'header';

const TITLE_COLOR_SWATCHES = ['#1d4ed8', '#0f172a', '#b91c1c', '#047857', '#6d28d9'];
const BORDER_COLOR_SWATCHES = ['#000000', '#334155', '#64748b'];

export const GlobalPrintModal: React.FC<GlobalPrintModalProps> = ({
  open,
  onClose,
  settings,
  scope,
  rowCount = 40,
  defaultTitle,
  defaultSubtitle,
  defaultOrientation,
  defaultColumnMode,
  defaultVerticalHeaders,
  hideColumnMode = false,
  homeroomTeacher,
  teacherPhone,
  exportFileName = 'krou-smart-report',
  renderContent,
}) => {
  const [cfg, setCfg] = useState<GlobalPrintConfig>(() =>
    loadSavedPrintConfig(settings, scope, {
      customTitle: defaultTitle,
      customSubtitle: defaultSubtitle,
      defaultOrientation,
      defaultColumnMode,
      defaultVerticalHeaders,
      homeroomTeacher,
      teacherPhone,
    })
  );
  const [activeTab, setActiveTab] = useState<PrintTab>('page');
  const [mobilePane, setMobilePane] = useState<'controls' | 'preview'>('preview');
  const [customPresets, setCustomPresets] = useState<PrintPreset[]>(() =>
    loadCustomPrintPresets()
  );
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [notice, setNotice] = useState('');
  const paperRef = useRef<HTMLDivElement>(null);

  // Refresh scoped config when modal opens for a different report/period
  useEffect(() => {
    if (!open) return;
    setCfg(
      loadSavedPrintConfig(settings, scope, {
        customTitle: defaultTitle,
        customSubtitle: defaultSubtitle,
        defaultOrientation,
        defaultColumnMode,
        defaultVerticalHeaders,
        homeroomTeacher,
        teacherPhone,
      })
    );
    ensureKhmerFontsLoaded([], true);
  }, [
    open,
    scope,
    defaultTitle,
    defaultSubtitle,
    defaultOrientation,
    defaultColumnMode,
    defaultVerticalHeaders,
    homeroomTeacher,
    teacherPhone,
  ]);

  // Persist changes silently so reopening or switching reports keeps the user's preferred Word-like setup
  useEffect(() => {
    if (!open) return;
    savePrintConfig(cfg, scope);
  }, [cfg, open, scope]);

  // Inject dynamic @page rule while modal is open so browser Print / Save PDF matches A4 Portrait/Landscape & margins exactly
  useEffect(() => {
    if (!open) return;
    const styleId = 'ks-dynamic-page-style';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = `@media print { @page { size: A4 ${cfg.orientation}; margin: ${cfg.marginTopMm}mm ${cfg.marginRightMm}mm ${cfg.marginBottomMm}mm ${cfg.marginLeftMm}mm; } }`;
    return () => {
      el?.remove();
    };
  }, [
    open,
    cfg.orientation,
    cfg.marginTopMm,
    cfg.marginRightMm,
    cfg.marginBottomMm,
    cfg.marginLeftMm,
  ]);

  const allPresets = useMemo(
    () => [...BUILT_IN_PRINT_PRESETS, ...customPresets],
    [customPresets]
  );

  const fontOptions = useMemo(
    () =>
      KHMER_GOOGLE_FONTS.map((f) => ({
        value: f.family,
        label: f.family,
        subLabel: f.labelKm,
        group: f.category,
      })),
    []
  );

  const patchCfg = (patch: Partial<GlobalPrintConfig>) => {
    setCfg((prev) => ({ ...prev, ...patch }));
  };

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2200);
  };

  const handleApplyAutoFit = () => {
    patchCfg(computeAutoFitPrintPatch(rowCount, cfg));
    showNotice('បានសារ៉េទំហំឱ្យសមល្មម ១ ទំព័រ A4');
  };

  const handleResetDefault = () => {
    const fresh = createDefaultPrintConfig(settings, {
      customTitle: defaultTitle,
      customSubtitle: defaultSubtitle,
      homeroomTeacher,
      teacherPhone,
    });
    setCfg(fresh);
    showNotice('បានកំណត់ឡើងវិញជាទម្រង់ដើម');
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = presetName.trim();
    if (!clean) return;
    const next: PrintPreset[] = [
      ...customPresets,
      {
        id: `pst_${Date.now()}`,
        name: clean,
        patch: {
          orientation: cfg.orientation,
          marginTopMm: cfg.marginTopMm,
          marginRightMm: cfg.marginRightMm,
          marginBottomMm: cfg.marginBottomMm,
          marginLeftMm: cfg.marginLeftMm,
          scalePct: cfg.scalePct,
          columnMode: cfg.columnMode,
          splitAt: cfg.splitAt,
          titleFont: cfg.titleFont,
          titleSizePt: cfg.titleSizePt,
          titleColor: cfg.titleColor,
          headerFont: cfg.headerFont,
          headerSizePt: cfg.headerSizePt,
          bodyFont: cfg.bodyFont,
          bodySizePt: cfg.bodySizePt,
          bodyBold: cfg.bodyBold,
          lineHeight: cfg.lineHeight,
          letterSpacingPx: cfg.letterSpacingPx,
          textAlign: cfg.textAlign,
          colorMode: cfg.colorMode,
          cellPaddingY: cfg.cellPaddingY,
          cellPaddingX: cfg.cellPaddingX,
          borderWidthPx: cfg.borderWidthPx,
          borderColor: cfg.borderColor,
          verticalHeaders: cfg.verticalHeaders,
          showCodeCol: cfg.showCodeCol,
          codeColLabel: cfg.codeColLabel,
          fillBlankRows: cfg.fillBlankRows,
          nameColMinPx: cfg.nameColMinPx,
        },
      },
    ];
    setCustomPresets(next);
    saveCustomPrintPresets(next);
    setPresetName('');
    setSavingPreset(false);
    showNotice(`បានរក្សាទុក Preset «${clean}»`);
  };

  const handleDeletePreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveCustomPrintPresets(next);
  };

  const handleSyncKhmerDates = (iso: string, place: string) => {
    const lunar = estimateKhmerLunarDate(iso);
    const solar = formatKhmerSolarDate(iso, place);
    patchCfg({
      dateIso: iso,
      placeName: place,
      teacherLunarDate: lunar,
      teacherSolarDate: solar,
      principalLunarDate: lunar,
      principalSolarDate: solar,
    });
  };

  const handlePrint = () => {
    document.body.classList.add('ks-printing-modal');
    const cleanup = () => {
      document.body.classList.remove('ks-printing-modal');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      // Fallback cleanup in case a mobile browser skips `afterprint`
      window.setTimeout(cleanup, 1200);
    }, 60);
  };

  const handleDownloadPng = async () => {
    if (!paperRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      const dataUrl = await toPng(paperRef.current, {
        backgroundColor: '#ffffff',
        pixelRatio: 2,
        cacheBust: true,
        style: { transform: 'none', margin: '0' },
      });
      const a = document.createElement('a');
      a.download = `${exportFileName}.png`;
      a.href = dataUrl;
      a.click();
      showNotice('បានទាញយករូបភាព PNG រួចរាល់');
    } catch (err) {
      console.error('PNG export error:', err);
      showNotice('មិនអាចទាញ PNG បានទេ — សូមសាក Print / Save PDF');
    } finally {
      setExportingPng(false);
    }
  };

  if (!open) return null;

  const paperWidthMm = cfg.orientation === 'landscape' ? 297 : 210;
  const paperMinHeightMm = cfg.orientation === 'landscape' ? 210 : 297;
  const cssVars = buildPrintCssVars(cfg);

  const controlsContent = (
    <div className="space-y-3.5 text-xs">
      {/* Preset Bar */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-slate-700">ទម្រង់គំរូ (Presets)</span>
          <button
            type="button"
            onClick={() => setSavingPreset((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2 py-1 text-[10.5px] font-bold text-indigo-700 hover:bg-indigo-50"
          >
            <BookmarkPlus className="h-3 w-3" />
            រក្សាទុកថ្មី
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {allPresets.map((pst) => (
            <div key={pst.id} className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  patchCfg(pst.patch);
                  showNotice(`បានអនុវត្ត «${pst.name}»`);
                }}
                className="px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-800"
              >
                {pst.name}
              </button>
              {!pst.builtIn && (
                <button
                  type="button"
                  onClick={() => handleDeletePreset(pst.id)}
                  className="px-1.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border-l border-slate-100"
                  aria-label="លុប Preset"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>

        {savingPreset && (
          <form onSubmit={handleSavePreset} className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="ឈ្មោះ Preset (ឧ. 10C ១ទំព័រ)"
              className="flex-1 min-w-0 rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-bold focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white shrink-0"
            >
              រក្សា
            </button>
          </form>
        )}
      </div>

      {/* Category Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
        {(
          [
            { id: 'page', label: 'ទំព័រ', icon: <FileText className="h-3.5 w-3.5" /> },
            { id: 'font', label: 'អក្សរ', icon: <Type className="h-3.5 w-3.5" /> },
            { id: 'table', label: 'តារាង', icon: <Table2 className="h-3.5 w-3.5" /> },
            { id: 'header', label: 'ថ្ងៃ/ក្បាល', icon: <Calendar className="h-3.5 w-3.5" /> },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-extrabold transition ${
              activeTab === tab.id
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: PAGE */}
      {activeTab === 'page' && (
        <div className="space-y-3">
          <div>
            <p className="text-[11px] font-extrabold text-slate-700 mb-1.5">ទិសដៅក្រដាស A4</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'portrait', label: 'បញ្ឈរ (Portrait)' },
                  { id: 'landscape', label: 'ផ្ដេក (Landscape)' },
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => patchCfg({ orientation: o.id })}
                  className={`rounded-xl border px-2.5 py-2 text-[11px] font-extrabold transition ${
                    cfg.orientation === o.id
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {!hideColumnMode && (
            <div>
              <p className="text-[11px] font-extrabold text-slate-700 mb-1.5">ទម្រង់ជួរឈរតារាង</p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => patchCfg({ columnMode: 'double' })}
                  className={`rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                    cfg.columnMode === 'double'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  ២ ជួរទន្ទឹមគ្នា
                </button>
                <button
                  type="button"
                  onClick={() => patchCfg({ columnMode: 'single' })}
                  className={`rounded-xl border px-2.5 py-2 text-[11px] font-extrabold ${
                    cfg.columnMode === 'single'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  ១ ជួរពេញទទឹង
                </button>
              </div>
            </div>
          )}

          {!hideColumnMode && cfg.columnMode === 'double' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-slate-700">
                  ចំនួនជួរខាងឆ្វេង (0 = Auto)
                </span>
                <span className="font-extrabold text-indigo-700">{cfg.splitAt || 'Auto'}</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={cfg.splitAt}
                onChange={(e) => patchCfg({ splitAt: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">Scale / ពង្រីក-បង្រួម</span>
              <span className="font-extrabold text-indigo-700">{cfg.scalePct}%</span>
            </div>
            <input
              type="range"
              min={65}
              max={120}
              value={cfg.scalePct}
              onChange={(e) => patchCfg({ scalePct: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold text-slate-700">គែមក្រដាស (Margins — mm)</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { k: 'marginTopMm', label: 'លើ' },
                  { k: 'marginBottomMm', label: 'ក្រោម' },
                  { k: 'marginLeftMm', label: 'ឆ្វេង' },
                  { k: 'marginRightMm', label: 'ស្ដាំ' },
                ] as const
              ).map(({ k, label }) => (
                <label
                  key={k}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5"
                >
                  <span className="text-[11px] font-bold text-slate-600">{label}</span>
                  <input
                    type="number"
                    min={3}
                    max={25}
                    value={cfg[k]}
                    onChange={(e) =>
                      patchCfg({ [k]: Math.max(3, Math.min(25, Number(e.target.value) || 8)) })
                    }
                    className="w-12 text-center font-extrabold text-slate-900 border border-slate-200 rounded-lg py-0.5 text-xs"
                  />
                </label>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleApplyAutoFit}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-100"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            សារ៉េឱ្យសមល្មម ១ ទំព័រ A4 (Fit 1 Page)
          </button>
        </div>
      )}

      {/* TAB 2: FONT & SPACING */}
      {activeTab === 'font' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => patchCfg({ colorMode: 'color' })}
              className={`rounded-xl border py-2 text-[11px] font-extrabold ${
                cfg.colorMode === 'color'
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              🎨 ពណ៌ផ្លូវការ
            </button>
            <button
              type="button"
              onClick={() => patchCfg({ colorMode: 'bw' })}
              className={`rounded-xl border py-2 text-[11px] font-extrabold ${
                cfg.colorMode === 'bw'
                  ? 'border-slate-800 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              ⬛ ខ្មៅ-ស
            </button>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700">Font ចំណងជើង</span>
            <AppSelect
              value={cfg.titleFont}
              onChange={(v) => patchCfg({ titleFont: v })}
              searchable
              title="ជ្រើស Font ចំណងជើង"
              options={fontOptions}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
            />
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10.5px] font-bold text-slate-500">ទំហំ ({cfg.titleSizePt}pt)</span>
              <div className="flex items-center gap-1">
                {TITLE_COLOR_SWATCHES.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => patchCfg({ titleColor: col, colorMode: 'color' })}
                    className={`h-5 w-5 rounded-full border-2 ${
                      cfg.titleColor === col ? 'border-slate-900 scale-110' : 'border-white shadow-xs'
                    }`}
                    style={{ backgroundColor: col }}
                    aria-label={col}
                  />
                ))}
              </div>
            </div>
            <input
              type="range"
              min={11}
              max={24}
              step={0.5}
              value={cfg.titleSizePt}
              onChange={(e) => patchCfg({ titleSizePt: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700">Font ក្បាលតារាង</span>
            <AppSelect
              value={cfg.headerFont}
              onChange={(v) => patchCfg({ headerFont: v })}
              searchable
              title="ជ្រើស Font ក្បាលតារាង"
              options={fontOptions}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
            />
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-slate-500">ទំហំក្បាលតារាង</span>
              <span className="font-extrabold text-indigo-700">{cfg.headerSizePt}pt</span>
            </div>
            <input
              type="range"
              min={6.5}
              max={13}
              step={0.5}
              value={cfg.headerSizePt}
              onChange={(e) => patchCfg({ headerSizePt: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700">Font តួតារាង (ឈ្មោះ & ពិន្ទុ)</span>
            <AppSelect
              value={cfg.bodyFont}
              onChange={(v) => patchCfg({ bodyFont: v })}
              searchable
              title="ជ្រើស Font តួតារាង"
              options={fontOptions}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
            />
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-slate-500">ទំហំអក្សរ</span>
              <span className="font-extrabold text-indigo-700">{cfg.bodySizePt}pt</span>
            </div>
            <input
              type="range"
              min={6.5}
              max={13}
              step={0.5}
              value={cfg.bodySizePt}
              onChange={(e) => patchCfg({ bodySizePt: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => patchCfg({ bodyBold: !cfg.bodyBold })}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-extrabold ${
                cfg.bodyBold
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <Bold className="h-3.5 w-3.5" /> Bold
            </button>
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 ml-auto">
              {(
                [
                  { id: 'left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
                  { id: 'center', icon: <AlignCenter className="h-3.5 w-3.5" /> },
                  { id: 'right', icon: <AlignRight className="h-3.5 w-3.5" /> },
                ] as const
              ).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => patchCfg({ textAlign: al.id })}
                  className={`rounded-lg p-1.5 ${
                    cfg.textAlign === al.id ? 'bg-indigo-100 text-indigo-800' : 'text-slate-500'
                  }`}
                  aria-label={al.id}
                >
                  {al.icon}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">គម្លាតបន្ទាត់ (Line Height)</span>
              <span className="font-extrabold text-indigo-700">{cfg.lineHeight.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={1.1}
              max={2.0}
              step={0.05}
              value={cfg.lineHeight}
              onChange={(e) => patchCfg({ lineHeight: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">គម្លាតអក្សរ (Letter Spacing)</span>
              <span className="font-extrabold text-indigo-700">{cfg.letterSpacingPx}px</span>
            </div>
            <input
              type="range"
              min={-0.5}
              max={2}
              step={0.1}
              value={cfg.letterSpacingPx}
              onChange={(e) => patchCfg({ letterSpacingPx: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        </div>
      )}

      {/* TAB 3: TABLE */}
      {activeTab === 'table' && (
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">កម្ពស់ជួរ (Padding លើ-ក្រោម)</span>
              <span className="font-extrabold text-indigo-700">{cfg.cellPaddingY}px</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={8}
              step={0.5}
              value={cfg.cellPaddingY}
              onChange={(e) => patchCfg({ cellPaddingY: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">គម្លាតឆ្វេង-ស្ដាំក្នុងប្រអប់</span>
              <span className="font-extrabold text-indigo-700">{cfg.cellPaddingX}px</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={cfg.cellPaddingX}
              onChange={(e) => patchCfg({ cellPaddingX: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold text-slate-700">ទទឹងជួរឈ្មោះសិស្ស</span>
              <span className="font-extrabold text-indigo-700">{cfg.nameColMinPx}px</span>
            </div>
            <input
              type="range"
              min={84}
              max={200}
              step={4}
              value={cfg.nameColMinPx}
              onChange={(e) => patchCfg({ nameColMinPx: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold text-slate-700">កម្រាស់ & ពណ៌បន្ទាត់តារាង</span>
              <div className="flex items-center gap-1">
                {BORDER_COLOR_SWATCHES.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => patchCfg({ borderColor: col })}
                    className={`h-5 w-5 rounded-full border-2 ${
                      cfg.borderColor === col ? 'border-indigo-500 scale-110' : 'border-white shadow-xs'
                    }`}
                    style={{ backgroundColor: col }}
                    aria-label={col}
                  />
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[0.5, 1, 1.5].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => patchCfg({ borderWidthPx: w })}
                  className={`rounded-xl border py-1.5 text-[11px] font-extrabold ${
                    cfg.borderWidthPx === w
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {w}px
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {(
              [
                { k: 'verticalHeaders', label: 'ក្បាលតារាងបញ្ឈរ (ពិន្ទុ / មធ្យម / និទ្ទេស / ចំណាត់ថ្នាក់)' },
                { k: 'showCodeCol', label: 'បង្ហាញជួរលេខកូដ / អត្តលេខ' },
                { k: 'fillBlankRows', label: 'បំពេញជួរទទេខាងស្ដាំឱ្យស្មើបាត (២ ជួរ)' },
                { k: 'showSummaryFooter', label: 'បង្ហាញសង្ខេបនិទ្ទេស A–F & ជាប់/ធ្លាក់' },
              ] as const
            ).map(({ k, label }) => (
              <label
                key={k}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={cfg[k]}
                  onChange={(e) => patchCfg({ [k]: e.target.checked })}
                  className="h-4 w-4 accent-indigo-600 rounded shrink-0"
                />
                <span className="text-[11px] font-bold text-slate-700 leading-snug">{label}</span>
              </label>
            ))}

            {cfg.showCodeCol && (
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-slate-700">ឈ្មោះជួរលេខកូដ</span>
                <input
                  type="text"
                  value={cfg.codeColLabel}
                  onChange={(e) => patchCfg({ codeColLabel: e.target.value })}
                  placeholder="លេខកូដតេស្ត"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                />
              </label>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: HEADER, TITLES & KHMER DATES */}
      {activeTab === 'header' && (
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700">ក្បាលឯកសារខាងឆ្វេង (៣ បន្ទាត់)</span>
            <input
              type="text"
              value={cfg.deptLine1}
              onChange={(e) => patchCfg({ deptLine1: e.target.value })}
              placeholder="មន្ទីរអប់រំ យុវជន និងកីឡា"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
            />
            <input
              type="text"
              value={cfg.deptLine2}
              onChange={(e) => patchCfg({ deptLine2: e.target.value })}
              placeholder="ការិយាល័យអប់រំក្រុង/ស្រុក (បើមាន)"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={cfg.schoolLine3}
              onChange={(e) => patchCfg({ schoolLine3: e.target.value })}
              placeholder="ឈ្មោះសាលារៀន"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700">ចំណងជើងឯកសារ</span>
            <input
              type="text"
              value={cfg.customTitle}
              onChange={(e) => patchCfg({ customTitle: e.target.value })}
              placeholder="ឧ. លទ្ធផលប្រឡងតេស្តដើមឆ្នាំ"
              className="w-full rounded-xl border border-indigo-200 bg-indigo-50/40 px-2.5 py-1.5 text-xs font-extrabold text-indigo-950"
            />
            <input
              type="text"
              value={cfg.customSubtitle}
              onChange={(e) => patchCfg({ customSubtitle: e.target.value })}
              placeholder="ចំណងជើងរង (ឧ. ថ្នាក់ទី ៖ 10C ឆ្នាំសិក្សា ២០២៦-២០២៧)"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 space-y-2">
            <span className="text-[11px] font-extrabold text-amber-950">
              គណនាកាលបរិច្ឆេទខ្មែរស្វ័យប្រវត្តិ
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <AppDatePicker
                value={cfg.dateIso}
                onChange={(iso) => handleSyncKhmerDates(iso, cfg.placeName)}
                className="w-full rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-xs font-bold"
              />
              <input
                type="text"
                value={cfg.placeName}
                onChange={(e) => handleSyncKhmerDates(cfg.dateIso, e.target.value)}
                placeholder="ទីកន្លែង (ឧ. សំពៅពូន)"
                className="w-full rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-xs font-bold"
              />
            </div>
            <p className="text-[10px] text-amber-900">
              ថ្ងៃចន្ទគតិគណនាស្វ័យប្រវត្តិ — អាចកែដៃបន្ថែមខាងក្រោមបាន៖
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700">កាលបរិច្ឆេទ & ហត្ថលេខាគ្រូ</span>
            <input
              type="text"
              value={cfg.teacherLunarDate}
              onChange={(e) => patchCfg({ teacherLunarDate: e.target.value })}
              placeholder="ថ្ងៃចន្ទគតិខ្មែរ"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
            />
            <input
              type="text"
              value={cfg.teacherSolarDate}
              onChange={(e) => patchCfg({ teacherSolarDate: e.target.value })}
              placeholder="ទីកន្លែង . ថ្ងៃទី... ខែ... ឆ្នាំ..."
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={cfg.teacherNameOverride}
                onChange={(e) => patchCfg({ teacherNameOverride: e.target.value })}
                placeholder="ឈ្មោះគ្រូ"
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              />
              <input
                type="text"
                value={cfg.teacherPhoneOverride}
                onChange={(e) => patchCfg({ teacherPhoneOverride: e.target.value })}
                placeholder="លេខទូរស័ព្ទ"
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.showTeacherPhone}
                onChange={(e) => patchCfg({ showTeacherPhone: e.target.checked })}
                className="h-3.5 w-3.5 accent-indigo-600"
              />
              បង្ហាញលេខទូរស័ព្ទគ្រូ
            </label>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-700">ហត្ថលេខានាយក</span>
              <label className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.showPrincipalDate}
                  onChange={(e) => patchCfg({ showPrincipalDate: e.target.checked })}
                  className="h-3.5 w-3.5 accent-indigo-600"
                />
                បង្ហាញថ្ងៃ
              </label>
            </div>
            {cfg.showPrincipalDate && (
              <>
                <input
                  type="text"
                  value={cfg.principalLunarDate}
                  onChange={(e) => patchCfg({ principalLunarDate: e.target.value })}
                  placeholder="ថ្ងៃចន្ទគតិនាយក"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                />
                <input
                  type="text"
                  value={cfg.principalSolarDate}
                  onChange={(e) => patchCfg({ principalSolarDate: e.target.value })}
                  placeholder="ថ្ងៃសុរិយគតិនាយក"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                />
              </>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={cfg.principalApprovalLine}
                onChange={(e) => patchCfg({ principalApprovalLine: e.target.value })}
                placeholder="បានឃើញ និងឯកភាព"
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={cfg.principalRoleLabel}
                onChange={(e) => patchCfg({ principalRoleLabel: e.target.value })}
                placeholder="នាយក"
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              />
            </div>
            <input
              type="text"
              value={cfg.principalNameOverride}
              onChange={(e) => patchCfg({ principalNameOverride: e.target.value })}
              placeholder="ឈ្មោះនាយក (បើចង់បង្ហាញ)"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(
    <div
      className="ks-modal-backdrop ks-print-modal-root"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ks-modal-card ks-print-modal-card max-w-[1440px] lg:h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl">
        {/* Pinned Top Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5 sm:px-5 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 shrink-0">
              <Printer className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">
                រៀបចំទម្រង់ & Print A4
              </h3>
              <p className="text-[10.5px] text-slate-500 truncate">
                A4 {cfg.orientation === 'portrait' ? 'បញ្ឈរ' : 'ផ្ដេក'} •{' '}
                {cfg.columnMode === 'double' ? '២ ជួរទន្ទឹមគ្នា' : '១ ជួរ'} • Scale {cfg.scalePct}%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {notice && (
              <span className="hidden md:inline-block rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                {notice}
              </span>
            )}
            <button
              type="button"
              onClick={handleResetDefault}
              title="កំណត់ឡើងវិញ"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ដើម</span>
            </button>
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{exportingPng ? 'កំពុង...' : 'PNG'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="បិទ"
              className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Segmented Toggle: Controls / Live A4 Preview */}
        <div className="shrink-0 grid grid-cols-2 gap-1.5 border-b border-slate-200 bg-slate-50 px-3.5 py-2 lg:hidden no-print">
          <button
            type="button"
            onClick={() => setMobilePane('controls')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold ${
              mobilePane === 'controls'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            កែទម្រង់ (Word)
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold ${
              mobilePane === 'preview'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            មើលក្រដាស A4
          </button>
        </div>

        {/* Main 2-Pane Workspace */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Word-Style Controls */}
          <aside
            className={`w-full lg:w-[340px] lg:shrink-0 border-r border-slate-200 bg-white overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] no-print ${
              mobilePane === 'controls' ? 'block flex-1 min-h-0' : 'hidden lg:block'
            }`}
          >
            {controlsContent}
          </aside>

          {/* Right Live A4 Preview Desk */}
          <div
            className={`ks-print-modal-canvas flex-1 min-h-0 overflow-auto bg-slate-200/85 p-3 sm:p-6 ${
              mobilePane === 'preview' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div
              ref={paperRef}
              className={`ks-a4-paper mx-auto bg-white shadow-xl border border-slate-300/80 ${
                cfg.colorMode === 'bw' ? 'ks-bw-print' : ''
              }`}
              style={{
                width: `${paperWidthMm}mm`,
                minHeight: `${paperMinHeightMm}mm`,
                padding: `${cfg.marginTopMm}mm ${cfg.marginRightMm}mm ${cfg.marginBottomMm}mm ${cfg.marginLeftMm}mm`,
                transform: cfg.scalePct !== 100 ? `scale(${cfg.scalePct / 100})` : undefined,
                transformOrigin: 'top center',
                ...cssVars,
              }}
            >
              {renderContent(cfg)}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
