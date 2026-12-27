import React, { useState } from 'react';
import {
  PrintBorderSideRule,
  PrintBorderStyle,
  PrintTableBorderRules,
} from '../utils/printConfig';

const PEN_COLORS = ['#000000', '#334155', '#64748b', '#1d4ed8', '#047857', '#b91c1c'];
const PEN_WEIGHTS = [0, 0.5, 0.75, 1, 1.5, 2, 3, 4];
const PEN_STYLES: Array<{ id: PrintBorderStyle; label: string }> = [
  { id: 'solid', label: 'ជាប់' },
  { id: 'dashed', label: 'ដាច់' },
  { id: 'dotted', label: 'ចុច' },
  { id: 'double', label: 'ពីរ' },
];

export type WordBorderAction =
  | 'bottom'
  | 'top'
  | 'left'
  | 'right'
  | 'none'
  | 'all'
  | 'outside'
  | 'inside'
  | 'inside_h'
  | 'inside_v'
  | 'header_bottom';

interface PrintBordersPanelProps {
  defaultColor?: string;
  defaultWeight?: number;
  defaultStyle?: PrintBorderStyle;
  showGridlines?: boolean;
  targetLabel?: string;
  onApplyBorderAction: (action: WordBorderAction, rule: PrintBorderSideRule) => void;
  onApplyBorderRulesCombo: (rules: Partial<PrintTableBorderRules>) => void;
  onToggleGridlines?: (next: boolean) => void;
}

/**
 * Microsoft Word-style Borders configurator:
 * Pick an active pen (Color + Style + Weight), then apply to individual sides,
 * outer/inside edges, header bottom, or 1-click MoEYS border combos.
 */
export const PrintBordersPanel: React.FC<PrintBordersPanelProps> = ({
  defaultColor = '#000000',
  defaultWeight = 1,
  defaultStyle = 'solid',
  showGridlines = false,
  targetLabel,
  onApplyBorderAction,
  onApplyBorderRulesCombo,
  onToggleGridlines,
}) => {
  const [penColor, setPenColor] = useState(defaultColor);
  const [penWeight, setPenWeight] = useState(defaultWeight);
  const [penStyle, setPenStyle] = useState<PrintBorderStyle>(defaultStyle);

  const activeRule: PrintBorderSideRule = {
    widthPx: penWeight,
    style: penStyle,
    color: penColor,
  };

  const buttons: Array<{ id: WordBorderAction; label: string; icon: string }> = [
    { id: 'bottom', label: 'Bottom', icon: '▁' },
    { id: 'top', label: 'Top', icon: '▔' },
    { id: 'left', label: 'Left', icon: '▏' },
    { id: 'right', label: 'Right', icon: '▕' },
    { id: 'none', label: 'No Border', icon: '∅' },
    { id: 'all', label: 'All Borders', icon: '⊞' },
    { id: 'outside', label: 'Outside', icon: '□' },
    { id: 'inside', label: 'Inside', icon: '┼' },
    { id: 'inside_h', label: 'Inside H', icon: '≡' },
    { id: 'inside_v', label: 'Inside V', icon: '∥' },
    { id: 'header_bottom', label: 'Header Btm', icon: '═' },
  ];

  return (
    <div className="space-y-2 text-[10.5px]">
      {targetLabel && (
        <p className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-1 text-[10px] font-bold text-indigo-900 truncate">
          អនុវត្តលើ៖ {targetLabel}
        </p>
      )}

      {/* Active Pen: Color + Style + Thickness */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2 space-y-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="font-extrabold text-slate-700">ប៊ិចស៊ុម (Pen)</span>
          <div className="flex items-center gap-1">
            {PEN_COLORS.slice(0, 5).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setPenColor(c)}
                style={{ backgroundColor: c }}
                className={`h-4 w-4 rounded-full border transition ${
                  penColor.toLowerCase() === c ? 'ring-2 ring-violet-500 ring-offset-1 border-white' : 'border-slate-300'
                }`}
                aria-label={c}
              />
            ))}
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(penColor) ? penColor : '#000000'}
              onChange={(e) => setPenColor(e.target.value)}
              className="h-4.5 w-4.5 border-0 bg-transparent p-0 cursor-pointer"
              title="ពណ៌ស៊ុមផ្ទាល់ខ្លួន"
            />
          </div>
        </div>

        {/* Style (4 types) */}
        <div className="grid grid-cols-4 gap-1">
          {PEN_STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                setPenStyle(st.id);
                if (st.id === 'double' && penWeight < 2.5) setPenWeight(3);
              }}
              className={`rounded-md border py-1 text-[10px] font-bold transition ${
                penStyle === st.id
                  ? 'border-violet-500 bg-violet-50 text-violet-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {/* Thickness pills */}
        <div className="grid grid-cols-4 gap-1">
          {PEN_WEIGHTS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setPenWeight(w)}
              className={`rounded-md border py-0.5 text-[9.5px] font-extrabold tabular-nums transition ${
                penWeight === w
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {w === 0 ? '0px' : `${w}px`}
            </button>
          ))}
        </div>
      </div>

      {/* Word-style Sides & Presets */}
      <div className="grid grid-cols-2 gap-1">
        {buttons.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() =>
              onApplyBorderAction(
                b.id,
                b.id === 'none' ? { ...activeRule, widthPx: 0 } : activeRule
              )
            }
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-left font-bold text-slate-800 hover:border-indigo-300 hover:bg-indigo-50 transition"
          >
            <span className="w-4 text-center text-xs leading-none shrink-0">{b.icon}</span>
            <span className="truncate text-[10px]">{b.label}</span>
          </button>
        ))}
      </div>

      {/* 1-Click Combos (different thickness & style per edge!) */}
      <div className="pt-1.5 border-t border-slate-100 space-y-1">
        <span className="text-[10px] font-extrabold text-slate-500 block">Combos រហ័ស (ខុសៗគ្នាតាមជ្រុង)</span>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() =>
              onApplyBorderRulesCombo({
                outerTop: { widthPx: 1.5, style: 'solid', color: '#000000' },
                outerBottom: { widthPx: 1.5, style: 'solid', color: '#000000' },
                outerLeft: { widthPx: 1.5, style: 'solid', color: '#000000' },
                outerRight: { widthPx: 1.5, style: 'solid', color: '#000000' },
                insideHorizontal: { widthPx: 0.75, style: 'solid', color: '#334155' },
                insideVertical: { widthPx: 0.75, style: 'solid', color: '#334155' },
                headerBottom: { widthPx: 3, style: 'double', color: '#000000' },
              })
            }
            className="rounded-md border border-indigo-200 bg-indigo-50 py-1 px-1 text-[9.5px] font-extrabold text-indigo-900 hover:bg-indigo-100 truncate"
            title="ក្រៅ 1.5px ជាប់ + ក្នុង 0.75px + Header 3px ពីរ"
          >
            ផ្លូវការ
          </button>
          <button
            type="button"
            onClick={() =>
              onApplyBorderRulesCombo({
                outerTop: { widthPx: 1.5, style: 'solid', color: '#334155' },
                outerBottom: { widthPx: 1.5, style: 'solid', color: '#334155' },
                outerLeft: { widthPx: 0, style: 'solid', color: '#334155' },
                outerRight: { widthPx: 0, style: 'solid', color: '#334155' },
                insideHorizontal: { widthPx: 0.5, style: 'dashed', color: '#94a3b8' },
                insideVertical: { widthPx: 0, style: 'solid', color: '#94a3b8' },
                headerBottom: { widthPx: 1.5, style: 'solid', color: '#0f172a' },
              })
            }
            className="rounded-md border border-slate-200 bg-white py-1 px-1 text-[9.5px] font-extrabold text-slate-700 hover:bg-slate-50 truncate"
            title="គ្មានឈរ + ដេកក្នុង 0.5px ដាច់ + ក្រៅលើក្រោម 1.5px"
          >
            ទំនើបស្ដើង
          </button>
          <button
            type="button"
            onClick={() =>
              onApplyBorderRulesCombo({
                outerTop: { widthPx: 2, style: 'solid', color: '#000000' },
                outerBottom: { widthPx: 2, style: 'solid', color: '#000000' },
                outerLeft: { widthPx: 2, style: 'solid', color: '#000000' },
                outerRight: { widthPx: 2, style: 'solid', color: '#000000' },
                insideHorizontal: { widthPx: 0.5, style: 'solid', color: '#475569' },
                insideVertical: { widthPx: 0.5, style: 'solid', color: '#475569' },
                headerBottom: { widthPx: 1.5, style: 'solid', color: '#000000' },
              })
            }
            className="rounded-md border border-slate-200 bg-white py-1 px-1 text-[9.5px] font-extrabold text-slate-700 hover:bg-slate-50 truncate"
            title="ក្រៅ 2px ខ្មៅ + ក្នុង 0.5px ប្រផេះ"
          >
            ក្រាស់/ស្ដើង
          </button>
        </div>
      </div>

      {/* View Gridlines (editor-only) */}
      {onToggleGridlines && (
        <label className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 cursor-pointer">
          <span className="font-bold text-slate-700">View Gridlines (លើអេក្រង់តែប៉ុណ្ណោះ)</span>
          <input
            type="checkbox"
            checked={showGridlines}
            onChange={(e) => onToggleGridlines(e.target.checked)}
            className="h-3.5 w-3.5 accent-indigo-600 rounded"
          />
        </label>
      )}
    </div>
  );
};
