import {
  GlobalPrintConfig,
  PrintNumberFormat,
  PrintTableSheetConfig,
} from './printConfig';

export interface CellRangeRef {
  tableIdx: number;
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

const KH_DIGITS: Record<string, string> = {
  '០': '0', '១': '1', '២': '2', '៣': '3', '៤': '4',
  '៥': '5', '៦': '6', '៧': '7', '៨': '8', '៩': '9',
};

function parseNumericText(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/[០-៩]/g, (c) => KH_DIGITS[c] ?? c)
    .replace(/[,$៛%\s]/g, '');
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function formatNumberValue(
  raw: string,
  fmt: PrintNumberFormat,
  decimals = 2
): string {
  if (!fmt || fmt === 'auto') return raw;
  const num = parseNumericText(raw);
  if (num === null) return raw;
  const d = Math.max(0, Math.min(4, Math.round(decimals)));

  switch (fmt) {
    case 'plain':
      return String(num);
    case 'decimal':
      return num.toLocaleString('en-US', {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      });
    case 'percent': {
      // If value already ends with % or is > 1.5, treat as already scaled (e.g. 85.5 -> 85.5%)
      const isAlreadyPct = raw.includes('%') || Math.abs(num) > 1.5;
      const pct = isAlreadyPct ? num : num * 100;
      return `${pct.toFixed(d)}%`;
    }
    case 'usd':
      return `$${num.toLocaleString('en-US', {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      })}`;
    case 'khr':
      return `${Math.round(num).toLocaleString('en-US')} ៛`;
    case 'accounting': {
      const absFormatted = Math.abs(num).toLocaleString('en-US', {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      });
      return num < 0 ? `(${absFormatted})` : absFormatted;
    }
    default:
      return raw;
  }
}

/**
 * Safely clears previous Google-Sheets DOM mutations (`data-ks-injected`, colSpan/rowSpan, hidden merged cells,
 * raw text backups) and re-applies `cfg.tableSheet` cleanly and idempotently on every render!
 */
export function applyTableSheetEnhancements(
  paperEl: HTMLElement | null,
  cfg: GlobalPrintConfig,
  onCellEdit: (cellKey: string, value: string) => void
): void {
  if (!paperEl) return;

  // 1. Clean up previously injected synthetic rows/cells so re-runs are 100% idempotent
  paperEl.querySelectorAll('[data-ks-injected="1"]').forEach((el) => el.remove());

  // 2. Restore original text / spans / visibility on all table cells
  paperEl.querySelectorAll('table th, table td').forEach((node) => {
    const cell = node as HTMLTableCellElement;
    if (cell.hasAttribute('data-ks-orig-colspan')) {
      const orig = cell.getAttribute('data-ks-orig-colspan');
      if (orig) cell.setAttribute('colspan', orig);
      else cell.removeAttribute('colspan');
      cell.removeAttribute('data-ks-orig-colspan');
    }
    if (cell.hasAttribute('data-ks-orig-rowspan')) {
      const orig = cell.getAttribute('data-ks-orig-rowspan');
      if (orig) cell.setAttribute('rowspan', orig);
      else cell.removeAttribute('rowspan');
      cell.removeAttribute('data-ks-orig-rowspan');
    }
    if (cell.getAttribute('data-ks-merge-hidden') === '1') {
      cell.style.removeProperty('display');
      cell.removeAttribute('data-ks-merge-hidden');
    }
    if (cell.hasAttribute('data-ks-raw-text')) {
      cell.textContent = cell.getAttribute('data-ks-raw-text') || '';
      cell.removeAttribute('data-ks-raw-text');
    }
  });

  // 3. Re-tag tables and original rows deterministically
  const tables = Array.from(paperEl.querySelectorAll('table'));
  tables.forEach((tbl, tIdx) => {
    tbl.setAttribute('data-ks-auto-table', String(tIdx));
    Array.from(tbl.querySelectorAll('tr')).forEach((tr, rIdx) => {
      tr.setAttribute('data-ks-auto-row', String(rIdx));
    });
  });

  const ts: PrintTableSheetConfig | undefined = cfg.tableSheet;
  if (!ts) return;

  const clearedRows = new Set(ts.clearedRows || []);
  const clearedCols = new Set(ts.clearedCols || []);
  const cellOverrides = ts.cellOverrides || {};

  // 4. Insert custom columns (left/right of anchor column)
  (ts.insertedCols || []).forEach((ic) => {
    const tbl = tables[ic.tableIdx];
    if (!tbl) return;
    Array.from(tbl.rows).forEach((tr, rIdx) => {
      const refCell = tr.cells[Math.min(ic.anchorCol, Math.max(0, tr.cells.length - 1))];
      const isHeader = tr.parentElement?.tagName === 'THEAD';
      const cell = document.createElement(isHeader ? 'th' : 'td');
      cell.setAttribute('data-ks-injected', '1');
      cell.setAttribute('data-ks-injected-col', ic.id);
      cell.className = refCell?.className || '';
      cell.style.minWidth = '42px';
      cell.contentEditable = 'true';
      const cellKey = `ic_${ic.id}_${rIdx}`;
      cell.textContent = isHeader
        ? ic.header || 'ជួរថ្មី'
        : ic.cells?.[String(rIdx)] ?? cellOverrides[cellKey] ?? '';
      cell.addEventListener('blur', () => {
        onCellEdit(cellKey, cell.textContent || '');
      });
      cell.addEventListener('click', (e) => e.stopPropagation());

      if (ic.position === 'left' && refCell) {
        tr.insertBefore(cell, refCell);
      } else if (refCell && refCell.nextSibling) {
        tr.insertBefore(cell, refCell.nextSibling);
      } else {
        tr.appendChild(cell);
      }
    });
  });

  // 5. Insert custom rows (above / below / bottom)
  const makeSyntheticRow = (
    tbl: HTMLTableElement,
    tIdx: number,
    rowKeyPrefix: string,
    initialCells?: string[],
    isBlankBottom = false
  ): HTMLTableRowElement => {
    const colCount =
      tbl.rows[0]?.cells.length ||
      tbl.querySelectorAll('thead th').length ||
      tbl.querySelectorAll('tr:first-child > *').length ||
      1;
    const sampleCell = tbl.querySelector('tbody td') as HTMLTableCellElement | null;
    const tr = document.createElement('tr');
    tr.setAttribute('data-ks-injected', '1');
    tr.setAttribute('data-ks-injected-row', rowKeyPrefix);
    for (let c = 0; c < colCount; c++) {
      const td = document.createElement('td');
      td.className = sampleCell?.className || 'border border-slate-300 px-2 py-1';
      td.style.minHeight = '22px';
      if (isBlankBottom && c === 0) {
        td.style.textAlign = 'center';
      }
      const key = `${rowKeyPrefix}_c${c}`;
      const text = cellOverrides[key] ?? initialCells?.[c] ?? '';
      td.textContent = text;
      td.contentEditable = 'true';
      td.addEventListener('blur', () => {
        onCellEdit(key, td.textContent || '');
      });
      td.addEventListener('click', (e) => e.stopPropagation());
      td.setAttribute('data-ks-table-idx', String(tIdx));
      tr.appendChild(td);
    }
    return tr;
  };

  (ts.insertedRows || []).forEach((ir) => {
    const tbl = tables[ir.tableIdx];
    if (!tbl) return;
    const newTr = makeSyntheticRow(tbl, ir.tableIdx, `ir_${ir.id}`, ir.cells);
    const tbody = tbl.tBodies[0] || tbl;
    if (ir.position === 'bottom') {
      tbody.appendChild(newTr);
    } else {
      const allRows = Array.from(tbl.querySelectorAll('tr:not([data-ks-injected="1"])'));
      const anchor = allRows[ir.anchorRow];
      if (anchor && anchor.parentNode) {
        if (ir.position === 'above') anchor.parentNode.insertBefore(newTr, anchor);
        else anchor.parentNode.insertBefore(newTr, anchor.nextSibling);
      } else {
        tbody.appendChild(newTr);
      }
    }
  });

  // 6. Append extra blank rows at the bottom of primary table (Google Sheets "Add more rows at the bottom")
  const extraBottom = Math.max(0, Math.min(100, ts.extraBottomRows || 0));
  if (extraBottom > 0 && tables[0]) {
    const tbl = tables[0];
    const tbody = tbl.tBodies[0] || tbl;
    for (let i = 0; i < extraBottom; i++) {
      tbody.appendChild(makeSyntheticRow(tbl, 0, `br_0_${i}`, undefined, true));
    }
  }

  // 7. Apply cleared rows/cols, cellOverrides & number formatting on original cells
  tables.forEach((tbl, tIdx) => {
    const rows = Array.from(tbl.querySelectorAll('tr'));
    rows.forEach((tr, rIdx) => {
      if (tr.getAttribute('data-ks-injected') === '1') return;
      const rowKey = `t${tIdx}_r${rIdx}`;
      const isRowCleared = clearedRows.has(rowKey);
      const isBodyRow = tr.parentElement?.tagName === 'TBODY';

      Array.from(tr.cells).forEach((cell, cIdx) => {
        if (cell.getAttribute('data-ks-injected') === '1') return;
        const colKey = `t${tIdx}_c${cIdx}`;
        const cellKey = `t${tIdx}_r${rIdx}_c${cIdx}`;
        const explicitColId = cell.getAttribute('data-ks-col-id');
        const colStyle = cfg.colStyles?.[explicitColId || colKey];
        const fmt: PrintNumberFormat =
          colStyle?.numberFormat || (isBodyRow && ts.numberFormat ? ts.numberFormat : 'auto');
        const decimals =
          typeof colStyle?.numberDecimals === 'number'
            ? colStyle.numberDecimals
            : ts.numberDecimals ?? 2;

        const origText = cell.textContent || '';
        let nextText = origText;
        let touched = false;

        if (isRowCleared || clearedCols.has(colKey)) {
          nextText = '';
          touched = true;
        }
        if (Object.prototype.hasOwnProperty.call(cellOverrides, cellKey)) {
          nextText = cellOverrides[cellKey];
          touched = true;
        }
        if (fmt && fmt !== 'auto' && isBodyRow && nextText.trim()) {
          const formatted = formatNumberValue(nextText, fmt, decimals);
          if (formatted !== nextText) {
            nextText = formatted;
            touched = true;
          }
        }

        if (touched) {
          cell.setAttribute('data-ks-raw-text', origText);
          cell.textContent = nextText;
        }
      });
    });
  });

  // 8. Apply Merged Cell Ranges safely
  (ts.mergedRanges || []).forEach((mr) => {
    const tbl = tables[mr.tableIdx];
    if (!tbl) return;
    const rows = Array.from(tbl.querySelectorAll('tr'));
    const topRow = rows[mr.startRow];
    const anchor = topRow?.cells[mr.startCol];
    if (!anchor) return;

    const rSpan = Math.max(1, mr.endRow - mr.startRow + 1);
    const cSpan = Math.max(1, mr.endCol - mr.startCol + 1);
    if (rSpan === 1 && cSpan === 1) return;

    anchor.setAttribute('data-ks-orig-colspan', anchor.getAttribute('colspan') || '');
    anchor.setAttribute('data-ks-orig-rowspan', anchor.getAttribute('rowspan') || '');
    anchor.colSpan = cSpan;
    anchor.rowSpan = rSpan;
    anchor.style.verticalAlign = 'middle';
    anchor.style.textAlign = 'center';

    for (let r = mr.startRow; r <= mr.endRow; r++) {
      const tr = rows[r];
      if (!tr) continue;
      for (let c = mr.startCol; c <= mr.endCol; c++) {
        if (r === mr.startRow && c === mr.startCol) continue;
        const target = tr.cells[c];
        if (!target) continue;
        target.setAttribute('data-ks-merge-hidden', '1');
        target.style.display = 'none';
      }
    }
  });
}

/**
 * Measures the widest rendered text in a given table column (Fit to Data!) and returns exact mm width.
 */
export function measureColumnFitWidthMm(
  paperEl: HTMLElement | null,
  tableIdx: number,
  colIndex: number
): number | null {
  if (!paperEl) return null;
  const tbl = paperEl.querySelector(`table[data-ks-auto-table="${tableIdx}"]`) as HTMLTableElement | null;
  if (!tbl) return null;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let maxPx = 22;
  Array.from(tbl.rows).forEach((tr) => {
    const cell = tr.cells[colIndex];
    if (!cell || cell.style.display === 'none') return;
    const text = (cell.innerText || cell.textContent || '').trim();
    if (!text) return;
    const cs = window.getComputedStyle(cell);
    ctx.font = `${cs.fontWeight || '400'} ${cs.fontSize || '11px'} ${cs.fontFamily || 'sans-serif'}`;
    text.split(/\r?\n/).forEach((line) => {
      const w = ctx.measureText(line).width + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + 10;
      if (w > maxPx) maxPx = w;
    });
  });

  const mm = maxPx / 3.7795275591;
  return Math.max(6, Math.min(95, Number((Math.ceil(mm * 2) / 2).toFixed(1))));
}
