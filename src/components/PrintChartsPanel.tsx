import React from 'react';
import {
  Anchor,
  BarChart2,
  BarChart3,
  BarChartHorizontal,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  PieChart,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  createDefaultChartObject,
  PrintBorderStyle,
  PrintChartDataSource,
  PrintChartDonutCenterMode,
  PrintChartGenderScope,
  PrintChartLegendPosition,
  PrintChartManualPoint,
  PrintChartObject,
  PrintChartPaletteId,
  PrintChartType,
} from '../utils/printConfig';
import {
  PRINT_CHART_PALETTES,
  PrintLiveChartDataset,
} from '../utils/printResultData';
import { CompactSelectMenu } from './PrintCompactUi';
import { KhmerFontPicker } from './PrintEditorControls';

const CHART_TYPES: Array<{ id: PrintChartType; label: string; icon: React.ReactNode }> = [
  { id: 'bar', label: 'សសរឈរ', icon: <BarChart2 className="h-3.5 w-3.5" /> },
  { id: 'grouped_bar', label: 'សសរគូ', icon: <BarChart3 className="h-3.5 w-3.5" /> },
  { id: 'hbar', label: 'សសរផ្ដេក', icon: <BarChartHorizontal className="h-3.5 w-3.5" /> },
  { id: 'pie', label: 'រង្វង់មូល', icon: <PieChart className="h-3.5 w-3.5" /> },
  { id: 'donut', label: 'Donut', icon: <PieChart className="h-3.5 w-3.5" /> },
];

const DATA_SOURCE_OPTIONS: Array<{ value: PrintChartDataSource; label: string }> = [
  { value: 'grades', label: 'និទ្ទេស A–F (ចំនួន)' },
  { value: 'grades_percent', label: 'និទ្ទេស A–F (%)' },
  { value: 'pass_fail', label: 'ជាប់ / ធ្លាក់' },
  { value: 'gender', label: 'ប្រុស / ស្រី' },
  { value: 'subject_avg', label: 'មធ្យមភាគមុខវិជ្ជា' },
  { value: 'manual', label: 'បញ្ចូលផ្ទាល់ (Manual)' },
];

const GENDER_SCOPE_OPTIONS: Array<{ value: PrintChartGenderScope; label: string }> = [
  { value: 'total_vs_female', label: 'សរុប vs ស្រី' },
  { value: 'male_vs_female', label: 'ប្រុស vs ស្រី' },
  { value: 'total', label: 'សរុបតែមួយ' },
  { value: 'female', label: 'ស្រីតែមួយ' },
  { value: 'male', label: 'ប្រុសតែមួយ' },
];

const QUICK_PRESETS: Array<{
  id: string;
  label: string;
  sub: string;
  config: Partial<PrintChartObject>;
}> = [
  {
    id: 'grades_af',
    label: 'និទ្ទេស A–F',
    sub: 'សរុប vs ស្រី',
    config: {
      title: 'ក្រាបនិទ្ទេស A–F (សរុប និង ស្រី)',
      type: 'grouped_bar',
      dataSource: 'grades',
      genderScope: 'total_vs_female',
      paletteId: 'official',
      showValues: true,
      showPercentages: false,
      anchor: 'after_table',
    },
  },
  {
    id: 'pass_fail',
    label: 'ជាប់ / ធ្លាក់',
    sub: 'សសរឈរ',
    config: {
      title: 'ស្ថិតិជាប់ / ធ្លាក់',
      type: 'bar',
      dataSource: 'pass_fail',
      genderScope: 'total',
      paletteId: 'emerald',
      showValues: true,
      showPercentages: true,
      anchor: 'after_table',
    },
  },
  {
    id: 'gender',
    label: 'ប្រុស / ស្រី',
    sub: 'រង្វង់មូល',
    config: {
      title: 'សមាមាត្រសិស្សប្រុស / ស្រី',
      type: 'pie',
      dataSource: 'gender',
      genderScope: 'male_vs_female',
      paletteId: 'official',
      showValues: true,
      showPercentages: true,
      anchor: 'after_table',
    },
  },
  {
    id: 'donut_pass',
    label: 'Donut ភាគរយជាប់',
    sub: 'អត្រាជាប់ (%)',
    config: {
      title: 'ភាគរយសិស្សជាប់',
      type: 'donut',
      dataSource: 'pass_fail',
      genderScope: 'total',
      paletteId: 'emerald',
      donutCenterMode: 'pass_rate',
      showValues: true,
      showPercentages: true,
      anchor: 'after_table',
    },
  },
  {
    id: 'subject_avg',
    label: 'មធ្យមភាគមុខវិជ្ជា',
    sub: 'សសរផ្ដេក',
    config: {
      title: 'មធ្យមភាគតាមមុខវិជ្ជា',
      type: 'hbar',
      dataSource: 'subject_avg',
      genderScope: 'total',
      paletteId: 'ocean',
      showValues: true,
      showPercentages: false,
      anchor: 'after_table',
    },
  },
];

interface PrintChartsPanelProps {
  charts: PrintChartObject[];
  selectedChartId: string | null;
  liveChartData?: PrintLiveChartDataset;
  canEdit: boolean;
  onAddChart: (chart: PrintChartObject) => void;
  onSelectChart: (id: string) => void;
  onToggleHide: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDuplicateChart: (id: string) => void;
  onDeleteChart: (id: string) => void;
}

export const PrintChartsPanel: React.FC<PrintChartsPanelProps> = ({
  charts,
  selectedChartId,
  liveChartData,
  canEdit,
  onAddChart,
  onSelectChart,
  onToggleHide,
  onToggleLock,
  onDuplicateChart,
  onDeleteChart,
}) => {
  const hasSubjects = Boolean(liveChartData?.subjects && liveChartData.subjects.length > 0);
  const canAddMore = charts.length < 20;

  const handleInsertByType = (type: PrintChartType) => {
    if (!canEdit || !canAddMore) return;
    const label = CHART_TYPES.find((t) => t.id === type)?.label || 'ក្រាប';
    const next = createDefaultChartObject(charts, {
      title: `ក្រាប ${label}`,
      type,
      dataSource:
        type === 'pie' || type === 'donut'
          ? 'pass_fail'
          : type === 'hbar' && hasSubjects
          ? 'subject_avg'
          : 'grades',
      genderScope: type === 'grouped_bar' ? 'total_vs_female' : 'total',
      showPercentages: type === 'pie' || type === 'donut',
      anchor: 'after_table',
    });
    onAddChart(next);
  };

  const handleInsertPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    if (!canEdit || !canAddMore) return;
    const next = createDefaultChartObject(charts, {
      ...preset.config,
      anchor: 'after_table',
    });
    onAddChart(next);
  };

  return (
    <div className="space-y-3 text-xs">
      {!liveChartData && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-[10.5px] font-semibold text-amber-900">
          របាយការណ៍នេះមិនទាន់ភ្ជាប់ស្ថិតិរស់ — អ្នកអាចប្រើទិន្នន័យ <strong>Manual</strong> បានភ្លាមៗ។
        </div>
      )}

      {/* Gallery of 5 Chart Types */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1">
            <BarChart3 className="h-3.5 w-3.5 text-emerald-600" />
            ប្រភេទក្រាប SVG (៥ ប្រភេទ)
          </span>
          <span className="text-[9.5px] font-bold text-slate-400">{charts.length}/20</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {CHART_TYPES.map((ct) => (
            <button
              key={ct.id}
              type="button"
              disabled={!canEdit || !canAddMore}
              onClick={() => handleInsertByType(ct.id)}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50/80 hover:border-emerald-400 hover:bg-emerald-50/60 py-2 px-1.5 text-[10.5px] font-extrabold text-slate-800 transition disabled:opacity-40"
            >
              <span className="text-emerald-700">{ct.icon}</span>
              <span className="truncate max-w-full">{ct.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Quick Presets */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-2">
        <p className="text-[11px] font-extrabold text-emerald-950 flex items-center gap-1">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
          គំរូរហ័ស (ភ្ជាប់ក្រោមតារាងស្វ័យប្រវត្តិ)
        </p>
        <div className="grid grid-cols-1 gap-1.5">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={!canEdit || !canAddMore}
              onClick={() => handleInsertPreset(preset)}
              className="w-full flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-2.5 py-2 text-left hover:border-emerald-400 hover:bg-emerald-50 transition disabled:opacity-40"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-extrabold text-slate-900 truncate">{preset.label}</p>
                <p className="text-[9.5px] font-semibold text-slate-500 truncate">{preset.sub}</p>
              </div>
              <span className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white shrink-0">
                <Plus className="h-3 w-3" /> បន្ថែម
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Active Charts List */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
        <p className="text-[11px] font-extrabold text-slate-800">
          ក្រាបលើទំព័រ ({charts.length})
        </p>
        {charts.length === 0 ? (
          <p className="text-[10.5px] text-slate-400 py-1">
            មិនទាន់មានក្រាបទេ — ចុចជ្រើសប្រភេទក្រាប ឬគំរូរហ័សខាងលើ។
          </p>
        ) : (
          <div className="space-y-1 max-h-52 overflow-y-auto">
            {charts.map((ch) => {
              const isSelected = selectedChartId === ch.id;
              return (
                <div
                  key={ch.id}
                  className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 transition ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/70'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectChart(ch.id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-[10.5px] font-bold text-slate-900 truncate">{ch.title}</p>
                    <p className="text-[9.5px] text-slate-500 truncate">
                      {CHART_TYPES.find((t) => t.id === ch.type)?.label} •{' '}
                      {ch.anchor === 'after_table' ? 'ក្រោមតារាង' : 'លើទំព័រ'}
                    </p>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleHide(ch.id)}
                      title={ch.hidden ? 'បង្ហាញ' : 'លាក់'}
                      className="p-1 rounded hover:bg-white text-slate-500"
                    >
                      {ch.hidden ? <EyeOff className="h-3 w-3 text-amber-600" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLock(ch.id)}
                      title={ch.locked ? 'ដោះសោ' : 'ចាក់សោ'}
                      className="p-1 rounded hover:bg-white text-slate-500"
                    >
                      {ch.locked ? <Lock className="h-3 w-3 text-amber-600" /> : <Unlock className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateChart(ch.id)}
                      title="ចម្លង"
                      className="p-1 rounded hover:bg-white text-slate-500"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChart(ch.id)}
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
    </div>
  );
};

interface PrintChartInspectorProps {
  chart: PrintChartObject;
  onUpdate: (id: string, patch: Partial<PrintChartObject>, commit?: boolean) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleHide: (id: string) => void;
  onToggleLock: (id: string) => void;
  onToggleLayer: (id: string) => void;
  onToggleAnchor: (id: string, nextAnchor: 'page' | 'after_table') => void;
  onReset: (id: string) => void;
}

export const PrintChartInspector: React.FC<PrintChartInspectorProps> = ({
  chart,
  onUpdate,
  onDuplicate,
  onDelete,
  onToggleHide,
  onToggleLock,
  onToggleLayer,
  onToggleAnchor,
  onReset,
}) => {
  const upd = (patch: Partial<PrintChartObject>, commit = true) =>
    onUpdate(chart.id, patch, commit);

  const paletteColors =
    PRINT_CHART_PALETTES[chart.paletteId]?.colors || PRINT_CHART_PALETTES.official.colors;
  const activeSeriesColors = [
    chart.customColors?.[0] || paletteColors[0],
    chart.customColors?.[1] || paletteColors[1],
  ];

  const manualPoints: PrintChartManualPoint[] = chart.manualPoints || [];

  const updateManualPoint = (idx: number, patch: Partial<PrintChartManualPoint>) => {
    const next = [...manualPoints];
    next[idx] = { ...next[idx], ...patch };
    upd({ manualPoints: next }, true);
  };

  const addManualPoint = () => {
    if (manualPoints.length >= 20) return;
    upd({
      manualPoints: [
        ...manualPoints,
        { label: `ធាតុ ${manualPoints.length + 1}`, value: 10, value2: 5 },
      ],
    });
  };

  const removeManualPoint = (idx: number) => {
    upd({ manualPoints: manualPoints.filter((_, i) => i !== idx) });
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Header */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 space-y-2">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <p className="text-[9.5px] font-bold uppercase text-emerald-700">ក្រាប SVG</p>
            <p className="text-[11.5px] font-extrabold text-slate-900 break-words leading-snug" title={chart.title}>
              {chart.title}
            </p>
          </div>
          <div className="flex gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onReset(chart.id)}
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
            title="Reset ទំហំ & ទីតាំង"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleHide(chart.id)}
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
            title={chart.hidden ? 'បង្ហាញ' : 'លាក់'}
          >
            {chart.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onToggleLock(chart.id)}
            className={`p-1.5 rounded-lg border border-slate-200 bg-white ${
              chart.locked ? 'text-amber-600' : 'text-slate-600'
            }`}
            title={chart.locked ? 'ដោះសោ' : 'ចាក់សោ'}
          >
            {chart.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          </div>
        </div>
      </div>

      {/* Title, Type, Data Source, Gender Scope */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <label className="block space-y-1">
          <span className="text-[10.5px] font-bold text-slate-600">ចំណងជើងក្រាប</span>
          <input
            type="text"
            value={chart.title}
            maxLength={120}
            onChange={(e) => upd({ title: e.target.value }, true)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-900"
          />
        </label>

        <div className="space-y-1">
          <span className="text-[10.5px] font-bold text-slate-600">ប្រភេទក្រាប</span>
          <div className="grid grid-cols-5 gap-1">
            {CHART_TYPES.map((ct) => (
              <button
                key={ct.id}
                type="button"
                onClick={() => upd({ type: ct.id }, true)}
                className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[9px] font-extrabold transition ${
                  chart.type === ct.id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                title={ct.label}
              >
                {ct.icon}
              </button>
            ))}
          </div>
        </div>

        <CompactSelectMenu
          title="ប្រភពទិន្នន័យ"
          prefix="ទិន្នន័យ"
          value={chart.dataSource}
          options={DATA_SOURCE_OPTIONS}
          onChange={(v) => upd({ dataSource: v as PrintChartDataSource }, true)}
        />

        {(chart.dataSource === 'grades' ||
          chart.dataSource === 'grades_percent' ||
          chart.dataSource === 'pass_fail') && (
          <CompactSelectMenu
            title="វិសាលភាពភេទ"
            prefix="ភេទ"
            value={chart.genderScope}
            options={GENDER_SCOPE_OPTIONS}
            onChange={(v) => upd({ genderScope: v as PrintChartGenderScope }, true)}
          />
        )}
      </div>

      {/* Display Toggles */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <p className="text-[11px] font-bold text-slate-700">ការបង្ហាញ (Display)</p>
        <div className="grid grid-cols-2 gap-1.5 text-[10.5px] font-semibold text-slate-700">
          {(
            [
              ['showTitle', 'បង្ហាញចំណងជើង'],
              ['showLegend', 'បង្ហាញ Legend'],
              ['showValues', 'បង្ហាញតម្លៃ'],
              ['showPercentages', 'បង្ហាញ %'],
              ['showGridlines', 'ខ្សែក្រឡាចត្រង្គ'],
              ['showAxisLabels', 'ស្លាកអ័ក្ស'],
              ['khmerDigits', 'លេខខ្មែរ (០-៩)'],
              ['autoHideInPrint', 'លាក់ពេល Print'],
            ] as const
          ).map(([key, lbl]) => (
            <label key={key} className="flex items-center gap-1.5 cursor-pointer min-w-0">
              <input
                type="checkbox"
                checked={Boolean(chart[key])}
                onChange={(e) => upd({ [key]: e.target.checked } as Partial<PrintChartObject>, true)}
                className="rounded accent-emerald-600 shrink-0"
              />
              <span className="truncate">{lbl}</span>
            </label>
          ))}
        </div>

        <CompactSelectMenu
          title="ទីតាំង Legend"
          prefix="Legend"
          value={chart.legendPosition}
          options={[
            { value: 'bottom', label: 'ខាងក្រោម' },
            { value: 'top', label: 'ខាងលើ' },
            { value: 'right', label: 'ខាងស្ដាំ' },
          ]}
          onChange={(v) => upd({ legendPosition: v as PrintChartLegendPosition }, true)}
        />

        {(chart.type === 'bar' || chart.type === 'grouped_bar' || chart.type === 'hbar') && (
          <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
            <div className="flex justify-between">
              <span>ជ្រុងមូលសសរ (Bar Radius)</span>
              <span>{chart.barRadiusPx}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              step={1}
              value={chart.barRadiusPx}
              onChange={(e) => upd({ barRadiusPx: Number(e.target.value) }, false)}
              className="w-full accent-emerald-600"
            />
          </label>
        )}

        {chart.type === 'donut' && (
          <>
            <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
              <div className="flex justify-between">
                <span>កម្រាស់រង្វង់ Donut</span>
                <span>{chart.donutThicknessPct}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={75}
                step={1}
                value={chart.donutThicknessPct}
                onChange={(e) => upd({ donutThicknessPct: Number(e.target.value) }, false)}
                className="w-full accent-emerald-600"
              />
            </label>
            <CompactSelectMenu
              title="អត្ថបទកណ្ដាល Donut"
              prefix="កណ្ដាល"
              value={chart.donutCenterMode}
              options={[
                { value: 'pass_rate', label: 'អត្រាជាប់ (%)' },
                { value: 'female_pct', label: 'ភាគរយសិស្សស្រី (%)' },
                { value: 'total', label: 'ចំនួនសរុប' },
                { value: 'none', label: 'គ្មាន' },
              ]}
              onChange={(v) => upd({ donutCenterMode: v as PrintChartDonutCenterMode }, true)}
            />
          </>
        )}
      </div>

      {/* Colors & Typography */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <p className="text-[11px] font-bold text-slate-700">ពណ៌ & ពុម្ពអក្សរ</p>
        <CompactSelectMenu
          title="ពណ៌គំរូ (Palette)"
          prefix="ពណ៌"
          value={chart.paletteId}
          options={Object.values(PRINT_CHART_PALETTES).map((p) => ({
            value: p.id,
            label: p.label,
            swatch: p.colors[0],
          }))}
          onChange={(v) => upd({ paletteId: v as PrintChartPaletteId, customColors: undefined }, true)}
        />

        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((idx) => (
            <label key={idx} className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600">
              <span>ពណ៌ {idx + 1}</span>
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(activeSeriesColors[idx]) ? activeSeriesColors[idx] : '#1d4ed8'}
                onChange={(e) => {
                  const next = [...(chart.customColors || paletteColors.slice(0, 2))];
                  next[idx] = e.target.value;
                  upd({ customColors: next }, true);
                }}
                className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          ))}
        </div>

        <KhmerFontPicker
          title="ពុម្ពអក្សរក្នុងក្រាប"
          value={chart.fontFamily}
          onChange={(fam) => upd({ fontFamily: fam }, true)}
        />

        <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
          <div className="flex justify-between">
            <span>ទំហំអក្សរ</span>
            <span>{chart.fontSizePt}pt</span>
          </div>
          <input
            type="range"
            min={6}
            max={20}
            step={0.5}
            value={chart.fontSizePt}
            onChange={(e) => upd({ fontSizePt: Number(e.target.value) }, false)}
            className="w-full accent-emerald-600"
          />
        </label>
      </div>

      {/* Box Style (BG, Border, Stroke Style, Shadow, Opacity) */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <p className="text-[11px] font-bold text-slate-700">ផ្ទៃ, ស៊ុម & ស្រមោល</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="relative flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 cursor-pointer">
            <span>ផ្ទៃ (BG)</span>
            <span className="relative h-4 w-6 rounded border border-slate-300 overflow-hidden shrink-0">
              {chart.bgColor === 'transparent' || !chart.bgColor ? (
                <span className="ks-transparent-swatch block h-full w-full" />
              ) : (
                <span className="block h-full w-full" style={{ backgroundColor: chart.bgColor }} />
              )}
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(chart.bgColor) ? chart.bgColor : '#ffffff'}
                onChange={(e) => upd({ bgColor: e.target.value }, true)}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
              />
            </span>
          </label>
          <label className="relative flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 cursor-pointer">
            <span>ស៊ុម</span>
            <span className="relative h-4 w-6 rounded border border-slate-300 overflow-hidden shrink-0">
              {chart.borderColor === 'transparent' || !chart.borderColor ? (
                <span className="ks-transparent-swatch block h-full w-full" />
              ) : (
                <span className="block h-full w-full" style={{ backgroundColor: chart.borderColor }} />
              )}
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(chart.borderColor) ? chart.borderColor : '#cbd5e1'}
                onChange={(e) => upd({ borderColor: e.target.value }, true)}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
              />
            </span>
          </label>
        </div>

        {/* Stroke Style & Shadow */}
        <div className="space-y-1">
          <span className="text-[10px] font-semibold text-slate-500 block">ម៉ូដស៊ុម (Stroke)</span>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: 'solid', label: 'ជាប់' },
                { id: 'dashed', label: 'ដាច់' },
                { id: 'dotted', label: 'ចុច' },
                { id: 'double', label: 'ទ្វេ' },
              ] as Array<{ id: PrintBorderStyle; label: string }>
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() =>
                  upd(
                    {
                      strokeStyle: st.id,
                      borderWidthPx:
                        st.id === 'double' && chart.borderWidthPx < 2.5
                          ? 3
                          : chart.borderWidthPx,
                    },
                    true
                  )
                }
                className={`rounded-lg border py-1 text-[9.5px] font-extrabold transition ${
                  (chart.strokeStyle || 'solid') === st.id
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <span className="text-[10px] font-semibold text-slate-500 block">ស្រមោល (Shadow)</span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'none', label: 'គ្មាន' },
                { id: 'soft', label: 'ស្រាល' },
                { id: 'strong', label: 'ខ្លាំង' },
              ] as const
            ).map((sh) => (
              <button
                key={sh.id}
                type="button"
                onClick={() => upd({ shadow: sh.id }, true)}
                className={`rounded-lg border py-1 text-[9.5px] font-extrabold transition ${
                  (chart.shadow || 'none') === sh.id
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {sh.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
            <div className="flex justify-between"><span>BG Opacity</span><span>{chart.bgOpacity}%</span></div>
            <input type="range" min={0} max={100} step={5} value={chart.bgOpacity} onChange={(e) => upd({ bgOpacity: Number(e.target.value) }, false)} className="w-full accent-emerald-600" />
          </label>
          <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
            <div className="flex justify-between"><span>Opacity</span><span>{Math.round(chart.opacity * 100)}%</span></div>
            <input type="range" min={0.1} max={1} step={0.05} value={chart.opacity} onChange={(e) => upd({ opacity: Number(e.target.value) }, false)} className="w-full accent-emerald-600" />
          </label>
          <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
            <div className="flex justify-between"><span>កម្រាស់ស៊ុម</span><span>{chart.borderWidthPx}px</span></div>
            <input type="range" min={0} max={6} step={0.5} value={chart.borderWidthPx} onChange={(e) => upd({ borderWidthPx: Number(e.target.value) }, false)} className="w-full accent-emerald-600" />
          </label>
          <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
            <div className="flex justify-between"><span>Radius</span><span>{chart.borderRadiusPx}px</span></div>
            <input type="range" min={0} max={32} step={1} value={chart.borderRadiusPx} onChange={(e) => upd({ borderRadiusPx: Number(e.target.value) }, false)} className="w-full accent-emerald-600" />
          </label>
        </div>
      </div>

      {/* Anchor, Layer & Geometry */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
        <p className="text-[11px] font-bold text-slate-700">ទីតាំង, Anchor & Layer</p>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onToggleAnchor(chart.id, chart.anchor === 'after_table' ? 'page' : 'after_table')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10px] font-extrabold ${
              chart.anchor === 'after_table'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                : 'border-amber-400 bg-amber-50 text-amber-800'
            }`}
          >
            <Anchor className="h-3 w-3" />
            {chart.anchor === 'after_table' ? 'ក្រោមតារាង' : 'លើទំព័រ'}
          </button>
          <button
            type="button"
            onClick={() => onToggleLayer(chart.id)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[10px] font-extrabold text-slate-700"
          >
            <Layers className="h-3 w-3" />
            {chart.wrapLayer === 'behind' ? 'នៅក្រោយ' : 'នៅមុខ'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5 text-[10px] text-slate-500 font-semibold">
            <span>X (%)</span>
            <input type="number" step={0.5} value={chart.xPct} onChange={(e) => upd({ xPct: Number(e.target.value) }, true)} className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900" />
          </label>
          {chart.anchor === 'after_table' ? (
            <label className="space-y-0.5 text-[10px] text-slate-500 font-semibold">
              <span>Offset Y (px)</span>
              <input type="number" step={2} value={chart.offsetYPx ?? 12} onChange={(e) => upd({ offsetYPx: Number(e.target.value) }, true)} className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900" />
            </label>
          ) : (
            <label className="space-y-0.5 text-[10px] text-slate-500 font-semibold">
              <span>Y (%)</span>
              <input type="number" step={0.5} value={chart.yPct} onChange={(e) => upd({ yPct: Number(e.target.value) }, true)} className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900" />
            </label>
          )}
          <label className="space-y-0.5 text-[10px] text-slate-500 font-semibold">
            <span>ទទឹង (%)</span>
            <input type="number" step={0.5} value={chart.widthPct} onChange={(e) => upd({ widthPct: Number(e.target.value) }, true)} className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900" />
          </label>
          <label className="space-y-0.5 text-[10px] text-slate-500 font-semibold">
            <span>កម្ពស់ (%)</span>
            <input type="number" step={0.5} value={chart.heightPct} onChange={(e) => upd({ heightPct: Number(e.target.value) }, true)} className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-mono text-slate-900" />
          </label>
        </div>

        <label className="block space-y-0.5 text-[10px] font-semibold text-slate-500">
          <div className="flex justify-between">
            <span>បង្វិល (Rotation)</span>
            <span>{chart.rotationDeg}°</span>
          </div>
          <input type="range" min={-180} max={180} step={1} value={chart.rotationDeg} onChange={(e) => upd({ rotationDeg: Number(e.target.value) }, false)} className="w-full accent-emerald-600" />
        </label>

        {/* Align-to-Page Buttons */}
        <div className="pt-1 border-t border-slate-100 space-y-1">
          <span className="text-[10px] font-semibold text-slate-500 block">តម្រឹមធៀបទំព័រ</span>
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'left', label: 'ឆ្វេង' },
                { id: 'center', label: 'កណ្ដាល' },
                { id: 'right', label: 'ស្ដាំ' },
                { id: 'top', label: 'លើ' },
                { id: 'bottom', label: 'ក្រោម' },
              ] as const
            ).map((al) => (
              <button
                key={al.id}
                type="button"
                onClick={() => {
                  const patch: Partial<PrintChartObject> = {};
                  if (al.id === 'left') patch.xPct = 2;
                  if (al.id === 'center')
                    patch.xPct = Number(Math.max(0, (100 - chart.widthPct) / 2).toFixed(2));
                  if (al.id === 'right')
                    patch.xPct = Number(Math.max(0, 98 - chart.widthPct).toFixed(2));
                  if (al.id === 'top') {
                    if (chart.anchor === 'after_table') patch.offsetYPx = 8;
                    else patch.yPct = 4;
                  }
                  if (al.id === 'bottom') {
                    if (chart.anchor === 'after_table') patch.offsetYPx = 24;
                    else patch.yPct = Number(Math.max(0, 96 - chart.heightPct).toFixed(2));
                  }
                  upd(patch, true);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[9.5px] font-extrabold text-slate-700 hover:bg-emerald-50 hover:border-emerald-300"
              >
                {al.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Manual Data Points Editor (max 20) */}
      {chart.dataSource === 'manual' && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-indigo-950">
              ទិន្នន័យ Manual ({manualPoints.length}/20)
            </span>
            <button
              type="button"
              disabled={manualPoints.length >= 20}
              onClick={addManualPoint}
              className="inline-flex items-center gap-0.5 rounded-lg bg-indigo-600 px-2 py-1 text-[10px] font-extrabold text-white disabled:opacity-40"
            >
              <Plus className="h-3 w-3" /> ជួរ
            </button>
          </div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
            {manualPoints.map((pt, idx) => (
              <div key={idx} className="flex items-center gap-1">
                <input
                  type="text"
                  value={pt.label}
                  maxLength={60}
                  onChange={(e) => updateManualPoint(idx, { label: e.target.value })}
                  placeholder="ស្លាក"
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold"
                />
                <input
                  type="number"
                  value={pt.value}
                  onChange={(e) => updateManualPoint(idx, { value: Number(e.target.value) || 0 })}
                  className="w-14 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[10.5px] font-mono text-center"
                  title="តម្លៃ ១"
                />
                {chart.type === 'grouped_bar' && (
                  <input
                    type="number"
                    value={pt.value2 ?? 0}
                    onChange={(e) => updateManualPoint(idx, { value2: Number(e.target.value) || 0 })}
                    className="w-14 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[10.5px] font-mono text-center"
                    title="តម្លៃ ២"
                  />
                )}
                <button
                  type="button"
                  onClick={() => removeManualPoint(idx)}
                  className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                  aria-label="លុបជួរ"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onDuplicate(chart.id)}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-bold"
        >
          <Copy className="w-3.5 h-3.5" /> ចម្លង
        </button>
        <button
          type="button"
          onClick={() => onDelete(chart.id)}
          className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-bold"
        >
          <Trash2 className="w-3.5 h-3.5" /> លុប
        </button>
      </div>
    </div>
  );
};
