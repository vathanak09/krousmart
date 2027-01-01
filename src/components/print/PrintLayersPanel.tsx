import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Lock,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import type {
  GlobalPrintConfig,
  PrintRegionId,
  PrintSelection,
} from '../../utils/printConfig';

export interface HiddenTableItemLabel {
  key: string;
  kind: 'row' | 'col';
  label: string;
}

interface PrintLayersPanelProps {
  cfg: GlobalPrintConfig;
  selection: PrintSelection;
  hiddenTableItems?: HiddenTableItemLabel[];
  onSelectTextbox: (id: string) => void;
  onToggleHideTextbox: (id: string) => void;
  onToggleLockTextbox: (id: string) => void;
  onReorderTextbox: (id: string, dir: 'forward' | 'backward') => void;
  onDuplicateTextbox: (id: string) => void;
  onDeleteTextbox: (id: string) => void;
  onSelectElement: (id: string) => void;
  onToggleHideElement: (id: string) => void;
  onToggleLockElement: (id: string) => void;
  onReorderElement: (id: string, dir: 'forward' | 'backward') => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  onSelectChart: (id: string) => void;
  onToggleHideChart: (id: string) => void;
  onToggleLockChart: (id: string) => void;
  onReorderChart: (id: string, dir: 'forward' | 'backward') => void;
  onDuplicateChart: (id: string) => void;
  onDeleteChart: (id: string) => void;
  onRestoreRegion: (regionId: PrintRegionId) => void;
  onRestoreHiddenTableItem?: (kind: 'row' | 'col', key: string) => void;
  onRestoreAllHiddenTableItems?: () => void;
}

type LayerKindFilter = 'all' | 'textbox' | 'element' | 'chart';

interface UnifiedLayerEntry {
  kind: 'textbox' | 'element' | 'chart';
  id: string;
  name: string;
  zIndex: number;
  hidden: boolean;
  locked: boolean;
  anchor: 'page' | 'after_table';
  wrapLayer: 'front' | 'behind';
}

const REGION_LABELS: Record<PrintRegionId, string> = {
  dept: 'ក្បាលឆ្វេង',
  motto: 'បាវចនាជាតិ',
  title: 'ចំណងជើង',
  subtitle: 'ចំណងជើងរង',
  footer_summary: 'សង្ខេប A–F',
  footer_principal: 'ហត្ថលេខានាយក',
  footer_teacher: 'ហត្ថលេខាគ្រូបន្ទុក',
};

export const PrintLayersPanel: React.FC<PrintLayersPanelProps> = ({
  cfg,
  selection,
  hiddenTableItems = [],
  onSelectTextbox,
  onToggleHideTextbox,
  onToggleLockTextbox,
  onReorderTextbox,
  onDuplicateTextbox,
  onDeleteTextbox,
  onSelectElement,
  onToggleHideElement,
  onToggleLockElement,
  onReorderElement,
  onDuplicateElement,
  onDeleteElement,
  onSelectChart,
  onToggleHideChart,
  onToggleLockChart,
  onReorderChart,
  onDuplicateChart,
  onDeleteChart,
  onRestoreRegion,
  onRestoreHiddenTableItem,
  onRestoreAllHiddenTableItems,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LayerKindFilter>('all');

  const allEntries = useMemo<UnifiedLayerEntry[]>(() => {
    const out: UnifiedLayerEntry[] = [];
    (cfg.textboxes || []).forEach((tb) => {
      out.push({
        kind: 'textbox',
        id: tb.id,
        name: tb.label?.trim() || tb.text?.trim().slice(0, 28) || 'ប្រអប់អត្ថបទ',
        zIndex: tb.zIndex ?? 10,
        hidden: Boolean(tb.hidden),
        locked: Boolean(tb.locked),
        anchor: tb.anchor === 'after_table' ? 'after_table' : 'page',
        wrapLayer: tb.wrapLayer === 'behind' ? 'behind' : 'front',
      });
    });
    (cfg.elements || []).forEach((el) => {
      out.push({
        kind: 'element',
        id: el.id,
        name: el.label?.trim() || 'រូបភាព R2',
        zIndex: el.zIndex ?? (el.wrapLayer === 'behind' ? 1 : 25),
        hidden: Boolean(el.hidden),
        locked: Boolean(el.locked),
        anchor: el.anchor === 'after_table' ? 'after_table' : 'page',
        wrapLayer: el.wrapLayer === 'behind' ? 'behind' : 'front',
      });
    });
    (cfg.charts || []).forEach((ch) => {
      out.push({
        kind: 'chart',
        id: ch.id,
        name: ch.label?.trim() || ch.title?.trim() || 'ក្រាប SVG',
        zIndex: ch.zIndex ?? 16,
        hidden: Boolean(ch.hidden),
        locked: Boolean(ch.locked),
        anchor: ch.anchor === 'page' ? 'page' : 'after_table',
        wrapLayer: ch.wrapLayer === 'behind' ? 'behind' : 'front',
      });
    });
    return out.sort((a, b) => b.zIndex - a.zIndex);
  }, [cfg.textboxes, cfg.elements, cfg.charts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (filter !== 'all' && entry.kind !== filter) return false;
      if (q && !entry.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allEntries, filter, search]);

  const detachedRegions = useMemo(() => {
    const out: PrintRegionId[] = [];
    (Object.keys(cfg.regionStyles || {}) as PrintRegionId[]).forEach((rid) => {
      if (cfg.regionStyles[rid]?.detached || cfg.regionStyles[rid]?.hidden) {
        if (REGION_LABELS[rid]) out.push(rid);
      }
    });
    return out;
  }, [cfg.regionStyles]);

  const counts = useMemo(
    () => ({
      all: allEntries.length,
      textbox: allEntries.filter((e) => e.kind === 'textbox').length,
      element: allEntries.filter((e) => e.kind === 'element').length,
      chart: allEntries.filter((e) => e.kind === 'chart').length,
    }),
    [allEntries]
  );

  const isSelected = (entry: UnifiedLayerEntry) => {
    if (!selection) return false;
    return selection.kind === entry.kind && selection.id === entry.id;
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Search + Type Filter */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ស្វែងរក Layer..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-2.5 py-1.5 text-[11px] font-bold text-slate-800 focus:outline-none focus:border-indigo-400"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'all', label: `ទាំងអស់ (${counts.all})` },
              { id: 'textbox', label: `អក្សរ (${counts.textbox})` },
              { id: 'element', label: `R2 (${counts.element})` },
              { id: 'chart', label: `ក្រាប (${counts.chart})` },
            ] as Array<{ id: LayerKindFilter; label: string }>
          ).map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setFilter(ch.id)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold border transition ${
                filter === ch.id
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
      </div>

      {/* Unified Layer List */}
      <div className="rounded-xl border border-slate-200 bg-white p-2 space-y-1.5">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-extrabold text-slate-800 inline-flex items-center gap-1">
            <Layers className="h-3.5 w-3.5 text-indigo-600" />
            Layers លើទំព័រ ({filtered.length})
          </span>
          <span className="text-[9.5px] font-semibold text-slate-400">លើ → ក្រោម</span>
        </div>

        {filtered.length === 0 ? (
          <p className="text-[10.5px] text-slate-400 py-4 text-center">
            {allEntries.length === 0
              ? 'មិនទាន់មាន TextBox, រូបភាព R2 ឬ ក្រាប ទេ។'
              : 'រកមិនឃើញ Layer ត្រូវនឹងការស្វែងរកទេ។'}
          </p>
        ) : (
          <div className="space-y-1 max-h-[42dvh] overflow-y-auto pr-0.5">
            {filtered.map((entry) => {
              const active = isSelected(entry);
              const icon =
                entry.kind === 'textbox' ? (
                  <Type className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                ) : entry.kind === 'element' ? (
                  <ImageIcon className="h-3.5 w-3.5 text-violet-600 shrink-0" />
                ) : (
                  <BarChart3 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                );

              const handleSelect = () => {
                if (entry.kind === 'textbox') onSelectTextbox(entry.id);
                else if (entry.kind === 'element') onSelectElement(entry.id);
                else onSelectChart(entry.id);
              };
              const handleToggleHide = () => {
                if (entry.kind === 'textbox') onToggleHideTextbox(entry.id);
                else if (entry.kind === 'element') onToggleHideElement(entry.id);
                else onToggleHideChart(entry.id);
              };
              const handleToggleLock = () => {
                if (entry.kind === 'textbox') onToggleLockTextbox(entry.id);
                else if (entry.kind === 'element') onToggleLockElement(entry.id);
                else onToggleLockChart(entry.id);
              };
              const handleReorder = (dir: 'forward' | 'backward') => {
                if (entry.kind === 'textbox') onReorderTextbox(entry.id, dir);
                else if (entry.kind === 'element') onReorderElement(entry.id, dir);
                else onReorderChart(entry.id, dir);
              };
              const handleDuplicate = () => {
                if (entry.kind === 'textbox') onDuplicateTextbox(entry.id);
                else if (entry.kind === 'element') onDuplicateElement(entry.id);
                else onDuplicateChart(entry.id);
              };
              const handleDelete = () => {
                if (entry.kind === 'textbox') onDeleteTextbox(entry.id);
                else if (entry.kind === 'element') onDeleteElement(entry.id);
                else onDeleteChart(entry.id);
              };

              return (
                <div
                  key={`${entry.kind}_${entry.id}`}
                  className={`rounded-xl border px-2 py-1.5 transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/75'
                      : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                  } ${entry.hidden ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={handleSelect}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                    >
                      {icon}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-slate-900 truncate">
                          {entry.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span
                            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 text-[8.5px] font-extrabold ${
                              entry.anchor === 'after_table'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            <Anchor className="h-2.5 w-2.5" />
                            {entry.anchor === 'after_table' ? 'ក្រោមតារាង' : 'ទំព័រ'}
                          </span>
                          <span className="rounded bg-slate-200/80 px-1 text-[8.5px] font-bold text-slate-600">
                            {entry.wrapLayer === 'behind' ? 'ក្រោយ' : 'មុខ'} • z:{entry.zIndex}
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-0.5 mt-1 pt-1 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => handleReorder('forward')}
                      title="ឡើងលើ"
                      className="p-1 rounded hover:bg-white text-slate-600"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReorder('backward')}
                      title="ចុះក្រោម"
                      className="p-1 rounded hover:bg-white text-slate-600"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleHide}
                      title={entry.hidden ? 'បង្ហាញ' : 'លាក់'}
                      className="p-1 rounded hover:bg-white text-slate-600"
                    >
                      {entry.hidden ? (
                        <EyeOff className="h-3 w-3 text-amber-600" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleLock}
                      title={entry.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                      className={`p-1 rounded hover:bg-white ${
                        entry.locked ? 'text-amber-600' : 'text-slate-600'
                      }`}
                    >
                      {entry.locked ? (
                        <Lock className="h-3 w-3" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicate}
                      title="ចម្លង"
                      className="p-1 rounded hover:bg-white text-slate-600"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      title="លុប"
                      className="p-1 rounded hover:bg-rose-50 text-rose-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detached / Hidden Original Regions */}
      {detachedRegions.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 space-y-1.5">
          <p className="text-[11px] font-extrabold text-amber-950 flex items-center gap-1">
            <Scissors className="h-3.5 w-3.5 text-amber-700" />
            ផ្នែកដើមដែលបានលាក់ / បំបែក ({detachedRegions.length})
          </p>
          <div className="space-y-1">
            {detachedRegions.map((rid) => (
              <div
                key={rid}
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2 py-1.5"
              >
                <span className="text-[10.5px] font-bold text-slate-800 truncate">
                  {REGION_LABELS[rid]}
                </span>
                <button
                  type="button"
                  onClick={() => onRestoreRegion(rid)}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2 py-0.5 text-[9.5px] font-extrabold text-white hover:bg-amber-700 shrink-0"
                >
                  <RotateCcw className="h-2.5 w-2.5" /> ស្ដារវិញ
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Restore Hidden Table Rows & Columns (Human-Readable Labels!) */}
      {hiddenTableItems.length > 0 && onRestoreHiddenTableItem && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold text-sky-950 flex items-center gap-1">
              <EyeOff className="h-3.5 w-3.5 text-sky-700" />
              ជួរដេក/ឈរដែលបានលាក់ ({hiddenTableItems.length})
            </p>
            {onRestoreAllHiddenTableItems && (
              <button
                type="button"
                onClick={onRestoreAllHiddenTableItems}
                className="text-[9.5px] font-extrabold text-sky-700 hover:underline shrink-0"
              >
                បង្ហាញទាំងអស់
              </button>
            )}
          </div>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {hiddenTableItems.map((item) => (
              <div
                key={`${item.kind}_${item.key}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-2 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[10.5px] font-bold text-slate-800 truncate">{item.label}</p>
                  <p className="text-[9px] text-slate-500">
                    {item.kind === 'col' ? 'ជួរឈរ' : 'ជួរដេក'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreHiddenTableItem(item.kind, item.key)}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[9.5px] font-extrabold text-white hover:bg-sky-700 shrink-0"
                >
                  <RotateCcw className="h-2.5 w-2.5" /> បង្ហាញ
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
