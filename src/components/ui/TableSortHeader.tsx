import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDir = 'asc' | 'desc';

export interface SortState<K extends string = string> {
  key: K;
  dir: SortDir;
}

/**
 * Compares two table cell values while keeping null/undefined/empty values at the bottom
 * regardless of sort direction.
 */
export function compareSortValues(
  aVal: string | number | null | undefined,
  bVal: string | number | null | undefined,
  dir: SortDir,
  options?: {
    numericString?: boolean;
    tieBreaker?: () => number;
  }
): number {
  const isMissing = (val: string | number | null | undefined): boolean => {
    if (val === null || val === undefined) return true;
    if (typeof val === 'number') return Number.isNaN(val);
    return val.trim() === '';
  };

  const aMissing = isMissing(aVal);
  const bMissing = isMissing(bVal);

  if (aMissing && bMissing) {
    return options?.tieBreaker ? options.tieBreaker() : 0;
  }
  if (aMissing) return 1;
  if (bMissing) return -1;

  let cmp = 0;
  if (typeof aVal === 'number' && typeof bVal === 'number') {
    cmp = aVal - bVal;
  } else {
    cmp = String(aVal).localeCompare(String(bVal), 'km', {
      numeric: Boolean(options?.numericString),
      sensitivity: 'base',
    });
  }

  if (cmp !== 0) {
    return dir === 'asc' ? cmp : -cmp;
  }
  return options?.tieBreaker ? options.tieBreaker() : 0;
}

export function getNextSortState<K extends string>(
  current: SortState<K>,
  nextKey: K,
  defaultDirForNewKey: SortDir = 'asc'
): SortState<K> {
  if (current.key === nextKey) {
    return { key: nextKey, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { key: nextKey, dir: defaultDirForNewKey };
}

interface SortHeaderButtonProps<K extends string> {
  sortKey: K;
  sortState: SortState<K>;
  onSort: (key: K) => void;
  label: React.ReactNode;
  subLabel?: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  className?: string;
}

/**
 * Clickable column header button displaying sort direction icons cleanly on screen
 * while hiding sort chrome during printing.
 */
export function SortHeaderButton<K extends string>({
  sortKey,
  sortState,
  onSort,
  label,
  subLabel,
  align = 'center',
  className = '',
}: SortHeaderButtonProps<K>) {
  const isActive = sortState.key === sortKey;
  const alignClass =
    align === 'left'
      ? 'justify-start text-left'
      : align === 'right'
      ? 'justify-end text-right'
      : 'justify-center text-center';

  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      title={
        isActive
          ? sortState.dir === 'asc'
            ? 'កំពុងតម្រៀបពីតូចទៅធំ (ចុចដើម្បីប្ដូរ)'
            : 'កំពុងតម្រៀបពីធំទៅតូច (ចុចដើម្បីប្ដូរ)'
          : 'ចុចដើម្បីតម្រៀបជួរឈរនេះ'
      }
      className={`group w-full inline-flex items-center gap-1 select-none cursor-pointer transition hover:text-indigo-700 ${alignClass} ${
        isActive ? 'text-indigo-800' : ''
      } ${className}`}
    >
      <span className="inline-flex flex-col items-center leading-tight">
        <span className="font-bold whitespace-nowrap">{label}</span>
        {subLabel}
      </span>
      {isActive ? (
        sortState.dir === 'asc' ? (
          <ArrowUp className="h-3 w-3 shrink-0 text-indigo-600 no-print" />
        ) : (
          <ArrowDown className="h-3 w-3 shrink-0 text-indigo-600 no-print" />
        )
      ) : (
        <ArrowUpDown className="h-3 w-3 shrink-0 text-slate-300 group-hover:text-indigo-400 transition no-print" />
      )}
    </button>
  );
}
