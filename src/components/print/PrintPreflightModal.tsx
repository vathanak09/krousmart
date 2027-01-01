import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Anchor,
  CheckCircle2,
  Eye,
  Info,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  extractTokenKeys,
  GlobalPrintConfig,
} from '../../utils/printConfig';

export interface PreflightIssue {
  id: string;
  severity: 'warn' | 'info';
  title: string;
  detail: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface PrintPreflightModalProps {
  open: boolean;
  cfg: GlobalPrintConfig;
  liveMap: Record<string, string>;
  effectiveContentZoom: number;
  pageCount: number;
  onClose: () => void;
  onProceedPrint: () => void;
  onAttachAllRiskyAfterTable?: () => void;
  onSelectObject?: (kind: 'textbox' | 'element' | 'chart', id: string) => void;
}

function getRelativeLuminance(hex: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let s = m[1];
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const r = parseInt(s.slice(0, 2), 16) / 255;
  const g = parseInt(s.slice(2, 4), 16) / 255;
  const b = parseInt(s.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export const PrintPreflightModal: React.FC<PrintPreflightModalProps> = ({
  open,
  cfg,
  liveMap,
  effectiveContentZoom,
  pageCount,
  onClose,
  onProceedPrint,
  onAttachAllRiskyAfterTable,
  onSelectObject,
}) => {
  const issues = useMemo<PreflightIssue[]>(() => {
    const list: PreflightIssue[] = [];

    // 1. Page-anchored items potentially overlapping table on multi-page docs
    const riskyTextboxes = (cfg.textboxes || []).filter(
      (tb) => !tb.hidden && tb.anchor !== 'after_table' && tb.yPct >= 52
    );
    const riskyCharts = (cfg.charts || []).filter(
      (ch) => !ch.hidden && ch.anchor === 'page' && ch.yPct >= 52
    );
    const riskyElements = (cfg.elements || []).filter(
      (el) => !el.hidden && el.anchor !== 'after_table' && el.wrapLayer !== 'behind' && el.yPct >= 52
    );
    const totalRisky = riskyTextboxes.length + riskyCharts.length + riskyElements.length;
    if (totalRisky > 0) {
      list.push({
        id: 'risky_anchor',
        severity: pageCount > 1 ? 'warn' : 'info',
        title: `មាន ${totalRisky} ធាតុភ្ជាប់លើទំព័រ (អាចជាន់តារាង)`,
        detail: `TextBox: ${riskyTextboxes.length}, ក្រាប: ${riskyCharts.length}, R2: ${riskyElements.length}។ គួរភ្ជាប់ «ក្រោមតារាង (after_table)» ដើម្បីរត់តាមតារាងស្វ័យប្រវត្តិ។`,
        actionLabel: onAttachAllRiskyAfterTable ? 'ភ្ជាប់ក្រោមតារាងទាំងអស់' : undefined,
        onAction: onAttachAllRiskyAfterTable,
      });
    }

    // 2. Unresolved {{token}} placeholders
    const allTexts = [
      cfg.customTitle,
      cfg.customSubtitle,
      cfg.deptLine1,
      cfg.deptLine2,
      cfg.schoolLine3,
      ...(cfg.textboxes || []).filter((t) => !t.hidden).map((t) => t.text || ''),
    ];
    const unknownTokens = new Set<string>();
    const knownKeys = new Set(Object.keys(liveMap));
    (cfg.customVars || []).forEach((v) => {
      if (v.key) knownKeys.add(v.key);
    });
    allTexts.forEach((txt) => {
      extractTokenKeys(txt || '').forEach((key) => {
        if (!knownKeys.has(key)) unknownTokens.add(key);
      });
    });
    if (unknownTokens.size > 0) {
      list.push({
        id: 'unknown_tokens',
        severity: 'warn',
        title: `រកឃើញ {{token}} មិនស្គាល់ចំនួន ${unknownTokens.size}`,
        detail: Array.from(unknownTokens)
          .slice(0, 6)
          .map((k) => `{{${k}}}`)
          .join(', '),
      });
    }

    // 3. Heavy table shrink warning
    if (effectiveContentZoom < 0.72) {
      list.push({
        id: 'heavy_shrink',
        severity: 'warn',
        title: `តារាងត្រូវបង្រួមខ្លាំង (${Math.round(effectiveContentZoom * 100)}%)`,
        detail:
          'អក្សរអាចតូចពិបាកអានពេល Print។ សាកល្បងប្ដូរទៅផ្ដេក (Landscape), ក្រដាស A3 ឬបង្រួម Margin។',
      });
    }

    // 4. R2 Element broken URL or low-resolution warning
    (cfg.elements || [])
      .filter((el) => !el.hidden)
      .forEach((el) => {
        if (!el.url && !el.proxyUrl) {
          list.push({
            id: `el_missing_${el.id}`,
            severity: 'warn',
            title: `រូបភាព R2 «${el.label}» គ្មាន URL`,
            detail: 'រូបភាពនេះអាចមិនបង្ហាញពេល Print ឬទាញយក PDF។',
            actionLabel: onSelectObject ? 'មើលធាតុនេះ' : undefined,
            onAction: onSelectObject ? () => onSelectObject('element', el.id) : undefined,
          });
        } else if (
          el.naturalWidth &&
          el.naturalWidth > 0 &&
          el.widthPct >= 40 &&
          el.naturalWidth < 400
        ) {
          list.push({
            id: `el_lowdpi_${el.id}`,
            severity: 'info',
            title: `រូបភាព «${el.label}» អាចព្រាល (${el.naturalWidth}px)`,
            detail: 'រូបភាពទំហំធំលើក្រដាសគួរមានគុណភាព ≥ 600px ដើម្បីច្បាស់ពេល Print។',
            actionLabel: onSelectObject ? 'មើលធាតុនេះ' : undefined,
            onAction: onSelectObject ? () => onSelectObject('element', el.id) : undefined,
          });
        }
      });

    // 5. Light text contrast warning on transparent/white background
    (cfg.textboxes || [])
      .filter((tb) => !tb.hidden && (tb.fillMode === 'none' || !tb.bgColor || tb.bgColor === 'transparent' || tb.bgColor.toLowerCase() === '#ffffff'))
      .forEach((tb) => {
        const lum = getRelativeLuminance(tb.color || '');
        if (lum !== null && lum > 0.72) {
          list.push({
            id: `tb_contrast_${tb.id}`,
            severity: 'info',
            title: `ពណ៌អក្សរខ្សោយ៖ «${tb.label || tb.text.slice(0, 18) || 'TextBox'}»`,
            detail: `ពណ៌អក្សរ ${tb.color} ស្រាលពេកនៅលើផ្ទៃស — អាចមើលមិនច្បាស់ពេល Print។`,
            actionLabel: onSelectObject ? 'មើល TextBox' : undefined,
            onAction: onSelectObject ? () => onSelectObject('textbox', tb.id) : undefined,
          });
        }
      });

    return list;
  }, [cfg, liveMap, effectiveContentZoom, pageCount, onAttachAllRiskyAfterTable, onSelectObject]);

  if (!open || typeof document === 'undefined') return null;

  const warnCount = issues.filter((i) => i.severity === 'warn').length;

  return createPortal(
    <div
      className="ks-modal-backdrop no-print"
      data-ks-keep-edit="1"
      role="dialog"
      aria-modal="true"
      aria-label="ត្រួតពិនិត្យមុន Print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ks-modal-sheet max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-200">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">
                ត្រួតពិនិត្យមុន Print (Preflight)
              </h3>
              <p className="text-[11px] font-semibold text-slate-500">
                {cfg.paperSize} • {cfg.orientation === 'landscape' ? 'ផ្ដេក' : 'បញ្ឈរ'} • {pageCount} ទំព័រ • Zoom {Math.round(effectiveContentZoom * 100)}%
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="បិទ"
            className="rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {issues.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-emerald-950">
                រួចរាល់សម្រាប់ Print!
              </p>
              <p className="text-[11px] text-emerald-800">
                មិនរកឃើញបញ្ហា Anchor, Token ឬ ការបង្រួមតារាងហួសកម្រិតទេ។
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {issues.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl border p-3 space-y-2 ${
                  item.severity === 'warn'
                    ? 'border-amber-200 bg-amber-50/70'
                    : 'border-sky-200 bg-sky-50/60'
                }`}
              >
                <div className="flex items-start gap-2">
                  {item.severity === 'warn' ? (
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-slate-900">{item.title}</p>
                    <p className="text-[11px] text-slate-700 leading-relaxed">{item.detail}</p>
                  </div>
                </div>
                {item.actionLabel && item.onAction && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        item.onAction?.();
                        if (item.id !== 'risky_anchor') onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-white border border-slate-300 px-2.5 py-1 text-[10.5px] font-extrabold text-slate-800 hover:bg-indigo-50 hover:border-indigo-300"
                    >
                      {item.id === 'risky_anchor' ? (
                        <Anchor className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Eye className="h-3 w-3 text-indigo-600" />
                      )}
                      {item.actionLabel}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            ត្រឡប់កែបន្ត
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onProceedPrint();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm ${
              warnCount > 0 ? 'bg-amber-600 hover:bg-amber-700' : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            <Printer className="h-3.5 w-3.5" />
            {warnCount > 0 ? 'Print ទោះបីមានការព្រមាន' : 'បន្តទៅ Print'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
