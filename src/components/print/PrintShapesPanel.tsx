import React from 'react';
import {
  Minus,
  Plus,
  Square,
  Stamp,
  Sparkles,
} from 'lucide-react';
import {
  normalizePrintTextbox,
  PrintTextboxObject,
} from '../../utils/printConfig';

export interface QuickShapePreset {
  id: string;
  group: 'lines' | 'boxes' | 'stamps';
  label: string;
  subtitle: string;
  build: (maxZ: number, idx: number) => PrintTextboxObject;
}

const makeShape = (
  patch: Partial<PrintTextboxObject> & Pick<PrintTextboxObject, 'id' | 'text' | 'xPct' | 'yPct' | 'widthPct' | 'fontFamily' | 'fontSizePt' | 'color' | 'bgColor' | 'borderColor' | 'borderWidthPx' | 'bold' | 'italic' | 'align' | 'zIndex'>
): PrintTextboxObject =>
  normalizePrintTextbox({
    rotationDeg: 0,
    paddingPx: 4,
    borderRadiusPx: 0,
    ...patch,
  });

const QUICK_SHAPE_PRESETS: QuickShapePreset[] = [
  // Lines & Dividers
  {
    id: 'sig_solid',
    group: 'lines',
    label: 'បន្ទាត់ហត្ថលេខាត្រង់',
    subtitle: 'ស្តង់ដារក្រោមតារាង',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'បន្ទាត់ហត្ថលេខា',
        text: 'ហត្ថលេខា',
        richHtml:
          '<div style="border-bottom: 1.5px solid #0f172a; height: 22px; margin-bottom: 4px;"></div><div style="text-align: center; font-size: 8.5pt; color: #334155;">ហត្ថលេខា និង ឈ្មោះ</div>',
        xPct: 58,
        yPct: 80,
        widthPct: 30,
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 8.5,
        color: '#0f172a',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: 'transparent',
        borderWidthPx: 0,
        bold: false,
        italic: false,
        align: 'center',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 20 + (idx % 4) * 14,
      }),
  },
  {
    id: 'sig_dotted',
    group: 'lines',
    label: 'បន្ទាត់ហត្ថលេខាចុច',
    subtitle: '................................',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'បន្ទាត់ចុចហត្ថលេខា',
        text: '........................................',
        xPct: 12,
        yPct: 80,
        widthPct: 34,
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 9,
        color: '#334155',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: 'transparent',
        borderWidthPx: 0,
        bold: false,
        italic: false,
        align: 'center',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 20 + (idx % 4) * 14,
      }),
  },
  {
    id: 'divider_double',
    group: 'lines',
    label: 'បន្ទាត់ខណ្ឌទ្វេ',
    subtitle: '═══════════',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'បន្ទាត់ខណ្ឌទ្វេ',
        text: ' ',
        xPct: 6,
        yPct: 16,
        widthPct: 88,
        heightPct: 0.9,
        autoFitHeight: false,
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 6,
        color: '#1e3a8a',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: '#1e3a8a',
        borderWidthPx: 3,
        strokeStyle: 'double',
        bold: false,
        italic: false,
        align: 'center',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 12 + (idx % 4) * 12,
      }),
  },
  {
    id: 'divider_khmer',
    group: 'lines',
    label: 'ក្បាច់ខណ្ឌខ្មែរ (❖)',
    subtitle: '──── ❖ ────',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ក្បាច់ខណ្ឌខ្មែរ',
        text: '─────────  ❖  ─────────',
        xPct: 15,
        yPct: 18,
        widthPct: 70,
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 10,
        color: '#1e3a8a',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: 'transparent',
        borderWidthPx: 0,
        bold: true,
        italic: false,
        align: 'center',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 12 + (idx % 4) * 12,
      }),
  },

  // Official Boxes
  {
    id: 'box_official',
    group: 'boxes',
    label: 'ប្រអប់ក្របផ្លូវការ',
    subtitle: 'ស៊ុមខៀវច្បាស់ សម្រាប់កំណត់សម្គាល់',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ប្រអប់ក្របផ្លូវការ',
        text: 'សម្គាល់៖ ................................................',
        xPct: 6,
        yPct: 76,
        widthPct: 50,
        heightPct: 7,
        autoFitHeight: false,
        shape: 'rounded',
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 8.5,
        color: '#0f172a',
        bgColor: '#f8fafc',
        fillMode: 'solid',
        fillOpacity: 85,
        borderColor: '#1e3a8a',
        borderWidthPx: 1.5,
        strokeStyle: 'solid',
        borderRadiusPx: 6,
        bold: false,
        italic: false,
        align: 'left',
        verticalAlign: 'top',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 16 + (idx % 4) * 14,
      }),
  },
  {
    id: 'box_pill_note',
    group: 'boxes',
    label: 'ប្រអប់ចំណាំជ្រុងមូល',
    subtitle: 'ទម្រង់ Pill ស្អាត',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ស្លាកចំណាំ',
        text: 'របាយការណ៍ផ្លូវការ',
        xPct: 32,
        yPct: 8,
        widthPct: 36,
        shape: 'pill',
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 8.5,
        color: '#1e3a8a',
        bgColor: '#eff6ff',
        fillMode: 'solid',
        fillOpacity: 100,
        borderColor: '#60a5fa',
        borderWidthPx: 1,
        strokeStyle: 'solid',
        borderRadiusPx: 99,
        bold: true,
        italic: false,
        align: 'center',
        verticalAlign: 'middle',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 12 + (idx % 4) * 14,
      }),
  },
  {
    id: 'box_frame_rect',
    group: 'boxes',
    label: 'ប្រអប់ទទេស៊ុមដាច់',
    subtitle: 'សម្រាប់បិទរូបថត / ត្រា',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ប្រអប់ត្រា/រូបថត',
        text: 'ទីតាំងត្រា / រូបថត',
        xPct: 72,
        yPct: 10,
        widthPct: 18,
        heightPct: 11,
        autoFitHeight: false,
        shape: 'rect',
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 7.5,
        color: '#64748b',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: '#64748b',
        borderWidthPx: 1,
        strokeStyle: 'dashed',
        bold: false,
        italic: true,
        align: 'center',
        verticalAlign: 'middle',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'page',
      }),
  },
  {
    id: 'box_speech',
    group: 'boxes',
    label: 'ប្រអប់មតិយោបល់',
    subtitle: 'ទម្រង់ Speech bubble',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'មតិយោបល់',
        text: 'មតិយោបល់គ្រូ៖ ...',
        xPct: 8,
        yPct: 78,
        widthPct: 38,
        shape: 'speech',
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 8.5,
        color: '#0f172a',
        bgColor: '#fef9c3',
        fillMode: 'solid',
        fillOpacity: 95,
        borderColor: '#ca8a04',
        borderWidthPx: 1,
        strokeStyle: 'solid',
        borderRadiusPx: 10,
        bold: false,
        italic: false,
        align: 'left',
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 16 + (idx % 4) * 14,
      }),
  },

  // Official Stamps / Badges
  {
    id: 'stamp_copy',
    group: 'stamps',
    label: 'ត្រា «ច្បាប់ចម្លង»',
    subtitle: 'បង្វិល -12° • ស៊ុមខៀវ',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ត្រាច្បាប់ចម្លង',
        text: 'ច្បាប់ចម្លង',
        xPct: 68,
        yPct: 8,
        widthPct: 24,
        shape: 'rounded',
        fontFamily: 'Moul',
        fontSizePt: 10,
        color: '#1d4ed8',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: '#1d4ed8',
        borderWidthPx: 2,
        strokeStyle: 'double',
        borderRadiusPx: 6,
        bold: true,
        italic: false,
        align: 'center',
        verticalAlign: 'middle',
        rotationDeg: -12,
        textOpacity: 78,
        strokeOpacity: 78,
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'page',
      }),
  },
  {
    id: 'stamp_draft',
    group: 'stamps',
    label: 'ត្រា «សេចក្ដីព្រាង»',
    subtitle: 'បង្វិល -14° • ពណ៌ប្រផេះ',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ត្រាសេចក្ដីព្រាង',
        text: 'សេចក្ដីព្រាង',
        xPct: 30,
        yPct: 40,
        widthPct: 40,
        shape: 'rect',
        fontFamily: 'Moul',
        fontSizePt: 18,
        color: '#64748b',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: '#64748b',
        borderWidthPx: 2.5,
        strokeStyle: 'dashed',
        bold: true,
        italic: false,
        align: 'center',
        verticalAlign: 'middle',
        rotationDeg: -14,
        textOpacity: 32,
        strokeOpacity: 32,
        zIndex: 1,
        wrapLayer: 'behind',
        anchor: 'page',
      }),
  },
  {
    id: 'stamp_checked',
    group: 'stamps',
    label: 'ត្រា «បានត្រួតពិនិត្យ»',
    subtitle: 'បង្វិល -8° • ពណ៌បៃតង',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ត្រាបានត្រួតពិនិត្យ',
        text: '✓ បានត្រួតពិនិត្យ',
        xPct: 62,
        yPct: 76,
        widthPct: 28,
        shape: 'rounded',
        fontFamily: 'Kantumruy Pro',
        fontSizePt: 9.5,
        color: '#047857',
        bgColor: '#ecfdf5',
        fillMode: 'solid',
        fillOpacity: 65,
        borderColor: '#047857',
        borderWidthPx: 2,
        strokeStyle: 'solid',
        borderRadiusPx: 6,
        bold: true,
        italic: false,
        align: 'center',
        verticalAlign: 'middle',
        rotationDeg: -8,
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'after_table',
        offsetYPx: 16 + (idx % 4) * 14,
      }),
  },
  {
    id: 'stamp_secret',
    group: 'stamps',
    label: 'ត្រា «សម្ងាត់»',
    subtitle: 'បង្វិល -10° • ពណ៌ក្រហម',
    build: (maxZ, idx) =>
      makeShape({
        id: `ptb_shp_${Date.now()}_${idx}`,
        label: 'ត្រាសម្ងាត់',
        text: 'សម្ងាត់',
        xPct: 6,
        yPct: 6,
        widthPct: 22,
        shape: 'rect',
        fontFamily: 'Moul',
        fontSizePt: 11,
        color: '#b91c1c',
        bgColor: 'transparent',
        fillMode: 'none',
        borderColor: '#b91c1c',
        borderWidthPx: 2,
        strokeStyle: 'solid',
        bold: true,
        italic: false,
        align: 'center',
        verticalAlign: 'middle',
        rotationDeg: -10,
        textOpacity: 82,
        strokeOpacity: 82,
        zIndex: maxZ + 1,
        wrapLayer: 'front',
        anchor: 'page',
      }),
  },
];

interface PrintShapesPanelProps {
  existingCount: number;
  maxZIndex: number;
  onInsertTextbox: (box: PrintTextboxObject) => void;
}

export const PrintShapesPanel: React.FC<PrintShapesPanelProps> = ({
  existingCount,
  maxZIndex,
  onInsertTextbox,
}) => {
  const groups: Array<{
    id: QuickShapePreset['group'];
    title: string;
    icon: React.ReactNode;
    accent: string;
  }> = [
    {
      id: 'stamps',
      title: 'ត្រា / Badge ផ្លូវការ',
      icon: <Stamp className="h-3.5 w-3.5 text-rose-600" />,
      accent: 'border-rose-200 bg-rose-50/40',
    },
    {
      id: 'lines',
      title: 'បន្ទាត់ហត្ថលេខា & ខណ្ឌ',
      icon: <Minus className="h-3.5 w-3.5 text-indigo-600" />,
      accent: 'border-indigo-200 bg-indigo-50/40',
    },
    {
      id: 'boxes',
      title: 'ប្រអប់ក្រប & ស្លាកចំណាំ',
      icon: <Square className="h-3.5 w-3.5 text-emerald-600" />,
      accent: 'border-emerald-200 bg-emerald-50/40',
    },
  ];

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2 text-[10.5px] font-semibold text-indigo-950 flex items-start gap-1.5">
        <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0 mt-0.5" />
        <span>
          ចុចម្ដងដើម្បីបញ្ចូលរាង/ត្រា — គាំទ្រ <strong>Cloud Sync</strong>, <strong>B&W</strong>, ប្ដូរទំហំ, បង្វិល និងភ្ជាប់ក្រោមតារាងស្វ័យប្រវត្តិ!
        </span>
      </div>

      {groups.map((grp) => {
        const items = QUICK_SHAPE_PRESETS.filter((p) => p.group === grp.id);
        return (
          <div key={grp.id} className={`rounded-xl border p-2.5 space-y-1.5 ${grp.accent}`}>
            <p className="text-[11px] font-extrabold text-slate-900 flex items-center gap-1.5">
              {grp.icon}
              <span>{grp.title}</span>
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {items.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onInsertTextbox(preset.build(maxZIndex, existingCount))}
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left hover:border-indigo-400 hover:bg-indigo-50/50 transition"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-extrabold text-slate-900 truncate">
                      {preset.label}
                    </p>
                    <p className="text-[9.5px] text-slate-500 truncate">{preset.subtitle}</p>
                  </div>
                  <span className="inline-flex items-center gap-0.5 rounded-lg bg-indigo-600 px-2 py-0.5 text-[10px] font-extrabold text-white shrink-0">
                    <Plus className="h-3 w-3" /> បន្ថែម
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};
