import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPng } from 'html-to-image';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookmarkPlus,
  Bold,
  Calendar,
  Database,
  FileText,
  ImageDown,
  Maximize2,
  MousePointerClick,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Table2,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { SchoolSettings } from '../types';
import { ensureKhmerFontsLoaded } from '../utils/khmerFonts';
import {
  estimateKhmerLunarDate,
  formatKhmerSolarDate,
} from '../utils/khmerDate';
import {
  BUILT_IN_PRINT_PRESETS,
  buildBaseLiveDataFields,
  buildDetachedRegionTextboxes,
  buildDynamicTableOverrideCss,
  buildPrintCssVars,
  clearScopedPrintConfig,
  computeAutoFitPrintPatch,
  createDefaultPrintConfig,
  createDefaultTextbox,
  extractElementStyleSnapshot,
  extractTextboxStyleSnapshot,
  getPaperDimensionsMm,
  GlobalPrintConfig,
  loadCustomPrintPresets,
  loadSavedPrintConfig,
  PAPER_SIZE_DEFS,
  PaperSizeKey,
  PrintCustomVar,
  PrintElementStyle,
  PrintFitMode,
  PrintLiveDataField,
  PrintManualPageBreak,
  PrintPreset,
  PrintRegionId,
  PrintSelection,
  PrintStyleSnapshot,
  PrintTableSheetConfig,
  PrintTextboxObject,
  resolveLiveTokens,
  saveCustomPrintPresets,
  savePrintConfig,
  snapshotToElementStylePatch,
  splitTextboxObjects,
  TABLE_THEME_PRESETS,
} from '../utils/printConfig';
import { AppDatePicker } from './ui/SystemControls';
import { PrintCanvasOverlay, RichSelectionHandle } from './PrintCanvasOverlay';
import { PrintCanvaToolbar } from './PrintCanvaToolbar';
import {
  RichTextStylePatch,
  stripInlineStylePropsFromHtml,
} from '../utils/printRichText';
import { KhmerFontPicker, SelectionInspectorPanel } from './PrintEditorControls';
import { PrintDataPanel } from './PrintDataPanel';
import { PrintTableToolsPanel } from './PrintTableToolsPanel';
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
  defaultPaperSize?: PaperSizeKey;
  defaultOrientation?: 'portrait' | 'landscape';
  defaultColumnMode?: 'single' | 'double';
  defaultVerticalHeaders?: boolean;
  hideColumnMode?: boolean;
  /** Show toggle for school-wide grade rank column (e.g. OfficialBreakdownSheet) */
  showSchoolRankToggle?: boolean;
  /** Live report-specific data fields available for {{token}} injection in the Data tab */
  liveData?: PrintLiveDataField[];
  homeroomTeacher?: string;
  teacherPhone?: string;
  /** Download filename prefix when exporting PNG */
  exportFileName?: string;
  renderContent: (cfg: GlobalPrintConfig) => React.ReactNode;
}

type PrintTab = 'data' | 'select' | 'page' | 'font' | 'table' | 'header';

const TITLE_COLOR_SWATCHES = ['#1d4ed8', '#0f172a', '#b91c1c', '#047857', '#6d28d9'];
const MAX_HISTORY = 35;

export const GlobalPrintModal: React.FC<GlobalPrintModalProps> = ({
  open,
  onClose,
  settings,
  scope,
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
  homeroomTeacher,
  teacherPhone,
  exportFileName = 'krou-smart-report',
  renderContent,
}) => {
  const [cfg, setCfg] = useState<GlobalPrintConfig>(() =>
    loadSavedPrintConfig(settings, scope, {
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
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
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
  const [notice, setNotice] = useState('');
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
  const canvasScrollRef = useRef<HTMLDivElement>(null);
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
  const skipNextSaveRef = useRef<boolean>(true);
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
      skipNextSaveRef.current = true;
      return;
    }
    loadedScopeRef.current = scopeKey;
    skipNextSaveRef.current = true;
    setCfg(
      loadSavedPrintConfig(settings, scope, {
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
    defaultTitle,
    defaultSubtitle,
    defaultPaperSize,
    defaultOrientation,
    defaultColumnMode,
    defaultVerticalHeaders,
    homeroomTeacher,
    teacherPhone,
  ]);

  // Persist changes silently per-report (guard against saving previous report's cfg into new scope on switch!)
  useEffect(() => {
    if (!open || loadedScopeRef.current !== scopeKey) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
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

  // Dynamic @page rule matching selected ISO A-series paper size, orientation, exact margins & REAL manual CSS page breaks!
  useEffect(() => {
    if (!open) return;
    const styleId = 'ks-dynamic-page-style';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    const manualBreakCss = (cfg.manualPageBreaks || [])
      .map(
        (mb) =>
          `.ks-a4-paper table[data-ks-auto-table="${mb.tableIdx}"] tr[data-ks-auto-row="${mb.beforeRowIndex}"] { break-before: page !important; page-break-before: always !important; }`
      )
      .join('\n');
    el.textContent = `@media print { @page { size: ${paperWidthMm}mm ${paperMinHeightMm}mm; margin: ${cfg.marginTopMm}mm ${cfg.marginRightMm}mm ${cfg.marginBottomMm}mm ${cfg.marginLeftMm}mm; } body.ks-printing-modal .ks-print-overlay-layer { top: -${cfg.marginTopMm}mm !important; left: -${cfg.marginLeftMm}mm !important; right: -${cfg.marginRightMm}mm !important; bottom: 0 !important; }\n${manualBreakCss}\n}`;
    return () => {
      el?.remove();
    };
  }, [
    open,
    paperWidthMm,
    paperMinHeightMm,
    cfg.marginTopMm,
    cfg.marginRightMm,
    cfg.marginBottomMm,
    cfg.marginLeftMm,
    cfg.manualPageBreaks,
  ]);

  // Measure REAL printed page count & exact page-break Y positions (accounting for repeating <thead>, break-inside:avoid rows & TextBoxes)
  useLayoutEffect(() => {
    if (!open) return;
    const PX_PER_MM = 3.7795275591;

    const measurePages = () => {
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

      // Also include visible free-floating TextBoxes in total height calculation
      paperEl.querySelectorAll('[data-ks-textbox]').forEach((node) => {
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

      setPageMetrics((prev) => {
        if (
          prev.count === count &&
          Math.abs(prev.totalHeightPx - totalHeightPx) < 2 &&
          prev.breaks.length === breaks.length &&
          prev.breaks.every(
            (b, idx) =>
              Math.abs(b.yPx - breaks[idx].yPx) < 2 &&
              b.manualId === breaks[idx].manualId
          )
        ) {
          return prev;
        }
        return { count, breaks, totalHeightPx };
      });
    };

    measurePagesRef.current = measurePages;
    measurePages();
    const raf = window.requestAnimationFrame(measurePages);
    const t = window.setTimeout(measurePages, 240);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measurePages) : null;
    if (ro && contentRef.current) ro.observe(contentRef.current);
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

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2200);
  }, []);

  const updateCfg = useCallback(
    (updater: (prev: GlobalPrintConfig) => GlobalPrintConfig, commitHistory = true) => {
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
        (selection?.kind === 'col'
          ? selection.colIndex ?? 0
          : selection?.kind === 'row'
          ? selection.colIndexFallback ?? 0
          : 0);
      const cId =
        ctx?.colId ??
        (selection?.kind === 'col'
          ? selection.colId
          : selection?.kind === 'row'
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
    setCfg(previous);
    showNotice('Undo (ត្រឡប់ក្រោយ)');
  }, [past, cfg, showNotice]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cfg]);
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

      const isObjMode = selection?.kind === 'textbox';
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
              yPct: Math.min(88, src.yPct + 3),
              zIndex: (src.zIndex || 10) + 1,
            });
          });
          if (copies.length === 0) return prev;
          setSelection({ kind: 'textbox', id: copies[0].id });
          setSelectedTextboxIds(copies.map((c) => c.id));
          return { ...prev, textboxes: [...prev.textboxes, ...copies] };
        });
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
          textboxes: prev.textboxes.map((t) =>
            activeIds.includes(t.id) && !t.locked
              ? {
                  ...t,
                  xPct: Number(Math.max(0, Math.min(96, t.xPct + dx)).toFixed(2)),
                  yPct: Number(Math.max(0, Math.min(96, t.yPct + dy)).toFixed(2)),
                }
              : t
          ),
        }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, activeEditingTbId, selectedTextboxIds, handleUndo, handleRedo, handleConvertToTable, selection, updateCfg]);

  // Update per-cell, per-column, per-row, per-table, or per-region style override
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
        if (patch === null) {
          delete map[id];
        } else {
          map[id] = { ...(map[id] || {}), ...patch };
        }
        return { ...prev, [key]: map };
      });
    },
    [updateCfg]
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
        yPct: Math.min(85, src.yPct + 4),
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
        updateCfg((prev) => ({
          ...prev,
          textboxes: prev.textboxes.map((t) =>
            t.id === selection.id
              ? {
                  ...t,
                  text: `${t.text}${t.text && !t.text.endsWith(' ') && !t.text.endsWith('\n') ? ' ' : ''}${token}`,
                }
              : t
          ),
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
      setCellRange({
        tableIdx: d.tableIdx,
        startRow: Math.min(d.startRow, hit.rIdx),
        endRow: Math.max(d.startRow, hit.rIdx),
        startCol: Math.min(d.startCol, hit.cIdx),
        endCol: Math.max(d.startCol, hit.cIdx),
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
        const rows = Math.abs(rIdx - a.row) + 1;
        const cols = Math.abs(cIdx - a.col) + 1;
        setCellRange({
          tableIdx: tIdx,
          startRow: Math.min(a.row, rIdx),
          endRow: Math.max(a.row, rIdx),
          startCol: Math.min(a.col, cIdx),
          endCol: Math.max(a.col, cIdx),
        });
        setActiveTab('table');
        showNotice(`បានជ្រើស ${rows}×${cols} (${rows * cols} ប្រអប់) — ចុច Merge / Group!`);
        return;
      }

      anchorCellRef.current = { tableIdx: tIdx, row: rIdx, col: cIdx };
      setCellRange({ tableIdx: tIdx, startRow: rIdx, endRow: rIdx, startCol: cIdx, endCol: cIdx });

      if (multiSelectMode) {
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
    const freshBase = createDefaultPrintConfig(settings, {
      customTitle: defaultTitle,
      customSubtitle: defaultSubtitle,
      homeroomTeacher,
      teacherPhone,
    });
    const fresh: GlobalPrintConfig = {
      ...freshBase,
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
    measureAutoFitRef.current?.();
    measurePagesRef.current?.();
    setSelection(null);
    setShowRawTokens(false);
    document.documentElement.classList.add('ks-printing-modal-html');
    document.body.classList.add('ks-printing-modal');

    const mql = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null;
    const cleanup = () => {
      document.documentElement.classList.remove('ks-printing-modal-html');
      document.body.classList.remove('ks-printing-modal');
      window.removeEventListener('afterprint', cleanup);
      mql?.removeEventListener?.('change', onMediaChange);
    };
    const onMediaChange = (ev: MediaQueryListEvent) => {
      if (!ev.matches) cleanup();
    };

    window.addEventListener('afterprint', cleanup);
    mql?.addEventListener?.('change', onMediaChange);
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleDownloadPng = async () => {
    if (!paperRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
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

  const cssVars = buildPrintCssVars(cfg);

  // Decouple monitor/phone preview zoom (`viewZoom`) from document print scale (`cfg.scalePct`).
  // `cfg.scalePct` is applied as CSS `zoom` inside `.ks-a4-content` identically in Modal, PNG, and Chrome Print Preview!
  const effectivePreviewScale =
    viewZoom === 'fit' ? Math.max(0.32, Math.min(1.15, fitScale)) : viewZoom / 100;
  const paperPxW = paperWidthMm * 3.7795275591;
  const paperPxH = paperMinHeightMm * 3.7795275591;

  const TABS: Array<{ id: PrintTab; label: string; icon: React.ReactNode }> = [
    { id: 'data', label: 'ទិន្នន័យ', icon: <Database className="h-3.5 w-3.5" /> },
    { id: 'select', label: 'ជ្រើស', icon: <MousePointerClick className="h-3.5 w-3.5" /> },
    { id: 'page', label: 'ទំព័រ', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'font', label: 'អក្សរ', icon: <Type className="h-3.5 w-3.5" /> },
    { id: 'table', label: 'តារាង', icon: <Table2 className="h-3.5 w-3.5" /> },
    { id: 'header', label: 'ក្បាល', icon: <Calendar className="h-3.5 w-3.5" /> },
  ];

  const controlsContent = (
    <div className="space-y-3.5 text-xs">
      {/* Quick Object Add + Preset Bar (shown on non-select/non-data tabs) */}
      {activeTab !== 'select' && activeTab !== 'data' && (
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
              <div
                key={pst.id}
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden"
              >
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
      )}

      {/* Desktop Category Tabs */}
      <div className="hidden lg:grid grid-cols-6 gap-0.5 rounded-xl bg-slate-100 p-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[9.5px] font-extrabold transition ${
              activeTab === tab.id
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.icon}
            <span className="truncate max-w-full">{tab.label}</span>
            {tab.id === 'select' && selection && (
              <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-blue-600" />
            )}
            {tab.id === 'data' && showRawTokens && (
              <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
          </button>
        ))}
      </div>

      {/* TAB: LIVE DATA INJECTION, LAYERS & DETACH */}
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
        />
      )}

      {/* TAB 0: SELECTION / TEXTBOX INSPECTOR */}
      {activeTab === 'select' && (
        <SelectionInspectorPanel
          cfg={cfg}
          selection={selection}
          liveFields={liveFields}
          onChangeSelection={setSelection}
          onPatchCfg={patchCfg}
          onUpdateElementStyle={handleUpdateElementStyle}
          onEditCellText={handleTableCellEdit}
          onAddTextbox={handleAddTextbox}
          onUpdateTextbox={handleUpdateTextbox}
          onDuplicateTextbox={handleDuplicateTextbox}
          onDeleteTextbox={handleDeleteTextbox}
          onToggleLockTextbox={handleToggleLockTextbox}
          onToggleHideTextbox={handleToggleHideTextbox}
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
        />
      )}

      {/* TAB 1: PAGE */}
      {activeTab === 'page' && (
        <div className="space-y-3">
          <div>
            <p className="text-[11px] font-extrabold text-slate-700 mb-1.5">
              ទំហំក្រដាសអន្តរជាតិ (ISO A-Series)
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {PAPER_SIZE_DEFS.map((ps) => {
                const dims = getPaperDimensionsMm(ps.key, cfg.orientation);
                return (
                  <button
                    key={ps.key}
                    type="button"
                    onClick={() => patchCfg({ paperSize: ps.key })}
                    className={`rounded-xl border px-1.5 py-1.5 text-center transition ${
                      cfg.paperSize === ps.key
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-900 shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{ps.key}</div>
                    <div className="text-[9.5px] font-semibold opacity-70 tabular-nums">
                      {dims.widthMm}×{dims.heightMm}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-extrabold text-slate-700 mb-1.5">
              ទិសដៅក្រដាស {cfg.paperSize}
            </p>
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
              <span className="font-extrabold text-indigo-700">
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
            {/* Page Overflow Fit Mode: Continue / Fit Width / Fit Height / Fit 1 Page */}
            <div className="mt-2 space-y-1.5">
              <p className="text-[11px] font-extrabold text-slate-700">
                ពេលទំព័រទី ១ វែង / ធំពេក (Page Fit Mode)
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'continue', label: 'បន្តទំព័រ (Continue)' },
                    { id: 'fit_width', label: 'Fit ទទឹង (Width)' },
                    { id: 'fit_height', label: 'Fit បណ្ដោយ (Height)' },
                    { id: 'fit_page', label: 'Fit ១ ទំព័រ (W+H)' },
                  ] as Array<{ id: PrintFitMode; label: string }>
                ).map((fm) => {
                  const activeMode: PrintFitMode =
                    cfg.fitMode || (cfg.autoFitWidth === false ? 'continue' : 'fit_width');
                  return (
                    <button
                      key={fm.id}
                      type="button"
                      onClick={() =>
                        patchCfg({
                          fitMode: fm.id,
                          autoFitWidth: fm.id !== 'continue',
                        })
                      }
                      className={`rounded-xl border px-2 py-2 text-[10.5px] font-extrabold transition ${
                        activeMode === fm.id
                          ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {fm.label}
                    </button>
                  );
                })}
              </div>
              {autoWidthScale < 0.995 && (
                <p className="text-[10px] font-bold text-indigo-800 bg-indigo-50 rounded-lg px-2 py-1">
                  Auto Fit កំពុងបង្រួមនៅ {Math.round(effectiveContentZoom * 100)}% (ដើម្បីកុំឱ្យដាច់ PDF)
                </p>
              )}
              {(cfg.manualPageBreaks?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => patchCfg({ manualPageBreaks: [] })}
                  className="w-full rounded-lg border border-rose-200 bg-rose-50 py-1.5 text-[10.5px] font-extrabold text-rose-800 hover:bg-rose-100"
                >
                  ↺ សម្អាតបន្ទាត់បំបែកទំព័រដោយដៃ ({cfg.manualPageBreaks?.length})
                </button>
              )}
            </div>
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
            សារ៉េឱ្យសមល្មម ១ ទំព័រ {cfg.paperSize} (Fit 1 Page)
          </button>
        </div>
      )}

      {/* TAB 2: FONT & SPACING (with LIVE Khmer Google Font Previews) */}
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
            <KhmerFontPicker
              value={cfg.titleFont}
              onChange={(v) => patchCfg({ titleFont: v })}
              title="ជ្រើស Font ចំណងជើង"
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
            <KhmerFontPicker
              value={cfg.headerFont}
              onChange={(v) => patchCfg({ headerFont: v })}
              title="ជ្រើស Font ក្បាលតារាង"
            />
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-slate-500">ទំហំក្បាលតារាង</span>
              <span className="font-extrabold text-indigo-700">{cfg.headerSizePt}pt</span>
            </div>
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

          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold text-slate-700">Font តួតារាង (ឈ្មោះ & ពិន្ទុ)</span>
            <KhmerFontPicker
              value={cfg.bodyFont}
              onChange={(v) => patchCfg({ bodyFont: v })}
              title="ជ្រើស Font តួតារាង"
            />
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-slate-500">ទំហំអក្សរ</span>
              <span className="font-extrabold text-indigo-700">{cfg.bodySizePt}pt</span>
            </div>
            <input
              type="range"
              min={6}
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
              min={1.05}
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
        />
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
                placeholder="ទីកន្លែង"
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
      <div className="ks-modal-card ks-print-modal-card max-w-[1520px] h-[94dvh] sm:h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl">
        {/* Pinned Top Action Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-5 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 shrink-0">
              <Printer className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                  {cfg.paperSize} Studio — កែទម្រង់ & Print
                </h3>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold border ${
                    pageMetrics.count > 1
                      ? 'bg-amber-50 text-amber-900 border-amber-300'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  }`}
                >
                  {pageMetrics.count} ទំព័រ
                </span>
              </div>
              <p className="text-[10px] text-slate-500 truncate">
                {cfg.paperSize} ({paperWidthMm}×{paperMinHeightMm}mm){' '}
                {cfg.orientation === 'portrait' ? 'បញ្ឈរ' : 'ផ្ដេក'} •{' '}
                {Math.round(effectivePreviewScale * 100)}%
                {cfg.autoFitWidth !== false && autoWidthScale < 0.995
                  ? ` • Fit ${Math.round(effectiveContentZoom * 100)}%`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {notice && (
              <span className="hidden xl:inline-block rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                {notice}
              </span>
            )}

            {/* Undo / Redo */}
            <button
              type="button"
              disabled={past.length === 0}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              className="rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              title="Redo (Ctrl+Y)"
              className="rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={handleAddTextbox}
              title="បន្ថែម TextBox"
              className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>TextBox</span>
            </button>

            <button
              type="button"
              onClick={handleResetDefault}
              title="កំណត់ឡើងវិញ"
              className="hidden md:inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>ដើម</span>
            </button>
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2 sm:px-2.5 py-1.5 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{exportingPng ? '...' : 'PNG'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-2.5 sm:px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Print / PDF</span>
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

        {/* Main 2-Pane Workspace */}
        <div className="ks-print-modal-body flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
          {/* Desktop Left Word/Canva Sidebar */}
          <aside
            data-ks-keep-edit="1"
            className="hidden lg:block w-[348px] shrink-0 border-r border-slate-200 bg-white overflow-y-auto p-3.5 no-print"
          >
            {controlsContent}
          </aside>

          {/* Center Zoomable A4 Canvas Desk */}
          <div className="ks-print-modal-desk flex-1 min-h-0 flex flex-col bg-slate-200/85 overflow-hidden">
            {/* Compact Zoom & Real Page Count Strip */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-100/90 border-b border-slate-300/60 text-[10.5px] no-print">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-extrabold border ${
                    pageMetrics.count > 1
                      ? 'bg-amber-100 text-amber-950 border-amber-300'
                      : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                  }`}
                >
                  <FileText className="h-3 w-3" />
                  {pageMetrics.count} ទំព័រ
                </span>
                {pageMetrics.count > 1 && (
                  <button
                    type="button"
                    onClick={handleApplyAutoFit}
                    className="hidden sm:inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 hover:bg-indigo-100 shrink-0"
                  >
                    <Maximize2 className="h-2.5 w-2.5" />
                    បង្រួម ១ ទំព័រ
                  </button>
                )}
                {cellRange && (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol) ? (
                  <div className="flex items-center gap-1 rounded-md border border-sky-300 bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-950 shrink-0">
                    <span>
                      ⊞ {cellRange.endRow - cellRange.startRow + 1}×{cellRange.endCol - cellRange.startCol + 1}
                    </span>
                    <button
                      type="button"
                      onClick={handleMergeSelectedCells}
                      className="rounded bg-sky-600 px-1.5 py-0.2 text-white hover:bg-sky-700"
                    >
                      Merge
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleGroupRows}
                      className="hidden sm:inline rounded bg-white border border-sky-300 px-1.5 text-sky-900 hover:bg-sky-50"
                    >
                      Group
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCellRange(null);
                        setMultiSelectMode(false);
                      }}
                      className="rounded px-1 text-sky-700 hover:bg-sky-200"
                      aria-label="បោះបង់"
                    >
                      ×
                    </button>
                  </div>
                ) : (
                  <span className="font-bold text-slate-600 truncate hidden md:inline">
                    {selection
                      ? `កំពុងជ្រើស៖ ${
                          selection.kind === 'textbox' ? 'TextBox' : selection.label
                        }`
                      : pageMetrics.count > 1
                      ? 'បន្ទាត់ដាច់ពណ៌ក្រហមបង្ហាញកន្លែងឆ្លងទំព័រជាក់ស្ដែង'
                      : 'អូសលើក្រឡា / Shift+Click ដើម្បីជ្រើសច្រើនប្រអប់'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {(['fit', 60, 80, 100, 120] as const).map((z) => (
                  <button
                    key={String(z)}
                    type="button"
                    onClick={() => setViewZoom(z)}
                    className={`rounded-md px-1.5 py-0.5 font-extrabold transition ${
                      viewZoom === z
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {z === 'fit' ? 'Auto' : `${z}%`}
                  </button>
                ))}
              </div>
            </div>

            {/* Canva-Style Floating White Pill Toolbar (appears whenever text or any object is selected!) */}
            {selection && !exportingPng && (
              <PrintCanvaToolbar
                cfg={cfg}
                selection={selection}
                richSelectionText={
                  selection.kind === 'textbox' && richSelectionMeta?.tbId === selection.id
                    ? richSelectionMeta.text
                    : undefined
                }
                copyStyleActive={Boolean(copiedStyle)}
                onUpdateTextbox={handleUpdateTextbox}
                onApplyRichOrTextboxStyle={handleApplyRichOrTextboxStyle}
                onUpdateElementStyle={handleUpdateElementStyle}
                onToggleCopyStyle={handleToggleCopyStyle}
              />
            )}

            {/* Scrollable Paper Viewport */}
            <div
              ref={canvasScrollRef}
              className={`ks-print-modal-canvas flex-1 min-h-0 overflow-auto p-2.5 sm:p-5 flex items-start justify-center ${
                copiedStyle ? 'cursor-crosshair' : ''
              }`}
            >
              {/* Scaled wrapper keeps exact scrollbars on screen across ALL pages; reset to block/auto during Chrome Print */}
              <div
                className="ks-print-paper-wrap"
                style={{
                  width: `${paperPxW * effectivePreviewScale}px`,
                  minHeight: `${Math.max(paperPxH, pageMetrics.totalHeightPx) * effectivePreviewScale}px`,
                  position: 'relative',
                  flexShrink: 0,
                }}
              >
                <div
                  ref={paperRef}
                  onPointerDown={handlePaperPointerDown}
                  onPointerMove={handlePaperPointerMove}
                  onClick={handlePaperClick}
                  onContextMenu={handlePaperContextMenu}
                  className={`ks-a4-paper bg-white shadow-xl border border-slate-300/80 ${
                    !exportingPng ? 'ks-a4-interactive' : ''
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
                      hideChrome={exportingPng}
                      liveMap={liveMap}
                      showRawTokens={showRawTokens && !exportingPng}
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
                  </div>

                  <div
                    ref={contentRef}
                    className="ks-a4-content"
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      ...(Math.abs(effectiveContentZoom - 1) > 0.002
                        ? { zoom: effectiveContentZoom }
                        : {}),
                    }}
                  >
                    {renderContent(resolvedCfg)}
                  </div>

                  {/* Floating Whole-Table Select Handle (like MS Word table handle!) */}
                  {!exportingPng && tableSelectHandle && (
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
                  {!exportingPng && (pageMetrics.count > 1 || dragBreakPreview) && (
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
                      hideChrome={exportingPng}
                      liveMap={liveMap}
                      showRawTokens={showRawTokens && !exportingPng}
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
                  </div>

                  {/* Interactive Column Width Drag Handle (drag = resize; double-click = Fit to data!) */}
                  {!exportingPng && colResizeHandle && (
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
            </div>
          </div>

          {/* Mobile Canva-Style Half-Height Inspector Sheet (leaves A4 visible above!) */}
          {mobileSheetOpen && (
            <div
              data-ks-keep-edit="1"
              className="lg:hidden absolute inset-x-0 bottom-[56px] max-h-[48dvh] bg-white border-t-2 border-indigo-500 rounded-t-3xl shadow-2xl flex flex-col z-[65] no-print overflow-hidden"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 bg-slate-50">
                <span className="text-xs font-extrabold text-slate-900 truncate">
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
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
                {controlsContent}
              </div>
            </div>
          )}

          {/* Mobile Pinned Canva Bottom Dock (7 compact items fit cleanly at 360px!) */}
          <div className="lg:hidden shrink-0 border-t border-slate-200 bg-white px-1 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-7 gap-0.5 no-print">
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
        </div>
      </div>

      {/* Right-click Google Sheets table context menu (desktop clamped popup / mobile z-[65] bottom sheet) */}
      <PrintTableContextMenu
        menu={tableCtxMenu}
        canMerge={Boolean(
          cellRange && (cellRange.endRow > cellRange.startRow || cellRange.endCol > cellRange.startCol)
        )}
        onClose={() => setTableCtxMenu(null)}
        onAction={handleTableContextAction}
      />
    </div>,
    document.body
  );
};
