import React from 'react';
import { createPortal } from 'react-dom';
import {
  Columns,
  Eraser,
  EyeOff,
  Maximize2,
  Merge,
  Plus,
  Rows,
  Trash2,
  X,
} from 'lucide-react';

export interface TableContextMenuState {
  x: number;
  y: number;
  tableIdx: number;
  rowIndex: number;
  colIndex: number;
  colId: string;
  rowId: string;
  colLabel: string;
  rowLabel: string;
}

interface PrintTableContextMenuProps {
  menu: TableContextMenuState | null;
  canMerge: boolean;
  onClose: () => void;
  onAction: (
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
  ) => void;
}

const ITEMS: Array<{
  id: Parameters<PrintTableContextMenuProps['onAction']>[0];
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  requiresMerge?: boolean;
}> = [
  { id: 'insert_row_above', label: 'បន្ថែម ១ ជួរដេកខាងលើ', icon: <Plus className="h-3.5 w-3.5" /> },
  { id: 'insert_row_below', label: 'បន្ថែម ១ ជួរដេកខាងក្រោម', icon: <Rows className="h-3.5 w-3.5" /> },
  { id: 'insert_col_left', label: 'បន្ថែម ១ ជួរឈរខាងឆ្វេង', icon: <Plus className="h-3.5 w-3.5" /> },
  { id: 'insert_col_right', label: 'បន្ថែម ១ ជួរឈរខាងស្ដាំ', icon: <Columns className="h-3.5 w-3.5" /> },
  { id: 'fit_col', label: 'Fit Column to Data (ទទឹងសមអក្សរ)', icon: <Maximize2 className="h-3.5 w-3.5" /> },
  { id: 'merge_cells', label: 'Merge Cells (បញ្ចូលប្រអប់)', icon: <Merge className="h-3.5 w-3.5" />, requiresMerge: true },
  { id: 'clear_row', label: 'លុបទិន្នន័យជួរដេក (Clear Row)', icon: <Eraser className="h-3.5 w-3.5" /> },
  { id: 'clear_col', label: 'លុបទិន្នន័យជួរឈរ (Clear Col)', icon: <Eraser className="h-3.5 w-3.5" /> },
  { id: 'hide_row', label: 'លាក់ជួរដេក (Hide Row)', icon: <EyeOff className="h-3.5 w-3.5" /> },
  { id: 'hide_col', label: 'លាក់ជួរឈរ (Hide Column)', icon: <EyeOff className="h-3.5 w-3.5" /> },
  { id: 'delete_row', label: 'លុបជួរដេក (Delete Row)', icon: <Trash2 className="h-3.5 w-3.5" />, danger: true },
  { id: 'delete_col', label: 'លុបជួរឈរ (Delete Column)', icon: <Trash2 className="h-3.5 w-3.5" />, danger: true },
];

/**
 * Mobile-safe Google-Sheets-style table context menu (`z-[65]` per AGENTS.md).
 * On desktop: clamped popup near cursor. On mobile (< 640px): bottom sheet inside `.ks-picker-backdrop`.
 */
export const PrintTableContextMenu: React.FC<PrintTableContextMenuProps> = ({
  menu,
  canMerge,
  onClose,
  onAction,
}) => {
  if (!menu || typeof document === 'undefined') return null;

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const menuW = 248;
  const menuH = 420;
  const clampedX = typeof window !== 'undefined' ? Math.max(8, Math.min(window.innerWidth - menuW - 8, menu.x)) : menu.x;
  const clampedY = typeof window !== 'undefined' ? Math.max(8, Math.min(window.innerHeight - menuH - 8, menu.y)) : menu.y;

  const content = (
    <div className="divide-y divide-slate-100">
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50">
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold text-slate-900 truncate">
            {menu.colLabel} • {menu.rowLabel}
          </p>
          <p className="text-[9.5px] text-slate-500">
            ជួរដេក {menu.rowIndex + 1} / ជួរឈរ {menu.colIndex + 1}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="បិទ"
          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="p-1.5 space-y-0.5 max-h-[65dvh] overflow-y-auto">
        {ITEMS.map((item) => {
          const disabled = Boolean(item.requiresMerge && !canMerge);
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                onAction(item.id);
                onClose();
              }}
              className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-bold transition disabled:opacity-35 ${
                item.danger
                  ? 'text-rose-700 hover:bg-rose-50'
                  : 'text-slate-800 hover:bg-indigo-50 hover:text-indigo-900'
              }`}
            >
              <span className="shrink-0 opacity-80">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  if (isMobile) {
    return createPortal(
      <div
        className="ks-picker-backdrop no-print"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="ks-modal-sheet max-w-sm rounded-t-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
          {content}
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[65] no-print"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ left: `${clampedX}px`, top: `${clampedY}px`, width: `${menuW}px` }}
        className="fixed rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
      >
        {content}
      </div>
    </div>,
    document.body
  );
};
