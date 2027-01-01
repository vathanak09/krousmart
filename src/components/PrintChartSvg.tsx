import React, { useMemo } from 'react';
import { colorWithOpacity, PrintChartObject } from '../utils/printConfig';
import {
  buildChartSeriesFromDataset,
  PrintLiveChartDataset,
} from '../utils/printResultData';
import { toKhmerDigits } from '../utils/khmerDate';

interface PrintChartSvgProps {
  chart: PrintChartObject;
  dataset?: PrintLiveChartDataset;
  bw?: boolean;
  className?: string;
}

const BW_PATTERN_BG = ['#111827', '#ffffff', '#e5e7eb', '#d1d5db', '#f3f4f6', '#374151', '#f9fafb', '#9ca3af'];
const BW_PATTERN_FG = ['#111827', '#111827', '#111827', '#1f2937', '#111827', '#ffffff', '#374151', '#111827'];

function formatNum(value: number, unitSuffix: string, khmerDigits: boolean): string {
  const numStr = Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
  const out = `${numStr}${unitSuffix}`;
  return khmerDigits ? toKhmerDigits(out) : out;
}

function truncateLabel(label: string, maxChars: number): string {
  const s = (label || '').trim();
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(2, maxChars - 1))}…`;
}

function sanitizeDomId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, '_') || 'chart';
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildArcPath(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startDeg: number,
  endDeg: number
): string {
  const sweep = endDeg - startDeg;
  const largeArc = sweep > 180 ? 1 : 0;
  const p1 = polarToCartesian(cx, cy, rOuter, startDeg);
  const p2 = polarToCartesian(cx, cy, rOuter, endDeg);
  if (rInner <= 0.1) {
    return `M ${cx.toFixed(2)} ${cy.toFixed(2)} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${rOuter.toFixed(2)} ${rOuter.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z`;
  }
  const p3 = polarToCartesian(cx, cy, rInner, endDeg);
  const p4 = polarToCartesian(cx, cy, rInner, startDeg);
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${rOuter.toFixed(2)} ${rOuter.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)} A ${rInner.toFixed(2)} ${rInner.toFixed(2)} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)} Z`;
}

export const PrintChartSvg: React.FC<PrintChartSvgProps> = ({
  chart,
  dataset,
  bw = false,
  className = '',
}) => {
  const series = useMemo(
    () => buildChartSeriesFromDataset(chart, dataset),
    [chart, dataset]
  );

  const useBwPattern = bw || chart.paletteId === 'bw_pattern';
  const safeId = sanitizeDomId(chart.id);
  const fontFamilyCss = `"${(chart.fontFamily || 'Kantumruy Pro').replace(/"/g, '')}", "Battambang", sans-serif`;
  const baseFontPx = Math.max(8, Math.min(18, chart.fontSizePt * 1.15));
  const titleFontPx = Math.min(20, baseFontPx * 1.2);
  const strokeColor = bw ? '#000000' : chart.borderColor || '#cbd5e1';
  const bgCss =
    chart.bgColor === 'transparent' || chart.bgOpacity <= 0
      ? 'transparent'
      : colorWithOpacity(bw ? '#ffffff' : chart.bgColor, chart.bgOpacity);
  const inkColor = bw ? '#000000' : '#0f172a';
  const mutedInk = bw ? '#1f2937' : '#475569';
  const gridStroke = bw ? '#94a3b8' : '#e2e8f0';

  const getFill = (idx: number, fallbackHex: string): string => {
    if (useBwPattern) {
      return `url(#ks_pat_${safeId}_${idx % 8})`;
    }
    return fallbackHex;
  };

  // Fixed logical viewBox so text & geometry stay crisp at any zoom or PDF DPI
  const VB_W = 400;
  const VB_H = 220;

  const titleHeight = chart.showTitle ? Math.max(22, titleFontPx * 1.65) : 6;
  const legendItems =
    chart.type === 'pie' || chart.type === 'donut'
      ? series.points.map((pt, i) => ({
          label: pt.label,
          fill: getFill(i, pt.color || series.seriesColors[i % series.seriesColors.length] || '#1d4ed8'),
          swatchBorder: useBwPattern ? '#111827' : 'none',
        }))
      : series.seriesNames.length > 1
      ? series.seriesNames.map((name, i) => ({
          label: name,
          fill: getFill(i, series.seriesColors[i] || '#1d4ed8'),
          swatchBorder: useBwPattern ? '#111827' : 'none',
        }))
      : chart.dataSource === 'pass_fail' || chart.dataSource === 'gender'
      ? series.points.map((pt, i) => ({
          label: pt.label,
          fill: getFill(i, pt.color || series.seriesColors[i] || '#1d4ed8'),
          swatchBorder: useBwPattern ? '#111827' : 'none',
        }))
      : series.seriesNames.map((name, i) => ({
          label: name,
          fill: getFill(i, series.seriesColors[i] || '#1d4ed8'),
          swatchBorder: useBwPattern ? '#111827' : 'none',
        }));

  const showLegendBox = chart.showLegend && !series.isEmpty && legendItems.length > 0;
  const legendTopH = showLegendBox && chart.legendPosition === 'top' ? 20 : 0;
  const legendBottomH = showLegendBox && chart.legendPosition === 'bottom' ? 22 : 0;
  const legendRightW = showLegendBox && chart.legendPosition === 'right' ? 92 : 0;

  const plotLeft = chart.type === 'hbar' ? 78 : chart.showAxisLabels ? 34 : 16;
  const plotRight = VB_W - 14 - legendRightW;
  const plotTop = titleHeight + legendTopH + 10;
  const plotBottom = VB_H - legendBottomH - (chart.type === 'hbar' ? 20 : 28);
  const plotW = Math.max(40, plotRight - plotLeft);
  const plotH = Math.max(40, plotBottom - plotTop);

  const renderPatterns = () => {
    if (!useBwPattern) return null;
    return (
      <defs>
        <pattern id={`ks_pat_${safeId}_0`} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill={BW_PATTERN_BG[0]} />
        </pattern>
        <pattern id={`ks_pat_${safeId}_1`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill={BW_PATTERN_BG[1]} />
          <line x1="0" y1="0" x2="0" y2="6" stroke={BW_PATTERN_FG[1]} strokeWidth="2" />
        </pattern>
        <pattern id={`ks_pat_${safeId}_2`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width="6" height="6" fill={BW_PATTERN_BG[2]} />
          <line x1="0" y1="0" x2="0" y2="6" stroke={BW_PATTERN_FG[2]} strokeWidth="1.6" />
        </pattern>
        <pattern id={`ks_pat_${safeId}_3`} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill={BW_PATTERN_BG[3]} />
          <circle cx="3" cy="3" r="1.4" fill={BW_PATTERN_FG[3]} />
        </pattern>
        <pattern id={`ks_pat_${safeId}_4`} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill={BW_PATTERN_BG[4]} />
          <path d="M0 4H8M4 0V8" stroke={BW_PATTERN_FG[4]} strokeWidth="1" />
        </pattern>
        <pattern id={`ks_pat_${safeId}_5`} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill={BW_PATTERN_BG[5]} />
          <line x1="0" y1="4" x2="8" y2="4" stroke={BW_PATTERN_FG[5]} strokeWidth="1.5" />
        </pattern>
        <pattern id={`ks_pat_${safeId}_6`} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill={BW_PATTERN_BG[6]} />
          <rect x="0" y="0" width="4" height="4" fill={BW_PATTERN_FG[6]} opacity="0.55" />
          <rect x="4" y="4" width="4" height="4" fill={BW_PATTERN_FG[6]} opacity="0.55" />
        </pattern>
        <pattern id={`ks_pat_${safeId}_7`} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill={BW_PATTERN_BG[7]} />
          <line x1="0" y1="0" x2="6" y2="6" stroke={BW_PATTERN_FG[7]} strokeWidth="1" />
        </pattern>
      </defs>
    );
  };

  const renderLegend = () => {
    if (!showLegendBox) return null;
    const itemCount = Math.min(legendItems.length, 8);
    if (chart.legendPosition === 'right') {
      const startX = plotRight + 10;
      const stepY = Math.min(18, Math.max(12, plotH / Math.max(1, itemCount)));
      const startY = plotTop + Math.max(4, (plotH - itemCount * stepY) / 2);
      return (
        <g>
          {legendItems.slice(0, itemCount).map((item, i) => (
            <g key={i} transform={`translate(${startX}, ${startY + i * stepY})`}>
              <rect
                x="0"
                y="-6"
                width="8"
                height="8"
                rx="1.5"
                fill={item.fill}
                stroke={useBwPattern ? '#111827' : 'none'}
                strokeWidth={useBwPattern ? 0.8 : 0}
              />
              <text
                x="12"
                y="1"
                fontSize={Math.max(7.2, baseFontPx * 0.84)}
                fill={inkColor}
                fontWeight="600"
              >
                {truncateLabel(item.label, 11)}
              </text>
            </g>
          ))}
        </g>
      );
    }

    const rowY = chart.legendPosition === 'top' ? titleHeight + 11 : VB_H - 9;
    const totalW = plotRight - plotLeft;
    const perItem = Math.min(82, totalW / Math.max(1, itemCount));
    const startX = plotLeft + (totalW - perItem * itemCount) / 2;
    return (
      <g>
        {legendItems.slice(0, itemCount).map((item, i) => {
          const x = startX + i * perItem + 4;
          return (
            <g key={i} transform={`translate(${x}, ${rowY})`}>
              <rect
                x="0"
                y="-6.5"
                width="8"
                height="8"
                rx="1.5"
                fill={item.fill}
                stroke={useBwPattern ? '#111827' : 'none'}
                strokeWidth={useBwPattern ? 0.8 : 0}
              />
              <text
                x="11"
                y="0.5"
                fontSize={Math.max(7.2, baseFontPx * 0.82)}
                fill={inkColor}
                fontWeight="600"
              >
                {truncateLabel(item.label, 9)}
              </text>
            </g>
          );
        })}
      </g>
    );
  };

  const renderBarChart = () => {
    const pts = series.points;
    const numCats = pts.length;
    const numSeries = Math.max(1, series.seriesNames.length);
    const maxVal = Math.max(1, series.maxValue);
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    const groupSlot = plotW / Math.max(1, numCats);
    const groupInnerW = Math.min(groupSlot * 0.74, numSeries > 1 ? 56 : 42);
    const barGap = numSeries > 1 ? 2 : 0;
    const barW = Math.max(4, (groupInnerW - barGap * (numSeries - 1)) / numSeries);
    const r = Math.min(chart.barRadiusPx, barW / 2);

    return (
      <g>
        {/* Gridlines & Y-axis labels */}
        {ticks.map((t) => {
          const y = plotBottom - t * plotH;
          const tickVal = maxVal * t;
          return (
            <g key={t}>
              {chart.showGridlines && (
                <line
                  x1={plotLeft}
                  y1={y}
                  x2={plotRight}
                  y2={y}
                  stroke={t === 0 ? inkColor : gridStroke}
                  strokeWidth={t === 0 ? 1 : 0.75}
                  strokeDasharray={t === 0 ? undefined : '3,3'}
                />
              )}
              {chart.showAxisLabels && (
                <text
                  x={plotLeft - 4}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={Math.max(6.8, baseFontPx * 0.78)}
                  fill={mutedInk}
                >
                  {formatNum(
                    series.unitSuffix === '%' ? Math.round(tickVal) : Number(tickVal.toFixed(1)),
                    series.unitSuffix,
                    chart.khmerDigits
                  )}
                </text>
              )}
            </g>
          );
        })}

        {/* Baseline if gridlines off */}
        {!chart.showGridlines && (
          <line x1={plotLeft} y1={plotBottom} x2={plotRight} y2={plotBottom} stroke={inkColor} strokeWidth="1" />
        )}

        {/* Bars */}
        {pts.map((pt, ci) => {
          const groupCenter = plotLeft + groupSlot * (ci + 0.5);
          const groupLeft = groupCenter - (barW * numSeries + barGap * (numSeries - 1)) / 2;
          return (
            <g key={`${pt.label}_${ci}`}>
              {pt.values.slice(0, numSeries).map((val, si) => {
                const clamped = Math.max(0, val);
                const h = Math.max(clamped > 0 ? 2 : 0, (clamped / maxVal) * plotH);
                const x = groupLeft + si * (barW + barGap);
                const y = plotBottom - h;
                const fillHex =
                  numSeries === 1
                    ? chart.dataSource === 'pass_fail' || chart.dataSource === 'gender' || chart.dataSource === 'manual'
                      ? pt.color || series.seriesColors[ci % series.seriesColors.length]
                      : series.seriesColors[0]
                    : series.seriesColors[si % series.seriesColors.length];
                const fillIdx = numSeries === 1 && (chart.dataSource === 'pass_fail' || chart.dataSource === 'gender') ? ci : si;
                const labelParts: string[] = [];
                if (chart.showValues) labelParts.push(formatNum(clamped, series.unitSuffix, chart.khmerDigits));
                if (chart.showPercentages && series.unitSuffix !== '%' && typeof pt.pct === 'number' && numSeries === 1) {
                  labelParts.push(`(${formatNum(pt.pct, '%', chart.khmerDigits)})`);
                }
                const labelText = labelParts.join(' ');
                return (
                  <g key={si}>
                    {h > 0 && (
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={h}
                        rx={r}
                        ry={r}
                        fill={getFill(fillIdx, fillHex)}
                        stroke={useBwPattern ? '#111827' : 'none'}
                        strokeWidth={useBwPattern ? 0.9 : 0}
                      />
                    )}
                    {labelText && (
                      <text
                        x={x + barW / 2}
                        y={Math.max(plotTop - 1, y - 3)}
                        textAnchor="middle"
                        fontSize={Math.max(6.5, baseFontPx * 0.76)}
                        fontWeight="700"
                        fill={inkColor}
                      >
                        {labelText}
                      </text>
                    )}
                  </g>
                );
              })}

              {chart.showAxisLabels && (
                <text
                  x={groupCenter}
                  y={plotBottom + 12}
                  textAnchor="middle"
                  fontSize={Math.max(6.8, baseFontPx * (numCats > 8 ? 0.72 : 0.84))}
                  fontWeight="600"
                  fill={inkColor}
                >
                  {truncateLabel(pt.label, numCats > 10 ? 5 : numCats > 6 ? 7 : 10)}
                </text>
              )}
            </g>
          );
        })}
      </g>
    );
  };

  const renderHBarChart = () => {
    const pts = series.points;
    const maxVal = Math.max(1, series.maxValue);
    const slotH = plotH / Math.max(1, pts.length);
    const barH = Math.max(6, Math.min(20, slotH * 0.66));
    const ticks = [0, 0.5, 1];

    return (
      <g>
        {ticks.map((t) => {
          const x = plotLeft + t * plotW;
          return (
            <g key={t}>
              {chart.showGridlines && (
                <line
                  x1={x}
                  y1={plotTop}
                  x2={x}
                  y2={plotBottom}
                  stroke={t === 0 ? inkColor : gridStroke}
                  strokeWidth={t === 0 ? 1 : 0.75}
                  strokeDasharray={t === 0 ? undefined : '3,3'}
                />
              )}
              {chart.showAxisLabels && (
                <text
                  x={x}
                  y={plotBottom + 12}
                  textAnchor="middle"
                  fontSize={Math.max(6.8, baseFontPx * 0.76)}
                  fill={mutedInk}
                >
                  {formatNum(
                    series.unitSuffix === '%' ? Math.round(maxVal * t) : Number((maxVal * t).toFixed(1)),
                    series.unitSuffix,
                    chart.khmerDigits
                  )}
                </text>
              )}
            </g>
          );
        })}

        {pts.map((pt, i) => {
          const val = Math.max(0, pt.values[0] || 0);
          const cy = plotTop + slotH * (i + 0.5);
          const y = cy - barH / 2;
          const availW = chart.showValues || chart.showPercentages ? Math.max(24, plotW - 34) : plotW;
          const w = Math.max(val > 0 ? 2 : 0, (val / maxVal) * availW);
          const fillHex = pt.color || series.seriesColors[i % series.seriesColors.length] || '#1d4ed8';
          const parts: string[] = [];
          if (chart.showValues) parts.push(formatNum(val, series.unitSuffix, chart.khmerDigits));
          if (chart.showPercentages && series.unitSuffix !== '%' && typeof pt.pct === 'number') {
            parts.push(`(${formatNum(pt.pct, '%', chart.khmerDigits)})`);
          }
          const lbl = parts.join(' ');
          return (
            <g key={`${pt.label}_${i}`}>
              {chart.showAxisLabels && (
                <text
                  x={plotLeft - 5}
                  y={cy + 3}
                  textAnchor="end"
                  fontSize={Math.max(6.8, baseFontPx * (pts.length > 10 ? 0.74 : 0.84))}
                  fontWeight="600"
                  fill={inkColor}
                >
                  {truncateLabel(pt.label, 12)}
                </text>
              )}
              {w > 0 && (
                <rect
                  x={plotLeft}
                  y={y}
                  width={w}
                  height={barH}
                  rx={Math.min(chart.barRadiusPx, barH / 2)}
                  fill={getFill(i, fillHex)}
                  stroke={useBwPattern ? '#111827' : 'none'}
                  strokeWidth={useBwPattern ? 0.9 : 0}
                />
              )}
              {lbl && (
                <text
                  x={plotLeft + w + 4}
                  y={cy + 3}
                  textAnchor="start"
                  fontSize={Math.max(6.8, baseFontPx * 0.78)}
                  fontWeight="700"
                  fill={inkColor}
                >
                  {lbl}
                </text>
              )}
            </g>
          );
        })}
      </g>
    );
  };

  const renderPieOrDonut = () => {
    const isDonut = chart.type === 'donut';
    const pts = series.points.filter((p) => (p.values[0] || 0) > 0);
    const total = pts.reduce((acc, p) => acc + Math.max(0, p.values[0] || 0), 0);
    if (total <= 0) return null;

    const areaLeft = 14;
    const areaRight = VB_W - 14 - legendRightW;
    const areaTop = titleHeight + legendTopH + 6;
    const areaBottom = VB_H - legendBottomH - 6;
    const cx = (areaLeft + areaRight) / 2;
    const cy = (areaTop + areaBottom) / 2;
    const rOuter = Math.max(24, Math.min(areaRight - areaLeft, areaBottom - areaTop) * 0.43);
    const rInner = isDonut
      ? Math.max(10, rOuter * (1 - Math.max(15, Math.min(75, chart.donutThicknessPct)) / 100))
      : 0;

    let angle = 0;
    const slices = pts.map((pt, i) => {
      const val = Math.max(0, pt.values[0] || 0);
      const frac = val / total;
      const sweep = frac * 360;
      const startDeg = angle;
      const endDeg = angle + sweep;
      angle = endDeg;
      const pct = Math.round(frac * 1000) / 10;
      const midDeg = startDeg + sweep / 2;
      const origIdx = series.points.indexOf(pt);
      return {
        pt,
        val,
        pct,
        startDeg,
        endDeg,
        sweep,
        midDeg,
        fillIdx: origIdx >= 0 ? origIdx : i,
        color: pt.color || series.seriesColors[(origIdx >= 0 ? origIdx : i) % series.seriesColors.length],
      };
    });

    const centerTextPrimary =
      isDonut && chart.donutCenterMode === 'pass_rate'
        ? formatNum(dataset?.stats?.passRate ?? slices[0]?.pct ?? 0, '%', chart.khmerDigits)
        : isDonut && chart.donutCenterMode === 'female_pct'
        ? formatNum(dataset?.stats?.femalePct ?? 0, '%', chart.khmerDigits)
        : isDonut && chart.donutCenterMode === 'total'
        ? formatNum(total, series.unitSuffix, chart.khmerDigits)
        : '';
    const centerTextSub =
      isDonut && chart.donutCenterMode === 'pass_rate'
        ? 'អត្រាជាប់'
        : isDonut && chart.donutCenterMode === 'female_pct'
        ? 'សិស្សស្រី'
        : isDonut && chart.donutCenterMode === 'total'
        ? 'សរុប'
        : '';

    return (
      <g>
        {slices.map((sl, i) => (
          <g key={`${sl.pt.label}_${i}`}>
            {sl.sweep >= 359.5 ? (
              isDonut ? (
                <path
                  d={`${buildArcPath(cx, cy, rOuter, rInner, 0, 180)} ${buildArcPath(cx, cy, rOuter, rInner, 180, 359.99)}`}
                  fill={getFill(sl.fillIdx, sl.color)}
                  stroke="#ffffff"
                  strokeWidth={useBwPattern ? 1.4 : 1.5}
                />
              ) : (
                <circle
                  cx={cx}
                  cy={cy}
                  r={rOuter}
                  fill={getFill(sl.fillIdx, sl.color)}
                  stroke={useBwPattern ? '#111827' : '#ffffff'}
                  strokeWidth="1.4"
                />
              )
            ) : (
              <path
                d={buildArcPath(cx, cy, rOuter, rInner, sl.startDeg, sl.endDeg)}
                fill={getFill(sl.fillIdx, sl.color)}
                stroke={useBwPattern ? '#111827' : '#ffffff'}
                strokeWidth="1.4"
              />
            )}
            {(chart.showValues || chart.showPercentages) && sl.sweep >= 20 && (() => {
              const rLbl = isDonut ? (rOuter + rInner) / 2 : rOuter * 0.64;
              const lp = polarToCartesian(cx, cy, rLbl, sl.midDeg);
              const textParts: string[] = [];
              if (chart.showPercentages) textParts.push(formatNum(sl.pct, '%', chart.khmerDigits));
              else if (chart.showValues) textParts.push(formatNum(sl.val, series.unitSuffix, chart.khmerDigits));
              const txt = textParts.join(' ');
              return (
                <g>
                  <rect
                    x={lp.x - Math.max(12, txt.length * 3.1)}
                    y={lp.y - 6.5}
                    width={Math.max(24, txt.length * 6.2)}
                    height="13"
                    rx="3"
                    fill="rgba(255,255,255,0.88)"
                  />
                  <text
                    x={lp.x}
                    y={lp.y + 3}
                    textAnchor="middle"
                    fontSize={Math.max(6.8, baseFontPx * 0.8)}
                    fontWeight="800"
                    fill="#0f172a"
                  >
                    {txt}
                  </text>
                </g>
              );
            })()}
          </g>
        ))}

        {isDonut && centerTextPrimary && (
          <g>
            <text
              x={cx}
              y={cy + 1}
              textAnchor="middle"
              fontSize={Math.max(11, Math.min(20, rInner * 0.56))}
              fontWeight="800"
              fill={inkColor}
            >
              {centerTextPrimary}
            </text>
            {centerTextSub && (
              <text
                x={cx}
                y={cy + Math.max(10, rInner * 0.34)}
                textAnchor="middle"
                fontSize={Math.max(7, Math.min(10, rInner * 0.25))}
                fontWeight="700"
                fill={mutedInk}
              >
                {centerTextSub}
              </text>
            )}
          </g>
        )}
      </g>
    );
  };

  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={chart.title || 'Chart'}
      className={`w-full h-full block ${className}`}
      style={{
        fontFamily: fontFamilyCss,
        backgroundColor: bgCss,
        border:
          chart.borderWidthPx > 0
            ? `${chart.borderWidthPx}px ${chart.strokeStyle || 'solid'} ${strokeColor}`
            : undefined,
        borderRadius: chart.borderRadiusPx ? `${chart.borderRadiusPx}px` : undefined,
        boxShadow:
          chart.shadow === 'strong'
            ? '0 8px 20px rgba(15,23,42,0.22)'
            : chart.shadow === 'soft'
            ? '0 3px 10px rgba(15,23,42,0.12)'
            : undefined,
        opacity: Math.max(0.1, Math.min(1, chart.opacity ?? 1)),
        boxSizing: 'border-box',
      }}
    >
      {renderPatterns()}

      {/* Title */}
      {chart.showTitle && (
        <text
          x={VB_W / 2}
          y={titleHeight - 6}
          textAnchor="middle"
          fontSize={titleFontPx}
          fontWeight="800"
          fill={inkColor}
        >
          {truncateLabel(chart.title, 42)}
        </text>
      )}

      {series.isEmpty ? (
        <text
          x={VB_W / 2}
          y={VB_H / 2 + 4}
          textAnchor="middle"
          fontSize={Math.max(9.5, baseFontPx)}
          fill={mutedInk}
          fontWeight="600"
        >
          {series.emptyReason || 'មិនទាន់មានទិន្នន័យ'}
        </text>
      ) : (
        <>
          {(chart.type === 'bar' || chart.type === 'grouped_bar') && renderBarChart()}
          {chart.type === 'hbar' && renderHBarChart()}
          {(chart.type === 'pie' || chart.type === 'donut') && renderPieOrDonut()}
          {renderLegend()}
        </>
      )}
    </svg>
  );
};
