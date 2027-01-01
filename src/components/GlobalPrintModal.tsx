import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookmarkPlus,
  Bold,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Copy,
  Database,
  Download,
  FileDown,
  FileText,
  ImageDown,
  Keyboard,
  Layers,
  Loader2,
  Maximize2,
  MoreVertical,
  MousePointerClick,
  Pencil,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Table2,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { SchoolSettings } from '../types';
import { ensureKhmerFontsLoaded } from '../utils/khmerFonts';
import {
  estimateKhmerLunarDate,
  formatKhmerSolarDate,
  toKhmerDigits,
} from '../utils/khmerDate';
import {
  areAllVisibleFootersAfterTable,
  BUILT_IN_PRINT_PRESETS,
  buildBaseLiveDataFields,
  buildDetachedRegionTextboxes,
  buildDynamicTableOverrideCss,
  buildPrintCssVars,
  clearActiveTemplateForTemplateId,
  clearScopedPrintConfig,
  computeAutoFitPrintPatch,
  createDefaultPrintConfig,
  createDefaultTextbox,
  createElementObjectFromAsset,
  extractElementStyleSnapshot,
  extractTemplateSnapshot,
  extractTextboxStyleSnapshot,
  exportPrintTemplatesJson,
  getActiveTemplateIdForScope,
  getDefaultTemplateMap,
  getPaperDimensionsMm,
  getPrintDocTypeLabel,
  GlobalPrintConfig,
  hasScopedPrintConfig,
  importPrintTemplatesJson,
  inferFooterSourceRegion,
  isFooterRegionId,
  loadCustomPrintPresets,
  loadPrintPageViewMode,
  loadPrintTemplates,
  loadPrintTemplatesSyncMeta,
  DEFAULT_PAGE_NUMBER_CONFIG,
  loadSavedPrintConfig,
  normalizePageNumberConfig,
  normalizePrintChart,
  normalizePrintElement,
  PAPER_SIZE_DEFS,
  PaperSizeKey,
  PeriodDateKey,
  PrintBorderSideRule,
  PrintChartObject,
  PrintCustomVar,
  PrintElementObject,
  PrintElementStyle,
  PrintFitMode,
  PrintLiveDataField,
  PrintManualPageBreak,
  PrintPreset,
  PrintR2Asset,
  PrintRegionId,
  PrintSelection,
  PrintStyleSnapshot,
  PrintTableBorderRules,
  PrintTableSheetConfig,
  PrintTemplate,
  PrintTemplateSyncMeta,
  PrintTextboxObject,
  resolveDefaultTemplateForDoc,
  resolveLiveTokens,
  saveCustomPrintPresets,
  saveDefaultTemplateMap,
  savePeriodReportDate,
  savePrintConfig,
  savePrintPageViewMode,
  savePrintTemplates,
  savePrintTemplatesSyncMeta,
  serializeTemplateSnapshot,
  setActiveTemplateIdForScope,
  setDefaultTemplateForDoc,
  snapshotToElementStylePatch,
  splitTextboxObjects,
  TABLE_THEME_PRESETS,
} from '../utils/printConfig';
import { AppDatePicker } from './ui/SystemControls';
import { PrintCanvasOverlay, RichSelectionHandle } from './PrintCanvasOverlay';
import { PrintElementsOverlay } from './PrintElementsOverlay';
import { PrintElementsPanel } from './PrintElementsPanel';
import { PrintChartsOverlay } from './PrintChartsOverlay';
import { PrintChartsPanel } from './PrintChartsPanel';
import type { PrintLiveChartDataset } from '../utils/printResultData';
import { PrintCanvaToolbar } from './PrintCanvaToolbar';
import {
  escapeHtml,
  RichTextStylePatch,
  stripInlineStylePropsFromHtml,
} from '../utils/printRichText';
import { KhmerFontPicker, SelectionInspectorPanel } from './PrintEditorControls';
import { PrintDataPanel } from './PrintDataPanel';
import { PrintTableToolsPanel } from './PrintTableToolsPanel';
import { CompactAccordion, CompactSelectMenu } from './PrintCompactUi';
import type { WordBorderAction } from './PrintBordersPopover';
import { PrintShapesPanel } from './print/PrintShapesPanel';
import {
  HiddenTableItemLabel,
  PrintLayersPanel,
} from './print/PrintLayersPanel';
import { PrintPreflightModal } from './print/PrintPreflightModal';
import { PrintShortcutsModal } from './print/PrintShortcutsModal';
import {
  PrintTableContextMenu,
  TableContextMenuState,
} from './PrintTableContextMenu';
import {
  applyTableSheetEnhancements,
  CellRangeRef,
  measureColumnFitWidthMm,
} from '../utils/printTableDom';
import {
  captureRegionAsTextboxes,
  captureSplitTextboxLines,
} from '../utils/printDomMeasure';
import {
  exportPaperToPng,
  exportPaperToVectorPdf,
  loadSavedExportScale,
  PRINT_EXPORT_SCALES,
  PrintExportScale,
  saveExportScale,
  waitForImagesReady,
} from '../utils/printStudioExport';
import {
  bulkUploadCloudPrintTemplates,
  CloudPrintTemplate,
  deleteCloudPrintTemplate,
  fetchCloudPrintTemplates,
  mergeCloudTemplatesState,
  setCloudDefaultTemplate,
  updateCloudPrintTemplate,
  upsertCloudPrintTemplate,
} from '../utils/printTemplatesApi';

interface GlobalPrintModalProps {
  open: boolean;
  onClose: () => void;
  settings: SchoolSettings;
  /** Scope key for remembering report-specific overrides (e.g. 'monthly_result_m_oct') */
  scope?: string;
  /** Report type key for Default Template auto-apply (e.g. 'monthly_result', 'monthly_breakdown') */
  docType?: string;
  /** Optional key to load & persist the month's saved report issue date across monthly reports. */
  periodDateKey?: PeriodDateKey;
  /** Role guard: true for admin & teacher (full editor); false for read-only viewers (Print/PNG only). */
  canEdit?: boolean;
  /** Optional inline controls inside the Studio Top Bar (e.g. Month/Semester/Student switcher or Edit Data button). */
  headerExtra?: React.ReactNode;
  /** Back button label when opened directly from report cards (e.g. 'កាត') */
  backLabel?: string;
  /** Number of data rows (used by the smart "Fit 1 Page" button) */
  rowCount?: number;
  defaultTitle?: string;
  defaultSubtitle?: string;
  defaultPaperSize?: PaperSizeKey;
  defaultOrientation?: 'portrait' | 'landscape';
  defaultColumnMode?: 'single' | 'double';
  defaultVerticalHeaders?: boolean;
  hideColumnMode?: boolean;
  /** Show toggle for school-wide grade rank column (e.g. OfficialBreakdownSheet) */
  showSchoolRankToggle?: boolean;
  /** Live report-specific data fields available for {{token}} injection in the Data tab */
  liveData?: PrintLiveDataField[];
  /** Live numeric dataset for inline SVG charts (grades, pass/fail, gender, subject_avg) */
  liveChartData?: PrintLiveChartDataset;
  homeroomTeacher?: string;
  teacherPhone?: string;
  /** Download filename prefix when exporting PNG */
  exportFileName?: string;
  /** Optional doc-specific control section rendered inside the Studio panel (e.g. Honor Roll controls). */
  extraPanelSection?:
    | React.ReactNode
    | ((ctx: {
        cfg: GlobalPrintConfig;
        patchCfg: (patch: Partial<GlobalPrintConfig>) => void;
        applyFullFrame: (asset: PrintR2Asset) => void;
      }) => React.ReactNode);
  renderContent: (cfg: GlobalPrintConfig) => React.ReactNode;
}

type PrintTab = 'data' | 'insert' | 'page' | 'table' | 'layers' | 'select';

const TITLE_COLOR_SWATCHES = ['#1d4ed8', '#0f172a', '#b91c1c', '#047857', '#6d28d9'];
const MAX_HISTORY = 35;

export const GlobalPrintModal: React.FC<GlobalPrintModalProps> = ({
  open,
  onClose,
  settings,
  scope,
  docType,
  periodDateKey,
  canEdit = true,
  headerExtra,
  backLabel,
  rowCount = 40,
  defaultTitle,
  defaultSubtitle,
  defaultPaperSize,
  defaultOrientation,
  defaultColumnMode,
  defaultVerticalHeaders,
  hideColumnMode = false,
  showSchoolRankToggle = false,
  liveData = [],
  liveChartData,
  homeroomTeacher,
  teacherPhone,
  exportFileName = 'krou-smart-report',
  extraPanelSection,
  renderContent,
}) => {
  const resolvedDocTypeKey = docType || scope || 'report';
  const resolvedDocLabel = getPrintDocTypeLabel(resolvedDocTypeKey);
  const activeTplScopeKey = scope || resolvedDocTypeKey;

  const [cfg, setCfg] = useState<GlobalPrintConfig>(() =>
    loadSavedPrintConfig(settings, scope, {
      docType: resolvedDocTypeKey,
      periodDateKey,
      customTitle: defaultTitle,
      customSubtitle: defaultSubtitle,
      defaultPaperSize,
      defaultOrientation,
      defaultColumnMode,
      defaultVerticalHeaders,
      homeroomTeacher,
      teacherPhone,
    })
  );
  const [past, setPast] = useState<GlobalPrintConfig[]>([]);
  const [future, setFuture] = useState<GlobalPrintConfig[]>([]);
  const [activeTab, setActiveTab] = useState<PrintTab>('page');
  const [insertSubTab, setInsertSubTab] = useState<'text' | 'shapes' | 'r2' | 'charts'>('r2');
  const [preflightOpen, setPreflightOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tplSearch, setTplSearch] = useState('');
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [editingTplName, setEditingTplName] = useState('');
  const deletedTemplateBackupRef = useRef<{
    tpl: PrintTemplate;
    wasActive: boolean;
    defaultDocKeys: string[];
    wasSynced: boolean;
  } | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templates, setTemplates] = useState<PrintTemplate[]>(() => loadPrintTemplates());
  const [defaultTemplateMap, setDefaultTemplateMap] = useState<Record<string, string>>(() =>
    getDefaultTemplateMap()
  );
  const [templateSyncMeta, setTemplateSyncMeta] = useState<PrintTemplateSyncMeta>(() =>
    loadPrintTemplatesSyncMeta()
  );
  const [cloudSyncState, setCloudSyncState] = useState<
    'idle' | 'syncing' | 'synced' | 'offline' | 'missing_table' | 'error'
  >('idle');
  const [cloudError, setCloudError] = useState('');
  const [uploadingLocal, setUploadingLocal] = useState(false);
  const syncAbortRef = useRef<AbortController | null>(null);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const activeTemplateIdRef = useRef<string | null>(null);
  activeTemplateIdRef.current = activeTemplateId;
  const lastUpdatedTemplateBackupRef = useRef<{
    id: string;
    name: string;
    snapshot: Partial<GlobalPrintConfig>;
    updatedAt: string;
  } | null>(null);
  const [pageViewMode, setPageViewMode] = useState<'lines' | 'pages'>(() =>
    loadPrintPageViewMode()
  );
  const [fullPageScope, setFullPageScope] = useState<'all' | number>('all');
  const mirrorSlotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const mirrorDebounceRef = useRef<number | null>(null);
  const [newTplName, setNewTplName] = useState('');
  const [showOtherTemplates, setShowOtherTemplates] = useState(false);
  const tplFileInputRef = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<PrintSelection>(null);
  const [showRawTokens, setShowRawTokens] = useState(false);
  const [viewZoom, setViewZoom] = useState<'fit' | number>('fit');
  const [fitScale, setFitScale] = useState(1);
  const [autoWidthScale, setAutoWidthScale] = useState(1);
  const [pageMetrics, setPageMetrics] = useState<{
    count: number;
    breaks: Array<{
      pageAfter: number;
      yPx: number;
      tableIdx?: number;
      beforeRowIndex?: number;
      manualId?: string;
    }>;
    totalHeightPx: number;
    paperHeightMm?: number;
  }>({ count: 1, breaks: [], totalHeightPx: 0 });
  const [tableSelectHandle, setTableSelectHandle] = useState<{
    tableIdx: number;
    leftPx: number;
    topPx: number;
  } | null>(null);
  const [dragBreakPreview, setDragBreakPreview] = useState<{
    manualId?: string;
    pageAfter: number;
    yPx: number;
    tableIdx: number;
    beforeRowIndex: number;
    rowText: string;
  } | null>(null);
  const breakDragRef = useRef<{
    manualId?: string;
    pageAfter: number;
    tableIdx: number;
    beforeRowIndex: number;
  } | null>(null);

  const [customPresets, setCustomPresets] = useState<PrintPreset[]>(() =>
    loadCustomPrintPresets()
  );
  const [presetName, setPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportScale, setExportScale] = useState<PrintExportScale>(() => loadSavedExportScale());
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeAction, setNoticeAction] = useState<{ label: string; onClick: () => void } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const [colResizeHandle, setColResizeHandle] = useState<{
    colId: string;
    leftPx: number;
    topPx: number;
    heightPx: number;
    currentWidthPx: number;
  } | null>(null);
  const [cellRange, setCellRange] = useState<CellRangeRef | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [tableCtxMenu, setTableCtxMenu] = useState<TableContextMenuState | null>(null);
  const anchorCellRef = useRef<{ tableIdx: number; row: number; col: number } | null>(null);
  const cellDragRef = useRef<{
    active: boolean;
    tableIdx: number;
    startRow: number;
    startCol: number;
    moved: boolean;
    tableEl: HTMLTableElement | null;
  } | null>(null);
  const justDraggedRangeRef = useRef(false);

  const paperRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const afterTableRef = useRef<HTMLDivElement>(null);
  const canvasScrollRef = useRef<HTMLDivElement>(null);
  const [afterTableMetrics, setAfterTableMetrics] = useState<{
    minHeightPx: number;
    pullUpPx: number;
  }>({ minHeightPx: 0, pullUpPx: 0 });
  const dragSnapshotRef = useRef<GlobalPrintConfig | null>(null);
  const measureAutoFitRef = useRef<(() => void) | null>(null);
  const measurePagesRef = useRef<(() => void) | null>(null);
  const richSelectionRef = useRef<RichSelectionHandle | null>(null);
  const [richSelectionMeta, setRichSelectionMeta] = useState<{ tbId: string; text: string } | null>(null);
  const [selectedTextboxIds, setSelectedTextboxIds] = useState<string[]>([]);
  const [enterEditSignal, setEnterEditSignal] = useState(0);
  const [activeEditingTbId, setActiveEditingTbId] = useState<string | null>(null);
  const [copiedStyle, setCopiedStyle] = useState<PrintStyleSnapshot | null>(null);
  const loadedScopeRef = useRef<string | null>(null);
  const cfgDirtyForSaveRef = useRef<boolean>(false);
  const scopeKey = `${open ? '1' : '0'}::${scope || '__default__'}`;
  const colDragRef = useRef<{
    colId: string;
    startClientX: number;
    startWidthMm: number;
    mmPerPx: number;
  } | null>(null);

  const { widthMm: paperWidthMm, heightMm: paperMinHeightMm } = getPaperDimensionsMm(
    cfg.paperSize,
    cfg.orientation
  );
  const effectiveContentZoom = Number(
    ((cfg.scalePct / 100) * (cfg.autoFitWidth !== false ? autoWidthScale : 1)).toFixed(4)
  );

  const handleRichSelectionChange = useCallback((handle: RichSelectionHandle | null) => {
    richSelectionRef.current = handle;
    setRichSelectionMeta(
      handle && handle.selectedText.trim()
        ? { tbId: handle.tbId, text: handle.selectedText }
        : null
    );
  }, []);

  const handleApplyRichSelection = useCallback((patch: Parameters<RichSelectionHandle['applyStyle']>[0]) => {
    return richSelectionRef.current ? richSelectionRef.current.applyStyle(patch) : false;
  }, []);

  const handleClearRichSelection = useCallback(() => {
    richSelectionRef.current?.clearSelection();
    richSelectionRef.current = null;
    setRichSelectionMeta(null);
  }, []);

  // Refresh scoped config when modal opens for a different report/period
  useEffect(() => {
    if (!open) {
      loadedScopeRef.current = null;
      cfgDirtyForSaveRef.current = false;
      return;
    }
    loadedScopeRef.current = scopeKey;
    cfgDirtyForSaveRef.current = false;
    const resolvedDocType = docType || scope || 'report';
    setCfg(
      loadSavedPrintConfig(settings, scope, {
        docType: resolvedDocType,
        periodDateKey,
        customTitle: defaultTitle,
        customSubtitle: defaultSubtitle,
        defaultPaperSize,
        defaultOrientation,
        defaultColumnMode,
        defaultVerticalHeaders,
        homeroomTeacher,
        teacherPhone,
      })
    );
    const freshTemplates = loadPrintTemplates();
    setTemplates(freshTemplates);
    setDefaultTemplateMap(getDefaultTemplateMap());
    setTemplateSyncMeta(loadPrintTemplatesSyncMeta());
    const hasScoped = hasScopedPrintConfig(scope);
    let nextActiveId = getActiveTemplateIdForScope(activeTplScopeKey);
    if (!hasScoped) {
      const defTpl = resolveDefaultTemplateForDoc(resolvedDocType);
      nextActiveId = defTpl ? defTpl.id : null;
      setActiveTemplateIdForScope(activeTplScopeKey, nextActiveId);
    } else if (nextActiveId) {
      const valid = freshTemplates.find(
        (t) => t.id === nextActiveId && t.docType === resolvedDocType
      );
      if (!valid) {
        nextActiveId = null;
        setActiveTemplateIdForScope(activeTplScopeKey, null);
      }
    }
    setActiveTemplateId(nextActiveId);
    lastUpdatedTemplateBackupRef.current = null;
    setNotice('');
    setNoticeAction(null);
    setPageViewMode(loadPrintPageViewMode());
    setFullPageScope('all');
    setPast([]);
    setFuture([]);
    setSelection(null);
    setShowRawTokens(false);
    setMobileSheetOpen(false);
    setAutoWidthScale(1);
    ensureKhmerFontsLoaded([], true);
  }, [
    open,
    scope,
    scopeKey,
    docType,
    activeTplScopeKey,
    periodDateKey?.academicYearId,
    periodDateKey?.periodId,
    defaultTitle,
    defaultSubtitle,
    defaultPaperSize,
    defaultOrientation,
    defaultColumnMode,
    defaultVerticalHeaders,
    homeroomTeacher,
    teacherPhone,
  ]);

  // Persist changes silently per-report ONLY after a real user edit (never overwrite shared identity just by opening another report!)
  useEffect(() => {
    if (!open || loadedScopeRef.current !== scopeKey) return;
    if (!cfgDirtyForSaveRef.current) return;
    cfgDirtyForSaveRef.current = false;
    savePrintConfig(cfg, scope);
  }, [cfg, open, scope, scopeKey]);

  // Compute auto-fit preview scale based on container width (crucial for mobile 360px–430px!)
  useEffect(() => {
    if (!open) return;
    const recalc = () => {
      const el = canvasScrollRef.current;
      if (!el) return;
      const paperPxWidth = paperWidthMm * 3.7795275591;
      const avail = Math.max(280, el.clientWidth - (window.innerWidth < 640 ? 18 : 48));
      const ratio = Math.min(1, avail / paperPxWidth);
      setFitScale(Number(Math.max(0.32, ratio).toFixed(3)));
    };
    recalc();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(recalc) : null;
    if (ro && canvasScrollRef.current) ro.observe(canvasScrollRef.current);
    window.addEventListener('resize', recalc);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', recalc);
    };
  }, [open, paperWidthMm]);

  // Measure natural unzoomed content width & height vs printable ISO inner box (supports continue / fit_width / fit_height / fit_page!)
  useLayoutEffect(() => {
    if (!open) return;
    const PX_PER_MM = 3.7795275591;
    const measure = () => {
      if (document.body.classList.contains('ks-printing-modal')) return;
      const el = contentRef.current;
      if (!el) return;
      const mode: PrintFitMode = cfg.fitMode || (cfg.autoFitWidth === false ? 'continue' : 'fit_width');

      const prevZoom = el.style.zoom;
      const prevWidth = el.style.width;
      const availInnerW = Math.max(
        80,
        (paperWidthMm - cfg.marginLeftMm - cfg.marginRightMm) * PX_PER_MM
      );
      const availInnerH = Math.max(
        80,
        (paperMinHeightMm - cfg.marginTopMm - cfg.marginBottomMm) * PX_PER_MM
      );
      // Temporarily evaluate natural layout at exact printable inner width & zoom 1
      el.style.zoom = '1';
      el.style.width = `${availInnerW}px`;
      let maxW = Math.max(el.scrollWidth, availInnerW);
      el.querySelectorAll('table, .overflow-x-auto').forEach((node) => {
        if (node instanceof HTMLElement && node.scrollWidth > maxW) {
          maxW = node.scrollWidth;
        }
      });
      const naturalH = el.scrollHeight;
      el.style.zoom = prevZoom;
      el.style.width = prevWidth;

      const userScale = Math.max(0.4, cfg.scalePct / 100);
      const wFit =
        maxW * userScale > availInnerW + 1
          ? Math.max(0.2, Math.min(1, availInnerW / (maxW * userScale)))
          : 1;
      const hFit =
        naturalH * userScale > availInnerH + 1
          ? Math.max(0.25, Math.min(1, availInnerH / (naturalH * userScale)))
          : 1;

      let next = 1;
      if (mode === 'fit_width') next = wFit;
      else if (mode === 'fit_height') next = hFit;
      else if (mode === 'fit_page') next = Math.min(wFit, hFit);
      else next = cfg.autoFitWidth === false ? 1 : wFit; // 'continue' never shrinks height, keeps width safe if enabled

      next = Number(next.toFixed(4));
      setAutoWidthScale((prev) => (Math.abs(prev - next) < 0.002 ? prev : next));
    };

    measureAutoFitRef.current = measure;
    measure();
    const t = window.setTimeout(measure, 180);
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [
    open,
    cfg,
    paperWidthMm,
    paperMinHeightMm,
    cfg.marginTopMm,
    cfg.marginBottomMm,
    cfg.marginLeftMm,
    cfg.marginRightMm,
    cfg.scalePct,
    cfg.autoFitWidth,
    cfg.fitMode,
  ]);

  const afterTableTextboxes = useMemo(
    () => (cfg.textboxes || []).filter((tb) => !tb.hidden && tb.anchor === 'after_table'),
    [cfg.textboxes]
  );

  const afterTableCharts = useMemo(
    () => (cfg.charts || []).filter((ch) => !ch.hidden && ch.anchor === 'after_table'),
    [cfg.charts]
  );

  const afterTableElements = useMemo(
    () => (cfg.elements || []).filter((el) => !el.hidden && el.anchor === 'after_table'),
    [cfg.elements]
  );

  const estimatedAfterTableHeightPx = useMemo(() => {
    let maxH = 0;
    afterTableTextboxes.forEach((tb) => {
      const lines = Math.max(1, (tb.text || '').split(/\r?\n/).length);
      const pad = (tb.paddingTopPx ?? tb.paddingPx ?? 4) + (tb.paddingBottomPx ?? tb.paddingPx ?? 4);
      const estH = Math.ceil(lines * tb.fontSizePt * (tb.lineHeight ?? 1.45) * 1.333 + pad + 6);
      const bottom = (tb.offsetYPx ?? 0) + estH;
      if (bottom > maxH) maxH = bottom;
    });
    const paperHpx = Math.max(200, paperMinHeightMm * 3.7795275591);
    afterTableCharts.forEach((ch) => {
      const estH = Math.max(96, Math.round((paperHpx * Math.max(12, ch.heightPct)) / 100));
      const bottom = (ch.offsetYPx ?? 12) + estH + 8;
      if (bottom > maxH) maxH = bottom;
    });
    afterTableElements.forEach((el) => {
      const estH = Math.max(24, Math.round((paperHpx * Math.max(2, el.heightPct)) / 100));
      const bottom = (el.offsetYPx ?? 12) + estH + 8;
      if (bottom > maxH) maxH = bottom;
    });
    return maxH;
  }, [afterTableTextboxes, afterTableCharts, afterTableElements, paperMinHeightMm]);

  const allFootersCollapsed = useMemo(() => areAllVisibleFootersAfterTable(cfg), [cfg]);

  const hasAfterTableFooterRegion = useMemo(
    () =>
      afterTableTextboxes.some(
        (tb) => Boolean(tb.sourceRegion && isFooterRegionId(tb.sourceRegion))
      ),
    [afterTableTextboxes]
  );

  const riskyPageAnchoredTextboxes = useMemo(() => {
    if (pageMetrics.count <= 1) return [];
    const page1RatioPct = 100 / Math.max(pageMetrics.count, 1);
    const threshold = Math.min(page1RatioPct, 70);
    return (cfg.textboxes || []).filter(
      (tb) => !tb.hidden && tb.anchor !== 'after_table' && tb.yPct >= threshold
    );
  }, [pageMetrics.count, cfg.textboxes]);

  const riskyPageAnchoredCharts = useMemo(() => {
    if (pageMetrics.count <= 1) return [];
    const page1RatioPct = 100 / Math.max(pageMetrics.count, 1);
    const threshold = Math.min(page1RatioPct, 70);
    return (cfg.charts || []).filter(
      (ch) => !ch.hidden && ch.anchor !== 'after_table' && ch.yPct >= threshold
    );
  }, [pageMetrics.count, cfg.charts]);

  const riskyPageAnchoredElements = useMemo(() => {
    if (pageMetrics.count <= 1) return [];
    const page1RatioPct = 100 / Math.max(pageMetrics.count, 1);
    const threshold = Math.min(page1RatioPct, 70);
    return (cfg.elements || []).filter(
      (el) =>
        !el.hidden &&
        el.anchor !== 'after_table' &&
        el.wrapLayer !== 'behind' &&
        el.yPct >= threshold
    );
  }, [pageMetrics.count, cfg.elements]);

  const buildDynamicPageCss = useCallback(
    (overlayHeightMm: number) => {
      const manualBreakCss = (cfg.manualPageBreaks || [])
        .map(
          (mb) =>
            `.ks-a4-paper table[data-ks-auto-table="${mb.tableIdx}"] tr[data-ks-auto-row="${mb.beforeRowIndex}"] { break-before: page !important; page-break-before: always !important; }`
        )
        .join('\n');
      const maxOverlayYPct = Math.max(
        100,
        ...(cfg.textboxes || [])
          .filter((tb) => !tb.hidden && !tb.autoHideInPrint && tb.anchor !== 'after_table')
          .map((tb) => Math.max(0, tb.yPct) + (typeof tb.heightPct === 'number' ? tb.heightPct : 12)),
        ...(cfg.elements || [])
          .filter((el) => !el.hidden && !el.autoHideInPrint && el.anchor !== 'after_table')
          .map((el) => Math.max(0, el.yPct) + Math.max(0, el.heightPct || 0)),
        ...(cfg.charts || [])
          .filter((ch) => !ch.hidden && !ch.autoHideInPrint && ch.anchor !== 'after_table')
          .map((ch) => Math.max(0, ch.yPct) + Math.max(0, ch.heightPct || 0))
      );
      const clipBottomMm = overlayHeightMm * Math.min(1.6, Math.max(1, maxOverlayYPct / 100));
      const pn = cfg.pageNumberConfig?.enabled
        ? normalizePageNumberConfig(cfg.pageNumberConfig)
        : null;
      const pageNumPrintCss = pn
        ? `body.ks-printing-modal .ks-print-page-num-fixed { display: block !important; position: fixed !important; bottom: ${Math.max(2, Math.min(8, cfg.marginBottomMm * 0.35)).toFixed(1)}mm !important; left: ${cfg.marginLeftMm}mm !important; right: ${cfg.marginRightMm}mm !important; text-align: ${pn.align} !important; font-size: ${pn.fontSizePt}pt !important; font-family: "${cfg.bodyFont.replace(/"/g, '')}", "Kantumruy Pro", sans-serif !important; color: #475569 !important; z-index: 40 !important; pointer-events: none !important; line-height: 1.2 !important; } body.ks-printing-modal .ks-print-page-num-fixed::after { content: "${pn.format === 'full' ? 'ទំព័រ ' : ''}" counter(page${pn.khmerDigits ? ', khmer' : ''}) " / " counter(pages${pn.khmerDigits ? ', khmer' : ''}); }`
        : '';
      // Use @page { margin: 0mm } (no !important so browsers honor descriptor cleanly) + top:0/left:0 overlay
      // so Chrome Print Preview & Save-as-PDF stay 1:1 with the preview box model.
      return `@media print { @page { size: ${paperWidthMm}mm ${paperMinHeightMm}mm; margin: 0mm; } body.ks-printing-modal .ks-a4-paper { width: ${paperWidthMm}mm !important; max-width: ${paperWidthMm}mm !important; padding: 0 !important; margin: 0 !important; } body.ks-printing-modal .ks-a4-content-shell { width: ${paperWidthMm}mm !important; max-width: ${paperWidthMm}mm !important; padding: ${cfg.marginTopMm}mm ${cfg.marginRightMm}mm ${cfg.marginBottomMm}mm ${cfg.marginLeftMm}mm !important; box-sizing: border-box !important; box-decoration-break: clone !important; -webkit-box-decoration-break: clone !important; } body.ks-printing-modal .ks-after-table-anchor { position: relative !important; width: 100% !important; break-inside: avoid !important; page-break-inside: avoid !important; } body.ks-printing-modal .ks-print-overlay-layer { top: 0 !important; left: 0 !important; right: auto !important; bottom: auto !important; width: ${paperWidthMm}mm !important; max-width: ${paperWidthMm}mm !important; height: 0 !important; overflow-x: clip !important; overflow-y: visible !important; clip-path: inset(0 0 -${clipBottomMm.toFixed(2)}mm 0) !important; --ks-overlay-h: ${overlayHeightMm.toFixed(2)}mm !important; }\n${pageNumPrintCss}\n${manualBreakCss}\n}`;
    },
    [
      paperWidthMm,
      paperMinHeightMm,
      cfg.marginTopMm,
      cfg.marginRightMm,
      cfg.marginBottomMm,
      cfg.marginLeftMm,
      cfg.manualPageBreaks,
      cfg.textboxes,
      cfg.elements,
      cfg.charts,
      cfg.pageNumberConfig,
      cfg.bodyFont,
    ]
  );

  // Dynamic @page rule matching selected ISO A-series paper size, orientation, exact margins,
  // EXACT screen paper height for 1:1 TextBox placement, & REAL manual CSS page breaks!
  useEffect(() => {
    if (!open) return;
    const styleId = 'ks-dynamic-page-style';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    const overlayHeightMm = Math.max(
      paperMinHeightMm - 0.5,
      pageMetrics.paperHeightMm || 0
    );
    el.textContent = buildDynamicPageCss(overlayHeightMm);
    return () => {
      el?.remove();
    };
  }, [open, paperMinHeightMm, pageMetrics.paperHeightMm, buildDynamicPageCss]);

  // Measure REAL printed page count & exact page-break Y positions (accounting for repeating <thead>, break-inside:avoid rows & TextBoxes)
  useLayoutEffect(() => {
    if (!open) return;
    const PX_PER_MM = 3.7795275591;

    const measurePages = () => {
      if (document.body.classList.contains('ks-printing-modal')) return;
      const paperEl = paperRef.current;
      const contentEl = contentRef.current;
      if (!paperEl || !contentEl) return;

      const paperRect = paperEl.getBoundingClientRect();
      const paperCssWidth = Math.max(paperEl.offsetWidth || paperWidthMm * PX_PER_MM, 1);
      const scale = paperRect.width / paperCssWidth || 1;
      const marginTopPx = cfg.marginTopMm * PX_PER_MM;
      const pageInnerPx = Math.max(
        40,
        (paperMinHeightMm - cfg.marginTopMm - cfg.marginBottomMm) * PX_PER_MM
      );

      // Compute content top/bottom in `.ks-a4-paper` unscaled CSS px
      const contentRect = contentEl.getBoundingClientRect();
      const contentTopPx = Math.max(0, (contentRect.top - paperRect.top) / scale);
      let maxBottomPx = contentTopPx + contentRect.height / scale;

      // Also include after-table anchor container and visible free-floating TextBoxes in total height calculation
      const afterEl = afterTableRef.current;
      let nextAfterMinH = 0;
      let nextPullUpPx = 0;
      if (afterEl) {
        const afterRect = afterEl.getBoundingClientRect();
        afterEl.querySelectorAll('[data-ks-textbox], [data-ks-chart]').forEach((node) => {
          const bRect = node.getBoundingClientRect();
          const relBottom = (bRect.bottom - afterRect.top) / scale;
          if (relBottom > nextAfterMinH) nextAfterMinH = relBottom;
        });
        nextAfterMinH = Math.ceil(nextAfterMinH);
        const afterBottom = (afterRect.bottom - paperRect.top) / scale;
        if (afterBottom > maxBottomPx) maxBottomPx = afterBottom;

        if (!allFootersCollapsed && hasAfterTableFooterRegion) {
          const footerGridEl =
            contentEl.querySelector('[data-ks-region="footer_principal"]')?.parentElement ||
            contentEl.querySelector('[data-ks-region="footer_teacher"]')?.parentElement ||
            contentEl.querySelector('[data-ks-region="footer_summary"]')?.parentElement;
          if (footerGridEl) {
            nextPullUpPx = Math.max(
              0,
              Number((footerGridEl.getBoundingClientRect().height / scale).toFixed(1))
            );
          }
        }
      }
      setAfterTableMetrics((prev) => {
        if (
          Math.abs(prev.minHeightPx - nextAfterMinH) < 2 &&
          Math.abs(prev.pullUpPx - nextPullUpPx) < 1
        ) {
          return prev;
        }
        return { minHeightPx: nextAfterMinH, pullUpPx: nextPullUpPx };
      });

      paperEl.querySelectorAll('[data-ks-textbox], [data-ks-chart]').forEach((node) => {
        const bRect = node.getBoundingClientRect();
        const bBottom = (bRect.bottom - paperRect.top) / scale;
        if (bBottom > maxBottomPx) maxBottomPx = bBottom;
      });

      const toPaperY = (rectTop: number) => (rectTop - paperRect.top) / scale;
      const toPaperBottom = (rectBottom: number) => (rectBottom - paperRect.top) / scale;

      // Collect atomic break-safe rows & blocks in document order
      type AtomicBlock = { top: number; bottom: number; theadH: number; tableIdx?: number; rowIndex?: number };
      const blocks: AtomicBlock[] = [];
      const seenTables = new WeakSet<Element>();
      const tableTheadH = new WeakMap<Element, number>();

      contentEl.querySelectorAll('table').forEach((tbl) => {
        if (seenTables.has(tbl)) return;
        seenTables.add(tbl);
        const thead = tbl.querySelector('thead');
        const tH = thead ? thead.getBoundingClientRect().height / scale : 0;
        tableTheadH.set(tbl, tH);
      });

      const atomicNodes = Array.from(contentEl.querySelectorAll('tbody tr, .break-inside-avoid'));
      atomicNodes.forEach((node) => {
        if (node.tagName !== 'TR' && node.querySelector('tbody tr')) return;
        const r = node.getBoundingClientRect();
        if (r.height <= 0) return;
        const tbl = node.tagName === 'TR' ? node.closest('table') : null;
        const theadH = tbl ? tableTheadH.get(tbl) || 0 : 0;
        const tIdx = tbl ? Number(tbl.getAttribute('data-ks-auto-table') || 0) : undefined;
        const rIdx = node.tagName === 'TR' ? Number(node.getAttribute('data-ks-auto-row') || 0) : undefined;
        blocks.push({ top: toPaperY(r.top), bottom: toPaperBottom(r.bottom), theadH, tableIdx: tIdx, rowIndex: rIdx });
      });
      blocks.sort((a, b) => a.top - b.top);

      // Subtract tiny 1px print-rounding tolerance so a snug 1-page doc never falsely reports 2 pages
      const contentStart = Math.min(contentTopPx, marginTopPx);
      let limitY = contentStart + pageInnerPx + 1;
      const breaks: Array<{
        pageAfter: number;
        yPx: number;
        tableIdx?: number;
        beforeRowIndex?: number;
        manualId?: string;
      }> = [];

      const manualBreaks = cfg.manualPageBreaks || [];
      if (manualBreaks.length > 0) {
        // Honor user-dragged manual page breaks FIRST (exact 1:1 with Chrome CSS break-before: page!)
        const sortedManual = [...manualBreaks]
          .map((mb) => {
            const trEl = contentEl.querySelector(
              `table[data-ks-auto-table="${mb.tableIdx}"] tr[data-ks-auto-row="${mb.beforeRowIndex}"]`
            ) as HTMLElement | null;
            if (!trEl) return null;
            return { mb, yPx: Number(toPaperY(trEl.getBoundingClientRect().top).toFixed(1)) };
          })
          .filter((x): x is { mb: PrintManualPageBreak; yPx: number } => Boolean(x))
          .sort((a, b) => a.yPx - b.yPx);

        sortedManual.forEach(({ mb, yPx }) => {
          breaks.push({
            pageAfter: breaks.length + 1,
            yPx,
            tableIdx: mb.tableIdx,
            beforeRowIndex: mb.beforeRowIndex,
            manualId: mb.id,
          });
          limitY = yPx + pageInnerPx;
        });
        while (maxBottomPx > limitY + 2 && breaks.length < 40) {
          breaks.push({ pageAfter: breaks.length + 1, yPx: Number(limitY.toFixed(1)) });
          limitY += pageInnerPx;
        }
      } else {
        for (const blk of blocks) {
          if (blk.bottom <= limitY) continue;
          if (blk.bottom - blk.top > pageInnerPx * 0.96) continue;
          if (blk.top > contentStart + 8 && (breaks.length === 0 || blk.top > breaks[breaks.length - 1].yPx + 12)) {
            breaks.push({
              pageAfter: breaks.length + 1,
              yPx: Number(blk.top.toFixed(1)),
              tableIdx: blk.tableIdx,
              beforeRowIndex: blk.rowIndex,
            });
            const nextUsable = Math.max(pageInnerPx * 0.35, pageInnerPx - (blk.theadH > 0 && blk.theadH < pageInnerPx * 0.45 ? blk.theadH : 0));
            limitY = blk.top + nextUsable;
          }
        }
        while (maxBottomPx > limitY + 2 && breaks.length < 40) {
          const yPx = Number(limitY.toFixed(1));
          breaks.push({ pageAfter: breaks.length + 1, yPx });
          limitY += pageInnerPx;
        }
      }

      const count = breaks.length + 1;
      const totalHeightPx = Math.ceil(Math.max(paperMinHeightMm * PX_PER_MM, maxBottomPx + cfg.marginBottomMm * PX_PER_MM));
      const measuredPaperHeightMm = Math.max(
        paperMinHeightMm - 0.5,
        Number(((paperEl.clientHeight || paperEl.offsetHeight || 0) / PX_PER_MM).toFixed(2))
      );

      setPageMetrics((prev) => {
        if (
          prev.count === count &&
          Math.abs(prev.totalHeightPx - totalHeightPx) < 2 &&
          Math.abs((prev.paperHeightMm || 0) - measuredPaperHeightMm) < 0.3 &&
          prev.breaks.length === breaks.length &&
          prev.breaks.every(
            (b, idx) =>
              Math.abs(b.yPx - breaks[idx].yPx) < 2 &&
              b.manualId === breaks[idx].manualId
          )
        ) {
          return prev;
        }
        return { count, breaks, totalHeightPx, paperHeightMm: measuredPaperHeightMm };
      });
    };

    measurePagesRef.current = measurePages;
    measurePages();
    const raf = window.requestAnimationFrame(measurePages);
    const t = window.setTimeout(measurePages, 240);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measurePages) : null;
    if (ro && contentRef.current) ro.observe(contentRef.current);
    if (ro && afterTableRef.current) ro.observe(afterTableRef.current);
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measurePages();
      });
    }
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
      ro?.disconnect();
    };
  }, [
    open,
    cfg,
    paperWidthMm,
    paperMinHeightMm,
    effectiveContentZoom,
    cfg.marginTopMm,
    cfg.marginBottomMm,
    exportingPng,
    allFootersCollapsed,
    hasAfterTableFooterRegion,
  ]);

  // Dynamic per-column / per-row / per-region override CSS (works on ALL reports!)
  const dynamicOverrideCss = useMemo(() => buildDynamicTableOverrideCss(cfg), [cfg]);
  useEffect(() => {
    if (!open) return;
    const styleId = 'ks-dynamic-table-overrides';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = dynamicOverrideCss;
    return () => {
      el?.remove();
    };
  }, [open, dynamicOverrideCss]);

  // Auto-tag tables/rows for generic selection across all report components + apply visual highlight classes
  useEffect(() => {
    if (!open || !paperRef.current) return;
    const root = paperRef.current;

    // 1. Tag every table/row for deterministic CSS fallback rules
    const tables = root.querySelectorAll('table');
    tables.forEach((tbl, tIdx) => {
      if (!tbl.getAttribute('data-ks-auto-table')) {
        tbl.setAttribute('data-ks-auto-table', String(tIdx));
      }
      tbl.querySelectorAll('tr').forEach((tr, rIdx) => {
        if (!tr.getAttribute('data-ks-auto-row')) {
          tr.setAttribute('data-ks-auto-row', String(rIdx));
        }
      });
    });

    // 2. Clear previous selection classes
    root.querySelectorAll(
      '.ks-sel-active, .ks-col-selected, .ks-row-selected, .ks-cell-single-selected, .ks-table-selected, .ks-cell-range, .ks-cell-range-edge-top, .ks-cell-range-edge-bottom, .ks-cell-range-edge-left, .ks-cell-range-edge-right'
    ).forEach((node) => {
      node.classList.remove(
        'ks-sel-active',
        'ks-col-selected',
        'ks-row-selected',
        'ks-cell-single-selected',
        'ks-table-selected',
        'ks-cell-range',
        'ks-cell-range-edge-top',
        'ks-cell-range-edge-bottom',
        'ks-cell-range-edge-left',
        'ks-cell-range-edge-right'
      );
    });

    const isMultiRange = Boolean(
      cellRange && (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol)
    );

    // 2b. Highlight multi-cell range rectangle cleanly (beats zebra striping & header backgrounds!)
    if (!exportingPng && cellRange) {
      const tbl = root.querySelector(`table[data-ks-auto-table="${cellRange.tableIdx}"]`) as HTMLTableElement | null;
      if (tbl) {
        const rows = Array.from(tbl.querySelectorAll('tr'));
        for (let r = cellRange.startRow; r <= cellRange.endRow; r++) {
          const tr = rows[r];
          if (!tr) continue;
          for (let c = cellRange.startCol; c <= cellRange.endCol; c++) {
            const cellEl = tr.cells[c];
            if (!cellEl || cellEl.style.display === 'none') continue;
            if (isMultiRange || multiSelectMode) {
              cellEl.classList.add('ks-cell-range');
              if (r === cellRange.startRow) cellEl.classList.add('ks-cell-range-edge-top');
              if (r === cellRange.endRow) cellEl.classList.add('ks-cell-range-edge-bottom');
              if (c === cellRange.startCol) cellEl.classList.add('ks-cell-range-edge-left');
              if (c === cellRange.endCol) cellEl.classList.add('ks-cell-range-edge-right');
            }
          }
        }
      }
    }

    // When a multi-cell range is active, hide single col/row highlight so the exact selected rectangle pops clearly!
    if (exportingPng || isMultiRange || !selection) {
      setColResizeHandle(null);
      setTableSelectHandle(null);
      return;
    }

    // Show floating ⊞ whole-table handle button whenever any cell/col/row/table is selected!
    const selTIdx =
      selection.kind === 'table' || selection.kind === 'cell'
        ? selection.tableIdx
        : selection.kind === 'col' || selection.kind === 'row'
        ? selection.tableIdx ?? 0
        : -1;
    if (selTIdx >= 0) {
      const tblEl = root.querySelector(`table[data-ks-auto-table="${selTIdx}"]`) as HTMLElement | null;
      if (tblEl) {
        const pRect = root.getBoundingClientRect();
        const tRect = tblEl.getBoundingClientRect();
        const activeScale = Math.max(0.1, pRect.width / (paperWidthMm * 3.7795275591));
        setTableSelectHandle({
          tableIdx: selTIdx,
          leftPx: Math.max(0, (tRect.left - pRect.left) / activeScale),
          topPx: Math.max(0, (tRect.top - pRect.top) / activeScale - 22),
        });
      } else {
        setTableSelectHandle(null);
      }
    } else {
      setTableSelectHandle(null);
    }

    if (selection.kind === 'table') {
      const tblEl = root.querySelector(`table[data-ks-auto-table="${selection.tableIdx}"]`);
      tblEl?.classList.add('ks-table-selected');
      setColResizeHandle(null);
      return;
    }

    if (selection.kind === 'cell') {
      const cellEl = root.querySelector(
        `table[data-ks-auto-table="${selection.tableIdx}"] tr[data-ks-auto-row="${selection.rowIndex}"] > *:nth-child(${selection.colIndex + 1})`
      );
      cellEl?.classList.add('ks-cell-single-selected');
      setColResizeHandle(null);
      return;
    }

    if (selection.kind === 'region') {
      const reg = root.querySelector(`[data-ks-region="${selection.id}"]`);
      reg?.classList.add('ks-sel-active');
      setColResizeHandle(null);
      return;
    }

    if (selection.kind === 'row') {
      let rowEl: Element | null = null;
      if (!/^t\d+_r\d+$/.test(selection.rowId)) {
        rowEl = root.querySelector(`tr[data-ks-row-id="${selection.rowId}"]`);
      } else if (typeof selection.tableIdx === 'number' && typeof selection.rowIndex === 'number') {
        rowEl = root.querySelector(
          `[data-ks-auto-table="${selection.tableIdx}"] tr[data-ks-auto-row="${selection.rowIndex}"]`
        );
      }
      rowEl?.classList.add('ks-row-selected');
      setColResizeHandle(null);
      return;
    }

    if (selection.kind === 'col') {
      let headerCell: HTMLElement | null = null;
      if (!/^t\d+_c\d+$/.test(selection.colId)) {
        const matched = root.querySelectorAll(`[data-ks-col-id="${selection.colId}"]`);
        matched.forEach((cell) => {
          cell.classList.add('ks-col-selected');
          if (cell.tagName === 'TH' && !headerCell) {
            headerCell = cell as HTMLElement;
          }
        });
      } else if (typeof selection.tableIdx === 'number' && typeof selection.colIndex === 'number') {
        const cNum = selection.colIndex + 1;
        const matched = root.querySelectorAll(
          `[data-ks-auto-table="${selection.tableIdx}"] tr > *:nth-child(${cNum})`
        );
        matched.forEach((cell) => {
          cell.classList.add('ks-col-selected');
          if (cell.tagName === 'TH' && !headerCell) {
            headerCell = cell as HTMLElement;
          }
        });
      }

      if (headerCell) {
        const hc = headerCell as HTMLElement;
        hc.classList.add('ks-sel-active');
        const pRect = root.getBoundingClientRect();
        const cRect = hc.getBoundingClientRect();
        const activeScale = Math.max(0.1, pRect.width / (paperWidthMm * 3.7795275591));
        setColResizeHandle({
          colId: selection.colId,
          leftPx: (cRect.right - pRect.left) / activeScale,
          topPx: (cRect.top - pRect.top) / activeScale,
          heightPx: cRect.height / activeScale,
          currentWidthPx: cRect.width / activeScale,
        });
      } else {
        setColResizeHandle(null);
      }
      return;
    }

    setColResizeHandle(null);
  }, [open, selection, cellRange, multiSelectMode, cfg, exportingPng, paperWidthMm]);

  // Global pointerup listener finishes mouse drag-to-select across table cells smoothly
  useEffect(() => {
    if (!open) return;
    const endDrag = () => {
      const d = cellDragRef.current;
      if (!d) return;
      d.tableEl?.classList.remove('ks-table-dragging');
      if (d.moved) {
        justDraggedRangeRef.current = true;
        setActiveTab('table');
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          setMobileSheetOpen(true);
        }
        window.setTimeout(() => {
          justDraggedRangeRef.current = false;
        }, 80);
      }
      cellDragRef.current = null;
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [open]);

  const showNotice = useCallback(
    (
      msg: string,
      action?: { label: string; onClick: () => void },
      durationMs?: number
    ) => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      setNotice(msg);
      setNoticeAction(action || null);
      const ttl = durationMs ?? (action ? 7000 : 3800);
      noticeTimerRef.current = window.setTimeout(() => {
        setNotice('');
        setNoticeAction(null);
        noticeTimerRef.current = null;
      }, ttl);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      if (mirrorDebounceRef.current !== null) {
        window.clearTimeout(mirrorDebounceRef.current);
        mirrorDebounceRef.current = null;
      }
    };
  }, []);

  const updateCfg = useCallback(
    (updater: (prev: GlobalPrintConfig) => GlobalPrintConfig, commitHistory = true) => {
      cfgDirtyForSaveRef.current = true;
      setCfg((prev) => {
        const next = updater(prev);
        if (commitHistory) {
          setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prev]);
          setFuture([]);
        } else if (!dragSnapshotRef.current) {
          dragSnapshotRef.current = prev;
        }
        return next;
      });
    },
    []
  );

  const commitPendingDrag = useCallback(() => {
    const snap = dragSnapshotRef.current;
    if (!snap) return;
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snap]);
    setFuture([]);
    dragSnapshotRef.current = null;
  }, []);

  const patchCfg = useCallback(
    (patch: Partial<GlobalPrintConfig>, commitHistory = true) => {
      updateCfg((prev) => ({ ...prev, ...patch }), commitHistory);
    },
    [updateCfg]
  );

  // Google-Sheets-style table sheet updater
  const handlePatchTableSheet = useCallback(
    (patch: Partial<PrintTableSheetConfig>, commitHistory = true) => {
      updateCfg(
        (prev) => ({
          ...prev,
          tableSheet: { ...(prev.tableSheet || {}), ...patch },
        }),
        commitHistory
      );
    },
    [updateCfg]
  );

  const handleTableCellEdit = useCallback(
    (cellKey: string, value: string) => {
      updateCfg((prev) => {
        const ts = prev.tableSheet || {};
        return {
          ...prev,
          tableSheet: {
            ...ts,
            cellOverrides: { ...(ts.cellOverrides || {}), [cellKey]: value },
          },
        };
      }, true);
    },
    [updateCfg]
  );

  // Apply non-destructive Google-Sheets DOM enhancements (inserted rows/cols, bottom rows, cleared cells, number format, merges)
  useLayoutEffect(() => {
    if (!open || !paperRef.current) return;
    applyTableSheetEnhancements(paperRef.current, cfg, handleTableCellEdit);
  }, [open, cfg.tableSheet, cfg.colStyles, handleTableCellEdit, cfg.columnMode, cfg.splitAt, cfg.showCodeCol, cfg.showSchoolRank, cfg.fillBlankRows]);

  const handleConvertToTable = useCallback(
    (themeId?: string) => {
      updateCfg((prev) => {
        const ts = prev.tableSheet || {};
        const pickedTheme = TABLE_THEME_PRESETS.find((t) => t.id === (themeId || ts.themeId)) || TABLE_THEME_PRESETS[0];
        const togglingOff = Boolean(ts.converted) && (!themeId || themeId === ts.themeId);
        if (togglingOff) {
          return {
            ...prev,
            tableSheet: {
              ...ts,
              converted: false,
              alternatingEnabled: false,
            },
          };
        }
        return {
          ...prev,
          borderWidthPx: prev.borderWidthPx || 1,
          borderColor: pickedTheme.borderColor,
          tableSheet: {
            ...ts,
            converted: true,
            themeId: pickedTheme.id,
            alternatingEnabled: true,
            headerBg: pickedTheme.headerBg,
            headerColor: pickedTheme.headerColor,
            evenRowBg: pickedTheme.evenRowBg,
            oddRowBg: pickedTheme.oddRowBg,
            footerBg: pickedTheme.footerBg,
            borderPreset: ts.borderPreset || 'all',
            verticalAlign: ts.verticalAlign || 'middle',
            textWrap: ts.textWrap || 'wrap',
          },
        };
      }, true);
      showNotice('បានបម្លែងជាទម្រង់តារាង Google Sheets');
    },
    [updateCfg, showNotice]
  );

  const handleInsertRows = useCallback(
    (position: 'above' | 'below' | 'bottom', count: number, ctx?: { tableIdx: number; rowIndex: number }) => {
      const tIdx = ctx?.tableIdx ?? (selection && 'tableIdx' in selection ? selection.tableIdx ?? 0 : 0);
      const rIdx = ctx?.rowIndex ?? (selection && selection.kind === 'row' ? selection.rowIndex ?? 0 : selection && selection.kind === 'col' ? selection.rowIndexFallback ?? 0 : 0);
      const stamp = Date.now();
      const added = Array.from({ length: Math.max(1, Math.min(10, count)) }).map((_, i) => ({
        id: `r_${stamp}_${i}_${Math.random().toString(36).slice(2, 5)}`,
        tableIdx: tIdx,
        anchorRow: position === 'bottom' ? 9999 : rIdx,
        position,
        cells: [],
      }));
      updateCfg((prev) => ({
        ...prev,
        tableSheet: {
          ...(prev.tableSheet || {}),
          insertedRows: [...(prev.tableSheet?.insertedRows || []), ...added],
        },
      }));
      showNotice(`បានបន្ថែម ${added.length} ជួរដេក (ចុចលើប្រអប់ដើម្បីវាយអក្សរ)`);
    },
    [selection, updateCfg, showNotice]
  );

  const handleInsertCols = useCallback(
    (position: 'left' | 'right', count: number, ctx?: { tableIdx: number; colIndex: number }) => {
      const tIdx = ctx?.tableIdx ?? (selection && 'tableIdx' in selection ? selection.tableIdx ?? 0 : 0);
      const cIdx = ctx?.colIndex ?? (selection && selection.kind === 'col' ? selection.colIndex ?? 0 : selection && selection.kind === 'row' ? selection.colIndexFallback ?? 0 : 0);
      const stamp = Date.now();
      const added = Array.from({ length: Math.max(1, Math.min(10, count)) }).map((_, i) => ({
        id: `c_${stamp}_${i}_${Math.random().toString(36).slice(2, 5)}`,
        tableIdx: tIdx,
        anchorCol: cIdx,
        position,
        header: `ជួរថ្មី ${i + 1}`,
        cells: {},
      }));
      updateCfg((prev) => ({
        ...prev,
        tableSheet: {
          ...(prev.tableSheet || {}),
          insertedCols: [...(prev.tableSheet?.insertedCols || []), ...added],
        },
      }));
      showNotice(`បានបន្ថែម ${added.length} ជួរឈរ (ចុចលើប្រអប់ដើម្បីវាយអក្សរ)`);
    },
    [selection, updateCfg, showNotice]
  );

  const handleFitColumnToData = useCallback(
    (ctx?: { tableIdx: number; colIndex: number; colId: string }) => {
      const tIdx =
        ctx?.tableIdx ??
        (selection && 'tableIdx' in selection ? selection.tableIdx ?? 0 : 0);
      const cIdx =
        ctx?.colIndex ??
        (selection?.kind === 'col' || selection?.kind === 'cell'
          ? selection.colIndex ?? 0
          : selection?.kind === 'row'
          ? selection.colIndexFallback ?? 0
          : 0);
      const cId =
        ctx?.colId ??
        (selection?.kind === 'col'
          ? selection.colId
          : selection?.kind === 'cell' || selection?.kind === 'row'
          ? selection.colIdFallback || `t${tIdx}_c${cIdx}`
          : `t${tIdx}_c${cIdx}`);
      const mm = measureColumnFitWidthMm(paperRef.current, tIdx, cIdx);
      if (mm === null) return;
      updateCfg((prev) => ({
        ...prev,
        colStyles: {
          ...(prev.colStyles || {}),
          [cId]: { ...(prev.colStyles?.[cId] || {}), widthMm: mm },
        },
      }));
      showNotice(`បាន Fit ទទឹងជួរឈរ ≈ ${mm}mm`);
    },
    [selection, updateCfg, showNotice]
  );

  const handleMergeSelectedCells = useCallback(() => {
    if (!cellRange) return;
    if (cellRange.endRow === cellRange.startRow && cellRange.endCol === cellRange.startCol) return;
    const newMerge = { id: `m_${Date.now()}`, ...cellRange };
    updateCfg((prev) => ({
      ...prev,
      tableSheet: {
        ...(prev.tableSheet || {}),
        mergedRanges: [...(prev.tableSheet?.mergedRanges || []), newMerge],
      },
    }));
    showNotice('បានបញ្ចូលប្រអប់ (Merge Cells)');
  }, [cellRange, updateCfg, showNotice]);

  const handleUnmergeAtSelection = useCallback(() => {
    updateCfg((prev) => {
      const existing = prev.tableSheet?.mergedRanges || [];
      if (existing.length === 0) return prev;
      const next = cellRange
        ? existing.filter(
            (m) =>
              m.tableIdx !== cellRange.tableIdx ||
              m.endRow < cellRange.startRow ||
              m.startRow > cellRange.endRow ||
              m.endCol < cellRange.startCol ||
              m.startCol > cellRange.endCol
          )
        : existing.slice(0, -1);
      return {
        ...prev,
        tableSheet: { ...(prev.tableSheet || {}), mergedRanges: next },
      };
    });
    showNotice('បានផ្ដាច់ប្រអប់ (Unmerge)');
  }, [cellRange, updateCfg, showNotice]);

  const handleToggleGroupRows = useCallback(() => {
    const tIdx = cellRange?.tableIdx ?? (selection && 'tableIdx' in selection ? selection.tableIdx ?? 0 : 0);
    const startIdx = cellRange?.startRow ?? (selection?.kind === 'row' ? selection.rowIndex ?? 1 : 1);
    const endIdx = cellRange?.endRow ?? Math.min(startIdx + 4, startIdx + 4);
    const newGrp = {
      id: `gr_${Date.now()}`,
      tableIdx: tIdx,
      axis: 'row' as const,
      startIdx,
      endIdx,
      label: `ជួរដេក ${startIdx + 1}–${endIdx + 1}`,
      collapsed: false,
    };
    updateCfg((prev) => ({
      ...prev,
      tableSheet: {
        ...(prev.tableSheet || {}),
        groups: [...(prev.tableSheet?.groups || []), newGrp],
      },
    }));
    showNotice(`បានបង្កើតក្រុមជួរដេក ${startIdx + 1}–${endIdx + 1}`);
  }, [cellRange, selection, updateCfg, showNotice]);

  const handleToggleGroupCols = useCallback(() => {
    const tIdx = cellRange?.tableIdx ?? (selection && 'tableIdx' in selection ? selection.tableIdx ?? 0 : 0);
    const startIdx = cellRange?.startCol ?? (selection?.kind === 'col' ? selection.colIndex ?? 0 : 0);
    const endIdx = cellRange?.endCol ?? startIdx + 1;
    const newGrp = {
      id: `gc_${Date.now()}`,
      tableIdx: tIdx,
      axis: 'col' as const,
      startIdx,
      endIdx,
      label: `ជួរឈរ ${startIdx + 1}–${endIdx + 1}`,
      collapsed: false,
    };
    updateCfg((prev) => ({
      ...prev,
      tableSheet: {
        ...(prev.tableSheet || {}),
        groups: [...(prev.tableSheet?.groups || []), newGrp],
      },
    }));
    showNotice(`បានបង្កើតក្រុមជួរឈរ ${startIdx + 1}–${endIdx + 1}`);
  }, [cellRange, selection, updateCfg, showNotice]);

  const handleToggleGroupCollapse = useCallback(
    (groupId: string) => {
      updateCfg((prev) => ({
        ...prev,
        tableSheet: {
          ...(prev.tableSheet || {}),
          groups: (prev.tableSheet?.groups || []).map((g) =>
            g.id === groupId ? { ...g, collapsed: !g.collapsed } : g
          ),
        },
      }));
    },
    [updateCfg]
  );

  const handleDeleteGroup = useCallback(
    (groupId: string) => {
      updateCfg((prev) => ({
        ...prev,
        tableSheet: {
          ...(prev.tableSheet || {}),
          groups: (prev.tableSheet?.groups || []).filter((g) => g.id !== groupId),
        },
      }));
    },
    [updateCfg]
  );

  const handleClearTableSheet = useCallback(() => {
    patchCfg({ tableSheet: {} });
    setCellRange(null);
    showNotice('បានសម្អាតការកែ Google Sheets ទាំងអស់');
  }, [patchCfg, showNotice]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [cfg, ...f.slice(0, MAX_HISTORY - 1)]);
    cfgDirtyForSaveRef.current = true;
    setCfg(previous);
    showNotice('Undo (ត្រឡប់ក្រោយ)');
  }, [past, cfg, showNotice]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cfg]);
    cfgDirtyForSaveRef.current = true;
    setCfg(next);
    showNotice('Redo (ទៅមុខ)');
  }, [future, cfg, showNotice]);

  // Keyboard shortcuts: Undo/Redo, Convert to Table (Ctrl+Alt+T), Object Mode (Arrow nudge, Enter edit, Ctrl+D duplicate, Delete/Backspace, Esc)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        Boolean(activeEditingTbId) ||
        (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable));

      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleConvertToTable();
        setActiveTab('table');
        return;
      }
      if (isEditingText) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        if (topMenuOpen || exportMenuOpen) {
          e.preventDefault();
          setTopMenuOpen(false);
          setExportMenuOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (preflightOpen) {
          e.preventDefault();
          setPreflightOpen(false);
          return;
        }
        if (templatesOpen) {
          e.preventDefault();
          setTemplatesOpen(false);
          return;
        }
      }

      const isObjMode = selection?.kind === 'textbox';
      const isChartMode = selection?.kind === 'chart';
      const isElementMode = selection?.kind === 'element';
      const activeIds =
        selectedTextboxIds.length > 0
          ? selectedTextboxIds
          : selection?.kind === 'textbox'
          ? [selection.id]
          : [];

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (isChartMode && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const chartId = selection.id;
        updateCfg((prev) => {
          const src = (prev.charts || []).find((c) => c.id === chartId);
          if (!src || (prev.charts || []).length >= 20) return prev;
          const copy: PrintChartObject = normalizePrintChart({
            ...src,
            id: `cht_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            xPct: Math.min(80, src.xPct + 3),
            yPct: src.anchor === 'after_table' ? src.yPct : Math.min(140, src.yPct + 3),
            ...(src.anchor === 'after_table' ? { offsetYPx: (src.offsetYPx ?? 12) + 16 } : {}),
            zIndex: (src.zIndex || 16) + 1,
          });
          setSelection({ kind: 'chart', id: copy.id, label: copy.title });
          return { ...prev, charts: [...(prev.charts || []), copy] };
        });
      } else if (isChartMode && e.key === 'Escape') {
        e.preventDefault();
        setSelection(null);
      } else if (isChartMode && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        const chartId = selection.id;
        updateCfg((prev) => ({
          ...prev,
          charts: (prev.charts || []).filter((c) => c.id !== chartId),
        }));
        setSelection(null);
      } else if (
        isChartMode &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const chartId = selection.id;
        const step = e.shiftKey ? 1.5 : 0.5;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        updateCfg((prev) => ({
          ...prev,
          charts: (prev.charts || []).map((c) => {
            if (c.id !== chartId || c.locked) return c;
            if (c.anchor === 'after_table') {
              return {
                ...c,
                xPct: Number(Math.max(-10, Math.min(96, c.xPct + dx)).toFixed(2)),
                offsetYPx: Number(Math.max(0, (c.offsetYPx ?? 12) + dy * 4).toFixed(1)),
              };
            }
            return {
              ...c,
              xPct: Number(Math.max(-20, Math.min(98, c.xPct + dx)).toFixed(2)),
              yPct: Number(Math.max(-20, Math.min(145, c.yPct + dy)).toFixed(2)),
            };
          }),
        }));
      } else if (isObjMode && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        updateCfg((prev) => {
          const copies: PrintTextboxObject[] = [];
          prev.textboxes.forEach((src) => {
            if (!activeIds.includes(src.id)) return;
            copies.push({
              ...src,
              id: `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              xPct: Math.min(84, src.xPct + 3),
              yPct: src.anchor === 'after_table' ? src.yPct : Math.min(145, src.yPct + 3),
              ...(src.anchor === 'after_table' ? { offsetYPx: (src.offsetYPx ?? 0) + 12 } : {}),
              zIndex: (src.zIndex || 10) + 1,
            });
          });
          if (copies.length === 0) return prev;
          setSelection({ kind: 'textbox', id: copies[0].id });
          setSelectedTextboxIds(copies.map((c) => c.id));
          return { ...prev, textboxes: [...prev.textboxes, ...copies] };
        });
      } else if (isElementMode && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const elId = selection.id;
        updateCfg((prev) => {
          const src = (prev.elements || []).find((el) => el.id === elId);
          if (!src) return prev;
          const copy: PrintElementObject = normalizePrintElement({
            ...src,
            id: `pel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            xPct: Math.min(90, src.xPct + 3),
            yPct: src.anchor === 'after_table' ? src.yPct : Math.min(140, src.yPct + 3),
            ...(src.anchor === 'after_table' ? { offsetYPx: (src.offsetYPx ?? 12) + 14 } : {}),
            zIndex: (src.zIndex || 25) + 1,
          });
          setSelection({ kind: 'element', id: copy.id, label: copy.label });
          return { ...prev, elements: [...(prev.elements || []), copy] };
        });
      } else if (isElementMode && e.key === 'Escape') {
        e.preventDefault();
        setSelection(null);
      } else if (isElementMode && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        const elId = selection.id;
        updateCfg((prev) => ({
          ...prev,
          elements: (prev.elements || []).filter((el) => el.id !== elId),
        }));
        setSelection(null);
      } else if (
        isElementMode &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const elId = selection.id;
        const step = e.shiftKey ? 1.5 : 0.4;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        updateCfg((prev) => ({
          ...prev,
          elements: (prev.elements || []).map((el) => {
            if (el.id !== elId || el.locked) return el;
            if (el.anchor === 'after_table') {
              return {
                ...el,
                xPct: Number(Math.max(-20, Math.min(96, el.xPct + dx)).toFixed(2)),
                offsetYPx: Number(Math.max(0, Math.min(2000, (el.offsetYPx ?? 12) + dy * 4)).toFixed(1)),
              };
            }
            return {
              ...el,
              xPct: Number(Math.max(-50, Math.min(120, el.xPct + dx)).toFixed(2)),
              yPct: Number(Math.max(-50, Math.min(150, el.yPct + dy)).toFixed(2)),
            };
          }),
        }));
      } else if (isObjMode && e.key === 'Enter') {
        e.preventDefault();
        setEnterEditSignal((s) => s + 1);
      } else if (copiedStyle && e.key === 'Escape') {
        e.preventDefault();
        setCopiedStyle(null);
      } else if (isObjMode && e.key === 'Escape') {
        e.preventDefault();
        setSelection(null);
        setSelectedTextboxIds([]);
      } else if (isObjMode && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        updateCfg((prev) => ({
          ...prev,
          textboxes: prev.textboxes.filter((t) => !activeIds.includes(t.id)),
        }));
        setSelection(null);
        setSelectedTextboxIds([]);
      } else if (
        isObjMode &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 1.5 : 0.25;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        updateCfg((prev) => ({
          ...prev,
          textboxes: prev.textboxes.map((t) => {
            if (!activeIds.includes(t.id) || t.locked) return t;
            if (t.anchor === 'after_table') {
              return {
                ...t,
                xPct: Number(Math.max(0, Math.min(96, t.xPct + dx)).toFixed(2)),
                offsetYPx: Number(Math.max(0, Math.min(2000, (t.offsetYPx ?? 0) + dy * 4)).toFixed(1)),
              };
            }
            return {
              ...t,
              xPct: Number(Math.max(0, Math.min(96, t.xPct + dx)).toFixed(2)),
              yPct: Number(Math.max(0, Math.min(96, t.yPct + dy)).toFixed(2)),
            };
          }),
        }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, activeEditingTbId, selectedTextboxIds, handleUndo, handleRedo, handleConvertToTable, selection, updateCfg, copiedStyle, topMenuOpen, shortcutsOpen, preflightOpen, exportMenuOpen, templatesOpen]);

  // Update per-cell (single OR full multi-cell cellRange!), per-column, per-row, per-table, or per-region style override
  const handleUpdateElementStyle = useCallback(
    (
      kind: 'col' | 'row' | 'region' | 'cell' | 'table',
      id: string,
      patch: Partial<PrintElementStyle> | null
    ) => {
      updateCfg((prev) => {
        const key =
          kind === 'col'
            ? 'colStyles'
            : kind === 'row'
            ? 'rowStyles'
            : kind === 'cell'
            ? 'cellStyles'
            : kind === 'table'
            ? 'tableStyles'
            : 'regionStyles';
        const map = { ...((prev[key] as Record<string, PrintElementStyle> | undefined) || {}) };

        // When multiple custom cells are selected via drag / Shift+Click / multi-select, apply formatting to ALL of them!
        if (
          kind === 'cell' &&
          cellRange &&
          (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol)
        ) {
          for (let r = cellRange.startRow; r <= cellRange.endRow; r++) {
            for (let c = cellRange.startCol; c <= cellRange.endCol; c++) {
              const cellId = `t${cellRange.tableIdx}_r${r}_c${c}`;
              if (patch === null) {
                delete map[cellId];
              } else {
                map[cellId] = { ...(map[cellId] || {}), ...patch };
              }
            }
          }
          return { ...prev, [key]: map };
        }

        if (patch === null) {
          delete map[id];
        } else {
          map[id] = { ...(map[id] || {}), ...patch };
        }
        return { ...prev, [key]: map };
      });
    },
    [updateCfg, cellRange]
  );

  // TextBox CRUD
  const handleAddTextbox = useCallback(() => {
    const newTb = createDefaultTextbox(cfg.textboxes.length);
    updateCfg((prev) => ({ ...prev, textboxes: [...prev.textboxes, newTb] }));
    setSelection({ kind: 'textbox', id: newTb.id });
    setActiveTab('select');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
    showNotice('បានបន្ថែម TextBox — ចាប់ប៊ូតុង «ទាញ» ដើម្បីផ្លាស់ទី');
  }, [cfg.textboxes.length, updateCfg, showNotice]);

  const handleUpdateTextbox = useCallback(
    (id: string, patch: Partial<PrintTextboxObject>, commitHistory = true) => {
      updateCfg(
        (prev) => ({
          ...prev,
          textboxes: prev.textboxes.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }),
        commitHistory
      );
    },
    [updateCfg]
  );

  const handleApplyRichOrTextboxStyle = useCallback(
    (tb: PrintTextboxObject, patch: RichTextStylePatch) => {
      // 1. If text is highlighted inside the inline canvas editor, apply strictly to that range
      if (richSelectionMeta?.tbId === tb.id && richSelectionRef.current?.applyStyle(patch)) {
        return;
      }
      // 2. Otherwise apply to the whole TextBox while keeping all other mixed formats & spacer gaps intact
      const stripProps: Array<
        'color' | 'font-family' | 'font-size' | 'font-weight' | 'font-style' | 'text-decoration' | 'background-color'
      > = [];
      const wholePatch: Partial<PrintTextboxObject> = {};
      if (patch.fontFamily) {
        wholePatch.fontFamily = patch.fontFamily;
        stripProps.push('font-family');
      }
      if (typeof patch.fontSizePt === 'number') {
        wholePatch.fontSizePt = patch.fontSizePt;
        stripProps.push('font-size');
      }
      if (patch.color) {
        wholePatch.color = patch.color;
        stripProps.push('color');
      }
      if (typeof patch.bold === 'boolean') {
        wholePatch.bold = patch.bold;
        stripProps.push('font-weight');
      }
      if (typeof patch.italic === 'boolean') {
        wholePatch.italic = patch.italic;
        stripProps.push('font-style');
      }
      if (typeof patch.underline === 'boolean') {
        wholePatch.underline = patch.underline;
        stripProps.push('text-decoration');
      }
      if (typeof patch.strikethrough === 'boolean') {
        wholePatch.strikethrough = patch.strikethrough;
        stripProps.push('text-decoration');
      }
      if (tb.richHtml && stripProps.length > 0) {
        wholePatch.richHtml = stripInlineStylePropsFromHtml(tb.richHtml, stripProps);
      }
      handleUpdateTextbox(tb.id, wholePatch, true);
    },
    [richSelectionMeta?.tbId, handleUpdateTextbox]
  );

  const handleToggleCopyStyle = useCallback(() => {
    if (copiedStyle) {
      setCopiedStyle(null);
      return;
    }
    if (!selection) return;
    if (selection.kind === 'textbox') {
      const tb = cfg.textboxes.find((x) => x.id === selection.id);
      if (tb) {
        setCopiedStyle(extractTextboxStyleSnapshot(tb));
        showNotice('បានចម្លងម៉ូដ — ចុចលើ TextBox ឬក្រឡាផ្សេងដើម្បី Paste (Esc = បោះបង់)');
      }
      return;
    }
    const id =
      selection.kind === 'col'
        ? selection.colId
        : selection.kind === 'row'
        ? selection.rowId
        : selection.kind === 'cell'
        ? selection.cellKey
        : selection.kind === 'table'
        ? String(selection.tableIdx)
        : selection.id;
    const map =
      selection.kind === 'col'
        ? cfg.colStyles
        : selection.kind === 'row'
        ? cfg.rowStyles
        : selection.kind === 'cell'
        ? cfg.cellStyles
        : selection.kind === 'table'
        ? cfg.tableStyles
        : cfg.regionStyles;
    const st = map?.[id] || {};
    setCopiedStyle(extractElementStyleSnapshot(st));
    showNotice('បានចម្លងម៉ូដ — ចុចលើ TextBox ឬក្រឡាផ្សេងដើម្បី Paste (Esc = បោះបង់)');
  }, [copiedStyle, selection, cfg, showNotice]);

  const handleDuplicateTextbox = useCallback(
    (id: string) => {
      const src = cfg.textboxes.find((t) => t.id === id);
      if (!src) return;
      const copy: PrintTextboxObject = {
        ...src,
        id: `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        xPct: Math.min(82, src.xPct + 4),
        yPct: src.anchor === 'after_table' ? src.yPct : Math.min(145, src.yPct + 4),
        ...(src.anchor === 'after_table' ? { offsetYPx: (src.offsetYPx ?? 0) + 12 } : {}),
        zIndex: (src.zIndex || 10) + 1,
      };
      updateCfg((prev) => ({ ...prev, textboxes: [...prev.textboxes, copy] }));
      setSelection({ kind: 'textbox', id: copy.id });
    },
    [cfg.textboxes, updateCfg]
  );

  const handleDeleteTextbox = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        textboxes: prev.textboxes.filter((t) => t.id !== id),
      }));
      setSelection((sel) => (sel?.kind === 'textbox' && sel.id === id ? null : sel));
    },
    [updateCfg]
  );

  // ==================== R2 ELEMENTS HANDLERS ====================
  const handleAddElement = useCallback(
    (asset: PrintR2Asset, mode: 'normal' | 'full_frame' | 'inner_frame' = 'normal') => {
      const created = createElementObjectFromAsset(
        asset,
        cfg.elements || [],
        paperWidthMm,
        paperMinHeightMm,
        mode,
        {
          top: cfg.marginTopMm,
          right: cfg.marginRightMm,
          bottom: cfg.marginBottomMm,
          left: cfg.marginLeftMm,
        }
      );
      updateCfg((prev) => ({
        ...prev,
        elements: [...(prev.elements || []), created],
      }));
      setSelection({ kind: 'element', id: created.id, label: created.label });
      setSelectedTextboxIds([]);
      setActiveTab('select');
    },
    [
      cfg.elements,
      cfg.marginBottomMm,
      cfg.marginLeftMm,
      cfg.marginRightMm,
      cfg.marginTopMm,
      paperMinHeightMm,
      paperWidthMm,
      updateCfg,
    ]
  );

  const handleApplyFullFrame = useCallback(
    (asset: PrintR2Asset) => {
      updateCfg((prev) => {
        const remaining = (prev.elements || []).filter(
          (el) => !(el.wrapLayer === 'behind' && el.widthPct >= 98 && el.heightPct >= 98)
        );
        const created = createElementObjectFromAsset(
          asset,
          remaining,
          paperWidthMm,
          paperMinHeightMm,
          'full_frame',
          {
            top: prev.marginTopMm,
            right: prev.marginRightMm,
            bottom: prev.marginBottomMm,
            left: prev.marginLeftMm,
          }
        );
        return {
          ...prev,
          elements: [...remaining, created],
          honorRollConfig: prev.honorRollConfig
            ? { ...prev.honorRollConfig, frameMode: 'r2_only' }
            : prev.honorRollConfig,
        };
      });
    },
    [paperMinHeightMm, paperWidthMm, updateCfg]
  );

  const handleUpdateElement = useCallback(
    (id: string, patch: Partial<PrintElementObject>, commitHistory = true) => {
      updateCfg(
        (prev) => ({
          ...prev,
          elements: (prev.elements || []).map((el) => (el.id === id ? { ...el, ...patch } : el)),
        }),
        commitHistory
      );
    },
    [updateCfg]
  );

  const handleDuplicateElement = useCallback(
    (id: string) => {
      const src = (cfg.elements || []).find((x) => x.id === id);
      if (!src) return;
      const copy: PrintElementObject = {
        ...src,
        id: `el_obj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        xPct: Math.min(90, src.xPct + 3),
        yPct: Math.min(90, src.yPct + 3),
        locked: false,
      };
      updateCfg((prev) => ({
        ...prev,
        elements: [...(prev.elements || []), copy],
      }));
      setSelection({ kind: 'element', id: copy.id, label: copy.label });
    },
    [cfg.elements, updateCfg]
  );

  const handleDeleteElement = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        elements: (prev.elements || []).filter((el) => el.id !== id),
      }));
      setSelection((sel) => (sel?.kind === 'element' && sel.id === id ? null : sel));
    },
    [updateCfg]
  );

  const handleResetElement = useCallback(
    (id: string, scope: 'all' | 'pos' | 'size' | 'rot' | 'style' = 'all') => {
      updateCfg((prev) => ({
        ...prev,
        elements: (prev.elements || []).map((el) => {
          if (el.id !== id) return el;
          const next = { ...el };
          if (scope === 'all' || scope === 'pos') {
            next.xPct = el.defaultXPct ?? 35;
            next.yPct = el.defaultYPct ?? 20;
          }
          if (scope === 'all' || scope === 'size') {
            next.widthPct = el.defaultWidthPct ?? 25;
            next.heightPct = el.defaultHeightPct ?? 20;
          }
          if (scope === 'all' || scope === 'rot') {
            next.rotationDeg = 0;
            next.flipX = false;
            next.flipY = false;
          }
          if (scope === 'all' || scope === 'style') {
            next.opacity = 1;
            next.shadow = 'none';
            next.borderWidthPx = 0;
          }
          return next;
        }),
      }));
    },
    [updateCfg]
  );

  const handleToggleLockElement = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        elements: (prev.elements || []).map((el) =>
          el.id === id ? { ...el, locked: !el.locked } : el
        ),
      }));
    },
    [updateCfg]
  );

  const handleToggleHideElement = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        elements: (prev.elements || []).map((el) =>
          el.id === id ? { ...el, hidden: !el.hidden } : el
        ),
      }));
    },
    [updateCfg]
  );

  const handleToggleLayerElement = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        elements: (prev.elements || []).map((el) =>
          el.id === id
            ? { ...el, wrapLayer: el.wrapLayer === 'behind' ? 'front' : 'behind' }
            : el
        ),
      }));
    },
    [updateCfg]
  );

  const handleReorderElement = useCallback(
    (id: string, dir: 'forward' | 'backward') => {
      updateCfg((prev) => ({
        ...prev,
        elements: (prev.elements || []).map((el) =>
          el.id === id
            ? { ...el, zIndex: Math.max(1, Math.min(200, (el.zIndex ?? 25) + (dir === 'forward' ? 2 : -2))) }
            : el
        ),
      }));
    },
    [updateCfg]
  );

  const handleAnchorElementsToAfterTable = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      updateCfg((prev) => ({
        ...prev,
        elements: (prev.elements || []).map((el) =>
          idSet.has(el.id) && el.anchor !== 'after_table'
            ? { ...el, anchor: 'after_table', offsetYPx: el.offsetYPx ?? 12 }
            : el
        ),
      }));
    },
    [updateCfg]
  );

  const handleReorderChart = useCallback(
    (id: string, dir: 'forward' | 'backward') => {
      updateCfg((prev) => ({
        ...prev,
        charts: (prev.charts || []).map((ch) =>
          ch.id === id
            ? { ...ch, zIndex: Math.max(1, Math.min(200, (ch.zIndex ?? 16) + (dir === 'forward' ? 2 : -2))) }
            : ch
        ),
      }));
    },
    [updateCfg]
  );

  // ==================== INLINE SVG CHARTS HANDLERS ====================
  const handleAddChart = useCallback(
    (chart: PrintChartObject) => {
      const normalized = normalizePrintChart(chart);
      updateCfg((prev) => ({
        ...prev,
        charts: [...(prev.charts || []).slice(0, 19), normalized],
      }));
      setSelection({ kind: 'chart', id: normalized.id, label: normalized.title });
      setSelectedTextboxIds([]);
      setActiveTab('select');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileSheetOpen(true);
      }
      showNotice('បានបន្ថែមក្រាប SVG (ភ្ជាប់ក្រោមតារាង)');
    },
    [showNotice, updateCfg]
  );

  const handleUpdateChart = useCallback(
    (id: string, patch: Partial<PrintChartObject>, commitHistory = true) => {
      updateCfg(
        (prev) => ({
          ...prev,
          charts: (prev.charts || []).map((ch) => (ch.id === id ? { ...ch, ...patch } : ch)),
        }),
        commitHistory
      );
    },
    [updateCfg]
  );

  const handleDuplicateChart = useCallback(
    (id: string) => {
      const list = cfg.charts || [];
      if (list.length >= 20) {
        showNotice('អាចបន្ថែមក្រាបបានច្រើនបំផុត 20');
        return;
      }
      const src = list.find((c) => c.id === id);
      if (!src) return;
      const copy = normalizePrintChart({
        ...src,
        id: `cht_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        xPct: Math.min(80, src.xPct + 3),
        yPct: src.anchor === 'after_table' ? src.yPct : Math.min(140, src.yPct + 3),
        ...(src.anchor === 'after_table' ? { offsetYPx: (src.offsetYPx ?? 12) + 16 } : {}),
        locked: false,
        zIndex: (src.zIndex || 16) + 1,
      });
      updateCfg((prev) => ({ ...prev, charts: [...(prev.charts || []), copy] }));
      setSelection({ kind: 'chart', id: copy.id, label: copy.title });
    },
    [cfg.charts, showNotice, updateCfg]
  );

  const handleDeleteChart = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        charts: (prev.charts || []).filter((ch) => ch.id !== id),
      }));
      setSelection((sel) => (sel?.kind === 'chart' && sel.id === id ? null : sel));
    },
    [updateCfg]
  );

  const handleResetChart = useCallback(
    (id: string) => {
      handleUpdateChart(
        id,
        {
          xPct: 2,
          yPct: 68,
          widthPct: 48,
          heightPct: 24,
          offsetYPx: 12,
          rotationDeg: 0,
          opacity: 1,
        },
        true
      );
      showNotice('បាន Reset ទីតាំង និងទំហំក្រាប');
    },
    [handleUpdateChart, showNotice]
  );

  const handleToggleLockChart = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        charts: (prev.charts || []).map((ch) =>
          ch.id === id ? { ...ch, locked: !ch.locked } : ch
        ),
      }));
    },
    [updateCfg]
  );

  const handleToggleHideChart = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        charts: (prev.charts || []).map((ch) =>
          ch.id === id ? { ...ch, hidden: !ch.hidden } : ch
        ),
      }));
    },
    [updateCfg]
  );

  const handleToggleLayerChart = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        charts: (prev.charts || []).map((ch) =>
          ch.id === id
            ? { ...ch, wrapLayer: ch.wrapLayer === 'behind' ? 'front' : 'behind' }
            : ch
        ),
      }));
    },
    [updateCfg]
  );

  const handleToggleChartAnchor = useCallback(
    (id: string, nextAnchor: 'page' | 'after_table') => {
      updateCfg((prev) => ({
        ...prev,
        charts: (prev.charts || []).map((ch) => {
          if (ch.id !== id || ch.anchor === nextAnchor) return ch;
          return nextAnchor === 'after_table'
            ? { ...ch, anchor: 'after_table', offsetYPx: ch.offsetYPx ?? 12 }
            : { ...ch, anchor: 'page', yPct: Math.max(0, Math.min(82, ch.yPct || 68)) };
        }),
      }));
      showNotice(
        nextAnchor === 'after_table'
          ? 'បានភ្ជាប់ក្រាបនៅក្រោមតារាង'
          : 'បានប្ដូរក្រាបទៅភ្ជាប់លើទំព័រ'
      );
    },
    [showNotice, updateCfg]
  );

  const handleAnchorChartsToAfterTable = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      updateCfg((prev) => ({
        ...prev,
        charts: (prev.charts || []).map((ch) =>
          idSet.has(ch.id) && ch.anchor !== 'after_table'
            ? { ...ch, anchor: 'after_table', offsetYPx: ch.offsetYPx ?? 12 }
            : ch
        ),
      }));
    },
    [updateCfg]
  );

  const handleBatchUpdateTextboxes = useCallback(
    (updates: Array<{ id: string; patch: Partial<PrintTextboxObject> }>, commitHistory = true) => {
      const map = new Map(updates.map((u) => [u.id, u.patch]));
      updateCfg(
        (prev) => ({
          ...prev,
          textboxes: prev.textboxes.map((t) => {
            const p = map.get(t.id);
            return p ? { ...t, ...p } : t;
          }),
        }),
        commitHistory
      );
    },
    [updateCfg]
  );

  const handleReorderTextbox = useCallback(
    (id: string, dir: 'front' | 'forward' | 'backward' | 'back') => {
      updateCfg((prev) => {
        const sorted = [...prev.textboxes].sort((a, b) => (a.zIndex || 10) - (b.zIndex || 10));
        const idx = sorted.findIndex((t) => t.id === id);
        if (idx === -1) return prev;
        if (dir === 'front') {
          const maxZ = sorted[sorted.length - 1]?.zIndex || 10;
          return { ...prev, textboxes: prev.textboxes.map((t) => (t.id === id ? { ...t, zIndex: maxZ + 1 } : t)) };
        }
        if (dir === 'back') {
          const minZ = sorted[0]?.zIndex || 10;
          return { ...prev, textboxes: prev.textboxes.map((t) => (t.id === id ? { ...t, zIndex: Math.max(1, minZ - 1) } : t)) };
        }
        const swapIdx = dir === 'forward' ? idx + 1 : idx - 1;
        if (swapIdx < 0 || swapIdx >= sorted.length) return prev;
        const a = sorted[idx];
        const b = sorted[swapIdx];
        const zA = a.zIndex || 10;
        const zB = b.zIndex || 10;
        return {
          ...prev,
          textboxes: prev.textboxes.map((t) => {
            if (t.id === a.id) return { ...t, zIndex: zB === zA ? (dir === 'forward' ? zA + 1 : Math.max(1, zA - 1)) : zB };
            if (t.id === b.id) return { ...t, zIndex: zA };
            return t;
          }),
        };
      });
    },
    [updateCfg]
  );

  const handleAlignSelectedTextboxes = useCallback(
    (mode: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'dist_h' | 'dist_v') => {
      const ids = selectedTextboxIds;
      if (ids.length < 2) return;
      updateCfg((prev) => {
        const items = prev.textboxes.filter((t) => ids.includes(t.id) && !t.locked);
        if (items.length < 2) return prev;
        const minX = Math.min(...items.map((t) => t.xPct));
        const maxR = Math.max(...items.map((t) => t.xPct + t.widthPct));
        const midX = (minX + maxR) / 2;
        const minY = Math.min(...items.map((t) => t.yPct));
        const maxY = Math.max(...items.map((t) => t.yPct));
        const midY = (minY + maxY) / 2;

        const nextPos = new Map<string, { xPct?: number; yPct?: number }>();
        if (mode === 'left') items.forEach((t) => nextPos.set(t.id, { xPct: minX }));
        else if (mode === 'right') items.forEach((t) => nextPos.set(t.id, { xPct: Math.max(0, maxR - t.widthPct) }));
        else if (mode === 'center') items.forEach((t) => nextPos.set(t.id, { xPct: Math.max(0, midX - t.widthPct / 2) }));
        else if (mode === 'top') items.forEach((t) => nextPos.set(t.id, { yPct: minY }));
        else if (mode === 'bottom') items.forEach((t) => nextPos.set(t.id, { yPct: maxY }));
        else if (mode === 'middle') items.forEach((t) => nextPos.set(t.id, { yPct: midY }));
        else if (mode === 'dist_h' && items.length >= 3) {
          const sorted = [...items].sort((a, b) => a.xPct - b.xPct);
          const span = sorted[sorted.length - 1].xPct - sorted[0].xPct;
          const step = span / (sorted.length - 1);
          sorted.forEach((t, i) => nextPos.set(t.id, { xPct: Number((sorted[0].xPct + step * i).toFixed(2)) }));
        } else if (mode === 'dist_v' && items.length >= 3) {
          const sorted = [...items].sort((a, b) => a.yPct - b.yPct);
          const span = sorted[sorted.length - 1].yPct - sorted[0].yPct;
          const step = span / (sorted.length - 1);
          sorted.forEach((t, i) => nextPos.set(t.id, { yPct: Number((sorted[0].yPct + step * i).toFixed(2)) }));
        }

        return {
          ...prev,
          textboxes: prev.textboxes.map((t) => {
            const p = nextPos.get(t.id);
            return p ? { ...t, ...p } : t;
          }),
        };
      });
      showNotice('បានតម្រឹម TextBox ទាំងអស់រួចរាល់');
    },
    [selectedTextboxIds, updateCfg, showNotice]
  );

  const handleToggleGroupTextboxes = useCallback(() => {
    if (selectedTextboxIds.length < 2) return;
    updateCfg((prev) => {
      const items = prev.textboxes.filter((t) => selectedTextboxIds.includes(t.id));
      const allGrouped = items.length > 0 && items.every((t) => t.groupId && t.groupId === items[0].groupId);
      const gid = allGrouped ? undefined : `grp_${Date.now()}`;
      return {
        ...prev,
        textboxes: prev.textboxes.map((t) => (selectedTextboxIds.includes(t.id) ? { ...t, groupId: gid } : t)),
      };
    });
    showNotice('បាន Group / Ungroup TextBox');
  }, [selectedTextboxIds, updateCfg, showNotice]);

  // Merge built-in school/date/teacher fields + caller report liveData + user customVars
  const liveFields = useMemo(
    () => buildBaseLiveDataFields(cfg, settings, liveData),
    [cfg, settings, liveData]
  );
  const liveMap = useMemo(() => {
    const map: Record<string, string> = {};
    liveFields.forEach((f) => {
      map[f.key] = f.value;
    });
    return map;
  }, [liveFields]);

  // Resolve {{tokens}} inside header/title/subtitle passed to the document renderer unless viewing raw tags on screen.
  // Declared BEFORE `if (!open) return null` to satisfy React Rules of Hooks (fixes React error #310).
  const shouldResolveText = exportingPng || !showRawTokens;
  const resolvedCfg: GlobalPrintConfig = useMemo(() => {
    if (!shouldResolveText) return cfg;
    return {
      ...cfg,
      customTitle: resolveLiveTokens(cfg.customTitle, liveMap),
      customSubtitle: resolveLiveTokens(cfg.customSubtitle, liveMap),
      deptLine1: resolveLiveTokens(cfg.deptLine1, liveMap),
      deptLine2: resolveLiveTokens(cfg.deptLine2, liveMap),
      schoolLine3: resolveLiveTokens(cfg.schoolLine3, liveMap),
    };
  }, [cfg, liveMap, shouldResolveText]);

  const handleToggleLockTextbox = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        textboxes: prev.textboxes.map((t) => (t.id === id ? { ...t, locked: !t.locked } : t)),
      }));
    },
    [updateCfg]
  );

  const handleToggleHideTextbox = useCallback(
    (id: string) => {
      updateCfg((prev) => ({
        ...prev,
        textboxes: prev.textboxes.map((t) => (t.id === id ? { ...t, hidden: !t.hidden } : t)),
      }));
    },
    [updateCfg]
  );

  const handleSplitTextbox = useCallback(
    (
      id: string,
      mode: 'lines' | 'paragraphs' | 'words' | 'delimiter',
      delimiter?: string,
      layout?: 'vertical' | 'horizontal'
    ) => {
      const src = cfg.textboxes.find((t) => t.id === id);
      if (!src) return;
      const maxZ = cfg.textboxes.reduce((m, t) => Math.max(m, t.zIndex || 10), 10);
      const pieces =
        mode === 'lines'
          ? captureSplitTextboxLines(paperRef.current, src, maxZ)
          : splitTextboxObjects(src, mode, { delimiter, layout, existingMaxZ: maxZ });
      if (!pieces) {
        showNotice('មិនអាចបំបែកបានទេ (មានតិចជាង ២ ផ្នែក)');
        return;
      }
      updateCfg((prev) => ({
        ...prev,
        textboxes: [...prev.textboxes.filter((t) => t.id !== id), ...pieces],
      }));
      setSelection({ kind: 'textbox', id: pieces[0].id });
      showNotice(`បានបំបែកជួរជា ${pieces.length} ប្រអប់តូចៗ (នៅទីតាំងដើម)`);
    },
    [cfg.textboxes, updateCfg, showNotice]
  );

  const handleInjectToken = useCallback(
    (tokenKey: string, target: 'new_box' | 'selected_box' | 'title' | 'subtitle') => {
      const token = `{{${tokenKey}}}`;
      if (target === 'title') {
        patchCfg({ customTitle: `${cfg.customTitle}${cfg.customTitle ? ' ' : ''}${token}` });
        showNotice(`បានបញ្ចូល ${token} ក្នុងចំណងជើង`);
        return;
      }
      if (target === 'subtitle') {
        patchCfg({ customSubtitle: `${cfg.customSubtitle}${cfg.customSubtitle ? ' ' : ''}${token}` });
        showNotice(`បានបញ្ចូល ${token} ក្នុងចំណងជើងរង`);
        return;
      }
      if (target === 'selected_box' && selection?.kind === 'textbox') {
        // 1) If user is actively editing this TextBox with a live caret, insert right at the caret!
        if (
          richSelectionRef.current?.tbId === selection.id &&
          richSelectionRef.current.insertTokenAtCaret?.(token)
        ) {
          showNotice(`បានបញ្ចូល ${token} ត្រង់ Cursor`);
          return;
        }
        // 2) Otherwise safely append into BOTH richHtml (preserving mixed fonts/colors/spacers!) AND plain text
        updateCfg((prev) => ({
          ...prev,
          textboxes: prev.textboxes.map((t) => {
            if (t.id !== selection.id) return t;
            const sep = t.text && !t.text.endsWith(' ') && !t.text.endsWith('\n') ? ' ' : '';
            const nextText = `${t.text}${sep}${token}`;
            const nextRichHtml = t.richHtml
              ? `${t.richHtml}${sep ? ' ' : ''}<span>${escapeHtml(token)}</span>`
              : undefined;
            return {
              ...t,
              text: nextText,
              ...(nextRichHtml !== undefined ? { richHtml: nextRichHtml } : {}),
            };
          }),
        }));
        showNotice(`បានបញ្ចូល ${token} ក្នុង TextBox`);
        return;
      }
      const fieldMeta = liveFields.find((f) => f.key === tokenKey);
      const newTb = createDefaultTextbox(cfg.textboxes.length, {
        label: fieldMeta?.label || tokenKey,
        text: fieldMeta ? `${fieldMeta.label}៖ ${token}` : token,
        fontSizePt: Math.max(8.5, cfg.bodySizePt),
        widthPct: 34,
        align: 'left',
      });
      updateCfg((prev) => ({ ...prev, textboxes: [...prev.textboxes, newTb] }));
      setSelection({ kind: 'textbox', id: newTb.id });
      showNotice(`បានបង្កើត TextBox ទិន្នន័យរស់ ${token}`);
    },
    [cfg.customTitle, cfg.customSubtitle, cfg.textboxes.length, cfg.bodySizePt, selection, liveFields, patchCfg, updateCfg, showNotice]
  );

  const handleInjectSummaryPreset = useCallback(
    (splitLines: boolean) => {
      const has = (k: string) => Object.prototype.hasOwnProperty.call(liveMap, k);
      const lines: string[] = [];
      if (has('total_students')) {
        lines.push(
          has('female_students')
            ? '~ បញ្ចប់បញ្ជីត្រឹមចំនួន {{total_students}}នាក់ ក្នុងនោះ ស្រីចំនួន {{female_students}}នាក់ ។'
            : '~ សិស្សសរុប៖ {{total_students}} នាក់'
        );
      }
      if (has('grade_a')) {
        lines.push('~ និទ្ទេសA ៖ {{grade_a}} នាក់ (ស្រី {{grade_a_female}})');
        lines.push('~ និទ្ទេសB ៖ {{grade_b}} នាក់ (ស្រី {{grade_b_female}})');
        lines.push('~ និទ្ទេសC ៖ {{grade_c}} នាក់ (ស្រី {{grade_c_female}})');
        lines.push('~ និទ្ទេសD ៖ {{grade_d}} នាក់ (ស្រី {{grade_d_female}})');
        lines.push('~ និទ្ទេសE ៖ {{grade_e}} នាក់ (ស្រី {{grade_e_female}})');
        lines.push('~ និទ្ទេសF ៖ {{grade_f}} នាក់ (ស្រី {{grade_f_female}})');
      }
      if (has('passed_total')) {
        lines.push('~ ជាប់ ៖ {{passed_total}} នាក់ (ស្រី {{passed_female}}) {{pass_rate}}');
      }
      if (has('failed_total')) {
        lines.push('~ ធ្លាក់ ៖ {{failed_total}} នាក់ (ស្រី {{failed_female}}) {{fail_rate}}');
      }
      if (lines.length === 0) return;

      const baseBox = createDefaultTextbox(cfg.textboxes.length, {
        label: 'សង្ខេបស្ថិតិរស់',
        text: lines.join('\n'),
        xPct: 5,
        yPct: 72,
        widthPct: 42,
        fontFamily: cfg.bodyFont,
        fontSizePt: cfg.bodySizePt,
        align: 'left',
        lineHeight: 1.5,
      });

      if (!splitLines) {
        updateCfg((prev) => ({ ...prev, textboxes: [...prev.textboxes, baseBox] }));
        setSelection({ kind: 'textbox', id: baseBox.id });
        showNotice('បានបញ្ចូលប្លុកស្ថិតិរស់ ១');
        return;
      }

      const maxZ = cfg.textboxes.reduce((m, t) => Math.max(m, t.zIndex || 10), 10);
      const pieces = splitTextboxObjects(baseBox, 'lines', { layout: 'vertical', existingMaxZ: maxZ });
      const created = pieces || [baseBox];
      updateCfg((prev) => ({ ...prev, textboxes: [...prev.textboxes, ...created] }));
      setSelection({ kind: 'textbox', id: created[0].id });
      showNotice(`បានបង្កើត ${created.length} TextBox ស្ថិតិរស់ដាច់ដោយឡែក`);
    },
    [liveMap, cfg.textboxes, cfg.bodyFont, cfg.bodySizePt, updateCfg, showNotice]
  );

  const handleDetachRegion = useCallback(
    (regionId: PrintRegionId, splitLines = false) => {
      const maxZ = cfg.textboxes.reduce((m, t) => Math.max(m, t.zIndex || 10), 10);
      const measured = captureRegionAsTextboxes(
        paperRef.current,
        regionId,
        cfg,
        maxZ,
        effectiveContentZoom,
        liveMap
      );

      let newBoxes: PrintTextboxObject[] = [];
      if (splitLines && measured.lineBoxes.length > 0) {
        newBoxes = measured.lineBoxes;
      } else if (measured.wholeBox) {
        newBoxes = [measured.wholeBox];
      } else {
        const liveKeys = new Set(Object.keys(liveMap));
        newBoxes = buildDetachedRegionTextboxes(regionId, cfg, cfg.textboxes.length, liveKeys);
      }

      if (newBoxes.length === 0) return;

      updateCfg((prev) => ({
        ...prev,
        regionStyles: {
          ...(prev.regionStyles || {}),
          // Use `detached: true` (`visibility: hidden`) so the original layout slot stays 100% reserved!
          [regionId]: { ...(prev.regionStyles?.[regionId] || {}), detached: true, hidden: false },
        },
        textboxes: [...prev.textboxes, ...newBoxes],
      }));
      setSelection({ kind: 'textbox', id: newBoxes[0].id });
      setActiveTab('select');
      const liveHint = measured.tokenizedCount > 0 ? ` • ភ្ជាប់ទិន្នន័យរស់ ${measured.tokenizedCount} ចំណុច` : '';
      showNotice(
        newBoxes.length > 1
          ? `បានបំបែកជួរជា ${newBoxes.length} ប្រអប់តូចៗ${liveHint}`
          : `បានដោះជា TextBox សេរី (រក្សា Format${liveHint})`
      );
    },
    [liveMap, cfg, effectiveContentZoom, updateCfg, showNotice]
  );

  const handleAnchorTextboxesToAfterTable = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      const paperEl = paperRef.current;
      const paperRect = paperEl?.getBoundingClientRect();
      const shellEl = paperEl?.querySelector('.ks-a4-content-shell') as HTMLElement | null;
      const shellRect = shellEl ? shellEl.getBoundingClientRect() : paperRect;
      const previewScale =
        paperEl && paperRect ? paperRect.width / Math.max(paperEl.offsetWidth || 1, 1) || 1 : 1;
      const footerGridEl =
        paperEl?.querySelector('[data-ks-region="footer_principal"]')?.parentElement ||
        paperEl?.querySelector('[data-ks-region="footer_teacher"]')?.parentElement ||
        paperEl?.querySelector('[data-ks-region="footer_summary"]')?.parentElement;
      const footerTopPx = footerGridEl ? footerGridEl.getBoundingClientRect().top : undefined;

      // Also track top of the earliest converted textbox so standalone boxes keep relative spacing
      let fallbackMinTopPx = Infinity;
      if (footerTopPx === undefined && paperEl) {
        ids.forEach((id) => {
          const el = paperEl.querySelector(`[data-ks-textbox="${id}"]`) as HTMLElement | null;
          if (!el) return;
          const t = el.getBoundingClientRect().top;
          if (t < fallbackMinTopPx) fallbackMinTopPx = t;
        });
      }

      updateCfg((prev) => ({
        ...prev,
        textboxes: prev.textboxes.map((tb) => {
          if (!idSet.has(tb.id) || tb.anchor === 'after_table') return tb;
          const inferredSource = inferFooterSourceRegion(tb);
          let nextX = tb.xPct;
          let nextW = tb.widthPct;
          let nextOffsetY = 8;

          const tbEl = paperEl?.querySelector(`[data-ks-textbox="${tb.id}"]`) as HTMLElement | null;
          if (tbEl && shellRect && shellRect.width > 0) {
            const tbRect = tbEl.getBoundingClientRect();
            nextX = Math.max(0, Math.min(96, Number((((tbRect.left - shellRect.left) / shellRect.width) * 100).toFixed(2))));
            nextW = Math.max(6, Math.min(100 - nextX, Number(((tbRect.width / shellRect.width) * 100).toFixed(2))));
            if (typeof footerTopPx === 'number') {
              nextOffsetY = Math.max(0, Number(((tbRect.top - footerTopPx) / previewScale).toFixed(1)));
            } else if (Number.isFinite(fallbackMinTopPx)) {
              nextOffsetY = Math.max(0, Number(((tbRect.top - fallbackMinTopPx) / previewScale + 8).toFixed(1)));
            }
          }

          return {
            ...tb,
            anchor: 'after_table' as const,
            offsetYPx: nextOffsetY,
            xPct: nextX,
            widthPct: nextW,
            ...(inferredSource ? { sourceRegion: inferredSource } : {}),
          };
        }),
      }));
      showNotice(
        ids.length > 1
          ? `បានភ្ជាប់ ${ids.length} ប្រអប់អត្ថបទនៅក្រោមតារាង`
          : 'បានភ្ជាប់ប្រអប់អត្ថបទនៅក្រោមតារាង'
      );
    },
    [updateCfg, showNotice]
  );

  const handleToggleTextboxAnchor = useCallback(
    (id: string, nextAnchor: 'page' | 'after_table') => {
      const tb = cfg.textboxes.find((x) => x.id === id);
      if (!tb) return;
      if (nextAnchor === 'after_table') {
        if (tb.anchor === 'after_table') return;
        handleAnchorTextboxesToAfterTable([id]);
        return;
      }
      if (tb.anchor !== 'after_table') return;
      const paperEl = paperRef.current;
      const paperRect = paperEl?.getBoundingClientRect();
      const tbEl = paperEl?.querySelector(`[data-ks-textbox="${id}"]`) as HTMLElement | null;
      let nextX = tb.xPct;
      let nextY = tb.yPct;
      let nextW = tb.widthPct;
      if (tbEl && paperRect && paperRect.width > 0 && paperRect.height > 0) {
        const tbRect = tbEl.getBoundingClientRect();
        nextX = Math.max(0, Math.min(120, Number((((tbRect.left - paperRect.left) / paperRect.width) * 100).toFixed(2))));
        nextY = Math.max(0, Math.min(148, Number((((tbRect.top - paperRect.top) / paperRect.height) * 100).toFixed(2))));
        nextW = Math.max(6, Math.min(100, Number(((tbRect.width / paperRect.width) * 100).toFixed(2))));
      }
      updateCfg((prev) => ({
        ...prev,
        textboxes: prev.textboxes.map((x) =>
          x.id === id
            ? {
                ...x,
                anchor: 'page' as const,
                offsetYPx: undefined,
                xPct: nextX,
                yPct: nextY,
                widthPct: nextW,
              }
            : x
        ),
      }));
      showNotice('បានប្ដូរទៅភ្ជាប់លើទំព័រ');
    },
    [cfg.textboxes, handleAnchorTextboxesToAfterTable, updateCfg, showNotice]
  );

  const handleRestoreRegion = useCallback(
    (regionId: PrintRegionId) => {
      updateCfg((prev) => {
        const nextRegions = { ...(prev.regionStyles || {}) };
        if (nextRegions[regionId]) {
          nextRegions[regionId] = { ...nextRegions[regionId], hidden: false, detached: false };
        }
        return { ...prev, regionStyles: nextRegions };
      });
      showNotice('បានស្ដារតំបន់ដើមឡើងវិញ');
    },
    [updateCfg, showNotice]
  );

  const handleChangeCustomVars = useCallback(
    (vars: PrintCustomVar[]) => {
      patchCfg({ customVars: vars });
    },
    [patchCfg]
  );

  // Helper to resolve exact table/row/col coordinates (handles injected & bottom rows accurately!)
  const resolveCellCoords = (target: HTMLElement | null) => {
    if (!target || target.closest('[data-ks-textbox]') || target.closest('.ks-editor-chrome')) return null;
    const cell = target.closest('th, td') as HTMLTableCellElement | null;
    if (!cell || cell.isContentEditable) return null;
    const tr = cell.closest('tr') as HTMLTableRowElement | null;
    const tbl = cell.closest('table') as HTMLTableElement | null;
    if (!tr || !tbl) return null;
    const tIdx = Number(tbl.getAttribute('data-ks-auto-table') || 0);
    const allRows = Array.from(tbl.querySelectorAll('tr'));
    const rIdx = Math.max(0, allRows.indexOf(tr));
    const cIdx = cell.cellIndex;
    return { cell, tr, tbl, tIdx, rIdx, cIdx };
  };

  // Pointer drag start on table cells (like Google Sheets / Excel drag-to-select range!)
  const handlePaperPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const hit = resolveCellCoords(e.target as HTMLElement | null);
    if (!hit) return;

    // Prevent native blue browser text highlight when Shift/Ctrl-clicking or dragging across cells
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
    }

    cellDragRef.current = {
      active: true,
      tableIdx: hit.tIdx,
      startRow: hit.rIdx,
      startCol: hit.cIdx,
      moved: false,
      tableEl: hit.tbl,
    };
  };

  const handlePaperPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = cellDragRef.current;
    if (!d || !d.active) return;
    const elUnder = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const hit = resolveCellCoords(elUnder);
    if (!hit || hit.tIdx !== d.tableIdx) return;

    if (hit.rIdx !== d.startRow || hit.cIdx !== d.startCol) {
      if (!d.moved) {
        d.moved = true;
        d.tableEl?.classList.add('ks-table-dragging');
        window.getSelection()?.removeAllRanges();
      }
      anchorCellRef.current = { tableIdx: d.tableIdx, row: d.startRow, col: d.startCol };
      const minR = Math.min(d.startRow, hit.rIdx);
      const maxR = Math.max(d.startRow, hit.rIdx);
      const minC = Math.min(d.startCol, hit.cIdx);
      const maxC = Math.max(d.startCol, hit.cIdx);
      const rCount = maxR - minR + 1;
      const cCount = maxC - minC + 1;
      setCellRange({
        tableIdx: d.tableIdx,
        startRow: minR,
        endRow: maxR,
        startCol: minC,
        endCol: maxC,
      });
      // Keep selection synced to the custom cell range so Canva Toolbar & Inspector format ALL selected cells!
      setSelection({
        kind: 'cell',
        tableIdx: d.tableIdx,
        rowIndex: minR,
        colIndex: minC,
        cellKey: `t${d.tableIdx}_r${minR}_c${minC}`,
        label: `${rCount}×${cCount} (${rCount * cCount} ប្រអប់)`,
        colIdFallback: `t${d.tableIdx}_c${minC}`,
        colLabelFallback: `ជួរឈរទី ${minC + 1}`,
        rowIdFallback: `t${d.tableIdx}_r${minR}`,
        rowLabelFallback: `ជួរដេកទី ${minR + 1}`,
      });
    }
  };

  // Paper click delegation (select ANY region, column, row, or multi-cell range across ALL report components)
  const handlePaperClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (justDraggedRangeRef.current) {
      justDraggedRangeRef.current = false;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (!target || target.closest('[data-ks-textbox]') || target.closest('.ks-editor-chrome')) {
      return;
    }

    const hit = resolveCellCoords(target);
    if (hit) {
      const { cell, tr, tbl, tIdx, rIdx, cIdx } = hit;
      const explicitColId = cell.getAttribute('data-ks-col-id');
      const explicitColLabel = cell.getAttribute('data-ks-col-label');
      const explicitRowId = tr.getAttribute('data-ks-row-id');
      const explicitRowLabel = tr.getAttribute('data-ks-row-label');

      const colId = explicitColId || `t${tIdx}_c${cIdx}`;
      const rowId = explicitRowId || `t${tIdx}_r${rIdx}`;

      // Paint Roller Paste Style onto clicked cell/col/row!
      if (copiedStyle) {
        const patch = snapshotToElementStylePatch(copiedStyle);
        if (cell.tagName === 'TH') {
          handleUpdateElementStyle('col', colId, patch);
        } else {
          handleUpdateElementStyle('cell', `t${tIdx}_r${rIdx}_c${cIdx}`, patch);
        }
        setCopiedStyle(null);
        showNotice('បាន Paste ម៉ូដរួចរាល់!');
        return;
      }

      let colLabel = explicitColLabel || '';
      if (!colLabel) {
        const thMatch = tbl.querySelector(`thead tr > *:nth-child(${cIdx + 1})`);
        colLabel = (thMatch?.textContent || '').trim().slice(0, 28) || `ជួរឈរទី ${cIdx + 1}`;
      }
      const rowLabel = explicitRowLabel || `ជួរដេកទី ${rIdx + 1}`;

      const preferRow = cell.getAttribute('data-ks-row-select') === '1' || (cell.tagName === 'TD' && cIdx === 0);

      // Multi-cell rectangle via Shift+Click, Ctrl/Cmd+Click, OR Mobile/Touch Multi-Select Mode!
      const extendSelection = (e.shiftKey || e.ctrlKey || e.metaKey || multiSelectMode) && anchorCellRef.current && anchorCellRef.current.tableIdx === tIdx;
      if (extendSelection && anchorCellRef.current) {
        window.getSelection()?.removeAllRanges();
        const a = anchorCellRef.current;
        const minR = Math.min(a.row, rIdx);
        const maxR = Math.max(a.row, rIdx);
        const minC = Math.min(a.col, cIdx);
        const maxC = Math.max(a.col, cIdx);
        const rows = maxR - minR + 1;
        const cols = maxC - minC + 1;
        setCellRange({
          tableIdx: tIdx,
          startRow: minR,
          endRow: maxR,
          startCol: minC,
          endCol: maxC,
        });
        setSelection({
          kind: 'cell',
          tableIdx: tIdx,
          rowIndex: minR,
          colIndex: minC,
          cellKey: `t${tIdx}_r${minR}_c${minC}`,
          label: `${rows}×${cols} (${rows * cols} ប្រអប់)`,
          colIdFallback: `t${tIdx}_c${minC}`,
          colLabelFallback: colLabel || `ជួរឈរទី ${minC + 1}`,
          rowIdFallback: `t${tIdx}_r${minR}`,
          rowLabelFallback: rowLabel || `ជួរដេកទី ${minR + 1}`,
        });
        showNotice(`បានជ្រើស ${rows}×${cols} (${rows * cols} ប្រអប់) — កែម៉ូដនៅរបារខាងលើ ឬ Merge/Group!`);
        return;
      }

      anchorCellRef.current = { tableIdx: tIdx, row: rIdx, col: cIdx };
      setCellRange({ tableIdx: tIdx, startRow: rIdx, endRow: rIdx, startCol: cIdx, endCol: cIdx });

      if (multiSelectMode) {
        setSelection({
          kind: 'cell',
          tableIdx: tIdx,
          rowIndex: rIdx,
          colIndex: cIdx,
          cellKey: `t${tIdx}_r${rIdx}_c${cIdx}`,
          label: `ក្រឡា R${rIdx + 1}:C${cIdx + 1}`,
          colIdFallback: colId || `t${tIdx}_c${cIdx}`,
          colLabelFallback: colLabel || `ជួរឈរទី ${cIdx + 1}`,
          rowIdFallback: rowId || `t${tIdx}_r${rIdx}`,
          rowLabelFallback: rowLabel || `ជួរដេកទី ${rIdx + 1}`,
        });
        setActiveTab('table');
        showNotice(`បានជ្រើសចំណុចចាប់ផ្ដើម R${rIdx + 1}:C${cIdx + 1} — ចុចប្រអប់ទី ២`);
        return;
      }

      if (cell.tagName === 'TH') {
        setSelection({
          kind: 'col',
          colId,
          tableIdx: tIdx,
          colIndex: cIdx,
          label: colLabel,
          rowIdFallback: rowId,
          rowIndexFallback: rIdx,
          rowLabelFallback: rowLabel,
        });
      } else if (preferRow) {
        setSelection({
          kind: 'row',
          rowId,
          tableIdx: tIdx,
          rowIndex: rIdx,
          label: rowLabel,
          colIdFallback: colId,
          colIndexFallback: cIdx,
          colLabelFallback: colLabel,
        });
      } else {
        setSelection({
          kind: 'cell',
          cellKey: `t${tIdx}_r${rIdx}_c${cIdx}`,
          tableIdx: tIdx,
          rowIndex: rIdx,
          colIndex: cIdx,
          label: `ក្រឡា R${rIdx + 1}:C${cIdx + 1} (${colLabel})`,
          colIdFallback: colId,
          colLabelFallback: colLabel,
          rowIdFallback: rowId,
          rowLabelFallback: rowLabel,
        });
      }
      setActiveTab('select');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileSheetOpen(true);
      }
      return;
    }

    const reg = target.closest('[data-ks-region]') as HTMLElement | null;
    if (reg) {
      const regId = reg.getAttribute('data-ks-region') as
        | 'dept'
        | 'motto'
        | 'title'
        | 'subtitle'
        | 'footer_summary'
        | 'footer_principal'
        | 'footer_teacher';
      const regLabel = reg.getAttribute('data-ks-region-label') || regId;
      if (copiedStyle) {
        handleUpdateElementStyle('region', regId, snapshotToElementStylePatch(copiedStyle));
        setCopiedStyle(null);
        showNotice('បាន Paste ម៉ូដលើតំបន់នេះរួចរាល់!');
        return;
      }
      setSelection({ kind: 'region', id: regId, label: regLabel });
      setActiveTab('select');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileSheetOpen(true);
      }
      return;
    }

    setSelection(null);
    setCellRange(null);
  };

  // Right-click context menu on any table cell (Google Sheets fast structural actions)
  const handlePaperContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target || target.closest('[data-ks-textbox]') || target.closest('.ks-editor-chrome')) return;
    const cell = target.closest('th, td') as HTMLTableCellElement | null;
    if (!cell) return;
    const tr = cell.closest('tr') as HTMLTableRowElement | null;
    const tbl = cell.closest('table') as HTMLTableElement | null;
    if (!tr || !tbl) return;

    e.preventDefault();
    const tIdx = Number(tbl.getAttribute('data-ks-auto-table') || 0);
    const rIdx = Number(tr.getAttribute('data-ks-auto-row') || 0);
    const cIdx = cell.cellIndex;
    const colId = cell.getAttribute('data-ks-col-id') || `t${tIdx}_c${cIdx}`;
    const rowId = tr.getAttribute('data-ks-row-id') || `t${tIdx}_r${rIdx}`;
    const thMatch = tbl.querySelector(`thead tr > *:nth-child(${cIdx + 1})`);
    const colLabel =
      cell.getAttribute('data-ks-col-label') ||
      (thMatch?.textContent || '').trim().slice(0, 24) ||
      `ជួរឈរទី ${cIdx + 1}`;
    const rowLabel = tr.getAttribute('data-ks-row-label') || `ជួរដេកទី ${rIdx + 1}`;

    setTableCtxMenu({
      x: e.clientX,
      y: e.clientY,
      tableIdx: tIdx,
      rowIndex: rIdx,
      colIndex: cIdx,
      colId,
      rowId,
      colLabel,
      rowLabel,
    });
  };

  const handleTableContextAction = (
    action:
      | 'insert_row_above'
      | 'insert_row_below'
      | 'insert_col_left'
      | 'insert_col_right'
      | 'clear_row'
      | 'clear_col'
      | 'hide_row'
      | 'hide_col'
      | 'delete_row'
      | 'delete_col'
      | 'fit_col'
      | 'merge_cells'
  ) => {
    if (!tableCtxMenu) return;
    const m = tableCtxMenu;
    switch (action) {
      case 'insert_row_above':
        handleInsertRows('above', 1, { tableIdx: m.tableIdx, rowIndex: m.rowIndex });
        break;
      case 'insert_row_below':
        handleInsertRows('below', 1, { tableIdx: m.tableIdx, rowIndex: m.rowIndex });
        break;
      case 'insert_col_left':
        handleInsertCols('left', 1, { tableIdx: m.tableIdx, colIndex: m.colIndex });
        break;
      case 'insert_col_right':
        handleInsertCols('right', 1, { tableIdx: m.tableIdx, colIndex: m.colIndex });
        break;
      case 'fit_col':
        handleFitColumnToData({ tableIdx: m.tableIdx, colIndex: m.colIndex, colId: m.colId });
        break;
      case 'merge_cells':
        handleMergeSelectedCells();
        break;
      case 'clear_row':
        updateCfg((prev) => ({
          ...prev,
          tableSheet: {
            ...(prev.tableSheet || {}),
            clearedRows: Array.from(new Set([...(prev.tableSheet?.clearedRows || []), `t${m.tableIdx}_r${m.rowIndex}`])),
          },
        }));
        showNotice(`បានសម្អាតទិន្នន័យ${m.rowLabel}`);
        break;
      case 'clear_col':
        updateCfg((prev) => ({
          ...prev,
          tableSheet: {
            ...(prev.tableSheet || {}),
            clearedCols: Array.from(new Set([...(prev.tableSheet?.clearedCols || []), `t${m.tableIdx}_c${m.colIndex}`])),
          },
        }));
        showNotice(`បានសម្អាតទិន្នន័យ${m.colLabel}`);
        break;
      case 'hide_row':
      case 'delete_row':
        handleUpdateElementStyle('row', m.rowId, { hidden: true });
        showNotice(action === 'delete_row' ? `បានលុប${m.rowLabel}` : `បានលាក់${m.rowLabel}`);
        break;
      case 'hide_col':
      case 'delete_col':
        handleUpdateElementStyle('col', m.colId, { hidden: true });
        showNotice(action === 'delete_col' ? `បានលុប${m.colLabel}` : `បានលាក់${m.colLabel}`);
        break;
    }
  };

  // Drag column border handle (mouse/touch)
  const startColResize = (e: React.PointerEvent) => {
    if (!colResizeHandle || !paperRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const pRect = paperRef.current.getBoundingClientRect();
    const mmPerPx = paperWidthMm / Math.max(pRect.width, 1);
    const existingMm = cfg.colStyles?.[colResizeHandle.colId]?.widthMm;
    const startMm = existingMm || Math.max(6, Math.round(colResizeHandle.currentWidthPx / 3.7795275591));
    colDragRef.current = {
      colId: colResizeHandle.colId,
      startClientX: e.clientX,
      startWidthMm: startMm,
      mmPerPx,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const moveColResize = (e: React.PointerEvent) => {
    const d = colDragRef.current;
    if (!d) return;
    e.stopPropagation();
    const dxMm = (e.clientX - d.startClientX) * d.mmPerPx;
    const nextMm = Math.max(5, Math.min(95, Math.round((d.startWidthMm + dxMm) * 2) / 2));
    updateCfg(
      (prev) => ({
        ...prev,
        colStyles: {
          ...(prev.colStyles || {}),
          [d.colId]: { ...(prev.colStyles?.[d.colId] || {}), widthMm: nextMm },
        },
      }),
      false
    );
  };

  const endColResize = (e: React.PointerEvent) => {
    if (!colDragRef.current) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    colDragRef.current = null;
    commitPendingDrag();
  };

  const allPresets = useMemo(
    () => [...BUILT_IN_PRINT_PRESETS, ...customPresets],
    [customPresets]
  );

  const handleApplyAutoFit = () => {
    patchCfg(computeAutoFitPrintPatch(rowCount, cfg));
    showNotice(`បានសារ៉េទំហំឱ្យសមល្មម ១ ទំព័រ ${cfg.paperSize}`);
  };

  const handleResetDefault = () => {
    clearScopedPrintConfig(scope);
    setActiveTemplateId(null);
    setActiveTemplateIdForScope(activeTplScopeKey, null);
    lastUpdatedTemplateBackupRef.current = null;
    const freshBase = createDefaultPrintConfig(settings, {
      customTitle: defaultTitle,
      customSubtitle: defaultSubtitle,
      homeroomTeacher,
      teacherPhone,
    });
    const fresh: GlobalPrintConfig = {
      ...freshBase,
      // Keep shared school identity intact when resetting a single report's layout.
      deptLine1: cfg.deptLine1,
      deptLine2: cfg.deptLine2,
      schoolLine3: cfg.schoolLine3,
      mottoLine1: cfg.mottoLine1,
      mottoLine2: cfg.mottoLine2,
      placeName: cfg.placeName,
      principalNameOverride: cfg.principalNameOverride,
      paperSize: defaultPaperSize || freshBase.paperSize,
      orientation: defaultOrientation || freshBase.orientation,
      columnMode: defaultColumnMode || freshBase.columnMode,
      verticalHeaders: defaultVerticalHeaders ?? freshBase.verticalHeaders,
    };
    updateCfg(() => fresh);
    setSelection(null);
    showNotice('បានកំណត់ឡើងវិញជាទម្រង់ដើម (ឯកសារនេះប៉ុណ្ណោះ)');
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
          paperSize: cfg.paperSize,
          orientation: cfg.orientation,
          autoFitWidth: cfg.autoFitWidth,
          fitMode: cfg.fitMode,
          transparentReportBg: cfg.transparentReportBg,
          tableSheet: cfg.tableSheet,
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
          showSchoolRank: cfg.showSchoolRank,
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

  // ==================== PER-REPORT REUSABLE TEMPLATES (NOT GLOBAL!) ====================
  const activeDefaultTplId = defaultTemplateMap[resolvedDocTypeKey] || null;
  const docTemplates = useMemo(
    () => templates.filter((t) => t.docType === resolvedDocTypeKey),
    [templates, resolvedDocTypeKey]
  );
  const otherTemplates = useMemo(
    () => templates.filter((t) => t.docType !== resolvedDocTypeKey),
    [templates, resolvedDocTypeKey]
  );

  // Strictly match ONLY docTemplates so otherTemplates can never become active or overwritten!
  const activeTemplate = useMemo(
    () => docTemplates.find((t) => t.id === activeTemplateId) || null,
    [docTemplates, activeTemplateId]
  );

  const isTemplateDirty = useMemo(() => {
    if (!activeTemplate) return false;
    return (
      serializeTemplateSnapshot(extractTemplateSnapshot(cfg)) !==
      serializeTemplateSnapshot(activeTemplate.snapshot)
    );
  }, [activeTemplate, cfg]);

  const syncedIdSet = useMemo(
    () => new Set(templateSyncMeta.syncedIds),
    [templateSyncMeta.syncedIds]
  );

  const localOnlyTemplates = useMemo(
    () => templates.filter((t) => !syncedIdSet.has(t.id)),
    [templates, syncedIdSet]
  );

  const pendingUploadCount =
    cloudSyncState === 'missing_table' ? 0 : localOnlyTemplates.length;

  const recordSyncedTemplate = useCallback((cloudTpl: CloudPrintTemplate | null | undefined) => {
    if (!cloudTpl?.id) return;
    const mapped: PrintTemplate = {
      id: cloudTpl.id,
      name: cloudTpl.name,
      docType: cloudTpl.docType,
      updatedAt: cloudTpl.updatedAt,
      snapshot:
        cloudTpl.snapshot && typeof cloudTpl.snapshot === 'object' ? cloudTpl.snapshot : {},
    };
    const curTemplates = loadPrintTemplates();
    const exists = curTemplates.some((t) => t.id === mapped.id);
    const nextTemplates = exists
      ? curTemplates.map((t) => (t.id === mapped.id ? mapped : t))
      : [mapped, ...curTemplates];
    savePrintTemplates(nextTemplates);
    setTemplates(nextTemplates);

    const curMeta = loadPrintTemplatesSyncMeta();
    const nextSyncedIds = Array.from(new Set([...curMeta.syncedIds, mapped.id]));
    const nextMeta: PrintTemplateSyncMeta = {
      ...curMeta,
      syncedIds: nextSyncedIds,
      pendingOps: curMeta.pendingOps.filter((op) =>
        op.type === 'set_default' ? true : op.id !== mapped.id
      ),
    };
    savePrintTemplatesSyncMeta(nextMeta);
    setTemplateSyncMeta(nextMeta);
    setCloudSyncState('synced');
    setCloudError('');
  }, []);

  const syncTemplatesFromCloud = useCallback(
    async (opts?: { forceFull?: boolean; silent?: boolean }) => {
      if (!canEdit) return;
      syncAbortRef.current?.abort();
      const controller = new AbortController();
      syncAbortRef.current = controller;

      setCloudSyncState('syncing');
      setCloudError('');

      try {
        const metaBefore = loadPrintTemplatesSyncMeta();
        const isFullFetch = Boolean(opts?.forceFull || !metaBefore.lastSyncAt);
        const res = await fetchCloudPrintTemplates(
          isFullFetch ? null : metaBefore.lastSyncAt,
          controller.signal
        );
        if (controller.signal.aborted) return;

        if (res.unauthorized || res.forbidden) {
          setCloudSyncState('idle');
          return;
        }
        if (res.missingTable) {
          setCloudSyncState('missing_table');
          setCloudError('មិនទាន់បានរត់ SQL migration 018_print_templates.sql នៅលើ Supabase ទេ។');
          return;
        }
        if (res.offline) {
          setCloudSyncState('offline');
          setCloudError(res.error || 'គ្មានការភ្ជាប់អ៊ីនធឺណិត');
          return;
        }
        if (!res.ok) {
          setCloudSyncState('error');
          setCloudError(res.error || 'មិនអាច Sync គំរូពី Cloud បានទេ');
          if (!opts?.silent) {
            showNotice(res.error || 'មិនអាច Sync គំរូពី Cloud បានទេ');
          }
          return;
        }

        const freshLocalTemplates = loadPrintTemplates();
        const freshLocalDefaults = getDefaultTemplateMap();
        const freshMeta = loadPrintTemplatesSyncMeta();

        const merged = mergeCloudTemplatesState({
          localTemplates: freshLocalTemplates,
          localDefaults: freshLocalDefaults,
          syncMeta: freshMeta,
          cloudRows: res.templates,
          isFullFetch,
          serverTime: res.serverTime || new Date().toISOString(),
        });

        savePrintTemplates(merged.templates);
        saveDefaultTemplateMap(merged.defaults);
        savePrintTemplatesSyncMeta(merged.syncMeta);

        setTemplates(merged.templates);
        setDefaultTemplateMap(merged.defaults);
        setTemplateSyncMeta(merged.syncMeta);

        merged.removedIds.forEach((removedId) => {
          clearActiveTemplateForTemplateId(removedId);
          if (lastUpdatedTemplateBackupRef.current?.id === removedId) {
            lastUpdatedTemplateBackupRef.current = null;
          }
        });
        const curActiveId = activeTemplateIdRef.current;
        if (
          curActiveId &&
          (merged.removedIds.includes(curActiveId) ||
            !merged.templates.some(
              (t) => t.id === curActiveId && t.docType === resolvedDocTypeKey
            ))
        ) {
          setActiveTemplateId(null);
          setActiveTemplateIdForScope(activeTplScopeKey, null);
        }

        setCloudSyncState('synced');
        setCloudError('');
        if (!opts?.silent) {
          showNotice('បាន Sync គំរូពី Cloud រួចរាល់');
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setCloudSyncState('error');
        const msg = err instanceof Error ? err.message : 'មិនអាច Sync គំរូពី Cloud បានទេ';
        setCloudError(msg);
        if (!opts?.silent) showNotice(msg);
      } finally {
        if (syncAbortRef.current === controller) {
          syncAbortRef.current = null;
        }
      }
    },
    [canEdit, resolvedDocTypeKey, activeTplScopeKey, showNotice]
  );

  // Background Cloud sync on modal open (never overwrites live `cfg` canvas!)
  useEffect(() => {
    if (!open || !canEdit) {
      syncAbortRef.current?.abort();
      syncAbortRef.current = null;
      return;
    }
    void syncTemplatesFromCloud({ silent: true });
    return () => {
      syncAbortRef.current?.abort();
      syncAbortRef.current = null;
    };
  }, [open, canEdit, syncTemplatesFromCloud]);

  const handleUploadLocalTemplates = useCallback(async () => {
    if (!canEdit || uploadingLocal || localOnlyTemplates.length === 0) return;
    setUploadingLocal(true);
    setCloudError('');
    try {
      const res = await bulkUploadCloudPrintTemplates(localOnlyTemplates);
      if (res.missingTable) {
        setCloudSyncState('missing_table');
        setCloudError('មិនទាន់បានរត់ SQL migration 018_print_templates.sql នៅលើ Supabase ទេ។');
        showNotice('មិនទាន់បាន Migrate តារាង print_templates នៅលើ Supabase ទេ');
        return;
      }
      if (res.offline) {
        setCloudSyncState('offline');
        setCloudError(res.error || 'គ្មានការភ្ជាប់អ៊ីនធឺណិត');
        showNotice('គ្មានការភ្ជាប់អ៊ីនធឺណិត — មិនទាន់អាច Upload បានទេ');
        return;
      }
      if (res.unauthorized || res.forbidden) {
        showNotice(res.error || 'អ្នកគ្មានសិទ្ធិ Upload គំរូទៅ Cloud ទេ');
        return;
      }
      if (!res.ok) {
        setCloudSyncState('error');
        setCloudError(res.error || 'Upload គំរូទៅ Cloud បរាជ័យ');
        showNotice(res.error || 'Upload គំរូទៅ Cloud បរាជ័យ');
        return;
      }

      // Apply returned rows and run full refresh to honor any server-newer or tombstoned skippedIds
      const curMeta = loadPrintTemplatesSyncMeta();
      const uploadedIds = res.templates.map((t) => t.id);
      if (res.templates.length > 0) {
        const curTemplates = loadPrintTemplates();
        const byId = new Map(curTemplates.map((t) => [t.id, t]));
        res.templates.forEach((ct) => {
          byId.set(ct.id, {
            id: ct.id,
            name: ct.name,
            docType: ct.docType,
            updatedAt: ct.updatedAt,
            snapshot: ct.snapshot && typeof ct.snapshot === 'object' ? ct.snapshot : {},
          });
        });
        const nextTemplates = Array.from(byId.values());
        savePrintTemplates(nextTemplates);
        setTemplates(nextTemplates);
      }
      const nextMeta: PrintTemplateSyncMeta = {
        ...curMeta,
        syncedIds: Array.from(new Set([...curMeta.syncedIds, ...uploadedIds])),
      };
      savePrintTemplatesSyncMeta(nextMeta);
      setTemplateSyncMeta(nextMeta);
      setCloudSyncState('synced');

      if (res.skippedIds.length > 0) {
        await syncTemplatesFromCloud({ forceFull: true, silent: true });
        showNotice(
          `បាន Upload ${res.templates.length} គំរូទៅ Cloud (រំលង ${res.skippedIds.length} គំរូដែលថ្មីជាងឬបានលុប)`
        );
      } else {
        showNotice(`បាន Upload ${res.templates.length} គំរូទៅ Cloud រួចរាល់`);
      }
    } finally {
      setUploadingLocal(false);
    }
  }, [canEdit, uploadingLocal, localOnlyTemplates, showNotice, syncTemplatesFromCloud]);

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newTplName.trim();
    if (!cleanName) return;
    const newTpl: PrintTemplate = {
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      docType: resolvedDocTypeKey,
      updatedAt: new Date().toISOString(),
      snapshot: extractTemplateSnapshot(cfg),
    };
    const next = [newTpl, ...templates];
    setTemplates(next);
    savePrintTemplates(next);
    setActiveTemplateId(newTpl.id);
    setActiveTemplateIdForScope(activeTplScopeKey, newTpl.id);
    setNewTplName('');
    showNotice(`បានរក្សាទុកគំរូ «${cleanName}» សម្រាប់ ${resolvedDocLabel}`);

    if (canEdit && cloudSyncState !== 'missing_table') {
      void upsertCloudPrintTemplate(newTpl).then((res) => {
        if (res.ok && res.template) {
          recordSyncedTemplate(res.template);
        } else if (res.missingTable) {
          setCloudSyncState('missing_table');
        } else if (res.offline) {
          setCloudSyncState('offline');
          showNotice(`បានរក្សាទុក «${cleanName}» ក្នុងម៉ាស៊ីន (Offline)`);
        } else if (!res.unauthorized && !res.forbidden) {
          setCloudSyncState('error');
          setCloudError(res.error || 'មិនអាច Sync ទៅ Cloud');
          showNotice(`រក្សាទុកក្នុងម៉ាស៊ីនបាន ប៉ុន្តែ Sync Cloud បរាជ័យ៖ ${res.error || ''}`);
        }
      });
    }
  };

  const handleUndoTemplateUpdate = useCallback(() => {
    const backup = lastUpdatedTemplateBackupRef.current;
    if (!backup) return;
    lastUpdatedTemplateBackupRef.current = null;
    const currentTemplates = loadPrintTemplates();
    const next = currentTemplates.map((t) =>
      t.id === backup.id
        ? { ...t, snapshot: backup.snapshot, updatedAt: backup.updatedAt }
        : t
    );
    setTemplates(next);
    savePrintTemplates(next);
    showNotice(`បានស្ដារគំរូ «${backup.name}» ត្រឡប់ដូចដើម`);

    if (canEdit && cloudSyncState !== 'missing_table' && syncedIdSet.has(backup.id)) {
      void updateCloudPrintTemplate(backup.id, { snapshot: backup.snapshot }).then((res) => {
        if (res.ok && res.template) {
          recordSyncedTemplate(res.template);
        } else if (res.missingTable) {
          setCloudSyncState('missing_table');
        } else if (res.offline) {
          setCloudSyncState('offline');
        } else if (!res.unauthorized && !res.forbidden) {
          setCloudSyncState('error');
          setCloudError(res.error || 'Undo Sync Cloud បរាជ័យ');
          showNotice(`ស្ដារក្នុងម៉ាស៊ីនបាន ប៉ុន្តែ Sync Cloud បរាជ័យ`);
        }
      });
    }
  }, [canEdit, cloudSyncState, syncedIdSet, recordSyncedTemplate, showNotice]);

  const handleUpdateActiveTemplate = useCallback(
    (targetId?: string) => {
      const idToUpdate = targetId || activeTemplateId;
      if (!idToUpdate) return;
      const currentTemplates = loadPrintTemplates();
      const tpl = currentTemplates.find(
        (t) => t.id === idToUpdate && t.docType === resolvedDocTypeKey
      );
      if (!tpl) {
        showNotice('រកមិនឃើញគំរូសម្រាប់របាយការណ៍នេះទេ');
        return;
      }
      lastUpdatedTemplateBackupRef.current = {
        id: tpl.id,
        name: tpl.name,
        snapshot: tpl.snapshot,
        updatedAt: tpl.updatedAt,
      };
      const nextSnapshot = extractTemplateSnapshot(cfg);
      const nextUpdatedAt = new Date().toISOString();
      // Overwrite ONLY snapshot & updatedAt — preserve id, name, docType, and defaultTemplateMap 100%!
      const next = currentTemplates.map((t) =>
        t.id === tpl.id
          ? { ...t, snapshot: nextSnapshot, updatedAt: nextUpdatedAt }
          : t
      );
      setTemplates(next);
      savePrintTemplates(next);
      setActiveTemplateId(tpl.id);
      setActiveTemplateIdForScope(activeTplScopeKey, tpl.id);
      showNotice(
        `បាន Update គំរូ «${tpl.name}»`,
        { label: 'Undo', onClick: handleUndoTemplateUpdate },
        7000
      );

      if (canEdit && cloudSyncState !== 'missing_table' && syncedIdSet.has(tpl.id)) {
        void updateCloudPrintTemplate(tpl.id, { snapshot: nextSnapshot }).then((res) => {
          if (res.ok && res.template) {
            recordSyncedTemplate(res.template);
          } else if (res.missingTable) {
            setCloudSyncState('missing_table');
          } else if (res.offline) {
            setCloudSyncState('offline');
          } else if (!res.unauthorized && !res.forbidden) {
            setCloudSyncState('error');
            setCloudError(res.error || 'Update Cloud បរាជ័យ');
            showNotice(`Update ក្នុងម៉ាស៊ីនបាន ប៉ុន្តែ Sync Cloud បរាជ័យ៖ ${res.error || ''}`);
          }
        });
      }
    },
    [
      activeTemplateId,
      resolvedDocTypeKey,
      cfg,
      activeTplScopeKey,
      showNotice,
      handleUndoTemplateUpdate,
      canEdit,
      cloudSyncState,
      syncedIdSet,
      recordSyncedTemplate,
    ]
  );

  const handleCloneTemplateToThisDoc = (tpl: PrintTemplate) => {
    const cloned: PrintTemplate = {
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: tpl.name,
      docType: resolvedDocTypeKey,
      updatedAt: new Date().toISOString(),
      snapshot: { ...tpl.snapshot },
    };
    const next = [cloned, ...templates];
    setTemplates(next);
    savePrintTemplates(next);
    showNotice(`បានចម្លងគំរូ «${tpl.name}» មក ${resolvedDocLabel}`);

    if (canEdit && cloudSyncState !== 'missing_table') {
      void upsertCloudPrintTemplate(cloned).then((res) => {
        if (res.ok && res.template) {
          recordSyncedTemplate(res.template);
        } else if (res.missingTable) {
          setCloudSyncState('missing_table');
        } else if (res.offline) {
          setCloudSyncState('offline');
        } else if (!res.unauthorized && !res.forbidden) {
          setCloudSyncState('error');
          setCloudError(res.error || 'ចម្លងទៅ Cloud បរាជ័យ');
        }
      });
    }
  };

  const handleApplyTemplate = (tpl: PrintTemplate) => {
    const IDENTITY_KEYS = [
      'deptLine1',
      'deptLine2',
      'schoolLine3',
      'mottoLine1',
      'mottoLine2',
      'placeName',
      'principalNameOverride',
    ] as const;
    updateCfg((prev) => {
      const next: GlobalPrintConfig = {
        ...prev,
        ...tpl.snapshot,
        textboxes: Array.isArray(tpl.snapshot.textboxes) ? tpl.snapshot.textboxes : [],
        elements: Array.isArray(tpl.snapshot.elements) ? tpl.snapshot.elements : [],
        charts: Array.isArray(tpl.snapshot.charts)
          ? tpl.snapshot.charts.slice(0, 20).map(normalizePrintChart)
          : [],
        customVars: Array.isArray(tpl.snapshot.customVars) ? tpl.snapshot.customVars : [],
        tableSheet: tpl.snapshot.tableSheet ? { ...tpl.snapshot.tableSheet } : {},
        colStyles: tpl.snapshot.colStyles ? { ...tpl.snapshot.colStyles } : {},
        rowStyles: tpl.snapshot.rowStyles ? { ...tpl.snapshot.rowStyles } : {},
        cellStyles: tpl.snapshot.cellStyles ? { ...tpl.snapshot.cellStyles } : {},
        tableStyles: tpl.snapshot.tableStyles ? { ...tpl.snapshot.tableStyles } : {},
        regionStyles: tpl.snapshot.regionStyles ? { ...tpl.snapshot.regionStyles } : {},
        manualPageBreaks: Array.isArray(tpl.snapshot.manualPageBreaks)
          ? tpl.snapshot.manualPageBreaks
          : [],
      };
      for (const key of IDENTITY_KEYS) {
        const val = tpl.snapshot[key];
        next[key] = typeof val === 'string' ? val : prev[key];
      }
      return next;
    });
    if (tpl.docType === resolvedDocTypeKey) {
      setActiveTemplateId(tpl.id);
      setActiveTemplateIdForScope(activeTplScopeKey, tpl.id);
    }
    setTemplatesOpen(false);
    showNotice(`បានអនុវត្តគំរូ «${tpl.name}»`);
  };

  const handleToggleDefaultTemplate = (tpl: PrintTemplate) => {
    const isCurrentDefault = defaultTemplateMap[resolvedDocTypeKey] === tpl.id;
    const nextId = isCurrentDefault ? null : tpl.id;
    setDefaultTemplateForDoc(resolvedDocTypeKey, nextId);
    const nextMap = getDefaultTemplateMap();
    setDefaultTemplateMap(nextMap);

    if (nextId && !syncedIdSet.has(tpl.id)) {
      showNotice(
        `★ បានដាក់ «${tpl.name}» ជា Default ក្នុងម៉ាស៊ីន — សូមចុច Upload ដើម្បី Sync ទៅ Cloud`
      );
      return;
    }

    showNotice(
      nextId
        ? `★ បានដាក់ «${tpl.name}» ជា Default សម្រាប់ ${resolvedDocLabel}`
        : `បានដក Default ពី «${tpl.name}»`
    );

    if (canEdit && cloudSyncState !== 'missing_table') {
      void setCloudDefaultTemplate(resolvedDocTypeKey, nextId).then((res) => {
        if (res.ok) {
          if (res.template) recordSyncedTemplate(res.template);
          else setCloudSyncState('synced');
        } else if (res.missingTable) {
          setCloudSyncState('missing_table');
        } else if (res.offline) {
          setCloudSyncState('offline');
        } else if (!res.unauthorized && !res.forbidden) {
          setCloudSyncState('error');
          setCloudError(res.error || 'Sync Default ទៅ Cloud បរាជ័យ');
          showNotice(`កំណត់ Default ក្នុងម៉ាស៊ីនបាន ប៉ុន្តែ Sync Cloud បរាជ័យ៖ ${res.error || ''}`);
        }
      });
    }
  };

  const handleRenameTemplate = (id: string, newName: string) => {
    const clean = newName.trim().slice(0, 120);
    if (!clean) {
      setEditingTplId(null);
      return;
    }
    const now = new Date().toISOString();
    const next = templates.map((t) =>
      t.id === id ? { ...t, name: clean, updatedAt: now } : t
    );
    setTemplates(next);
    savePrintTemplates(next);
    setEditingTplId(null);
    showNotice(`បានប្ដូរឈ្មោះគំរូទៅ «${clean}»`);

    if (canEdit && cloudSyncState !== 'missing_table' && syncedIdSet.has(id)) {
      void updateCloudPrintTemplate(id, { name: clean }).then((res) => {
        if (res.ok && res.template) recordSyncedTemplate(res.template);
        else if (res.missingTable) setCloudSyncState('missing_table');
        else if (res.offline) setCloudSyncState('offline');
      });
    }
  };

  const handleDuplicateTemplate = (tpl: PrintTemplate) => {
    const copyName = `${tpl.name} (ច្បាប់ចម្លង)`.slice(0, 120);
    const now = new Date().toISOString();
    const copy: PrintTemplate = {
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: copyName,
      docType: tpl.docType,
      snapshot: JSON.parse(JSON.stringify(tpl.snapshot)) as Partial<GlobalPrintConfig>,
      updatedAt: now,
    };
    const next = [copy, ...templates];
    setTemplates(next);
    savePrintTemplates(next);
    showNotice(`បានចម្លងគំរូ «${copyName}»`);

    if (canEdit && cloudSyncState !== 'missing_table') {
      void upsertCloudPrintTemplate({
        id: copy.id,
        name: copy.name,
        docType: copy.docType,
        snapshot: copy.snapshot,
        updatedAt: copy.updatedAt,
      }).then((res) => {
        if (res.ok && res.template) recordSyncedTemplate(res.template);
        else if (res.missingTable) setCloudSyncState('missing_table');
        else if (res.offline) setCloudSyncState('offline');
      });
    }
  };

  const handleUndoDeleteTemplate = useCallback(() => {
    const bak = deletedTemplateBackupRef.current;
    if (!bak) return;
    deletedTemplateBackupRef.current = null;
    const restored = [bak.tpl, ...loadPrintTemplates().filter((t) => t.id !== bak.tpl.id)];
    setTemplates(restored);
    savePrintTemplates(restored);
    if (bak.wasActive) {
      setActiveTemplateId(bak.tpl.id);
      setActiveTemplateIdForScope(activeTplScopeKey, bak.tpl.id);
    }
    bak.defaultDocKeys.forEach((k) => setDefaultTemplateForDoc(k, bak.tpl.id));
    setDefaultTemplateMap(getDefaultTemplateMap());
    showNotice(`បានស្ដារគំរូ «${bak.tpl.name}» មកវិញ`);

    if (canEdit && bak.wasSynced && cloudSyncState !== 'missing_table') {
      void upsertCloudPrintTemplate({
        id: bak.tpl.id,
        name: bak.tpl.name,
        docType: bak.tpl.docType,
        snapshot: bak.tpl.snapshot,
        updatedAt: new Date().toISOString(),
      }).then((res) => {
        if (res.ok && res.template) recordSyncedTemplate(res.template);
      });
    }
  }, [activeTplScopeKey, canEdit, cloudSyncState, recordSyncedTemplate, showNotice]);

  const handleDeleteTemplate = (id: string) => {
    const target = templates.find((t) => t.id === id);
    if (!target) return;
    const wasSynced = syncedIdSet.has(id);
    const curMap = getDefaultTemplateMap();
    const defaultDocKeys = Object.entries(curMap)
      .filter(([, v]) => v === id)
      .map(([k]) => k);
    deletedTemplateBackupRef.current = {
      tpl: target,
      wasActive: activeTemplateId === id,
      defaultDocKeys,
      wasSynced,
    };

    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    savePrintTemplates(next);
    clearActiveTemplateForTemplateId(id);
    if (activeTemplateId === id) {
      setActiveTemplateId(null);
    }
    if (lastUpdatedTemplateBackupRef.current?.id === id) {
      lastUpdatedTemplateBackupRef.current = null;
    }
    defaultDocKeys.forEach((k) => setDefaultTemplateForDoc(k, null));
    setDefaultTemplateMap(getDefaultTemplateMap());

    const curMeta = loadPrintTemplatesSyncMeta();
    const nextMeta: PrintTemplateSyncMeta = {
      ...curMeta,
      syncedIds: curMeta.syncedIds.filter((x) => x !== id),
    };
    savePrintTemplatesSyncMeta(nextMeta);
    setTemplateSyncMeta(nextMeta);
    showNotice(
      `បានលុបគំរូ «${target.name}»`,
      { label: 'Undo', onClick: handleUndoDeleteTemplate },
      8000
    );

    if (canEdit && wasSynced && cloudSyncState !== 'missing_table') {
      void deleteCloudPrintTemplate(id).then((res) => {
        if (res.ok) {
          setCloudSyncState('synced');
        } else if (res.missingTable) {
          setCloudSyncState('missing_table');
        } else if (res.offline) {
          setCloudSyncState('offline');
        } else if (!res.unauthorized && !res.forbidden) {
          setCloudSyncState('error');
          setCloudError(res.error || 'លុបពី Cloud បរាជ័យ');
          showNotice(`លុបក្នុងម៉ាស៊ីនបាន ប៉ុន្តែលុបពី Cloud បរាជ័យ៖ ${res.error || ''}`);
        }
      });
    }
  };

  const handleExportTemplates = () => {
    const json = exportPrintTemplatesJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `krou-smart-templates-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('បាន Export គំរូ JSON រួចរាល់');
  };

  const handleImportTemplatesFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = importPrintTemplatesJson(String(reader.result || ''));
        setTemplates(res.templates);
        setDefaultTemplateMap(getDefaultTemplateMap());
        setTemplateSyncMeta(loadPrintTemplatesSyncMeta());
        if (
          activeTemplateId &&
          !res.templates.some(
            (t) => t.id === activeTemplateId && t.docType === resolvedDocTypeKey
          )
        ) {
          setActiveTemplateId(null);
          setActiveTemplateIdForScope(activeTplScopeKey, null);
        }
        showNotice(`បាន Import ${res.imported} គំរូក្នុងម៉ាស៊ីន — ចុច Upload ដើម្បី Sync ទៅ Cloud`);
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'ឯកសារ JSON មិនត្រឹមត្រូវ');
      }
    };
    reader.readAsText(file);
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
    if (periodDateKey) {
      savePeriodReportDate(periodDateKey.academicYearId, periodDateKey.periodId, {
        dateIso: iso,
        placeName: place,
        lunarDate: lunar,
        solarDate: solar,
      });
    }
  };

  const handlePrint = (forVectorPdf = false) => {
    const startPrint = async () => {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      if (paperRef.current) {
        await waitForImagesReady(paperRef.current);
      }
      measureAutoFitRef.current?.();
      measurePagesRef.current?.();
      // Allow 2 animation frames for React to commit autoWidthScale, pageMetrics & after-table height
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
      );
      measurePagesRef.current?.();
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
      );

      // Snapshot exact desktop root font-size & CSS vars so Chrome Print Preview
      // (A4 width ~794px < 1024px breakpoint) NEVER flips PC scale → Mobile scale and expands rem spacing!
      const htmlEl = document.documentElement;
      const cs = window.getComputedStyle(htmlEl);
      const prevTitle = document.title;
      const prevFontSize = htmlEl.style.fontSize;
      const prevActiveNormalFont = htmlEl.style.getPropertyValue('--ks-active-normal-font');
      const prevActiveH1Font = htmlEl.style.getPropertyValue('--ks-active-h1-font');
      const prevActiveNormalSize = htmlEl.style.getPropertyValue('--ks-active-normal-size');
      const prevNormalScale = htmlEl.style.getPropertyValue('--ks-normal-scale');
      const capturedFontSize = cs.fontSize;
      const capturedNormalFont = cs.getPropertyValue('--ks-active-normal-font');
      const capturedH1Font = cs.getPropertyValue('--ks-active-h1-font');
      const capturedNormalSize = cs.getPropertyValue('--ks-active-normal-size');
      const capturedNormalScale = cs.getPropertyValue('--ks-normal-scale');

      // Use exportFileName as the default Save-as-PDF filename in browser dialog
      if (exportFileName) {
        document.title = exportFileName;
      }

      // Synchronously lock print overlay height & inner content width to EXACT screen geometry
      if (paperRef.current) {
        const pxPerMm = 96 / 25.4;
        const livePaperHeightMm = Math.max(
          paperMinHeightMm - 0.5,
          (paperRef.current.clientHeight || paperRef.current.offsetHeight || 0) / pxPerMm
        );
        const styleEl = document.getElementById('ks-dynamic-page-style') as HTMLStyleElement | null;
        if (styleEl) {
          styleEl.textContent = buildDynamicPageCss(livePaperHeightMm);
        }
      }

      if (capturedFontSize) htmlEl.style.fontSize = capturedFontSize;
      if (capturedNormalFont) htmlEl.style.setProperty('--ks-active-normal-font', capturedNormalFont);
      if (capturedH1Font) htmlEl.style.setProperty('--ks-active-h1-font', capturedH1Font);
      if (capturedNormalSize) htmlEl.style.setProperty('--ks-active-normal-size', capturedNormalSize);
      if (capturedNormalScale) htmlEl.style.setProperty('--ks-normal-scale', capturedNormalScale);

      setSelection(null);
      setSelectedTextboxIds([]);
      setCellRange(null);
      setActiveEditingTbId(null);
      setShowRawTokens(false);
      htmlEl.classList.add('ks-printing-modal-html');
      document.body.classList.add('ks-printing-modal');

      if (forVectorPdf) {
        showNotice('ជ្រើស Destination → "Save as PDF" (អក្សរពិត Vector • Selectable)');
      }

      const mql = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null;
      const cleanup = () => {
        document.title = prevTitle;
        htmlEl.classList.remove('ks-printing-modal-html');
        document.body.classList.remove('ks-printing-modal');
        htmlEl.style.fontSize = prevFontSize;
        if (prevActiveNormalFont) htmlEl.style.setProperty('--ks-active-normal-font', prevActiveNormalFont);
        else htmlEl.style.removeProperty('--ks-active-normal-font');
        if (prevActiveH1Font) htmlEl.style.setProperty('--ks-active-h1-font', prevActiveH1Font);
        else htmlEl.style.removeProperty('--ks-active-h1-font');
        if (prevActiveNormalSize) htmlEl.style.setProperty('--ks-active-normal-size', prevActiveNormalSize);
        else htmlEl.style.removeProperty('--ks-active-normal-size');
        if (prevNormalScale) htmlEl.style.setProperty('--ks-normal-scale', prevNormalScale);
        else htmlEl.style.removeProperty('--ks-normal-scale');
        window.removeEventListener('afterprint', cleanup);
        mql?.removeEventListener?.('change', onMediaChange);
      };
      const onMediaChange = (ev: MediaQueryListEvent) => {
        if (!ev.matches) cleanup();
      };

      window.addEventListener('afterprint', cleanup);
      mql?.addEventListener?.('change', onMediaChange);
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          window.print();
        }, 80);
      });
    };

    // Wait for Khmer Google Fonts before measuring so fallback→webfront height shift never happens mid-print!
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        window.requestAnimationFrame(() => {
          void startPrint();
        });
      });
    } else {
      void startPrint();
    }
  };

  const handleSelectExportScale = (next: PrintExportScale) => {
    setExportScale(next);
    saveExportScale(next);
  };

  const handleDownloadPng = async (scaleOverride?: PrintExportScale) => {
    if (!paperRef.current || exportingPng) return;
    const requested = scaleOverride ?? exportScale;
    setSelection(null);
    setSelectedTextboxIds([]);
    setCellRange(null);
    setActiveEditingTbId(null);
    setExportingPng(true);
    try {
      await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
      const res = await exportPaperToPng(paperRef.current, exportFileName, requested);
      showNotice(
        res.clamped
          ? `បានទាញយករូបភាព PNG (${res.effectiveRatio}x • ${res.width}×${res.height}px — បន្ថយស្វ័យប្រវត្តិ)`
          : `បានទាញយករូបភាព PNG (x${requested} • ${res.width}×${res.height}px)`
      );
    } catch (err) {
      console.error('PNG export error:', err);
      showNotice('មិនអាចទាញ PNG បានទេ — សូមសាក Print / Save PDF');
    } finally {
      setExportingPng(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!paperRef.current || exportingPdf || exportingPng) return;
    setSelection(null);
    setSelectedTextboxIds([]);
    setCellRange(null);
    setActiveEditingTbId(null);
    setShowRawTokens(false);
    setExportingPdf(true);
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      measureAutoFitRef.current?.();
      measurePagesRef.current?.();
      await new Promise<void>((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => r())));
      measurePagesRef.current?.();
      await new Promise<void>((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => r())));
      const pxPerMm = 96 / 25.4;
      const livePaperHeightMm = Math.max(
        paperMinHeightMm - 0.5,
        (paperRef.current.clientHeight || paperRef.current.offsetHeight || 0) / pxPerMm
      );
      const dynamicPageCss = buildDynamicPageCss(livePaperHeightMm);
      const dynamicTableCss = buildDynamicTableOverrideCss(cfg);

      const res = await exportPaperToVectorPdf(paperRef.current, exportFileName, {
        paperWidthMm,
        paperHeightMm: paperMinHeightMm,
        marginTopMm: cfg.marginTopMm,
        marginRightMm: cfg.marginRightMm,
        marginBottomMm: cfg.marginBottomMm,
        marginLeftMm: cfg.marginLeftMm,
        dynamicPageCss,
        dynamicTableCss,
      });

      if (res.ok) {
        showNotice('បានទាញយក PDF អក្សរពិត (Vector) រួចរាល់!');
        return;
      }
      if (res.configured === false) {
        showNotice(
          'មិនទាន់កំណត់ CF_BROWSER_API_TOKEN ទេ — បើក Save as PDF ជំនួស (អក្សរពិត Vector)'
        );
        handlePrint(true);
        return;
      }
      showNotice(res.error || 'មិនអាចបង្កើត PDF លើ Server បានទេ — សូមសាក Print / Save as PDF');
    } catch (err) {
      console.error('Vector PDF export error:', err);
      showNotice('មិនអាចបង្កើត PDF លើ Server បានទេ — សូមសាក Print / Save as PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleApplyBorderAction = useCallback(
    (action: WordBorderAction, rule: PrintBorderSideRule) => {
      // 1) If a multi-cell range is selected, apply Word-style borders to those exact cells!
      if (cellRange && (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol)) {
        updateCfg((prev) => {
          const nextCells = { ...(prev.cellStyles || {}) };
          for (let r = cellRange.startRow; r <= cellRange.endRow; r++) {
            for (let c = cellRange.startCol; c <= cellRange.endCol; c++) {
              const key = `t${cellRange.tableIdx}_r${r}_c${c}`;
              const cur = { ...(nextCells[key] || {}) };
              const isTop = r === cellRange.startRow;
              const isBottom = r === cellRange.endRow;
              const isLeft = c === cellRange.startCol;
              const isRight = c === cellRange.endCol;
              const noRule: PrintBorderSideRule = { widthPx: 0, style: 'solid', color: '#000000' };

              if (action === 'none') {
                cur.borderTop = noRule;
                cur.borderBottom = noRule;
                cur.borderLeft = noRule;
                cur.borderRight = noRule;
              } else if (action === 'all') {
                cur.borderTop = rule;
                cur.borderBottom = rule;
                cur.borderLeft = rule;
                cur.borderRight = rule;
              } else if (action === 'outside') {
                if (isTop) cur.borderTop = rule;
                if (isBottom) cur.borderBottom = rule;
                if (isLeft) cur.borderLeft = rule;
                if (isRight) cur.borderRight = rule;
              } else if (action === 'inside') {
                if (!isTop) cur.borderTop = rule;
                if (!isBottom) cur.borderBottom = rule;
                if (!isLeft) cur.borderLeft = rule;
                if (!isRight) cur.borderRight = rule;
              } else if (action === 'inside_h') {
                if (!isTop) cur.borderTop = rule;
                if (!isBottom) cur.borderBottom = rule;
              } else if (action === 'inside_v') {
                if (!isLeft) cur.borderLeft = rule;
                if (!isRight) cur.borderRight = rule;
              } else if (action === 'top' || action === 'header_bottom') {
                if (action === 'top' && isTop) cur.borderTop = rule;
                if (action === 'header_bottom' && isBottom) cur.borderBottom = rule;
              } else if (action === 'bottom' && isBottom) {
                cur.borderBottom = rule;
              } else if (action === 'left' && isLeft) {
                cur.borderLeft = rule;
              } else if (action === 'right' && isRight) {
                cur.borderRight = rule;
              }
              nextCells[key] = cur;
            }
          }
          return { ...prev, cellStyles: nextCells };
        });
        showNotice(`បានកែស៊ុមក្រឡា (${action})`);
        return;
      }

      // 2) If a single cell is selected, apply border rule to that cell!
      if (selection?.kind === 'cell') {
        const key = selection.cellKey;
        updateCfg((prev) => {
          const nextCells = { ...(prev.cellStyles || {}) };
          const cur = { ...(nextCells[key] || {}) };
          const noRule: PrintBorderSideRule = { widthPx: 0, style: 'solid', color: '#000000' };
          if (action === 'none') {
            cur.borderTop = noRule;
            cur.borderBottom = noRule;
            cur.borderLeft = noRule;
            cur.borderRight = noRule;
          } else if (action === 'all' || action === 'outside') {
            cur.borderTop = rule;
            cur.borderBottom = rule;
            cur.borderLeft = rule;
            cur.borderRight = rule;
          } else if (action === 'top') cur.borderTop = rule;
          else if (action === 'bottom' || action === 'header_bottom') cur.borderBottom = rule;
          else if (action === 'left') cur.borderLeft = rule;
          else if (action === 'right') cur.borderRight = rule;
          nextCells[key] = cur;
          return { ...prev, cellStyles: nextCells };
        });
        showNotice(`បានកែស៊ុមក្រឡា (${action})`);
        return;
      }

      // 3) Whole table Word-style borderRules!
      updateCfg((prev) => {
        const prevRules = { ...(prev.tableSheet?.borderRules || {}) };
        const noRule: PrintBorderSideRule = { widthPx: 0, style: 'solid', color: '#000000' };
        if (action === 'none') {
          prevRules.outerTop = noRule;
          prevRules.outerBottom = noRule;
          prevRules.outerLeft = noRule;
          prevRules.outerRight = noRule;
          prevRules.insideHorizontal = noRule;
          prevRules.insideVertical = noRule;
          prevRules.headerBottom = noRule;
        } else if (action === 'all') {
          prevRules.outerTop = rule;
          prevRules.outerBottom = rule;
          prevRules.outerLeft = rule;
          prevRules.outerRight = rule;
          prevRules.insideHorizontal = rule;
          prevRules.insideVertical = rule;
        } else if (action === 'outside') {
          prevRules.outerTop = rule;
          prevRules.outerBottom = rule;
          prevRules.outerLeft = rule;
          prevRules.outerRight = rule;
        } else if (action === 'inside') {
          prevRules.insideHorizontal = rule;
          prevRules.insideVertical = rule;
        } else if (action === 'inside_h') {
          prevRules.insideHorizontal = rule;
        } else if (action === 'inside_v') {
          prevRules.insideVertical = rule;
        } else if (action === 'top') {
          prevRules.outerTop = rule;
        } else if (action === 'bottom') {
          prevRules.outerBottom = rule;
        } else if (action === 'left') {
          prevRules.outerLeft = rule;
        } else if (action === 'right') {
          prevRules.outerRight = rule;
        } else if (action === 'header_bottom') {
          prevRules.headerBottom = rule;
        }
        return {
          ...prev,
          tableSheet: {
            ...(prev.tableSheet || {}),
            borderPreset: 'all',
            borderRules: prevRules,
          },
        };
      });
      showNotice(`បានកែស៊ុមតារាង (${action})`);
    },
    [cellRange, selection, updateCfg, showNotice]
  );

  const handleApplyBorderRulesCombo = useCallback(
    (rules: Partial<PrintTableBorderRules>) => {
      updateCfg((prev) => ({
        ...prev,
        tableSheet: {
          ...(prev.tableSheet || {}),
          borderPreset: 'all',
          borderRules: {
            ...(prev.tableSheet?.borderRules || {}),
            ...rules,
          },
        },
      }));
      showNotice('បានអនុវត្ត Border Combo រួចរាល់');
    },
    [updateCfg, showNotice]
  );

  const handleToggleGridlines = useCallback(
    (next: boolean) => {
      updateCfg((prev) => ({
        ...prev,
        tableSheet: {
          ...(prev.tableSheet || {}),
          borderRules: {
            ...(prev.tableSheet?.borderRules || {}),
            showGridlines: next,
          },
        },
      }));
    },
    [updateCfg]
  );

  // Clamp focused page when document shrinks (e.g., 3 pages -> 1 page after Auto-Fit)
  useEffect(() => {
    if (typeof fullPageScope === 'number' && fullPageScope > pageMetrics.count) {
      setFullPageScope(pageMetrics.count <= 1 ? 'all' : pageMetrics.count);
    }
  }, [fullPageScope, pageMetrics.count]);

  const handleChangePageViewMode = useCallback((mode: 'lines' | 'pages') => {
    setPageViewMode(mode);
    savePrintPageViewMode(mode);
    if (mode === 'pages') {
      setFullPageScope((prev) =>
        typeof prev === 'number' && prev <= pageMetrics.count ? prev : 'all'
      );
    }
  }, [pageMetrics.count]);

  // Apply dynamic table overrides onto mirror clone sheets (without ever using .ks-a4-paper class on mirrors!)
  const isShowingAllMirrors =
    open &&
    pageViewMode === 'pages' &&
    fullPageScope === 'all' &&
    pageMetrics.count > 1 &&
    !exportingPng &&
    !exportingPdf;

  useEffect(() => {
    if (!isShowingAllMirrors) return;
    const styleId = 'ks-mirror-table-overrides';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = dynamicOverrideCss.replace(/\.ks-a4-paper\b/g, '.ks-a4-mirror-sheet');
    return () => {
      el?.remove();
    };
  }, [isShowingAllMirrors, dynamicOverrideCss]);

  const mirrorPreviewScale =
    viewZoom === 'fit' ? Math.max(0.32, Math.min(1.15, fitScale)) : viewZoom / 100;

  // Debounced read-only visual mirror cloning for Pages 2, 3, ... in Full Page 'all' view
  useEffect(() => {
    if (!isShowingAllMirrors) return;
    if (activeEditingTbId || dragBreakPreview) return;

    let hasEmptySlot = false;
    for (let p = 2; p <= pageMetrics.count; p++) {
      const slot = mirrorSlotRefs.current.get(p);
      if (slot && slot.childElementCount === 0) {
        hasEmptySlot = true;
        break;
      }
    }

    if (mirrorDebounceRef.current !== null) {
      window.clearTimeout(mirrorDebounceRef.current);
    }

    mirrorDebounceRef.current = window.setTimeout(
      () => {
        mirrorDebounceRef.current = null;
        if (colDragRef.current || cellDragRef.current?.active) return;
        const src = paperRef.current;
        if (!src) return;

        const baseClone = src.cloneNode(true) as HTMLElement;
        baseClone.classList.remove(
          'ks-a4-paper',
          'ks-a4-interactive',
          'ks-exporting-png',
          'shadow-xl',
          'ring-1',
          'ring-slate-300/80'
        );
        baseClone.classList.add('ks-a4-mirror-sheet');
        baseClone.style.transform =
          mirrorPreviewScale !== 1 ? `scale(${mirrorPreviewScale})` : '';
        baseClone.style.transformOrigin = 'top left';
        baseClone.style.pointerEvents = 'none';
        baseClone.style.userSelect = 'none';
        baseClone.removeAttribute('id');
        baseClone
          .querySelectorAll('.ks-editor-chrome, .no-print, .ks-page-slice-mirror, .ks-page-slice-mask')
          .forEach((node) => node.remove());
        baseClone
          .querySelectorAll(
            '.ks-sel-active, .ks-col-selected, .ks-row-selected, .ks-cell-single-selected, .ks-table-selected, .ks-cell-range, .ks-cell-range-edge-top, .ks-cell-range-edge-bottom, .ks-cell-range-edge-left, .ks-cell-range-edge-right, .ks-table-dragging'
          )
          .forEach((node) => {
            node.classList.remove(
              'ks-sel-active',
              'ks-col-selected',
              'ks-row-selected',
              'ks-cell-single-selected',
              'ks-table-selected',
              'ks-cell-range',
              'ks-cell-range-edge-top',
              'ks-cell-range-edge-bottom',
              'ks-cell-range-edge-left',
              'ks-cell-range-edge-right',
              'ks-table-dragging'
            );
          });
        // Keep IDs inside <svg><defs> so pattern/gradient url(#...) references survive and get rewritten per page!
        baseClone.querySelectorAll('[id]').forEach((node) => {
          if (node.closest('defs') && node.closest('svg')) return;
          node.removeAttribute('id');
        });
        baseClone
          .querySelectorAll('[contenteditable]')
          .forEach((node) => node.removeAttribute('contenteditable'));
        baseClone
          .querySelectorAll('[tabindex]')
          .forEach((node) => node.removeAttribute('tabindex'));
        baseClone
          .querySelectorAll('[draggable]')
          .forEach((node) => node.removeAttribute('draggable'));

        for (let p = 2; p <= pageMetrics.count; p++) {
          const slot = mirrorSlotRefs.current.get(p);
          if (!slot) continue;
          const pageClone = baseClone.cloneNode(true) as HTMLElement;
          // Rewrite <svg><defs> IDs and matching url(#...) references per mirror page to prevent ID collisions
          const idRewriteMap = new Map<string, string>();
          pageClone.querySelectorAll('svg defs [id]').forEach((defNode) => {
            const oldId = defNode.getAttribute('id');
            if (!oldId) return;
            const nextId = `p${p}_${oldId}`;
            idRewriteMap.set(oldId, nextId);
            defNode.setAttribute('id', nextId);
          });
          if (idRewriteMap.size > 0) {
            pageClone.querySelectorAll('svg *').forEach((svgEl) => {
              ['fill', 'stroke', 'clip-path', 'mask', 'filter'].forEach((attr) => {
                const rawVal = svgEl.getAttribute(attr);
                if (!rawVal || !rawVal.includes('url(#')) return;
                const rewritten = rawVal.replace(/url\(#([^)]+)\)/g, (m, refId: string) =>
                  idRewriteMap.has(refId) ? `url(#${idRewriteMap.get(refId)})` : m
                );
                if (rewritten !== rawVal) svgEl.setAttribute(attr, rewritten);
              });
            });
          }
          slot.replaceChildren(pageClone);
        }
      },
      hasEmptySlot ? 60 : 200
    );

    return () => {
      if (mirrorDebounceRef.current !== null) {
        window.clearTimeout(mirrorDebounceRef.current);
        mirrorDebounceRef.current = null;
      }
    };
  }, [
    isShowingAllMirrors,
    activeEditingTbId,
    dragBreakPreview,
    pageMetrics.count,
    pageMetrics.breaks,
    pageMetrics.totalHeightPx,
    cfg,
    resolvedCfg,
    mirrorPreviewScale,
    effectiveContentZoom,
  ]);

  if (!open) return null;

  const cssVars = buildPrintCssVars(cfg);

  // Decouple monitor/phone preview zoom (`viewZoom`) from document print scale (`cfg.scalePct`).
  // `cfg.scalePct` is applied as CSS `zoom` inside `.ks-a4-content` identically in Modal, PNG, and Chrome Print Preview!
  const effectivePreviewScale =
    viewZoom === 'fit' ? Math.max(0.32, Math.min(1.15, fitScale)) : viewZoom / 100;
  const paperPxW = paperWidthMm * 3.7795275591;
  const paperPxH = paperMinHeightMm * 3.7795275591;
  const marginTopPx = cfg.marginTopMm * 3.7795275591;
  const isPageViewActive = pageViewMode === 'pages' && !exportingPng && !exportingPdf;
  const activeLivePage =
    fullPageScope === 'all'
      ? 1
      : Math.max(1, Math.min(pageMetrics.count, fullPageScope));

  const getSliceBounds = (p: number) => {
    const safeP = Math.max(1, Math.min(pageMetrics.count, p));
    const yStart = safeP === 1 ? 0 : (pageMetrics.breaks[safeP - 2]?.yPx ?? 0);
    const yEnd =
      safeP < pageMetrics.count
        ? (pageMetrics.breaks[safeP - 1]?.yPx ?? pageMetrics.totalHeightPx)
        : pageMetrics.totalHeightPx;
    const shiftY = safeP === 1 ? 0 : marginTopPx - yStart;
    const topMaskPx = safeP === 1 ? 0 : marginTopPx;
    const visibleEndOnSheet = safeP === 1 ? yEnd : marginTopPx + (yEnd - yStart);
    const hasBottomMask = safeP < pageMetrics.count;
    const bottomMaskTopPx = Math.max(topMaskPx, Math.min(paperPxH, visibleEndOnSheet));
    return { safeP, yStart, yEnd, shiftY, topMaskPx, hasBottomMask, bottomMaskTopPx };
  };

  const liveSlice = getSliceBounds(activeLivePage);
  const mirrorPages =
    isPageViewActive && fullPageScope === 'all' && pageMetrics.count > 1
      ? Array.from({ length: pageMetrics.count - 1 }, (_, i) => i + 2)
      : [];

  const TABS: Array<{ id: PrintTab; label: string; icon: React.ReactNode }> = [
    { id: 'data', label: 'ទិន្នន័យ', icon: <Database className="h-3.5 w-3.5" /> },
    { id: 'insert', label: 'បញ្ចូល', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'page', label: 'ទំព័រ', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'table', label: 'តារាង', icon: <Table2 className="h-3.5 w-3.5" /> },
    { id: 'layers', label: 'Layers', icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'select', label: 'ជ្រើស', icon: <MousePointerClick className="h-3.5 w-3.5" /> },
  ];

  // Build human-readable hidden table row/col labels (NEVER expose raw keys like `t0_c3`!)
  const hiddenTableItems: HiddenTableItemLabel[] = (() => {
    const items: HiddenTableItemLabel[] = [];
    const root = contentRef.current;
    const getColLabel = (colKey: string) => {
      const m = /^t(\d+)_c(\d+)$/.exec(colKey);
      if (m && root) {
        const tbl = root.querySelectorAll('table')[Number(m[1])];
        const ths = tbl?.querySelectorAll('thead tr:last-child th, tr:first-child th');
        const txt = ths?.[Number(m[2])]?.textContent?.replace(/\s+/g, ' ').trim();
        if (txt) return txt.slice(0, 36);
      }
      return m ? `ជួរឈរទី ${Number(m[2]) + 1}` : 'ជួរឈរ';
    };
    const getRowLabel = (rowKey: string) => {
      const m = /^t(\d+)_r(\d+)$/.exec(rowKey);
      if (m && root) {
        const tbl = root.querySelectorAll('table')[Number(m[1])];
        const tr = tbl?.querySelector(`tr[data-ks-auto-row="${m[2]}"]`);
        const firstCells = tr?.querySelectorAll('td, th');
        const nameTxt = Array.from(firstCells || [])
          .slice(0, 3)
          .map((c) => c.textContent?.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join(' • ');
        if (nameTxt) return `ជួរ ${Number(m[2]) + 1} (${nameTxt.slice(0, 28)})`;
      }
      return m ? `ជួរដេកទី ${Number(m[2]) + 1}` : 'ជួរដេក';
    };

    const hiddenCols = new Set<string>();
    Object.entries(cfg.colStyles || {}).forEach(([k, st]) => {
      if (st?.hidden) hiddenCols.add(k);
    });
    (cfg.tableSheet?.clearedCols || []).forEach((k) => hiddenCols.add(k));
    hiddenCols.forEach((k) => items.push({ key: k, kind: 'col', label: getColLabel(k) }));

    const hiddenRows = new Set<string>();
    Object.entries(cfg.rowStyles || {}).forEach(([k, st]) => {
      if (st?.hidden) hiddenRows.add(k);
    });
    (cfg.tableSheet?.clearedRows || []).forEach((k) => hiddenRows.add(k));
    hiddenRows.forEach((k) => items.push({ key: k, kind: 'row', label: getRowLabel(k) }));

    return items;
  })();

  const handleRestoreHiddenTableItem = (kind: 'row' | 'col', key: string) => {
    updateCfg((prev) => {
      const ts = prev.tableSheet || {};
      if (kind === 'col') {
        const nextColStyles = { ...(prev.colStyles || {}) };
        if (nextColStyles[key]) nextColStyles[key] = { ...nextColStyles[key], hidden: false };
        return {
          ...prev,
          colStyles: nextColStyles,
          tableSheet: {
            ...ts,
            clearedCols: (ts.clearedCols || []).filter((x) => x !== key),
          },
        };
      }
      const nextRowStyles = { ...(prev.rowStyles || {}) };
      if (nextRowStyles[key]) nextRowStyles[key] = { ...nextRowStyles[key], hidden: false };
      return {
        ...prev,
        rowStyles: nextRowStyles,
        tableSheet: {
          ...ts,
          clearedRows: (ts.clearedRows || []).filter((x) => x !== key),
        },
      };
    });
    showNotice(`បានបង្ហាញ${kind === 'col' ? 'ជួរឈរ' : 'ជួរដេក'}ឡើងវិញ`);
  };

  const handleRestoreAllHiddenTableItems = () => {
    updateCfg((prev) => {
      const nextColStyles = { ...(prev.colStyles || {}) };
      Object.keys(nextColStyles).forEach((k) => {
        if (nextColStyles[k]?.hidden) nextColStyles[k] = { ...nextColStyles[k], hidden: false };
      });
      const nextRowStyles = { ...(prev.rowStyles || {}) };
      Object.keys(nextRowStyles).forEach((k) => {
        if (nextRowStyles[k]?.hidden) nextRowStyles[k] = { ...nextRowStyles[k], hidden: false };
      });
      return {
        ...prev,
        colStyles: nextColStyles,
        rowStyles: nextRowStyles,
        tableSheet: {
          ...(prev.tableSheet || {}),
          clearedCols: [],
          clearedRows: [],
        },
      };
    });
    showNotice('បានបង្ហាញជួរដេក និងជួរឈរទាំងអស់ឡើងវិញ');
  };

  const formatPageNumPreview = (pageNum: number, total: number): string => {
    const pn = normalizePageNumberConfig(cfg.pageNumberConfig);
    const pStr = pn.khmerDigits ? toKhmerDigits(pageNum) : String(pageNum);
    const tStr = pn.khmerDigits ? toKhmerDigits(total) : String(total);
    return pn.format === 'full' ? `ទំព័រ ${pStr} / ${tStr}` : `${pStr} / ${tStr}`;
  };

  // Merged Header, Titles, Khmer Dates & Signatures controls (rendered inside Tab `ទិន្នន័យ`)
  const mergedHeaderControls = (
    <div className="space-y-1.5">
      <CompactAccordion title="ចំណងជើងឯកសារ">
        <input
          type="text"
          value={cfg.customTitle}
          onChange={(e) => patchCfg({ customTitle: e.target.value })}
          placeholder="ឧ. លទ្ធផលប្រឡងតេស្តដើមឆ្នាំ"
          className="w-full rounded-lg border border-indigo-200 bg-indigo-50/40 px-2 py-1 text-[11px] font-extrabold text-indigo-950"
        />
        <input
          type="text"
          value={cfg.customSubtitle}
          onChange={(e) => patchCfg({ customSubtitle: e.target.value })}
          placeholder="ចំណងជើងរង (ថ្នាក់/ឆ្នាំសិក្សា)"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
        />
      </CompactAccordion>

      <CompactAccordion
        title="កាលបរិច្ឆេទខ្មែរ"
        summary={cfg.placeName || cfg.dateIso}
      >
        <div className="grid grid-cols-2 gap-1">
          <AppDatePicker
            value={cfg.dateIso}
            onChange={(iso) => handleSyncKhmerDates(iso, cfg.placeName)}
            className="w-full rounded-lg border border-amber-300 bg-white px-1.5 py-1 text-[10.5px] font-bold"
          />
          <input
            type="text"
            value={cfg.placeName}
            onChange={(e) => handleSyncKhmerDates(cfg.dateIso, e.target.value)}
            placeholder="ទីកន្លែង"
            className="w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-[10.5px] font-bold"
          />
        </div>
      </CompactAccordion>

      <CompactAccordion
        title="ក្បាលឆ្វេង (Dept/School)"
        summary={cfg.schoolLine3 || undefined}
      >
        <input
          type="text"
          value={cfg.deptLine1}
          onChange={(e) => patchCfg({ deptLine1: e.target.value })}
          placeholder="មន្ទីរអប់រំ យុវជន និងកីឡា"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
        />
        <input
          type="text"
          value={cfg.deptLine2}
          onChange={(e) => patchCfg({ deptLine2: e.target.value })}
          placeholder="ការិយាល័យអប់រំក្រុង/ស្រុក"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
        />
        <input
          type="text"
          value={cfg.schoolLine3}
          onChange={(e) => patchCfg({ schoolLine3: e.target.value })}
          placeholder="ឈ្មោះសាលារៀន"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
        />
      </CompactAccordion>

      <CompactAccordion
        title="គ្រូបន្ទុកថ្នាក់"
        summary={cfg.teacherNameOverride || undefined}
      >
        <input
          type="text"
          value={cfg.teacherLunarDate}
          onChange={(e) => {
            const val = e.target.value;
            patchCfg({ teacherLunarDate: val });
            if (periodDateKey) {
              savePeriodReportDate(periodDateKey.academicYearId, periodDateKey.periodId, {
                dateIso: cfg.dateIso,
                placeName: cfg.placeName,
                lunarDate: val,
                solarDate: cfg.teacherSolarDate,
              });
            }
          }}
          placeholder="ថ្ងៃចន្ទគតិខ្មែរ"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
        />
        <input
          type="text"
          value={cfg.teacherSolarDate}
          onChange={(e) => {
            const val = e.target.value;
            patchCfg({ teacherSolarDate: val });
            if (periodDateKey) {
              savePeriodReportDate(periodDateKey.academicYearId, periodDateKey.periodId, {
                dateIso: cfg.dateIso,
                placeName: cfg.placeName,
                lunarDate: cfg.teacherLunarDate,
                solarDate: val,
              });
            }
          }}
          placeholder="ទីកន្លែង . ថ្ងៃទី... ខែ... ឆ្នាំ..."
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
        />
        <div className="grid grid-cols-2 gap-1">
          <input
            type="text"
            value={cfg.teacherNameOverride}
            onChange={(e) => patchCfg({ teacherNameOverride: e.target.value })}
            placeholder="ឈ្មោះគ្រូ"
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
          />
          <input
            type="text"
            value={cfg.teacherPhoneOverride}
            onChange={(e) => patchCfg({ teacherPhoneOverride: e.target.value })}
            placeholder="លេខទូរស័ព្ទ"
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
          />
        </div>
        <label className="flex items-center gap-1.5 text-[10.5px] font-bold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.showTeacherPhone}
            onChange={(e) => patchCfg({ showTeacherPhone: e.target.checked })}
            className="h-3.5 w-3.5 accent-indigo-600"
          />
          បង្ហាញលេខទូរស័ព្ទគ្រូ
        </label>
      </CompactAccordion>

      <CompactAccordion
        title="នាយក"
        summary={cfg.principalRoleLabel || 'នាយក'}
        rightSlot={
          <label className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.showPrincipalDate}
              onChange={(e) => patchCfg({ showPrincipalDate: e.target.checked })}
              className="h-3 w-3 accent-indigo-600"
            />
            ថ្ងៃ
          </label>
        }
      >
        {cfg.showPrincipalDate && (
          <>
            <input
              type="text"
              value={cfg.principalLunarDate}
              onChange={(e) => patchCfg({ principalLunarDate: e.target.value })}
              placeholder="ថ្ងៃចន្ទគតិនាយក"
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
            />
            <input
              type="text"
              value={cfg.principalSolarDate}
              onChange={(e) => patchCfg({ principalSolarDate: e.target.value })}
              placeholder="ថ្ងៃសុរិយគតិនាយក"
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
            />
          </>
        )}
        <div className="grid grid-cols-2 gap-1">
          <input
            type="text"
            value={cfg.principalApprovalLine}
            onChange={(e) => patchCfg({ principalApprovalLine: e.target.value })}
            placeholder="បានឃើញ និងឯកភាព"
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
          />
          <input
            type="text"
            value={cfg.principalRoleLabel}
            onChange={(e) => patchCfg({ principalRoleLabel: e.target.value })}
            placeholder="នាយក"
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold"
          />
        </div>
        <input
          type="text"
          value={cfg.principalNameOverride}
          onChange={(e) => patchCfg({ principalNameOverride: e.target.value })}
          placeholder="ឈ្មោះនាយក (បើចង់បង្ហាញ)"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px]"
        />
      </CompactAccordion>
    </div>
  );

  const controlsContent = (
    <div className="space-y-2 text-[11px]">
      {/* Desktop Category Tabs (6 compact tabs including R2 Elements!) */}
      <div className="hidden lg:grid grid-cols-6 gap-0.5 rounded-xl bg-slate-100 p-0.5">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[8.5px] font-extrabold transition ${
              activeTab === tab.id
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.icon}
            <span className="truncate max-w-full">{tab.label}</span>
            {tab.id === 'select' && selection && (
              <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-blue-600" />
            )}
            {tab.id === 'data' && showRawTokens && (
              <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
          </button>
        ))}
      </div>

      {/* OPTIONAL DOC-SPECIFIC CONTROLS (e.g. Honor Roll themes/photo toggle) */}
      {extraPanelSection && (
        <div className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-2.5">
          {typeof extraPanelSection === 'function'
            ? extraPanelSection({ cfg, patchCfg, applyFullFrame: handleApplyFullFrame })
            : extraPanelSection}
        </div>
      )}

      {/* TAB 1: LIVE DATA INJECTION, TOKENS & CUSTOM VARS (Headers moved to ទំព័រ, Layers moved to Layers!) */}
      {activeTab === 'data' && (
        <PrintDataPanel
          cfg={cfg}
          liveFields={liveFields}
          liveMap={liveMap}
          selection={selection}
          showRawTokens={showRawTokens}
          onToggleShowRawTokens={() => setShowRawTokens((v) => !v)}
          onInjectToken={handleInjectToken}
          onInjectSummaryPreset={handleInjectSummaryPreset}
          onDetachRegion={handleDetachRegion}
          onRestoreRegion={handleRestoreRegion}
          onSelectTextbox={(id) => {
            setSelection({ kind: 'textbox', id });
            setActiveTab('select');
          }}
          onToggleLockTextbox={handleToggleLockTextbox}
          onToggleHideTextbox={handleToggleHideTextbox}
          onDuplicateTextbox={handleDuplicateTextbox}
          onSplitTextbox={(id, mode) => handleSplitTextbox(id, mode)}
          onDeleteTextbox={handleDeleteTextbox}
          onReorderTextbox={handleReorderTextbox}
          onChangeCustomVars={handleChangeCustomVars}
          hideLayersSection
        />
      )}

      {/* TAB 2: INSERT (4 clean pills: អក្សរ | រាង/ត្រា | R2 | ក្រាប) */}
      {activeTab === 'insert' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: 'text', label: 'អក្សរ' },
                { id: 'shapes', label: 'រាង/ត្រា' },
                { id: 'r2', label: 'R2' },
                { id: 'charts', label: `ក្រាប${(cfg.charts || []).length > 0 ? `(${(cfg.charts || []).length})` : ''}` },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setInsertSubTab(sub.id)}
                className={`rounded-lg py-1.5 text-[10px] font-extrabold transition truncate px-0.5 ${
                  insertSubTab === sub.id
                    ? 'bg-white text-indigo-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {insertSubTab === 'text' && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleAddTextbox}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                បន្ថែមប្រអប់អក្សរ (TextBox)
              </button>
              <button
                type="button"
                onClick={() => handleInjectSummaryPreset(false)}
                className="w-full flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-left hover:bg-emerald-50"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-extrabold text-emerald-950 truncate">បញ្ចូលសង្ខេប A–F រស់</p>
                  <p className="text-[9.5px] text-emerald-800 truncate">ភ្ជាប់ក្រោមតារាងស្វ័យប្រវត្តិ</p>
                </div>
                <Plus className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('data')}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
              >
                បើក Live Tokens {'{{}}'} →
              </button>
            </div>
          )}

          {insertSubTab === 'shapes' && (
            <PrintShapesPanel
              existingCount={(cfg.textboxes || []).length}
              maxZIndex={(cfg.textboxes || []).reduce((m, t) => Math.max(m, t.zIndex || 10), 10)}
              onInsertTextbox={(box) => {
                updateCfg((prev) => ({
                  ...prev,
                  textboxes: [...(prev.textboxes || []), box],
                }));
                setSelection({ kind: 'textbox', id: box.id });
                setSelectedTextboxIds([box.id]);
                setActiveTab('select');
                showNotice(`បានបញ្ចូល «${box.label || 'រាង/ត្រា'}»`);
              }}
            />
          )}

          {insertSubTab === 'r2' && (
            <PrintElementsPanel
              elements={cfg.elements || []}
              selectedElementId={selection?.kind === 'element' ? selection.id : null}
              canEdit={canEdit}
              onAddElement={handleAddElement}
              onSelectElement={(id) => {
                const found = (cfg.elements || []).find((x) => x.id === id);
                setSelection({ kind: 'element', id, label: found?.label });
                setSelectedTextboxIds([]);
                setActiveTab('select');
              }}
              onToggleHide={handleToggleHideElement}
              onToggleLock={handleToggleLockElement}
              onResetElement={handleResetElement}
              onDuplicateElement={handleDuplicateElement}
              onDeleteElement={handleDeleteElement}
            />
          )}

          {insertSubTab === 'charts' && (
            <PrintChartsPanel
              charts={cfg.charts || []}
              selectedChartId={selection?.kind === 'chart' ? selection.id : null}
              liveChartData={liveChartData}
              canEdit={canEdit}
              onAddChart={handleAddChart}
              onSelectChart={(id) => {
                const found = (cfg.charts || []).find((x) => x.id === id);
                setSelection({ kind: 'chart', id, label: found?.title });
                setSelectedTextboxIds([]);
                setActiveTab('select');
              }}
              onToggleHide={handleToggleHideChart}
              onToggleLock={handleToggleLockChart}
              onDuplicateChart={handleDuplicateChart}
              onDeleteChart={handleDeleteChart}
            />
          )}
        </div>
      )}

      {/* TAB 5: UNIFIED LAYERS PANEL */}
      {activeTab === 'layers' && (
        <PrintLayersPanel
          cfg={cfg}
          selection={selection}
          hiddenTableItems={hiddenTableItems}
          onSelectTextbox={(id) => {
            setSelection({ kind: 'textbox', id });
            setSelectedTextboxIds([id]);
            setActiveTab('select');
          }}
          onToggleHideTextbox={handleToggleHideTextbox}
          onToggleLockTextbox={handleToggleLockTextbox}
          onReorderTextbox={(id, dir) => handleReorderTextbox(id, dir)}
          onDuplicateTextbox={handleDuplicateTextbox}
          onDeleteTextbox={handleDeleteTextbox}
          onSelectElement={(id) => {
            const found = (cfg.elements || []).find((x) => x.id === id);
            setSelection({ kind: 'element', id, label: found?.label });
            setSelectedTextboxIds([]);
            setActiveTab('select');
          }}
          onToggleHideElement={handleToggleHideElement}
          onToggleLockElement={handleToggleLockElement}
          onReorderElement={handleReorderElement}
          onDuplicateElement={handleDuplicateElement}
          onDeleteElement={handleDeleteElement}
          onSelectChart={(id) => {
            const found = (cfg.charts || []).find((x) => x.id === id);
            setSelection({ kind: 'chart', id, label: found?.title });
            setSelectedTextboxIds([]);
            setActiveTab('select');
          }}
          onToggleHideChart={handleToggleHideChart}
          onToggleLockChart={handleToggleLockChart}
          onReorderChart={handleReorderChart}
          onDuplicateChart={handleDuplicateChart}
          onDeleteChart={handleDeleteChart}
          onRestoreRegion={handleRestoreRegion}
          onRestoreHiddenTableItem={handleRestoreHiddenTableItem}
          onRestoreAllHiddenTableItems={handleRestoreAllHiddenTableItems}
        />
      )}

      {/* TAB 6: SELECTION / TEXTBOX INSPECTOR */}
      {activeTab === 'select' && (
        <SelectionInspectorPanel
          cfg={cfg}
          selection={selection}
          liveFields={liveFields}
          onChangeSelection={setSelection}
          onPatchCfg={patchCfg}
          onUpdateElementStyle={handleUpdateElementStyle}
          onEditCellText={handleTableCellEdit}
          onFitColumnToData={() => handleFitColumnToData()}
          onAddTextbox={handleAddTextbox}
          onUpdateTextbox={handleUpdateTextbox}
          onDuplicateTextbox={handleDuplicateTextbox}
          onDeleteTextbox={handleDeleteTextbox}
          onToggleLockTextbox={handleToggleLockTextbox}
          onToggleHideTextbox={handleToggleHideTextbox}
          onToggleTextboxAnchor={handleToggleTextboxAnchor}
          onReorderTextbox={handleReorderTextbox}
          selectedTextboxIds={selectedTextboxIds}
          onAlignSelectedTextboxes={handleAlignSelectedTextboxes}
          onToggleGroupTextboxes={handleToggleGroupTextboxes}
          onSplitTextbox={handleSplitTextbox}
          onDetachRegion={handleDetachRegion}
          onOpenDataTab={() => setActiveTab('data')}
          richSelectionMeta={richSelectionMeta}
          onApplyRichSelection={handleApplyRichSelection}
          onClearRichSelection={handleClearRichSelection}
          onUpdateElement={handleUpdateElement}
          onResetElement={handleResetElement}
          onDuplicateElement={handleDuplicateElement}
          onDeleteElement={handleDeleteElement}
          onToggleLockElement={handleToggleLockElement}
          onToggleHideElement={handleToggleHideElement}
          onToggleLayerElement={handleToggleLayerElement}
          onOpenElementsTab={() => {
            setInsertSubTab('r2');
            setActiveTab('insert');
          }}
          onUpdateChart={handleUpdateChart}
          onDuplicateChart={handleDuplicateChart}
          onDeleteChart={handleDeleteChart}
          onToggleHideChart={handleToggleHideChart}
          onToggleLockChart={handleToggleLockChart}
          onToggleLayerChart={handleToggleLayerChart}
          onToggleAnchorChart={handleToggleChartAnchor}
          onResetChart={handleResetChart}
          onOpenChartsTab={() => {
            setInsertSubTab('charts');
            setActiveTab('insert');
          }}
        />
      )}

      {/* TAB 1: PAGE (Compact Dropdowns + Collapsible Groups) */}
      {activeTab === 'page' && (
        <div className="space-y-2">
          {/* Transparent Report Background Toggle (default ON so R2 frames show through) */}
          <label className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 px-2.5 py-1.5 cursor-pointer">
            <div className="min-w-0">
              <p className="text-[10.5px] font-extrabold text-indigo-950 truncate">
                ផ្ទៃខាងក្រោយថ្លា (Transparent)
              </p>
              <p className="text-[9.5px] text-slate-500 truncate">
                បង្ហាញស៊ុម & watermark ឆ្លងតារាង
              </p>
            </div>
            <input
              type="checkbox"
              checked={cfg.transparentReportBg !== false}
              onChange={(e) => patchCfg({ transparentReportBg: e.target.checked })}
              className="h-4 w-4 rounded accent-indigo-600 shrink-0"
            />
          </label>

          {/* Preset 1-line Dropdown */}
          <div className="flex items-center gap-1">
            <CompactSelectMenu
              className="flex-1"
              title="ទម្រង់គំរូ (Presets)"
              prefix="Preset"
              value=""
              options={allPresets.map((pst) => ({
                value: pst.id,
                label: pst.name,
                subLabel: pst.builtIn ? 'គំរូលំនាំដើម' : 'រក្សាទុកផ្ទាល់ខ្លួន',
              }))}
              onChange={(id) => {
                const pst = allPresets.find((x) => x.id === id);
                if (pst) {
                  patchCfg(pst.patch);
                  showNotice(`បានអនុវត្ត «${pst.name}»`);
                }
              }}
            />
            <button
              type="button"
              onClick={() => setSavingPreset((v) => !v)}
              title="រក្សាទុក Preset ថ្មី"
              className="shrink-0 h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-indigo-700 hover:bg-indigo-50"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
            </button>
          </div>
          {savingPreset && (
            <form onSubmit={handleSavePreset} className="flex items-center gap-1">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="ឈ្មោះ Preset..."
                className="flex-1 min-w-0 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-[11px] font-bold focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-2 py-1 text-[10.5px] font-extrabold text-white shrink-0"
              >
                រក្សា
              </button>
            </form>
          )}
          {customPresets.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {customPresets.map((pst) => (
                <span
                  key={pst.id}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/70 pl-2 pr-1 py-0.5 text-[9.5px] font-bold text-indigo-900 max-w-full"
                >
                  <button
                    type="button"
                    onClick={() => {
                      patchCfg(pst.patch);
                      showNotice(`បានអនុវត្ត «${pst.name}»`);
                    }}
                    className="truncate max-w-[140px]"
                  >
                    {pst.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleDeletePreset(pst.id);
                      showNotice(`បានលុប Preset «${pst.name}»`);
                    }}
                    title="លុប Preset"
                    aria-label={`លុប ${pst.name}`}
                    className="rounded-full p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <CompactAccordion
            title="ក្រដាស & ទិសដៅ"
            summary={`${cfg.paperSize} • ${cfg.orientation === 'portrait' ? 'បញ្ឈរ' : 'ផ្ដេក'}`}
            defaultOpen
          >
            <CompactSelectMenu
              title="ទំហំក្រដាស (ISO A-Series)"
              value={cfg.paperSize}
              options={PAPER_SIZE_DEFS.map((ps) => {
                const dims = getPaperDimensionsMm(ps.key, cfg.orientation);
                return {
                  value: ps.key,
                  label: `${ps.key} (${dims.widthMm}×${dims.heightMm}mm)`,
                };
              })}
              onChange={(val) => patchCfg({ paperSize: val as PaperSizeKey })}
            />
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5">
              {(
                [
                  { id: 'portrait', label: 'បញ្ឈរ' },
                  { id: 'landscape', label: 'ផ្ដេក' },
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => patchCfg({ orientation: o.id })}
                  className={`rounded-md py-1 text-[10.5px] font-extrabold transition ${
                    cfg.orientation === o.id
                      ? 'bg-white text-indigo-800 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </CompactAccordion>

          <CompactAccordion
            title="Scale & Page Fit"
            summary={`${cfg.scalePct}%`}
            defaultOpen
          >
            <div>
              <div className="flex items-center justify-between mb-0.5 text-[10.5px]">
                <span className="font-bold text-slate-600">Scale</span>
                <span className="font-extrabold text-indigo-700 tabular-nums">
                  {cfg.scalePct}%
                  {cfg.autoFitWidth !== false && autoWidthScale < 0.995
                    ? ` → ${Math.round(effectiveContentZoom * 100)}%`
                    : ''}
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={120}
                value={cfg.scalePct}
                onChange={(e) => patchCfg({ scalePct: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>
            <div className="flex items-center gap-1">
              <CompactSelectMenu
                className="flex-1"
                title="Page Fit Mode"
                value={cfg.fitMode || (cfg.autoFitWidth === false ? 'continue' : 'fit_width')}
                options={[
                  { value: 'continue', label: 'បន្តទំព័រ (Continue)' },
                  { value: 'fit_width', label: 'Fit ទទឹង (Width)' },
                  { value: 'fit_height', label: 'Fit បណ្ដោយ (Height)' },
                  { value: 'fit_page', label: 'Fit ១ ទំព័រ (W+H)' },
                ]}
                onChange={(val) =>
                  patchCfg({
                    fitMode: val as PrintFitMode,
                    autoFitWidth: val !== 'continue',
                  })
                }
              />
              <button
                type="button"
                onClick={handleApplyAutoFit}
                title={`សារ៉េឱ្យសម ១ ទំព័រ ${cfg.paperSize}`}
                className="shrink-0 h-7 px-2 rounded-lg bg-amber-50 border border-amber-300 text-[10px] font-extrabold text-amber-950 hover:bg-amber-100 inline-flex items-center gap-1"
              >
                <Maximize2 className="h-3 w-3" />
                1p
              </button>
            </div>
            {(cfg.manualPageBreaks?.length || 0) > 0 && (
              <button
                type="button"
                onClick={() => patchCfg({ manualPageBreaks: [] })}
                className="w-full rounded-lg border border-rose-200 bg-rose-50 py-1 text-[10px] font-extrabold text-rose-800 hover:bg-rose-100"
              >
                ↺ សម្អាតបន្ទាត់បំបែក ({cfg.manualPageBreaks?.length})
              </button>
            )}
          </CompactAccordion>

          <CompactAccordion
            title="គែមក្រដាស (Margins)"
            summary={`${cfg.marginTopMm}/${cfg.marginRightMm}/${cfg.marginBottomMm}/${cfg.marginLeftMm}mm`}
          >
            <div className="grid grid-cols-2 gap-1.5">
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
                  className="flex items-center justify-between gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1"
                >
                  <span className="text-[10.5px] font-bold text-slate-600">{label}</span>
                  <input
                    type="number"
                    min={3}
                    max={25}
                    value={cfg[k]}
                    onChange={(e) =>
                      patchCfg({ [k]: Math.max(3, Math.min(25, Number(e.target.value) || 8)) })
                    }
                    className="w-10 text-center font-extrabold text-slate-900 border border-slate-200 bg-white rounded py-0.5 text-[10.5px]"
                  />
                </label>
              ))}
            </div>
          </CompactAccordion>

          {!hideColumnMode && (
            <CompactAccordion
              title="ជួរឈរតារាង"
              summary={cfg.columnMode === 'double' ? `២ ជួរ • ${cfg.splitAt || 'Auto'}` : '១ ជួរ'}
            >
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => patchCfg({ columnMode: 'double' })}
                  className={`rounded-md py-1 text-[10.5px] font-extrabold ${
                    cfg.columnMode === 'double' ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  ២ ជួរទន្ទឹមគ្នា
                </button>
                <button
                  type="button"
                  onClick={() => patchCfg({ columnMode: 'single' })}
                  className={`rounded-md py-1 text-[10.5px] font-extrabold ${
                    cfg.columnMode === 'single' ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  ១ ជួរពេញ
                </button>
              </div>
              {cfg.columnMode === 'double' && (
                <div>
                  <div className="flex items-center justify-between text-[10.5px] mb-0.5">
                    <span className="font-bold text-slate-600">ជួរឆ្វេង (0=Auto)</span>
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
            </CompactAccordion>
          )}

          {/* Merged Fonts & Color/B&W inside ទំព័រ */}
          <CompactAccordion
            title="ពុម្ពអក្សរ & ពណ៌/B&W"
            summary={`${cfg.bodyFont} • ${cfg.colorMode === 'bw' ? 'B&W' : 'ពណ៌'}`}
          >
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => patchCfg({ colorMode: 'color' })}
                  className={`rounded-md py-1 text-[10.5px] font-extrabold ${
                    cfg.colorMode === 'color' ? 'bg-white text-indigo-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  🎨 ពណ៌ផ្លូវការ
                </button>
                <button
                  type="button"
                  onClick={() => patchCfg({ colorMode: 'bw' })}
                  className={`rounded-md py-1 text-[10.5px] font-extrabold ${
                    cfg.colorMode === 'bw' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600'
                  }`}
                >
                  ⬛ ខ្មៅ-ស (B&W)
                </button>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-600 block">តួតារាង ({cfg.bodySizePt}pt)</span>
                <KhmerFontPicker
                  value={cfg.bodyFont}
                  onChange={(v) => patchCfg({ bodyFont: v })}
                  title="ជ្រើស Font តួតារាង"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={6}
                    max={13}
                    step={0.5}
                    value={cfg.bodySizePt}
                    onChange={(e) => patchCfg({ bodySizePt: Number(e.target.value) })}
                    className="flex-1 min-w-0 accent-indigo-600"
                  />
                  <button
                    type="button"
                    onClick={() => patchCfg({ bodyBold: !cfg.bodyBold })}
                    className={`inline-flex items-center gap-0.5 rounded-lg border px-2 h-6 text-[10px] font-extrabold ${
                      cfg.bodyBold
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <Bold className="h-3 w-3" /> B
                  </button>
                </div>
                <div className="flex items-center gap-1 justify-end">
                  {(
                    [
                      { id: 'left', icon: <AlignLeft className="h-3 w-3" /> },
                      { id: 'center', icon: <AlignCenter className="h-3 w-3" /> },
                      { id: 'right', icon: <AlignRight className="h-3 w-3" /> },
                    ] as const
                  ).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => patchCfg({ textAlign: al.id })}
                      className={`rounded-md border p-1 ${
                        cfg.textAlign === al.id
                          ? 'border-indigo-400 bg-indigo-50 text-indigo-800'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                      aria-label={al.id}
                    >
                      {al.icon}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1 pt-1.5 border-t border-slate-100">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold text-slate-600">ចំណងជើង ({cfg.titleSizePt}pt)</span>
                  <div className="flex items-center gap-1">
                    {TITLE_COLOR_SWATCHES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => patchCfg({ titleColor: col, colorMode: 'color' })}
                        className={`h-4 w-4 rounded-full border-2 ${
                          cfg.titleColor === col ? 'border-slate-900 scale-110' : 'border-white shadow-xs'
                        }`}
                        style={{ backgroundColor: col }}
                        aria-label={col}
                      />
                    ))}
                  </div>
                </div>
                <KhmerFontPicker
                  value={cfg.titleFont}
                  onChange={(v) => patchCfg({ titleFont: v })}
                  title="ជ្រើស Font ចំណងជើង"
                />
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

              <div className="space-y-1 pt-1.5 border-t border-slate-100">
                <span className="text-[10px] font-bold text-slate-600 block">ក្បាលតារាង ({cfg.headerSizePt}pt)</span>
                <KhmerFontPicker
                  value={cfg.headerFont}
                  onChange={(v) => patchCfg({ headerFont: v })}
                  title="ជ្រើស Font ក្បាលតារាង"
                />
                <input
                  type="range"
                  min={6}
                  max={13}
                  step={0.5}
                  value={cfg.headerSizePt}
                  onChange={(e) => patchCfg({ headerSizePt: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100">
                <div>
                  <div className="flex justify-between text-[9.5px] mb-0.5">
                    <span className="font-bold text-slate-600">កម្ពស់ជួរ</span>
                    <span className="font-extrabold text-indigo-700">{cfg.lineHeight.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={1.05}
                    max={2.0}
                    step={0.05}
                    value={cfg.lineHeight}
                    onChange={(e) => patchCfg({ lineHeight: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[9.5px] mb-0.5">
                    <span className="font-bold text-slate-600">គម្លាតអក្សរ</span>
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
            </div>
          </CompactAccordion>

          {/* Moved Khmer Official Header, Dates & Signatures */}
          <CompactAccordion title="ក្បាល & ហត្ថលេខាខ្មែរ">
            {mergedHeaderControls}
          </CompactAccordion>

          {/* Running Page Numbers Footer */}
          <CompactAccordion
            title="លេខទំព័រ (Page Numbers)"
            summary={cfg.pageNumberConfig?.enabled ? 'បើក' : 'បិទ'}
            rightSlot={
              <input
                type="checkbox"
                checked={Boolean(cfg.pageNumberConfig?.enabled)}
                onChange={(e) => {
                  const cur = normalizePageNumberConfig(cfg.pageNumberConfig);
                  patchCfg({ pageNumberConfig: { ...cur, enabled: e.target.checked } });
                }}
                className="h-3.5 w-3.5 accent-indigo-600 rounded"
              />
            }
          >
            {(() => {
              const pn = normalizePageNumberConfig(cfg.pageNumberConfig || DEFAULT_PAGE_NUMBER_CONFIG);
              const setPn = (p: Partial<typeof pn>) =>
                patchCfg({ pageNumberConfig: normalizePageNumberConfig({ ...pn, ...p }) });
              return (
                <div className="space-y-2 text-[10.5px]">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setPn({ format: 'full' })}
                      className={`rounded-lg border py-1 font-extrabold ${
                        pn.format === 'full'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      ទំព័រ 1 / 2
                    </button>
                    <button
                      type="button"
                      onClick={() => setPn({ format: 'short' })}
                      className={`rounded-lg border py-1 font-extrabold ${
                        pn.format === 'short'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      1 / 2
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'left', label: 'ឆ្វេង' },
                        { id: 'center', label: 'កណ្ដាល' },
                        { id: 'right', label: 'ស្ដាំ' },
                      ] as const
                    ).map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => setPn({ align: al.id })}
                        className={`rounded-lg border py-1 font-extrabold ${
                          pn.align === al.id
                            ? 'border-indigo-500 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {al.label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="font-bold text-slate-700">លេខខ្មែរ (១ / ២)</span>
                    <input
                      type="checkbox"
                      checked={pn.khmerDigits}
                      onChange={(e) => setPn({ khmerDigits: e.target.checked })}
                      className="h-3.5 w-3.5 accent-indigo-600 rounded"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10px] font-bold text-slate-600">
                      <span>ទំហំអក្សរលេខទំព័រ</span>
                      <span>{pn.fontSizePt}pt</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={14}
                      step={0.5}
                      value={pn.fontSizePt}
                      onChange={(e) => setPn({ fontSizePt: Number(e.target.value) })}
                      className="w-full accent-indigo-600"
                    />
                  </label>
                </div>
              );
            })()}
          </CompactAccordion>
        </div>
      )}

      {/* TAB 3: TABLE (Google Sheets Formatting + Row/Col Management) */}
      {activeTab === 'table' && (
        <PrintTableToolsPanel
          cfg={cfg}
          selection={selection}
          cellRange={cellRange}
          multiSelectMode={multiSelectMode}
          onToggleMultiSelectMode={() => setMultiSelectMode((v) => !v)}
          hideColumnMode={hideColumnMode}
          showSchoolRankToggle={showSchoolRankToggle}
          onPatchCfg={patchCfg}
          onPatchTableSheet={handlePatchTableSheet}
          onConvertToTable={handleConvertToTable}
          onInsertRows={(pos, count) => handleInsertRows(pos, count)}
          onInsertCols={(pos, count) => handleInsertCols(pos, count)}
          onFitColumnToData={() => handleFitColumnToData()}
          onMergeSelectedCells={handleMergeSelectedCells}
          onUnmergeAtSelection={handleUnmergeAtSelection}
          onToggleGroupRows={handleToggleGroupRows}
          onToggleGroupCols={handleToggleGroupCols}
          onToggleGroupCollapse={handleToggleGroupCollapse}
          onDeleteGroup={handleDeleteGroup}
          onClearTableSheet={handleClearTableSheet}
          onApplyBorderAction={handleApplyBorderAction}
          onApplyBorderRulesCombo={handleApplyBorderRulesCombo}
          onToggleGridlines={handleToggleGridlines}
          hiddenTableItems={hiddenTableItems}
          onRestoreHiddenTableItem={handleRestoreHiddenTableItem}
          onRestoreAllHiddenTableItems={handleRestoreAllHiddenTableItems}
        />
      )}
    </div>
  );

  return createPortal(
    <div
      className="ks-modal-backdrop ks-print-modal-root !p-0 !items-stretch"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ks-modal-card ks-print-modal-card !w-screen !max-w-none !h-[100dvh] !max-h-[100dvh] !rounded-none bg-white shadow-none">
        {/* Compact Fullscreen Studio Top Bar (~44px single row) */}
        <div className="shrink-0 flex items-center justify-between gap-1.5 border-b border-slate-200 bg-white px-2 py-1.5 sm:px-3 no-print">
          <div className="flex items-center gap-1 min-w-0 flex-1">
            {backLabel && (
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 h-7 text-[10.5px] font-extrabold text-slate-700 hover:bg-slate-100"
                aria-label="ត្រឡប់ក្រោយ"
              >
                <span>←</span>
                <span className="hidden lg:inline">{backLabel}</span>
              </button>
            )}
            <div className="hidden sm:flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 shrink-0">
              <Printer className="h-3.5 w-3.5" />
            </div>
            <div className="flex items-center gap-1 min-w-0">
              <span
                title={`${cfg.paperSize} (${paperWidthMm}×${paperMinHeightMm}mm) ${cfg.orientation === 'portrait' ? 'បញ្ឈរ' : 'ផ្ដេក'}`}
                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 h-6 text-[10px] font-extrabold text-slate-800 tabular-nums whitespace-nowrap"
              >
                <span>{cfg.paperSize}</span>
                <span className="hidden min-[400px]:inline text-slate-400">·</span>
                <span
                  className={`hidden min-[400px]:inline ${
                    pageMetrics.count > 1 ? 'text-amber-800' : 'text-emerald-700'
                  }`}
                >
                  {pageMetrics.count}ទ
                </span>
              </span>
              {!canEdit && (
                <span className="hidden sm:inline shrink-0 rounded-full bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-600">
                  មើលប៉ុណ្ណោះ
                </span>
              )}
              {headerExtra && <div className="hidden lg:flex items-center gap-1 min-w-0">{headerExtra}</div>}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Compact Zoom Dropdown (desktop/tablet — never truncates Auto!) */}
            <CompactSelectMenu
              title="Zoom Preview"
              value={String(viewZoom)}
              className="hidden sm:block w-auto min-w-[78px]"
              buttonClassName="h-7 px-2 text-[10.5px] bg-slate-50 w-auto whitespace-nowrap"
              options={[
                { value: 'fit', label: `Auto ${Math.round(effectivePreviewScale * 100)}%` },
                { value: '60', label: '60%' },
                { value: '80', label: '80%' },
                { value: '100', label: '100%' },
                { value: '120', label: '120%' },
              ]}
              onChange={(val) => setViewZoom(val === 'fit' ? 'fit' : Number(val))}
            />

            {canEdit && (
              <>
                {/* Templates Save & Default Button (desktop/tablet; mobile accesses in ⋮) */}
                <button
                  type="button"
                  onClick={() => {
                    setTemplates(loadPrintTemplates());
                    setDefaultTemplateMap(getDefaultTemplateMap());
                    setTemplateSyncMeta(loadPrintTemplatesSyncMeta());
                    setTemplatesOpen((v) => !v);
                  }}
                  title={
                    activeTemplate && isTemplateDirty
                      ? `គំរូ «${activeTemplate.name}» មានការកែមិនទាន់ Update`
                      : 'គំរូ (Save & Set Default Template)'
                  }
                  className={`relative hidden sm:inline-flex items-center gap-1 rounded-lg border px-2 h-7 text-[10.5px] font-extrabold transition ${
                    activeDefaultTplId
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Star className={`h-3 w-3 ${activeDefaultTplId ? 'fill-amber-400 text-amber-600' : ''}`} />
                  <span className="hidden md:inline">គំរូ</span>
                  {activeTemplate && isTemplateDirty && (
                    <span
                      aria-label="មានការកែមិនទាន់ Update"
                      className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white"
                    />
                  )}
                </button>

                {/* 1-Click Update Template Button (desktop/tablet only so 360px mobile top bar never overflows!) */}
                {activeTemplate && isTemplateDirty && (
                  <button
                    type="button"
                    onClick={() => handleUpdateActiveTemplate(activeTemplate.id)}
                    title={`Update គំរូ «${activeTemplate.name}»`}
                    className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2 h-7 text-[10.5px] font-extrabold text-white shadow-xs hover:bg-amber-600 transition shrink-0"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Update</span>
                  </button>
                )}

                {/* Undo / Redo */}
                <button
                  type="button"
                  disabled={past.length === 0}
                  onClick={handleUndo}
                  title="Undo (Ctrl+Z)"
                  className="rounded-lg border border-slate-200 bg-slate-50 h-7 w-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={future.length === 0}
                  onClick={handleRedo}
                  title="Redo (Ctrl+Y)"
                  className="hidden sm:flex rounded-lg border border-slate-200 bg-slate-50 h-7 w-7 items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>

                {/* Show + Text in top bar ONLY on desktop (lg+) so mobile never duplicates bottom dock! */}
                <button
                  type="button"
                  onClick={handleAddTextbox}
                  title="បន្ថែម TextBox"
                  className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 h-7 text-[11px] font-extrabold text-indigo-800 hover:bg-indigo-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>អក្សរ</span>
                </button>
              </>
            )}

            {/* More Actions Dropdown (⋮): Fit 1p / PNG / Reset / Clear Page Breaks */}
            <button
              type="button"
              onClick={() => setTopMenuOpen((v) => !v)}
              title="សកម្មភាពបន្ថែម (More)"
              aria-label="សកម្មភាពបន្ថែម"
              className={`rounded-lg border h-7 w-7 flex items-center justify-center transition ${
                topMenuOpen
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>

            {/* Image Quality Picker Button (រូបភាព x2–x5) */}
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => {
                setTopMenuOpen(false);
                setExportMenuOpen((v) => !v);
              }}
              title={`ទាញយករូបភាព PNG (គុណភាព x${exportScale})`}
              aria-label="រូបភាព"
              className={`hidden sm:inline-flex items-center gap-1 rounded-lg border px-2 h-7 text-[11px] font-extrabold transition disabled:opacity-50 ${
                exportMenuOpen
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              {exportingPng ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImageDown className="h-3.5 w-3.5" />
              )}
              <span>រូបភាព</span>
              <span className="rounded bg-emerald-600/15 px-1 text-[9.5px] font-black tabular-nums">
                x{exportScale}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {/* True Vector PDF Button (Cloudflare Browser Rendering — 1-click download, NO Print Preview!) */}
            <button
              type="button"
              disabled={exportingPdf || exportingPng}
              onClick={() => void handleDownloadPdf()}
              title="ទាញយក PDF អក្សរពិត (Vector • 1-click តាម Cloudflare)"
              aria-label="រក្សាទុក PDF"
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 sm:px-2.5 h-7 text-[11px] font-extrabold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
            >
              {exportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5" />
              )}
              <span>PDF</span>
            </button>

            {/* Preflight Check Button (Desktop) */}
            <button
              type="button"
              onClick={() => setPreflightOpen(true)}
              title="ត្រួតពិនិត្យមុន Print (Preflight)"
              aria-label="ត្រួតពិនិត្យមុន Print"
              className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 h-7 text-[10.5px] font-extrabold text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>ពិនិត្យ</span>
            </button>

            <button
              type="button"
              onClick={() => handlePrint(false)}
              title="បោះពុម្ព (Print)"
              className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 h-7 text-[11px] font-extrabold text-white shadow-xs hover:bg-indigo-700"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>បោះពុម្ព</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="បិទ"
              className="rounded-lg border border-slate-200 h-7 w-7 flex items-center justify-center text-slate-500 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Image / PDF Quality Picker Portal (z-[65] mobile bottom sheet / desktop dropdown — AGENTS.md compliant) */}
        {exportMenuOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="ks-picker-backdrop no-print sm:bg-transparent sm:items-start sm:justify-end sm:pt-12 sm:pr-24"
              data-ks-keep-edit="1"
              onClick={(e) => {
                if (e.target === e.currentTarget) setExportMenuOpen(false);
              }}
            >
              <div className="ks-modal-sheet max-w-xs w-full sm:w-64 rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900">គុណភាពរូបភាព PNG</p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {paperWidthMm}×{paperMinHeightMm}mm • ~
                      {Math.round(paperPxW * exportScale)}×{Math.round(paperPxH * exportScale)}px / ទំព័រ
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExportMenuOpen(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {PRINT_EXPORT_SCALES.map((opt) => {
                    const active = exportScale === opt.scale;
                    return (
                      <button
                        key={opt.scale}
                        type="button"
                        onClick={() => handleSelectExportScale(opt.scale)}
                        className={`flex flex-col items-center justify-center rounded-xl border py-1.5 px-1 transition ${
                          active
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50'
                        }`}
                      >
                        <span className="text-xs font-black tabular-nums">{opt.label}</span>
                        <span
                          className={`text-[8.5px] font-bold leading-tight mt-0.5 ${
                            active ? 'text-emerald-100' : 'text-slate-400'
                          }`}
                        >
                          {opt.scale * 96}dpi
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[10px] text-slate-500 text-center">
                  {PRINT_EXPORT_SCALES.find((x) => x.scale === exportScale)?.desc}
                </p>

                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={exportingPng}
                    onClick={() => {
                      setExportMenuOpen(false);
                      void handleDownloadPng(exportScale);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <ImageDown className="h-3.5 w-3.5" />
                    <span>ទាញយករូបភាព PNG (x{exportScale})</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingPdf || exportingPng}
                    onClick={() => {
                      setExportMenuOpen(false);
                      void handleDownloadPdf();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>PDF អក្សរពិត (Vector)</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

        {/* Top Bar More Actions Portal Menu (z-[65] mobile bottom sheet / desktop dropdown) */}
        {topMenuOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="ks-picker-backdrop no-print sm:bg-transparent sm:items-start sm:justify-end sm:p-12"
              data-ks-keep-edit="1"
              onClick={(e) => {
                if (e.target === e.currentTarget) setTopMenuOpen(false);
              }}
            >
              <div className="ks-modal-sheet max-w-xs w-full sm:w-60 rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200 p-2 space-y-1">
                <p className="px-2 py-1 text-[10.5px] font-extrabold text-slate-500">
                  {cfg.paperSize} • {pageMetrics.count} ទំព័រ • សកម្មភាពបន្ថែម
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setTopMenuOpen(false);
                      setTemplates(loadPrintTemplates());
                      setDefaultTemplateMap(getDefaultTemplateMap());
                      setTemplateSyncMeta(loadPrintTemplatesSyncMeta());
                      setTemplatesOpen(true);
                    }}
                    className="sm:hidden w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-50"
                  >
                    <Star className="h-3.5 w-3.5 text-amber-500" />
                    គំរូ (Templates)
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTopMenuOpen(false);
                    setPreflightOpen(true);
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  ត្រួតពិនិត្យមុន Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTopMenuOpen(false);
                    handlePrint(false);
                  }}
                  className="sm:hidden w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  បោះពុម្ព (Print)
                </button>
                <div className="border-t border-slate-100 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    handleChangePageViewMode(
                      pageViewMode === 'lines' ? 'pages' : 'lines'
                    );
                    setTopMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {pageViewMode === 'lines' ? 'ប្ដូរទៅ មើលពេញទំព័រ' : 'ប្ដូរទៅ ខ្សែផ្តាច់ទំព័រ'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleApplyAutoFit();
                    setTopMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-50"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  បង្រួម ១ ទំព័រ (Fit 1 Page)
                </button>
                <button
                  type="button"
                  disabled={exportingPng}
                  onClick={() => {
                    setTopMenuOpen(false);
                    setExportMenuOpen(true);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-2">
                    <ImageDown className="h-3.5 w-3.5" />
                    រូបភាព PNG (x2–x5)
                  </span>
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black">
                    x{exportScale}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTopMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <span className="inline-flex items-center gap-2">
                    <Keyboard className="h-3.5 w-3.5" />
                    ផ្លូវកាត់ក្ដារចុច
                  </span>
                  <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-mono">
                    ?
                  </kbd>
                </button>
                {(cfg.manualPageBreaks?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      patchCfg({ manualPageBreaks: [] });
                      setTopMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    សម្អាតបន្ទាត់បំបែក ({cfg.manualPageBreaks?.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleResetDefault();
                    setTopMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 border-t border-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  កំណត់ឡើងវិញ (Reset)
                </button>
              </div>
            </div>,
            document.body
          )}

        {/* Full Templates Manager Popover (Save, Load, ★ Set Default auto-apply, Export/Import JSON) */}
        {canEdit &&
          templatesOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="ks-picker-backdrop no-print sm:bg-slate-900/20 sm:items-center sm:justify-center sm:p-4"
              data-ks-keep-edit="1"
              onClick={(e) => {
                if (e.target === e.currentTarget) setTemplatesOpen(false);
              }}
            >
              <div className="ks-modal-card max-w-md w-full rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden max-h-[82dvh]">
                <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-100 bg-slate-50">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Star className="h-4 w-4 text-amber-500 fill-amber-400 shrink-0" />
                    <span className="text-xs font-extrabold text-slate-900 truncate">
                      គំរូ (Templates) & Default
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {cloudSyncState === 'syncing' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[9.5px] font-extrabold text-indigo-700 whitespace-nowrap">
                        <Loader2 className="h-2.5 w-2.5 animate-spin shrink-0" />
                        <span>កំពុង Sync...</span>
                      </span>
                    )}
                    {cloudSyncState === 'synced' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[9.5px] font-extrabold text-emerald-700 whitespace-nowrap">
                        <Cloud className="h-2.5 w-2.5 shrink-0" />
                        <span>Cloud ✓</span>
                      </span>
                    )}
                    {cloudSyncState === 'offline' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-300 px-2 py-0.5 text-[9.5px] font-extrabold text-slate-600 whitespace-nowrap">
                        <CloudOff className="h-2.5 w-2.5 shrink-0" />
                        <span>Offline</span>
                      </span>
                    )}
                    {cloudSyncState === 'missing_table' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2 py-0.5 text-[9.5px] font-extrabold text-amber-800 whitespace-nowrap">
                        <span>មិនទាន់ Migrate DB</span>
                      </span>
                    )}
                    {cloudSyncState === 'error' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[9.5px] font-extrabold text-rose-700 whitespace-nowrap">
                        <span>Sync បរាជ័យ</span>
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={cloudSyncState === 'syncing' || uploadingLocal}
                      onClick={() => void syncTemplatesFromCloud({ forceFull: true })}
                      className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:text-indigo-600 hover:border-indigo-200 disabled:opacity-40"
                      title="Refresh ពី Cloud"
                      aria-label="Refresh ពី Cloud"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${cloudSyncState === 'syncing' ? 'animate-spin' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemplatesOpen(false)}
                      className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500"
                      aria-label="បិទ"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Cloud Sync Notices & 1-click Local-to-Cloud Upload Banner */}
                {cloudSyncState === 'missing_table' && (
                  <div className="shrink-0 px-3 py-2 border-b border-amber-200 bg-amber-50 text-[10.5px] text-amber-900 leading-snug">
                    មិនទាន់រកឃើញតារាង <b>public.print_templates</b> នៅលើ Supabase ទេ។ សូមរត់ឯកសារ{' '}
                    <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[9.5px] break-all">
                      supabase/migrations/018_print_templates.sql
                    </code>{' '}
                    ក្នុង Supabase SQL Editor ជាមុនសិន។
                  </div>
                )}

                {cloudSyncState === 'error' && cloudError && (
                  <div className="shrink-0 px-3 py-1.5 border-b border-rose-200 bg-rose-50 text-[10.5px] text-rose-800 break-words">
                    {cloudError}
                  </div>
                )}

                {pendingUploadCount > 0 && (
                  <div className="shrink-0 px-3 py-2 border-b border-indigo-200 bg-indigo-50/90 flex flex-col gap-2 min-w-0">
                    <p className="text-[10.5px] font-bold text-indigo-950 min-w-0 leading-snug">
                      មានគំរូក្នុងម៉ាស៊ីន <b>{pendingUploadCount}</b> មិនទាន់ Upload ទៅ Cloud ទេ
                    </p>
                    <button
                      type="button"
                      disabled={uploadingLocal || cloudSyncState === 'syncing'}
                      onClick={() => void handleUploadLocalTemplates()}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[10.5px] font-extrabold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {uploadingLocal ? (
                        <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                      ) : (
                        <Upload className="h-3 w-3 shrink-0" />
                      )}
                      <span className="truncate">
                        Upload គំរូក្នុងម៉ាស៊ីនទៅ Cloud ({pendingUploadCount})
                      </span>
                    </button>
                  </div>
                )}

                {/* Save New Template Form (Strictly per-report, NOT global!) */}
                <form
                  onSubmit={handleSaveTemplate}
                  className="shrink-0 p-3 border-b border-slate-100 space-y-2 bg-white"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newTplName}
                      onChange={(e) => setNewTplName(e.target.value)}
                      placeholder="ឈ្មោះគំរូ (ឧ. គំរូសាលា ១ ទំព័រ)"
                      className="flex-1 min-w-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:border-indigo-400"
                    />
                    <button
                      type="submit"
                      className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-indigo-700"
                    >
                      Save
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 font-extrabold text-indigo-800 truncate">
                      ដាច់ដោយឡែកសម្រាប់៖ {resolvedDocLabel}
                    </span>
                    <span className="text-[9.5px] text-slate-400 shrink-0">មិន Global ទេ</span>
                  </div>
                </form>

                {/* Active Template Bar (1-click Update current template when dirty) */}
                {activeTemplate && (
                  <div className="shrink-0 px-3 py-2 border-b border-slate-100 bg-indigo-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="text-[11px] font-extrabold text-indigo-950 truncate max-w-full">
                          {activeTemplate.name}
                        </span>
                        <span className="shrink-0 rounded-full bg-indigo-100 border border-indigo-200 px-1.5 py-0.5 text-[9px] font-extrabold text-indigo-800">
                          កំពុងប្រើ
                        </span>
                        {isTemplateDirty && (
                          <span className="shrink-0 rounded-full bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-900">
                            មានការកែ
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!isTemplateDirty}
                      onClick={() => handleUpdateActiveTemplate(activeTemplate.id)}
                      className={`shrink-0 inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[10.5px] font-extrabold transition ${
                        isTemplateDirty
                          ? 'bg-amber-500 text-white hover:bg-amber-600 shadow-xs'
                          : 'bg-white border border-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {isTemplateDirty ? (
                        <>
                          <RefreshCw className="h-3 w-3" />
                          <span>Update គំរូនេះ</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-3 w-3" />
                          <span>ដូចគំរូ</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* Saved Templates List (ONLY templates for this exact report!) */}
                <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                  {docTemplates.length > 0 && (
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={tplSearch}
                        onChange={(e) => setTplSearch(e.target.value)}
                        placeholder="ស្វែងរកគំរូ..."
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 focus:bg-white pl-8 pr-2.5 py-1.5 text-[11px] font-bold focus:outline-none focus:border-indigo-400"
                      />
                    </div>
                  )}
                  {docTemplates.length === 0 ? (
                    <p className="text-[11px] text-slate-500 text-center py-5">
                      មិនទាន់មានគំរូសម្រាប់ <b>{resolvedDocLabel}</b> នៅឡើយទេ — រៀបចំទម្រង់ (TextBox {'{{token}}'}, Font, ពណ៌, គែម) រួចចុច <b>Save</b>!
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {docTemplates
                        .filter((tpl) =>
                          tplSearch.trim()
                            ? tpl.name.toLowerCase().includes(tplSearch.trim().toLowerCase())
                            : true
                        )
                        .map((tpl) => {
                        const isDef = defaultTemplateMap[resolvedDocTypeKey] === tpl.id;
                        const isActive = activeTemplateId === tpl.id;
                        const isSynced = syncedIdSet.has(tpl.id);
                        const isRenaming = editingTplId === tpl.id;
                        const snapPaper = tpl.snapshot.paperSize || 'A4';
                        const snapOrient = tpl.snapshot.orientation === 'landscape' ? 'ផ្ដេក' : 'បញ្ឈរ';
                        const snapTbCount = tpl.snapshot.textboxes?.length || 0;
                        const snapChCount = tpl.snapshot.charts?.length || 0;
                        const snapBw = tpl.snapshot.colorMode === 'bw' ? ' • B&W' : '';
                        const snapDate = tpl.updatedAt
                          ? ` • ${tpl.updatedAt.slice(0, 10)}`
                          : '';
                        return (
                          <div
                            key={tpl.id}
                            className={`flex flex-col gap-1.5 rounded-xl border p-2 transition min-w-0 ${
                              isDef
                                ? 'border-amber-300 bg-amber-50/70'
                                : isActive
                                ? 'border-indigo-300 bg-indigo-50/50'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            {isRenaming ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleRenameTemplate(tpl.id, editingTplName);
                                }}
                                className="flex items-center gap-1"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingTplName}
                                  maxLength={120}
                                  onChange={(e) => setEditingTplName(e.target.value)}
                                  className="flex-1 min-w-0 rounded-lg border border-indigo-400 bg-white px-2 py-1 text-xs font-bold focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="rounded-lg bg-indigo-600 px-2 py-1 text-[10px] font-extrabold text-white shrink-0"
                                >
                                  រក្សា
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTplId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 shrink-0"
                                >
                                  បិទ
                                </button>
                              </form>
                            ) : (
                            <div className="flex items-center justify-between gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleApplyTemplate(tpl)}
                              className="flex-1 min-w-0 text-left"
                            >
                              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                <span className="text-xs font-extrabold text-slate-900 truncate max-w-full">
                                  {tpl.name}
                                </span>
                                {isActive && (
                                  <span className="shrink-0 rounded-full bg-indigo-100 border border-indigo-200 px-1.5 py-0.5 text-[9px] font-extrabold text-indigo-800">
                                    កំពុងប្រើ
                                  </span>
                                )}
                                {isDef && (
                                  <span className="shrink-0 rounded-full bg-amber-200 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-950">
                                    Default
                                  </span>
                                )}
                                {!isSynced && cloudSyncState !== 'missing_table' && (
                                  <span className="shrink-0 rounded-full bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-500">
                                    Local
                                  </span>
                                )}
                              </div>
                              <p className="text-[9.5px] text-slate-500 truncate mt-0.5">
                                {snapPaper} {snapOrient} • {snapTbCount} TextBox
                                {snapChCount > 0 ? ` • ${snapChCount} ក្រាប` : ''}
                                {snapBw}
                                {snapDate}
                                {isSynced ? ' • Cloud' : ''}
                              </p>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              {isActive && (
                                <button
                                  type="button"
                                  disabled={!isTemplateDirty}
                                  onClick={() => handleUpdateActiveTemplate(tpl.id)}
                                  title={
                                    isTemplateDirty
                                      ? 'Update គំរូនេះដោយការកែថ្មី'
                                      : 'ដូចគំរូ'
                                  }
                                  className={`h-7 px-1.5 rounded-lg border inline-flex items-center justify-center gap-0.5 text-[9.5px] font-extrabold transition ${
                                    isTemplateDirty
                                      ? 'border-amber-400 bg-amber-500 text-white hover:bg-amber-600'
                                      : 'border-slate-200 bg-white text-slate-300 cursor-not-allowed'
                                  }`}
                                >
                                  {isTemplateDirty ? (
                                    <RefreshCw className="h-3 w-3" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTplId(tpl.id);
                                  setEditingTplName(tpl.name);
                                }}
                                title="ប្ដូរឈ្មោះគំរូ"
                                className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicateTemplate(tpl)}
                                title="ចម្លងគំរូ"
                                className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleDefaultTemplate(tpl)}
                                title={isDef ? 'ដក Default' : 'ដាក់ជា Default សម្រាប់របាយការណ៍នេះ'}
                                className={`h-7 w-7 rounded-lg border flex items-center justify-center transition ${
                                  isDef
                                    ? 'border-amber-400 bg-amber-100 text-amber-700'
                                    : 'border-slate-200 bg-white text-slate-400 hover:text-amber-600'
                                }`}
                              >
                                <Star className={`h-3.5 w-3.5 ${isDef ? 'fill-amber-500' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTemplate(tpl.id)}
                                title="លុបគំរូ"
                                className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {otherTemplates.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setShowOtherTemplates((v) => !v)}
                        className="w-full flex items-center justify-between text-[10px] font-bold text-slate-500 hover:text-slate-700 py-1"
                      >
                        <span>គំរូពីរបាយការណ៍ផ្សេង / ចាស់ ({otherTemplates.length})</span>
                        <span>{showOtherTemplates ? '▲' : '▼'}</span>
                      </button>
                      {showOtherTemplates && (
                        <div className="mt-1 space-y-1">
                          {otherTemplates.map((tpl) => (
                            <div
                              key={tpl.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2 py-1.5"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-bold text-slate-700 truncate">{tpl.name}</p>
                                <p className="text-[9px] text-slate-400 truncate">
                                  {tpl.docType === 'global' ? 'គំរូចាស់ (Global)' : getPrintDocTypeLabel(tpl.docType)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleCloneTemplateToThisDoc(tpl)}
                                  className="rounded-md bg-white border border-indigo-200 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-700 hover:bg-indigo-50"
                                  title="ចម្លងមកជារបាយការណ៍នេះ"
                                >
                                  ចម្លងមកទីនេះ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTemplate(tpl.id)}
                                  className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                                  title="លុបគំរូ"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Actions: Export / Import JSON */}
                <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-100 bg-slate-50">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportTemplates}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <Download className="h-3 w-3" />
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => tplFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <Upload className="h-3 w-3" />
                      Import
                    </button>
                    <input
                      ref={tplFileInputRef}
                      type="file"
                      accept="application/json"
                      onChange={handleImportTemplatesFile}
                      className="hidden"
                    />
                  </div>
                  {activeDefaultTplId && (
                    <button
                      type="button"
                      onClick={() => {
                        const defTpl = resolveDefaultTemplateForDoc(resolvedDocTypeKey);
                        if (defTpl) handleApplyTemplate(defTpl);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-100 border border-amber-300 px-2 py-1 text-[10.5px] font-extrabold text-amber-950 hover:bg-amber-200"
                    >
                      <Star className="h-3 w-3 fill-amber-500" />
                      ប្រើ Default
                    </button>
                  )}
                </div>
              </div>
            </div>,
            document.body
          )}

        {/* Mobile Context Bar (when headerExtra is provided, e.g. Month/Student switcher or Edit Data) */}
        {headerExtra && (
          <div className="md:hidden shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-200 bg-slate-50 px-2 py-1 no-print">
            {headerExtra}
          </div>
        )}

        {/* Main 2-Pane Workspace */}
        <div className="ks-print-modal-body flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
          {/* Desktop Compact Left Sidebar (280px, hidden for read-only viewers!) */}
          {canEdit && (
            <aside
              data-ks-keep-edit="1"
              className="hidden lg:block w-[280px] shrink-0 border-r border-slate-200 bg-white overflow-y-auto p-2.5 no-print"
            >
              {controlsContent}
            </aside>
          )}

          {/* Center Zoomable A4 Canvas Desk */}
          <div className="ks-print-modal-desk flex-1 min-h-0 flex flex-col bg-slate-200/85 overflow-hidden">
            {/* Conditional Contextual Multi-Cell Bar (ONLY shown when 2+ cells are selected!) */}
            {cellRange && (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol) && (
              <div className="shrink-0 flex flex-wrap items-center justify-center gap-1.5 px-2 py-1 bg-sky-50 border-b border-sky-200 text-[10.5px] font-extrabold text-sky-950 no-print">
                <span>
                  ⊞ {cellRange.endRow - cellRange.startRow + 1}×{cellRange.endCol - cellRange.startCol + 1}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateElementStyle(
                      'cell',
                      `t${cellRange.tableIdx}_r${cellRange.startRow}_c${cellRange.startCol}`,
                      {
                        bold: !cfg.cellStyles?.[`t${cellRange.tableIdx}_r${cellRange.startRow}_c${cellRange.startCol}`]?.bold,
                      }
                    )
                  }
                  className="rounded-md bg-white border border-sky-300 px-1.5 py-0.5 text-sky-900 hover:bg-sky-100"
                  title="ដិត (Bold) គ្រប់ប្រអប់ដែលជ្រើស"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('select')}
                  className="rounded-md bg-white border border-sky-300 px-2 py-0.5 text-sky-900 hover:bg-sky-100"
                  title="បើកផ្ទាំងកែម៉ូដលម្អិត"
                >
                  កែម៉ូដ
                </button>
                <button
                  type="button"
                  onClick={handleMergeSelectedCells}
                  className="rounded-md bg-sky-600 px-2 py-0.5 text-white hover:bg-sky-700"
                >
                  Merge
                </button>
                <button
                  type="button"
                  onClick={handleToggleGroupRows}
                  className="rounded-md bg-white border border-sky-300 px-2 py-0.5 text-sky-900 hover:bg-sky-50"
                >
                  Group
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateElementStyle(
                      'cell',
                      `t${cellRange.tableIdx}_r${cellRange.startRow}_c${cellRange.startCol}`,
                      null
                    )
                  }
                  className="rounded-md bg-white border border-rose-200 px-1.5 py-0.5 text-rose-700 hover:bg-rose-50"
                  title="លុបម៉ូដលើគ្រប់ប្រអប់ដែលជ្រើស"
                >
                  ↺
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCellRange(null);
                    setMultiSelectMode(false);
                  }}
                  className="rounded-md px-1.5 py-0.5 text-sky-700 hover:bg-sky-200"
                  aria-label="បោះបង់"
                >
                  ×
                </button>
              </div>
            )}

            {/* Canva-Style Floating White Pill Toolbar (hidden for read-only viewers!) */}
            {canEdit && selection && !exportingPng && (
              <PrintCanvaToolbar
                cfg={cfg}
                selection={selection}
                richSelectionText={
                  selection.kind === 'textbox' && richSelectionMeta?.tbId === selection.id
                    ? richSelectionMeta.text
                    : undefined
                }
                copyStyleActive={Boolean(copiedStyle)}
                liveFields={liveFields}
                selectedTextboxIds={selectedTextboxIds}
                onInjectTokenIntoSelected={(tokenKey) => handleInjectToken(tokenKey, 'selected_box')}
                onUpdateTextbox={handleUpdateTextbox}
                onSelectTextbox={(id) => {
                  setSelection({ kind: 'textbox', id });
                  setSelectedTextboxIds([id]);
                }}
                onReorderTextbox={handleReorderTextbox}
                onToggleLockTextbox={handleToggleLockTextbox}
                onToggleHideTextbox={handleToggleHideTextbox}
                onAlignSelectedTextboxes={handleAlignSelectedTextboxes}
                onApplyBorderAction={handleApplyBorderAction}
                onApplyBorderRulesCombo={handleApplyBorderRulesCombo}
                onToggleGridlines={handleToggleGridlines}
                onApplyRichOrTextboxStyle={handleApplyRichOrTextboxStyle}
                onUpdateElementStyle={handleUpdateElementStyle}
                onUpdateElement={handleUpdateElement}
                onResetElement={handleResetElement}
                onDuplicateElement={handleDuplicateElement}
                onDeleteElement={handleDeleteElement}
                onToggleLockElement={handleToggleLockElement}
                onToggleLayerElement={handleToggleLayerElement}
                onUpdateChart={handleUpdateChart}
                onToggleAnchorChart={handleToggleChartAnchor}
                onToggleLayerChart={handleToggleLayerChart}
                onToggleLockChart={handleToggleLockChart}
                onDuplicateChart={handleDuplicateChart}
                onDeleteChart={handleDeleteChart}
                onOpenInspector={() => {
                  setActiveTab('select');
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setMobileSheetOpen(true);
                  }
                }}
                onToggleCopyStyle={handleToggleCopyStyle}
              />
            )}

            {/* Guard Banner: warns when a multi-page report has page-anchored textboxes, charts, or elements that can overlap rows */}
            {canEdit &&
              !exportingPng &&
              pageMetrics.count > 1 &&
              (riskyPageAnchoredTextboxes.length > 0 ||
                riskyPageAnchoredCharts.length > 0 ||
                riskyPageAnchoredElements.length > 0) && (
                <div className="print:hidden no-print shrink-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-2.5 py-1.5 bg-amber-50 border-b border-amber-200 text-amber-950 text-[11px]">
                  <span className="min-w-0 flex items-start sm:items-center gap-1.5 font-bold break-words leading-snug">
                    <span className="shrink-0" aria-hidden="true">⚠️</span>
                    <span className="min-w-0">
                      ឯកសារមាន {pageMetrics.count} ទំព័រ — មាន{' '}
                      {riskyPageAnchoredTextboxes.length +
                        riskyPageAnchoredCharts.length +
                        riskyPageAnchoredElements.length}{' '}
                      ធាតុភ្ជាប់លើទំព័រ (អាចជាន់តារាងពេល Print)
                    </span>
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleApplyAutoFit}
                      className="min-w-0 truncate rounded-md border border-amber-400 bg-white px-2 py-1 text-[10.5px] font-extrabold text-amber-950 hover:bg-amber-100"
                    >
                      Fit 1 ទំព័រ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (riskyPageAnchoredTextboxes.length > 0) {
                          handleAnchorTextboxesToAfterTable(
                            riskyPageAnchoredTextboxes.map((tb) => tb.id)
                          );
                        }
                        if (riskyPageAnchoredCharts.length > 0) {
                          handleAnchorChartsToAfterTable(
                            riskyPageAnchoredCharts.map((ch) => ch.id)
                          );
                        }
                        if (riskyPageAnchoredElements.length > 0) {
                          handleAnchorElementsToAfterTable(
                            riskyPageAnchoredElements.map((el) => el.id)
                          );
                        }
                      }}
                      className="min-w-0 truncate rounded-md bg-emerald-600 px-2 py-1 text-[10.5px] font-extrabold text-white hover:bg-emerald-700"
                    >
                      ភ្ជាប់ក្រោមតារាង
                    </button>
                  </div>
                </div>
              )}

            {/* Slim Page View & Jump Bar */}
            <div className="shrink-0 flex items-center gap-1.5 px-2 py-1 bg-slate-100/95 border-b border-slate-200 overflow-x-auto no-scrollbar no-print ks-editor-chrome">
              <div className="inline-flex shrink-0 rounded-lg bg-slate-200/80 p-0.5">
                <button
                  type="button"
                  onClick={() => handleChangePageViewMode('lines')}
                  className={`rounded-md px-2 py-0.5 text-[10.5px] font-extrabold whitespace-nowrap transition ${
                    pageViewMode === 'lines'
                      ? 'bg-white text-indigo-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ខ្សែផ្តាច់
                </button>
                <button
                  type="button"
                  onClick={() => handleChangePageViewMode('pages')}
                  className={`rounded-md px-2 py-0.5 text-[10.5px] font-extrabold whitespace-nowrap transition ${
                    pageViewMode === 'pages'
                      ? 'bg-white text-indigo-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ទំព័រពេញ
                </button>
              </div>

              <span className="h-4 w-px bg-slate-300 shrink-0" aria-hidden="true" />

              {pageViewMode === 'lines' ? (
                pageMetrics.count > 1 ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-bold text-slate-500 whitespace-nowrap">
                      លោត៖
                    </span>
                    {Array.from({ length: pageMetrics.count }, (_, idx) => {
                      const p = idx + 1;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            const targetY =
                              p === 1 ? 0 : (pageMetrics.breaks[p - 2]?.yPx ?? 0);
                            canvasScrollRef.current?.scrollTo({
                              top: Math.max(0, targetY * effectivePreviewScale - 12),
                              behavior: 'smooth',
                            });
                          }}
                          className="h-6 min-w-[24px] rounded-md border border-slate-300 bg-white px-1.5 text-[10.5px] font-extrabold text-slate-700 hover:border-indigo-400 hover:text-indigo-700 tabular-nums shrink-0"
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-[10.5px] font-bold text-slate-500 whitespace-nowrap tabular-nums">
                    ទំព័រ 1 / 1
                  </span>
                )
              ) : (
                <div className="flex items-center gap-1 shrink-0">
                  {pageMetrics.count > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setFullPageScope('all');
                          canvasScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`h-6 rounded-md border px-2 text-[10px] font-extrabold whitespace-nowrap transition shrink-0 ${
                          fullPageScope === 'all'
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        ទាំងអស់
                      </button>
                      {Array.from({ length: pageMetrics.count }, (_, idx) => {
                        const p = idx + 1;
                        const active = fullPageScope === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setFullPageScope(p);
                              canvasScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className={`h-6 min-w-[24px] rounded-md border px-1.5 text-[10.5px] font-extrabold tabular-nums transition shrink-0 ${
                              active
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400'
                            }`}
                          >
                            {p}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={fullPageScope === 'all' || activeLivePage <= 1}
                        onClick={() => {
                          const prevP = Math.max(1, activeLivePage - 1);
                          setFullPageScope(prevP);
                          canvasScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        aria-label="ទំព័រមុន"
                        className="h-6 w-6 rounded-md border border-slate-300 bg-white inline-flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-35 shrink-0"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={fullPageScope !== 'all' && activeLivePage >= pageMetrics.count}
                        onClick={() => {
                          const nextP =
                            fullPageScope === 'all'
                              ? Math.min(pageMetrics.count, 2)
                              : Math.min(pageMetrics.count, activeLivePage + 1);
                          setFullPageScope(nextP);
                          canvasScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        aria-label="ទំព័របន្ទាប់"
                        className="h-6 w-6 rounded-md border border-slate-300 bg-white inline-flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-35 shrink-0"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <span
                    title="ការមើលទំព័រពេញមិនស្ទួនក្បាលតារាង <thead> លើទំព័រ 2/3 ទេ តែ Chrome Print & PDF ស្ទួនធម្មតា"
                    className="ml-0.5 text-[10.5px] font-bold text-slate-600 whitespace-nowrap tabular-nums"
                  >
                    {fullPageScope === 'all' && pageMetrics.count > 1
                      ? `ទំព័រ 1–${pageMetrics.count} / ${pageMetrics.count}`
                      : `ទំព័រ ${activeLivePage} / ${pageMetrics.count}`}
                  </span>
                  {pageMetrics.count > 1 && (
                    <span
                      title="ការមើលទំព័រពេញមិនស្ទួនក្បាលតារាង <thead> លើទំព័រ 2/3 ទេ តែ Chrome Print & PDF ស្ទួនធម្មតា"
                      className="hidden md:inline-block ml-1 rounded bg-slate-200/80 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-600 whitespace-nowrap"
                    >
                      Preview មិនស្ទួន &lt;thead&gt; (Print/PDF ស្ទួនធម្មតា)
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Scrollable Paper Viewport */}
            <div
              ref={canvasScrollRef}
              className={`ks-print-modal-canvas flex-1 min-h-0 overflow-auto p-2.5 sm:p-5 flex items-start justify-center ${
                copiedStyle ? 'cursor-crosshair' : ''
              }`}
            >
              {/* Scaled wrapper keeps exact scrollbars on screen across ALL pages; reset to block/auto during Chrome Print */}
              <div
                className={`ks-print-paper-wrap ks-page-stack flex flex-col items-center shrink-0 ${
                  isPageViewActive && fullPageScope === 'all' && pageMetrics.count > 1
                    ? 'gap-4 sm:gap-5'
                    : 'gap-0'
                }`}
                style={{
                  width: `${paperPxW * effectivePreviewScale}px`,
                  minHeight: isPageViewActive
                    ? undefined
                    : `${Math.max(paperPxH, pageMetrics.totalHeightPx) * effectivePreviewScale}px`,
                  position: 'relative',
                  flexShrink: 0,
                }}
              >
                {/* Live Page Header Badge (only in Full Page 'all' view with multiple pages) */}
                {isPageViewActive && fullPageScope === 'all' && pageMetrics.count > 1 && (
                  <div className="ks-editor-chrome no-print flex items-center justify-between gap-2 w-full">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-900/85 px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                      <span>ទំព័រ 1 / {pageMetrics.count}</span>
                      <span className="rounded bg-emerald-500/30 px-1 text-[9px] text-emerald-200">
                        កែផ្ទាល់
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFullPageScope(1);
                        canvasScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-extrabold text-indigo-700 hover:bg-indigo-50"
                    >
                      ផ្ដោតទំព័រនេះ
                    </button>
                  </div>
                )}

                {/* External slice viewport wraps paperRef — NEVER clip or translate paperRef itself! */}
                <div
                  className={`ks-page-slice-viewport relative ${
                    isPageViewActive
                      ? 'bg-white shadow-xl ring-1 ring-slate-300/80 overflow-hidden'
                      : 'overflow-visible'
                  }`}
                  style={
                    isPageViewActive
                      ? {
                          width: `${paperPxW * effectivePreviewScale}px`,
                          height: `${paperPxH * effectivePreviewScale}px`,
                          flexShrink: 0,
                        }
                      : {
                          width: `${paperPxW * effectivePreviewScale}px`,
                          minHeight: `${Math.max(paperPxH, pageMetrics.totalHeightPx) * effectivePreviewScale}px`,
                          position: 'relative',
                          flexShrink: 0,
                        }
                  }
                >
                  <div
                    className="ks-page-slice-stage relative"
                    style={
                      isPageViewActive && liveSlice.shiftY !== 0
                        ? { transform: `translateY(${liveSlice.shiftY * effectivePreviewScale}px)` }
                        : undefined
                    }
                  >
                    <div
                      ref={paperRef}
                      onPointerDown={canEdit ? handlePaperPointerDown : undefined}
                      onPointerMove={canEdit ? handlePaperPointerMove : undefined}
                      onClick={canEdit ? handlePaperClick : undefined}
                      onContextMenu={canEdit ? handlePaperContextMenu : undefined}
                      className={`ks-a4-paper bg-white ${
                        isPageViewActive ? '' : 'shadow-xl ring-1 ring-slate-300/80'
                      } ${exportingPng ? 'ks-exporting-png' : ''} ${
                        canEdit && !exportingPng ? 'ks-a4-interactive' : ''
                      } ${cfg.colorMode === 'bw' ? 'ks-bw-print' : ''}`}
                      style={{
                        width: `${paperWidthMm}mm`,
                        minHeight: `${paperMinHeightMm - 0.5}mm`,
                        padding: `${cfg.marginTopMm}mm ${cfg.marginRightMm}mm ${cfg.marginBottomMm}mm ${cfg.marginLeftMm}mm`,
                        boxSizing: 'border-box',
                        transform:
                          effectivePreviewScale !== 1
                            ? `scale(${effectivePreviewScale})`
                            : undefined,
                        transformOrigin: 'top left',
                        ...cssVars,
                      }}
                    >
                  {/* Behind-Text TextBox Layer (watermarks & background shapes behind document!) */}
                  <div className="ks-print-overlay-layer pointer-events-none absolute inset-0 overflow-visible" style={{ zIndex: 0 }}>
                    <PrintCanvasOverlay
                      layerFilter="behind"
                      textboxes={cfg.textboxes || []}
                      selectedId={selection?.kind === 'textbox' ? selection.id : null}
                      selectedIds={selectedTextboxIds}
                      enterEditSignal={enterEditSignal}
                      paperRef={paperRef}
                      bw={cfg.colorMode === 'bw'}
                      hideChrome={exportingPng || !canEdit}
                      liveMap={liveMap}
                      showRawTokens={showRawTokens && !exportingPng && canEdit}
                      onSelect={(id, opts) => {
                        setSelection({ kind: 'textbox', id });
                        if (opts?.shiftKey) {
                          setSelectedTextboxIds((prev) =>
                            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                          );
                        } else {
                          setSelectedTextboxIds([id]);
                        }
                        setActiveTab('select');
                      }}
                      onUpdate={handleUpdateTextbox}
                      onBatchUpdate={handleBatchUpdateTextboxes}
                      onDuplicate={handleDuplicateTextbox}
                      onDelete={handleDeleteTextbox}
                      onToggleLock={handleToggleLockTextbox}
                      onRichSelectionChange={handleRichSelectionChange}
                      onEditingChange={setActiveEditingTbId}
                      onCommitDrag={commitPendingDrag}
                    />
                    <PrintElementsOverlay
                      layerFilter="behind"
                      anchorMode="page"
                      paperHeightMm={paperMinHeightMm}
                      elements={cfg.elements || []}
                      selectedId={selection?.kind === 'element' ? selection.id : null}
                      paperRef={paperRef}
                      bw={cfg.colorMode === 'bw'}
                      hideChrome={exportingPng || !canEdit}
                      preferProxy={exportingPng}
                      onSelect={(id) => {
                        const found = (cfg.elements || []).find((x) => x.id === id);
                        setSelection({ kind: 'element', id, label: found?.label });
                        setSelectedTextboxIds([]);
                        setActiveTab('select');
                      }}
                      onUpdate={handleUpdateElement}
                      onReset={handleResetElement}
                      onDuplicate={handleDuplicateElement}
                      onDelete={handleDeleteElement}
                      onToggleLock={handleToggleLockElement}
                      onToggleLayer={handleToggleLayerElement}
                      onCommitDrag={commitPendingDrag}
                    />
                    <PrintChartsOverlay
                      layerFilter="behind"
                      anchorMode="page"
                      charts={cfg.charts || []}
                      dataset={liveChartData}
                      selectedId={selection?.kind === 'chart' ? selection.id : null}
                      paperRef={paperRef}
                      paperHeightMm={paperMinHeightMm}
                      bw={cfg.colorMode === 'bw'}
                      hideChrome={exportingPng || !canEdit}
                      onSelect={(id) => {
                        const found = (cfg.charts || []).find((x) => x.id === id);
                        setSelection({ kind: 'chart', id, label: found?.title });
                        setSelectedTextboxIds([]);
                        setActiveTab('select');
                      }}
                      onUpdate={handleUpdateChart}
                      onDuplicate={handleDuplicateChart}
                      onDelete={handleDeleteChart}
                      onToggleLock={handleToggleLockChart}
                      onToggleLayer={handleToggleLayerChart}
                      onToggleAnchor={handleToggleChartAnchor}
                      onCommitDrag={commitPendingDrag}
                    />
                  </div>

                  {/* Outer shell carries margins in @media print (at zoom:1) so CSS zoom NEVER shrinks print margins! */}
                  <div
                    className="ks-a4-content-shell"
                    style={{ position: 'relative', zIndex: 1 }}
                  >
                    <div
                      ref={contentRef}
                      className={`ks-a4-content ${cfg.transparentReportBg !== false ? 'ks-transparent-bg' : ''}`}
                      style={
                        Math.abs(effectiveContentZoom - 1) > 0.002
                          ? { zoom: effectiveContentZoom }
                          : undefined
                      }
                    >
                      {renderContent(resolvedCfg)}
                    </div>

                    {/* Flow-anchored footer/textbox/chart/element slot: stays pinned directly below the report table across multi-page breaks! */}
                    {(afterTableTextboxes.length > 0 || afterTableCharts.length > 0 || afterTableElements.length > 0) && (
                      <div
                        ref={afterTableRef}
                        className="ks-after-table-anchor pointer-events-none"
                        style={{
                          position: 'relative',
                          width: '100%',
                          minHeight: `${Math.max(
                            estimatedAfterTableHeightPx,
                            afterTableMetrics.minHeightPx,
                            afterTableMetrics.pullUpPx
                          )}px`,
                          ...(afterTableMetrics.pullUpPx > 0
                            ? { marginTop: `-${afterTableMetrics.pullUpPx}px` }
                            : {}),
                          zIndex: 12,
                        }}
                      >
                        <PrintCanvasOverlay
                          anchorMode="after_table"
                          anchorRef={afterTableRef}
                          textboxes={cfg.textboxes || []}
                          selectedId={selection?.kind === 'textbox' ? selection.id : null}
                          selectedIds={selectedTextboxIds}
                          enterEditSignal={enterEditSignal}
                          paperRef={paperRef}
                          bw={cfg.colorMode === 'bw'}
                          hideChrome={exportingPng || !canEdit}
                          liveMap={liveMap}
                          showRawTokens={showRawTokens && !exportingPng && canEdit}
                          onSelect={(id, opts) => {
                            setSelection({ kind: 'textbox', id });
                            if (opts?.shiftKey) {
                              setSelectedTextboxIds((prev) =>
                                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                              );
                            } else {
                              setSelectedTextboxIds([id]);
                            }
                            setActiveTab('select');
                            if (typeof window !== 'undefined' && window.innerWidth < 1024 && !opts?.shiftKey) {
                              setMobileSheetOpen(true);
                            }
                          }}
                          onUpdate={handleUpdateTextbox}
                          onBatchUpdate={handleBatchUpdateTextboxes}
                          onDuplicate={handleDuplicateTextbox}
                          onDelete={handleDeleteTextbox}
                          onToggleLock={handleToggleLockTextbox}
                          onQuickSplit={(id) => {
                            const tb = cfg.textboxes.find((x) => x.id === id);
                            if (tb) handleSplitTextbox(id, /\r?\n/.test(tb.text) ? 'lines' : 'words');
                          }}
                          onRichSelectionChange={handleRichSelectionChange}
                          onEditingChange={setActiveEditingTbId}
                          onCommitDrag={commitPendingDrag}
                        />
                        <PrintElementsOverlay
                          anchorMode="after_table"
                          paperHeightMm={paperMinHeightMm}
                          elements={cfg.elements || []}
                          selectedId={selection?.kind === 'element' ? selection.id : null}
                          paperRef={paperRef}
                          bw={cfg.colorMode === 'bw'}
                          hideChrome={exportingPng || !canEdit}
                          preferProxy={exportingPng}
                          onSelect={(id) => {
                            const found = (cfg.elements || []).find((x) => x.id === id);
                            setSelection({ kind: 'element', id, label: found?.label });
                            setSelectedTextboxIds([]);
                            setActiveTab('select');
                            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                              setMobileSheetOpen(true);
                            }
                          }}
                          onUpdate={handleUpdateElement}
                          onReset={handleResetElement}
                          onDuplicate={handleDuplicateElement}
                          onDelete={handleDeleteElement}
                          onToggleLock={handleToggleLockElement}
                          onToggleLayer={handleToggleLayerElement}
                          onCommitDrag={commitPendingDrag}
                        />
                        <PrintChartsOverlay
                          anchorMode="after_table"
                          anchorRef={afterTableRef}
                          charts={cfg.charts || []}
                          dataset={liveChartData}
                          selectedId={selection?.kind === 'chart' ? selection.id : null}
                          paperRef={paperRef}
                          paperHeightMm={paperMinHeightMm}
                          bw={cfg.colorMode === 'bw'}
                          hideChrome={exportingPng || !canEdit}
                          onSelect={(id) => {
                            const found = (cfg.charts || []).find((x) => x.id === id);
                            setSelection({ kind: 'chart', id, label: found?.title });
                            setSelectedTextboxIds([]);
                            setActiveTab('select');
                            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                              setMobileSheetOpen(true);
                            }
                          }}
                          onUpdate={handleUpdateChart}
                          onDuplicate={handleDuplicateChart}
                          onDelete={handleDeleteChart}
                          onToggleLock={handleToggleLockChart}
                          onToggleLayer={handleToggleLayerChart}
                          onToggleAnchor={handleToggleChartAnchor}
                          onCommitDrag={commitPendingDrag}
                        />
                      </div>
                    )}
                  </div>

                  {/* Floating Whole-Table Select Handle (like MS Word table handle!) */}
                  {canEdit && !exportingPng && tableSelectHandle && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCellRange(null);
                        setSelection({
                          kind: 'table',
                          tableIdx: tableSelectHandle.tableIdx,
                          label: `តារាងទី ${tableSelectHandle.tableIdx + 1} (ទាំងមូល)`,
                        });
                        setActiveTab('select');
                      }}
                      style={{
                        position: 'absolute',
                        left: `${tableSelectHandle.leftPx}px`,
                        top: `${tableSelectHandle.topPx}px`,
                        zIndex: 47,
                      }}
                      title="ជ្រើសតារាងទាំងមូល"
                      className="ks-editor-chrome no-print inline-flex items-center gap-1 rounded-md bg-indigo-600 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white shadow-md hover:bg-indigo-700"
                    >
                      ⊞ តារាង
                    </button>
                  )}

                  {/* DRAGGABLE Page-Break Guides (drag UP/DOWN to snap between rows & apply REAL CSS break-before: page!) */}
                  {canEdit &&
                    !exportingPng &&
                    pageViewMode === 'lines' &&
                    (pageMetrics.count > 1 || dragBreakPreview) && (
                    <div className="ks-editor-chrome no-print pointer-events-none absolute inset-0 z-[44]">
                      <span
                        style={{ top: '4px', right: '6px' }}
                        className="absolute rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white shadow"
                      >
                        ទំព័រ 1 / {pageMetrics.count}
                      </span>
                      {pageMetrics.breaks.map((brk) => {
                        const isDraggingThis =
                          dragBreakPreview &&
                          (dragBreakPreview.manualId === brk.manualId ||
                            dragBreakPreview.pageAfter === brk.pageAfter);
                        const renderY = isDraggingThis ? dragBreakPreview.yPx : brk.yPx;
                        return (
                          <div
                            key={`${brk.pageAfter}_${brk.manualId || 'auto'}`}
                            style={{ top: `${renderY}px` }}
                            className="absolute inset-x-0 -translate-y-1/2 flex items-center pointer-events-none"
                          >
                            <div className="flex-1 border-t-2 border-dashed border-rose-500 shadow-[0_1px_0_rgba(255,255,255,0.9)]" />
                            <div className="pointer-events-auto shrink-0 mx-1 flex items-center gap-1 rounded-full bg-rose-600 pl-2.5 pr-1.5 py-0.5 text-[9.5px] font-extrabold text-white shadow-md whitespace-nowrap">
                              <button
                                type="button"
                                style={{ touchAction: 'none' }}
                                title="ចាប់ទាញឡើង/ចុះដើម្បីប្ដូរកន្លែងឆ្លងទំព័រ"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  breakDragRef.current = {
                                    manualId: brk.manualId,
                                    pageAfter: brk.pageAfter,
                                    tableIdx: brk.tableIdx ?? 0,
                                    beforeRowIndex: brk.beforeRowIndex ?? 1,
                                  };
                                  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                                }}
                                onPointerMove={(e) => {
                                  const bd = breakDragRef.current;
                                  const paperEl = paperRef.current;
                                  if (!bd || !paperEl) return;
                                  e.stopPropagation();
                                  const pRect = paperEl.getBoundingClientRect();
                                  const scale = pRect.width / Math.max(paperEl.offsetWidth || 1, 1) || 1;
                                  const targetY = (e.clientY - pRect.top) / scale;

                                  // Snap cleanly to the nearest tbody tr boundary
                                  let best: { yPx: number; tableIdx: number; rowIndex: number; text: string } | null = null;
                                  paperEl.querySelectorAll('table').forEach((tbl, tIdx) => {
                                    const rows = Array.from(tbl.querySelectorAll('tr'));
                                    rows.forEach((tr, rIdx) => {
                                      if (tr.parentElement?.tagName !== 'TBODY' || rIdx === 0) return;
                                      const ry = (tr.getBoundingClientRect().top - pRect.top) / scale;
                                      if (!best || Math.abs(ry - targetY) < Math.abs(best.yPx - targetY)) {
                                        best = {
                                          yPx: ry,
                                          tableIdx: tIdx,
                                          rowIndex: rIdx,
                                          text: (tr.cells[1]?.textContent || tr.cells[0]?.textContent || '').trim().slice(0, 18),
                                        };
                                      }
                                    });
                                  });
                                  if (best) {
                                    const b = best as { yPx: number; tableIdx: number; rowIndex: number; text: string };
                                    setDragBreakPreview({
                                      manualId: bd.manualId,
                                      pageAfter: bd.pageAfter,
                                      yPx: b.yPx,
                                      tableIdx: b.tableIdx,
                                      beforeRowIndex: b.rowIndex,
                                      rowText: b.text,
                                    });
                                  }
                                }}
                                onPointerUp={(e) => {
                                  const bd = breakDragRef.current;
                                  const snap = dragBreakPreview;
                                  breakDragRef.current = null;
                                  setDragBreakPreview(null);
                                  (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
                                  if (!bd || !snap) return;
                                  updateCfg((prev) => {
                                    const existing = [...(prev.manualPageBreaks || [])];
                                    const idx = bd.manualId ? existing.findIndex((x) => x.id === bd.manualId) : -1;
                                    const entry: PrintManualPageBreak = {
                                      id: bd.manualId || `mb_${Date.now()}`,
                                      tableIdx: snap.tableIdx,
                                      beforeRowIndex: snap.beforeRowIndex,
                                      label: snap.rowText,
                                    };
                                    if (idx >= 0) existing[idx] = entry;
                                    else existing.push(entry);
                                    return { ...prev, manualPageBreaks: existing };
                                  });
                                  showNotice(`បានកំណត់ឆ្លងទំព័រមុនជួរទី ${snap.beforeRowIndex + 1}`);
                                }}
                                className="cursor-ns-resize inline-flex items-center gap-1"
                              >
                                ↕ ✂{' '}
                                {isDraggingThis
                                  ? `មុនជួរ ${dragBreakPreview.beforeRowIndex + 1}${dragBreakPreview.rowText ? ` (${dragBreakPreview.rowText})` : ''}`
                                  : `ទំព័រ ${brk.pageAfter} → ${brk.pageAfter + 1}/${pageMetrics.count}`}
                              </button>
                              {brk.manualId && (
                                <button
                                  type="button"
                                  title="ត្រឡប់ទៅ Auto"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateCfg((prev) => ({
                                      ...prev,
                                      manualPageBreaks: (prev.manualPageBreaks || []).filter(
                                        (x) => x.id !== brk.manualId
                                      ),
                                    }));
                                  }}
                                  className="rounded-full bg-white/20 hover:bg-white/35 px-1 text-[8.5px]"
                                >
                                  ↺
                                </button>
                              )}
                            </div>
                            <div className="flex-1 border-t-2 border-dashed border-rose-500 shadow-[0_1px_0_rgba(255,255,255,0.9)]" />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Front-of-Text Free-floating draggable TextBox objects (exact outer-edge alignment on print!) */}
                  <div className="ks-print-overlay-layer pointer-events-none absolute inset-0 overflow-visible" style={{ zIndex: 10 }}>
                    <PrintCanvasOverlay
                      layerFilter="front"
                      textboxes={cfg.textboxes || []}
                      selectedId={selection?.kind === 'textbox' ? selection.id : null}
                      selectedIds={selectedTextboxIds}
                      enterEditSignal={enterEditSignal}
                      paperRef={paperRef}
                      bw={cfg.colorMode === 'bw'}
                      hideChrome={exportingPng || !canEdit}
                      liveMap={liveMap}
                      showRawTokens={showRawTokens && !exportingPng && canEdit}
                      onSelect={(id, opts) => {
                        if (copiedStyle) {
                          const targetTb = cfg.textboxes.find((x) => x.id === id);
                          if (targetTb) {
                            const nextPatch: Partial<PrintTextboxObject> = {
                              ...(copiedStyle.fontFamily ? { fontFamily: copiedStyle.fontFamily } : {}),
                              ...(typeof copiedStyle.fontSizePt === 'number' ? { fontSizePt: copiedStyle.fontSizePt } : {}),
                              ...(copiedStyle.color ? { color: copiedStyle.color } : {}),
                              ...(copiedStyle.highlightColor !== undefined ? { highlightColor: copiedStyle.highlightColor } : {}),
                              ...(typeof copiedStyle.textOpacity === 'number' ? { textOpacity: copiedStyle.textOpacity } : {}),
                              ...(copiedStyle.bgColor ? { bgColor: copiedStyle.bgColor } : {}),
                              ...(copiedStyle.fillMode ? { fillMode: copiedStyle.fillMode } : {}),
                              ...(copiedStyle.gradientColor2 ? { gradientColor2: copiedStyle.gradientColor2 } : {}),
                              ...(typeof copiedStyle.gradientAngleDeg === 'number' ? { gradientAngleDeg: copiedStyle.gradientAngleDeg } : {}),
                              ...(typeof copiedStyle.fillOpacity === 'number' ? { fillOpacity: copiedStyle.fillOpacity } : {}),
                              ...(copiedStyle.borderColor ? { borderColor: copiedStyle.borderColor } : {}),
                              ...(typeof copiedStyle.borderWidthPx === 'number' ? { borderWidthPx: copiedStyle.borderWidthPx } : {}),
                              ...(copiedStyle.strokeStyle ? { strokeStyle: copiedStyle.strokeStyle } : {}),
                              ...(typeof copiedStyle.strokeOpacity === 'number' ? { strokeOpacity: copiedStyle.strokeOpacity } : {}),
                              ...(typeof copiedStyle.borderRadiusPx === 'number' ? { borderRadiusPx: copiedStyle.borderRadiusPx } : {}),
                              ...(typeof copiedStyle.bold === 'boolean' ? { bold: copiedStyle.bold } : {}),
                              ...(typeof copiedStyle.italic === 'boolean' ? { italic: copiedStyle.italic } : {}),
                              ...(typeof copiedStyle.underline === 'boolean' ? { underline: copiedStyle.underline } : {}),
                              ...(typeof copiedStyle.strikethrough === 'boolean' ? { strikethrough: copiedStyle.strikethrough } : {}),
                              ...(copiedStyle.textCase ? { textCase: copiedStyle.textCase } : {}),
                              ...(copiedStyle.listStyle ? { listStyle: copiedStyle.listStyle } : {}),
                              ...(copiedStyle.align ? { align: copiedStyle.align } : {}),
                              ...(copiedStyle.verticalAlign ? { verticalAlign: copiedStyle.verticalAlign } : {}),
                              ...(typeof copiedStyle.lineHeight === 'number' ? { lineHeight: copiedStyle.lineHeight } : {}),
                              ...(typeof copiedStyle.letterSpacingPx === 'number' ? { letterSpacingPx: copiedStyle.letterSpacingPx } : {}),
                            };
                            if (targetTb.richHtml) {
                              nextPatch.richHtml = stripInlineStylePropsFromHtml(targetTb.richHtml, [
                                'font-family',
                                'font-size',
                                'color',
                                'font-weight',
                                'font-style',
                                'text-decoration',
                              ]);
                            }
                            handleUpdateTextbox(id, nextPatch, true);
                            setCopiedStyle(null);
                            showNotice('បាន Paste ម៉ូដលើ TextBox រួចរាល់!');
                            return;
                          }
                        }
                        setSelection({ kind: 'textbox', id });
                        if (opts?.shiftKey) {
                          setSelectedTextboxIds((prev) =>
                            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                          );
                        } else {
                          setSelectedTextboxIds([id]);
                        }
                        setActiveTab('select');
                        if (typeof window !== 'undefined' && window.innerWidth < 1024 && !opts?.shiftKey) {
                          setMobileSheetOpen(true);
                        }
                      }}
                      onUpdate={handleUpdateTextbox}
                      onBatchUpdate={handleBatchUpdateTextboxes}
                      onDuplicate={handleDuplicateTextbox}
                      onDelete={handleDeleteTextbox}
                      onToggleLock={handleToggleLockTextbox}
                      onQuickSplit={(id) => {
                        const tb = cfg.textboxes.find((x) => x.id === id);
                        if (tb) handleSplitTextbox(id, /\r?\n/.test(tb.text) ? 'lines' : 'words');
                      }}
                      onRichSelectionChange={handleRichSelectionChange}
                      onEditingChange={setActiveEditingTbId}
                      onCommitDrag={commitPendingDrag}
                    />
                    <PrintElementsOverlay
                      layerFilter="front"
                      anchorMode="page"
                      paperHeightMm={paperMinHeightMm}
                      elements={cfg.elements || []}
                      selectedId={selection?.kind === 'element' ? selection.id : null}
                      paperRef={paperRef}
                      bw={cfg.colorMode === 'bw'}
                      hideChrome={exportingPng || !canEdit}
                      preferProxy={exportingPng}
                      onSelect={(id) => {
                        const found = (cfg.elements || []).find((x) => x.id === id);
                        setSelection({ kind: 'element', id, label: found?.label });
                        setSelectedTextboxIds([]);
                        setActiveTab('select');
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          setMobileSheetOpen(true);
                        }
                      }}
                      onUpdate={handleUpdateElement}
                      onReset={handleResetElement}
                      onDuplicate={handleDuplicateElement}
                      onDelete={handleDeleteElement}
                      onToggleLock={handleToggleLockElement}
                      onToggleLayer={handleToggleLayerElement}
                      onCommitDrag={commitPendingDrag}
                    />
                    <PrintChartsOverlay
                      layerFilter="front"
                      anchorMode="page"
                      charts={cfg.charts || []}
                      dataset={liveChartData}
                      selectedId={selection?.kind === 'chart' ? selection.id : null}
                      paperRef={paperRef}
                      paperHeightMm={paperMinHeightMm}
                      bw={cfg.colorMode === 'bw'}
                      hideChrome={exportingPng || !canEdit}
                      onSelect={(id) => {
                        const found = (cfg.charts || []).find((x) => x.id === id);
                        setSelection({ kind: 'chart', id, label: found?.title });
                        setSelectedTextboxIds([]);
                        setActiveTab('select');
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          setMobileSheetOpen(true);
                        }
                      }}
                      onUpdate={handleUpdateChart}
                      onDuplicate={handleDuplicateChart}
                      onDelete={handleDeleteChart}
                      onToggleLock={handleToggleLockChart}
                      onToggleLayer={handleToggleLayerChart}
                      onToggleAnchor={handleToggleChartAnchor}
                      onCommitDrag={commitPendingDrag}
                    />
                  </div>

                  {/* Interactive Column Width Drag Handle (drag = resize; double-click = Fit to data!) */}
                  {canEdit && !exportingPng && colResizeHandle && (
                    <button
                      type="button"
                      onPointerDown={startColResize}
                      onPointerMove={moveColResize}
                      onPointerUp={endColResize}
                      onPointerCancel={endColResize}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleFitColumnToData();
                      }}
                      style={{
                        position: 'absolute',
                        left: `${colResizeHandle.leftPx - 5}px`,
                        top: `${colResizeHandle.topPx}px`,
                        height: `${Math.max(24, colResizeHandle.heightPx)}px`,
                        width: '10px',
                        touchAction: 'none',
                        zIndex: 48,
                      }}
                      title="ទាញកែទទឹងជួរឈរ (Double-click = Fit to Data)"
                      aria-label="ទាញកែទទឹងជួរឈរ"
                      className="ks-editor-chrome no-print cursor-col-resize bg-transparent flex items-center justify-center group"
                    >
                      <span className="block w-[3px] h-full rounded-full bg-blue-600 shadow-xs" />
                    </button>
                  )}
                    </div>
                  </div>

                  {/* Running Page Numbers: hidden on screen (replaced by preview badge below), fixed on every printed page via @media print CSS */}
                  {cfg.pageNumberConfig?.enabled && (
                    <div aria-hidden="true" className="ks-print-page-num-fixed hidden" />
                  )}

                  {/* White top/bottom margin masks for clean A4 slice edges in Full Page View */}
                  {isPageViewActive && liveSlice.topMaskPx > 0 && (
                    <div
                      aria-hidden="true"
                      className="ks-page-slice-mask pointer-events-none no-print ks-editor-chrome bg-white absolute inset-x-0 top-0 z-[45]"
                      style={{ height: `${liveSlice.topMaskPx * effectivePreviewScale}px` }}
                    />
                  )}
                  {isPageViewActive && liveSlice.hasBottomMask && (
                    <div
                      aria-hidden="true"
                      className="ks-page-slice-mask pointer-events-none no-print ks-editor-chrome bg-white absolute inset-x-0 bottom-0 z-[45]"
                      style={{ top: `${liveSlice.bottomMaskTopPx * effectivePreviewScale}px` }}
                    />
                  )}
                  {/* On-screen preview badge for running page numbers (prints via .ks-print-page-num-fixed) */}
                  {cfg.pageNumberConfig?.enabled && (
                    <div
                      aria-hidden="true"
                      className="no-print ks-editor-chrome pointer-events-none absolute z-[46]"
                      style={{
                        bottom: `${Math.max(4, Math.min(18, cfg.marginBottomMm * 0.35 * 3.7795)) * effectivePreviewScale}px`,
                        left: `${cfg.marginLeftMm * 3.7795 * effectivePreviewScale}px`,
                        right: `${cfg.marginRightMm * 3.7795 * effectivePreviewScale}px`,
                        textAlign: cfg.pageNumberConfig.align,
                        fontSize: `${Math.max(8, cfg.pageNumberConfig.fontSizePt * 1.333 * effectivePreviewScale)}px`,
                        color: '#475569',
                      }}
                    >
                      {formatPageNumPreview(activeLivePage, pageMetrics.count)}
                    </div>
                  )}
                </div>

                {/* Read-only visual mirror sheets for Pages 2, 3, ... in Full Page 'all' view */}
                {mirrorPages.map((p) => {
                  const sl = getSliceBounds(p);
                  return (
                    <div
                      key={`mirror_${p}`}
                      aria-hidden="true"
                      className="ks-page-slice-mirror no-print ks-editor-chrome flex flex-col items-stretch w-full shrink-0"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5 w-full">
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/80 px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                          ទំព័រ {p} / {pageMetrics.count}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setFullPageScope(p);
                            canvasScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="rounded-md border border-indigo-300 bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-indigo-700 hover:bg-indigo-50 shadow-xs"
                        >
                          កែទំព័រនេះ
                        </button>
                      </div>
                      <div
                        title="ចុច «កែទំព័រនេះ» ដើម្បីកែផ្ទាល់លើទំព័រនេះ"
                        onClick={() => {
                          setFullPageScope(p);
                          canvasScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="relative bg-white shadow-xl ring-1 ring-slate-300/80 overflow-hidden cursor-pointer shrink-0"
                        style={{
                          width: `${paperPxW * effectivePreviewScale}px`,
                          height: `${paperPxH * effectivePreviewScale}px`,
                        }}
                      >
                        <div
                          ref={(el) => {
                            if (el) mirrorSlotRefs.current.set(p, el);
                            else mirrorSlotRefs.current.delete(p);
                          }}
                          className="pointer-events-none select-none relative"
                          style={{
                            transform: `translateY(${sl.shiftY * effectivePreviewScale}px)`,
                          }}
                        />
                        {sl.topMaskPx > 0 && (
                          <div
                            aria-hidden="true"
                            className="ks-page-slice-mask pointer-events-none no-print ks-editor-chrome bg-white absolute inset-x-0 top-0 z-[45]"
                            style={{ height: `${sl.topMaskPx * effectivePreviewScale}px` }}
                          />
                        )}
                        {sl.hasBottomMask && (
                          <div
                            aria-hidden="true"
                            className="ks-page-slice-mask pointer-events-none no-print ks-editor-chrome bg-white absolute inset-x-0 bottom-0 z-[45]"
                            style={{ top: `${sl.bottomMaskTopPx * effectivePreviewScale}px` }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mobile Canva-Style Half-Height Inspector Sheet (z-[60] per AGENTS.md!) */}
          {canEdit && mobileSheetOpen && (
            <div
              data-ks-keep-edit="1"
              className="lg:hidden absolute inset-x-0 bottom-[48px] max-h-[46dvh] bg-white border-t-2 border-indigo-500 rounded-t-3xl shadow-2xl flex flex-col z-[60] no-print overflow-hidden"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 bg-slate-50">
                <span className="text-[11px] font-extrabold text-slate-900 truncate">
                  {TABS.find((t) => t.id === activeTab)?.label}
                  {activeTab === 'select' && selection
                    ? ` • ${selection.kind === 'textbox' ? 'TextBox' : selection.label}`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="បង្រួម"
                  className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
                {controlsContent}
              </div>
            </div>
          )}

          {/* Mobile Compact Pinned Bottom Dock (7 spacious items: Text + 6 tabs!) */}
          {canEdit && (
            <div className="lg:hidden shrink-0 border-t border-slate-200 bg-white px-1 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] grid grid-cols-7 gap-0.5 no-print">
            <button
              type="button"
              onClick={handleAddTextbox}
              className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[8.5px] font-extrabold text-indigo-700 bg-indigo-50 min-w-0"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate max-w-full">Text</span>
            </button>
            {TABS.map((tab) => {
              const isOpen = mobileSheetOpen && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (isOpen) {
                      setMobileSheetOpen(false);
                    } else {
                      setActiveTab(tab.id);
                      setMobileSheetOpen(true);
                    }
                  }}
                  className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[8.5px] font-extrabold transition min-w-0 ${
                    isOpen ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  {tab.icon}
                  <span className="truncate max-w-full">{tab.label}</span>
                  {tab.id === 'select' && selection && !isOpen && (
                    <span className="absolute top-0.5 right-1 h-1.5 w-1.5 rounded-full bg-blue-600" />
                  )}
                  {tab.id === 'data' && showRawTokens && !isOpen && (
                    <span className="absolute top-0.5 right-1 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  )}
                </button>
              );
            })}
            </div>
          )}
        </div>
      </div>

      {/* Mobile-Safe Bottom-Centered Toast Notification (z-[70], never covers Top Bar or Canva Toolbar!) */}
      {notice &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="ks-print-toast no-print ks-editor-chrome pointer-events-auto flex items-center justify-between gap-2 rounded-xl bg-slate-900/95 text-white px-3 py-2 text-xs font-bold shadow-2xl border border-slate-700/80"
          >
            <span className="min-w-0 flex-1 break-words leading-snug">{notice}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {noticeAction && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = noticeAction.onClick;
                    if (noticeTimerRef.current !== null) {
                      window.clearTimeout(noticeTimerRef.current);
                      noticeTimerRef.current = null;
                    }
                    setNotice('');
                    setNoticeAction(null);
                    fn();
                  }}
                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-amber-600 transition"
                >
                  {noticeAction.label}
                </button>
              )}
              <button
                type="button"
                aria-label="បិទ"
                onClick={() => {
                  if (noticeTimerRef.current !== null) {
                    window.clearTimeout(noticeTimerRef.current);
                    noticeTimerRef.current = null;
                  }
                  setNotice('');
                  setNoticeAction(null);
                }}
                className="rounded-md p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Right-click Google Sheets table context menu (desktop clamped popup / mobile z-[65] bottom sheet) */}
      <PrintTableContextMenu
        menu={tableCtxMenu}
        canMerge={Boolean(
          cellRange && (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol)
        )}
        onClose={() => setTableCtxMenu(null)}
        onAction={handleTableContextAction}
      />

      {/* Print Preflight Checker Modal (z-[60]) */}
      <PrintPreflightModal
        open={preflightOpen}
        cfg={cfg}
        liveMap={liveMap}
        effectiveContentZoom={effectiveContentZoom}
        pageCount={pageMetrics.count}
        onClose={() => setPreflightOpen(false)}
        onProceedPrint={() => handlePrint(false)}
        onAttachAllRiskyAfterTable={() => {
          const tbs = (cfg.textboxes || [])
            .filter((t) => !t.hidden && t.anchor !== 'after_table' && t.yPct >= 52)
            .map((t) => t.id);
          const chs = (cfg.charts || [])
            .filter((c) => !c.hidden && c.anchor === 'page' && c.yPct >= 52)
            .map((c) => c.id);
          const els = (cfg.elements || [])
            .filter((e) => !e.hidden && e.anchor !== 'after_table' && e.wrapLayer !== 'behind' && e.yPct >= 52)
            .map((e) => e.id);
          if (tbs.length > 0) handleAnchorTextboxesToAfterTable(tbs);
          if (chs.length > 0) handleAnchorChartsToAfterTable(chs);
          if (els.length > 0) handleAnchorElementsToAfterTable(els);
          showNotice('បានភ្ជាប់ធាតុទាំងអស់ទៅក្រោមតារាងស្វ័យប្រវត្តិ');
        }}
        onSelectObject={(kind, id) => {
          if (kind === 'textbox') {
            setSelection({ kind: 'textbox', id });
            setSelectedTextboxIds([id]);
          } else if (kind === 'element') {
            const found = (cfg.elements || []).find((x) => x.id === id);
            setSelection({ kind: 'element', id, label: found?.label });
          } else {
            const found = (cfg.charts || []).find((x) => x.id === id);
            setSelection({ kind: 'chart', id, label: found?.title });
          }
          setActiveTab('select');
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setMobileSheetOpen(true);
          }
        }}
      />

      {/* Keyboard Shortcuts Cheatsheet Modal (z-[60], triggered by ? key or ⋮ menu) */}
      <PrintShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>,
    document.body
  );
};
