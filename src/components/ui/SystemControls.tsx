import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  formatIsoDobToDmy,
  KHMER_MONTH_NAMES,
  parseFlexibleDobToIso,
  toKhmerDigits,
} from '../../utils/constants';
import {
  getAttendanceDayOffInfo,
  getCambodiaTodayIso,
  getHolidaysInMonth,
  getLunarMissingNotice,
  hasOfficialLunarHolidaysForYear,
} from '../../utils/cambodiaHolidays';

export interface AppSelectOption {
  value: string;
  label: string;
  subLabel?: string;
  group?: string;
}

interface AppSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: AppSelectOption[];
  placeholder?: string;
  title?: string;
  className?: string;
  disabled?: boolean;
  searchable?: boolean;
  allowClear?: boolean;
  allowCustom?: boolean;
  customPlaceholder?: string;
  emptyText?: string;
}

/**
 * Unified Mobile-Safe App UI Select Dropdown.
 * Renders all option lists inside a `.ks-picker-backdrop` (z-[65]) bottom-sheet/modal
 * instead of browser-native `<select>`, preventing mobile clipping and giving consistent UI.
 */
export const AppSelect: React.FC<AppSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'ជ្រើសរើស...',
  title,
  className = '',
  disabled = false,
  searchable,
  allowClear = false,
  allowCustom = false,
  customPlaceholder = 'ឬវាយបញ្ចូលដោយផ្ទាល់...',
  emptyText = 'មិនមានទិន្នន័យទេ',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [customDraft, setCustomDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const displayLabel = selectedOption?.label || value || placeholder;
  const showSearch = searchable ?? options.length > 7;

  useEffect(() => {
    if (open && showSearch && typeof window !== 'undefined' && window.innerWidth >= 640) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [open, showSearch]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subLabel && o.subLabel.toLowerCase().includes(q)) ||
        o.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const handleOpen = () => {
    if (disabled) return;
    setQuery('');
    setCustomDraft('');
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={handleOpen}
        className={`flex items-center justify-between gap-1.5 text-left transition min-w-0 disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        <span className={`truncate ${!selectedOption && !value ? 'text-slate-400 font-normal' : ''}`}>
          {displayLabel}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-65" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="ks-picker-backdrop no-print"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="ks-modal-card max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 flex flex-col">
              {/* Header */}
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                  {title || placeholder}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {allowClear && value && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        setOpen(false);
                      }}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                    >
                      សម្អាត
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                    aria-label="បិទ"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Search bar */}
              {showSearch && (
                <div className="shrink-0 border-b border-slate-100 px-3.5 py-2.5 bg-slate-50/70">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="ស្វែងរកក្នុងបញ្ជី..."
                      className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Options List */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-1 max-h-[60dvh]">
                {filteredOptions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">{emptyText}</p>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const prevGroup = idx > 0 ? filteredOptions[idx - 1].group : undefined;
                    const showGroupHeader = opt.group && opt.group !== prevGroup;
                    const active = opt.value === value;
                    return (
                      <React.Fragment key={`${opt.value}_${idx}`}>
                        {showGroupHeader && (
                          <p className="px-2.5 pt-2 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                            {opt.group}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onChange(opt.value);
                            setOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs transition ${
                            active
                              ? 'bg-indigo-600 text-white font-extrabold shadow-2xs'
                              : 'text-slate-800 hover:bg-indigo-50/70 font-semibold'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate">{opt.label}</p>
                            {opt.subLabel && (
                              <p
                                className={`text-[10px] truncate ${
                                  active ? 'text-indigo-100' : 'text-slate-400'
                                }`}
                              >
                                {opt.subLabel}
                              </p>
                            )}
                          </div>
                          {active && <Check className="h-4 w-4 shrink-0" />}
                        </button>
                      </React.Fragment>
                    );
                  })
                )}
              </div>

              {/* Optional Custom Entry Footer */}
              {allowCustom && (
                <div className="shrink-0 border-t border-slate-100 bg-slate-50 px-3.5 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={customDraft}
                      onChange={(e) => setCustomDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customDraft.trim()) {
                          e.preventDefault();
                          onChange(customDraft.trim());
                          setOpen(false);
                        }
                      }}
                      placeholder={customPlaceholder}
                      className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!customDraft.trim()}
                      onClick={() => {
                        if (!customDraft.trim()) return;
                        onChange(customDraft.trim());
                        setOpen(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-extrabold text-white disabled:opacity-40 shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" /> ប្រើ
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

interface AppComboboxProps {
  value: string;
  onChange: (value: string) => void;
  presets: readonly string[];
  placeholder?: string;
  title?: string;
  className?: string;
}

/**
 * Occupation / Flexible Field Combobox:
 * Lets the user type directly OR click the chevron to pick from preset System UI dropdown options.
 */
export const AppCombobox: React.FC<AppComboboxProps> = ({
  value,
  onChange,
  presets,
  placeholder = 'ជ្រើស ឬវាយបញ្ចូល...',
  title = 'ជ្រើសរើសមុខរបរ ឬវាយបញ្ចូល',
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className={`flex items-center gap-1 min-w-0 ${className}`}>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs focus:border-indigo-500 focus:outline-none"
      />
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-[34px] w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 shrink-0"
        title={title}
        aria-label={title}
      >
        <ChevronDown className="h-3.5 w-3.5" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="ks-picker-backdrop no-print"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="ks-modal-card max-w-sm rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 flex flex-col">
              <div className="shrink-0 flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">{title}</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 p-2.5 space-y-1 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y max-h-[55dvh]">
                {presets.map((item) => {
                  const active = value.trim() === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        onChange(item);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition ${
                        active
                          ? 'bg-indigo-600 text-white font-extrabold'
                          : 'text-slate-800 hover:bg-indigo-50 font-semibold'
                      }`}
                    >
                      <span>{item}</span>
                      {active && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="shrink-0 border-t border-slate-100 bg-slate-50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <input
                  type="text"
                  value={value}
                  onChange={(e) => onChange(e.target.value)}
                  placeholder="ឬវាយមុខរបរផ្សេងទៀត..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold mb-2"
                />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-full rounded-xl bg-slate-900 py-2 text-xs font-extrabold text-white"
                >
                  រួចរាល់
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

interface AppDatePickerProps {
  value: string; // Canonical YYYY-MM-DD (or '')
  onChange: (isoDate: string) => void;
  title?: string;
  placeholder?: string;
  className?: string;
  /** When true (e.g. Student DOB), allows typing dd/mm/yyyy directly alongside the custom Khmer Calendar modal */
  allowTextInput?: boolean;
  allowClear?: boolean;
  /** Highlight Cambodian public holidays and Sundays inside the calendar grid (disabled automatically when allowTextInput is true). */
  highlightHolidays?: boolean;
}

const WEEKDAYS_KH_SHORT = ['ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស', 'អា'];

/**
 * Unified Mobile-Safe App Khmer Calendar Picker.
 * Replaces all browser-native `<input type="date">` OS popups with an in-app Khmer calendar
 * featuring quick Year Grid, Month Grid, and Day selection (plus direct `dd/mm/yyyy` typing when enabled).
 */
export const AppDatePicker: React.FC<AppDatePickerProps> = ({
  value,
  onChange,
  title = 'ជ្រើសរើសកាលបរិច្ឆេទ',
  placeholder = 'dd/mm/yyyy',
  className = '',
  allowTextInput = false,
  allowClear = false,
  highlightHolidays = false,
}) => {
  const showHolidayHints = Boolean(highlightHolidays && !allowTextInput);
  const [open, setOpen] = useState(false);
  const [textVal, setTextVal] = useState(() => formatIsoDobToDmy(value));
  const [viewMode, setViewMode] = useState<'days' | 'months' | 'years'>('days');

  useEffect(() => {
    setTextVal(formatIsoDobToDmy(value));
  }, [value]);

  const todayIso = getCambodiaTodayIso();

  const initialDate = useMemo(() => {
    const iso = parseFlexibleDobToIso(value) || todayIso;
    const [y, m] = iso.split('-').map(Number);
    return { year: y, month: m - 1 };
  }, [value, todayIso]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  const openCalendar = () => {
    const iso = parseFlexibleDobToIso(value) || getCambodiaTodayIso();
    const [y, m] = iso.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
    setViewMode('days');
    setOpen(true);
  };

  const handleTextChange = (raw: string) => {
    let next = raw.replace(/[^0-9០-៩/-]/g, '');
    if (next.length > textVal.length && /^\d{2}$/.test(next)) {
      next = `${next}/`;
    } else if (next.length > textVal.length && /^\d{2}\/\d{2}$/.test(next)) {
      next = `${next}/`;
    }
    setTextVal(next);
    const parsedIso = parseFlexibleDobToIso(next);
    if (parsedIso) {
      onChange(parsedIso);
    } else if (!next.trim() && allowClear) {
      onChange('');
    }
  };

  const calendarCells = useMemo(() => {
    const firstDayJs = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun .. 6=Sat
    const mondayOffset = (firstDayJs + 6) % 7; // 0=Mon .. 6=Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < mondayOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const selectedIso = parseFlexibleDobToIso(value);
  const viewYearMonth = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthHolidays = useMemo(
    () => (showHolidayHints ? getHolidaysInMonth(viewYearMonth) : []),
    [showHolidayHints, viewYearMonth]
  );
  const monthHolidayMap = useMemo(
    () => new Map(monthHolidays.map((entry) => [entry.iso, entry])),
    [monthHolidays]
  );
  const selectedDayOffInfo = useMemo(
    () => (showHolidayHints && selectedIso ? getAttendanceDayOffInfo(selectedIso) : null),
    [showHolidayHints, selectedIso]
  );
  const viewYearHasLunar = hasOfficialLunarHolidaysForYear(viewYear);

  const yearChoices = useMemo(() => {
    const list: number[] = [];
    for (let y = 2032; y >= 1985; y--) list.push(y);
    return list;
  }, []);

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  return (
    <>
      {allowTextInput ? (
        <div className="flex items-center gap-1.5 min-w-0">
          <input
            type="text"
            inputMode="numeric"
            value={textVal}
            onChange={(e) => handleTextChange(e.target.value)}
            onBlur={() => {
              const iso = parseFlexibleDobToIso(textVal);
              if (iso) setTextVal(formatIsoDobToDmy(iso));
            }}
            placeholder={placeholder}
            className={`flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold ${className}`}
          />
          <button
            type="button"
            onClick={openCalendar}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 shrink-0"
            title={title}
            aria-label={title}
          >
            <Calendar className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={openCalendar}
          className={`flex items-center justify-between gap-2 text-left min-w-0 ${className}`}
        >
          <span className={`truncate ${!selectedIso ? 'text-slate-400 font-normal' : ''}`}>
            {selectedIso ? formatIsoDobToDmy(selectedIso) : placeholder}
          </span>
          <Calendar className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
        </button>
      )}

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="ks-picker-backdrop no-print"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="ks-modal-card max-w-sm rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 flex flex-col">
              {/* Header */}
              <div className="shrink-0 flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">{title}</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Month/Year Navigation */}
              <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 bg-indigo-50/70 border-b border-indigo-100">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="rounded-xl border border-indigo-200 bg-white p-1.5 text-indigo-800 hover:bg-indigo-100"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewMode((m) => (m === 'months' ? 'days' : 'months'))}
                    className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                      viewMode === 'months'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white border border-indigo-200 text-indigo-950'
                    }`}
                  >
                    ខែ{KHMER_MONTH_NAMES[viewMonth]}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode((m) => (m === 'years' ? 'days' : 'years'))}
                    className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                      viewMode === 'years'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white border border-indigo-200 text-indigo-950'
                    }`}
                  >
                    {toKhmerDigits(viewYear)} ({viewYear})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="rounded-xl border border-indigo-200 bg-white p-1.5 text-indigo-800 hover:bg-indigo-100"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 min-h-0 p-3.5 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y max-h-[55dvh]">
                {viewMode === 'years' && (
                  <div className="grid grid-cols-4 gap-1.5">
                    {yearChoices.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => {
                          setViewYear(yr);
                          setViewMode('months');
                        }}
                        className={`rounded-xl py-2 text-xs font-bold transition ${
                          yr === viewYear
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-slate-50 border border-slate-200 text-slate-800 hover:bg-indigo-50'
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                )}

                {viewMode === 'months' && (
                  <div className="grid grid-cols-3 gap-2">
                    {KHMER_MONTH_NAMES.map((mName, mIdx) => (
                      <button
                        key={mName}
                        type="button"
                        onClick={() => {
                          setViewMonth(mIdx);
                          setViewMode('days');
                        }}
                        className={`rounded-xl py-2.5 text-xs font-bold transition ${
                          mIdx === viewMonth
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-slate-50 border border-slate-200 text-slate-800 hover:bg-indigo-50'
                        }`}
                      >
                        {mName}
                      </button>
                    ))}
                  </div>
                )}

                {viewMode === 'days' && (
                  <div className="space-y-2.5">
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-7 gap-1 text-center">
                        {WEEKDAYS_KH_SHORT.map((w, i) => (
                          <span
                            key={w}
                            className={`text-[10px] font-extrabold py-1 ${
                              i === 6 ? 'text-rose-500' : 'text-slate-500'
                            }`}
                          >
                            {w}
                          </span>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {calendarCells.map((dayNum, idx) => {
                          if (!dayNum) return <div key={`empty_${idx}`} className="h-9" />;
                          const cellIso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
                            dayNum
                          ).padStart(2, '0')}`;
                          const isSelected = cellIso === selectedIso;
                          const isToday = cellIso === todayIso;
                          const holidayEntry = showHolidayHints
                            ? monthHolidayMap.get(cellIso)
                            : undefined;
                          const isSundayCell = showHolidayHints && idx % 7 === 6;
                          const isHolidayCell = Boolean(holidayEntry);

                          let cellClass = 'text-slate-800 hover:bg-slate-100';
                          if (isSelected) {
                            cellClass = 'bg-indigo-600 text-white shadow-sm font-extrabold';
                          } else if (isHolidayCell) {
                            cellClass = isToday
                              ? 'border-2 border-indigo-400 text-amber-900 bg-amber-50 ring-1 ring-amber-300 hover:bg-amber-100/80'
                              : 'text-amber-800 bg-amber-50 ring-1 ring-amber-300 hover:bg-amber-100/80';
                          } else if (isSundayCell) {
                            cellClass = isToday
                              ? 'border-2 border-indigo-400 text-rose-600 bg-rose-50/70 hover:bg-rose-100/80'
                              : 'text-rose-600 bg-rose-50/70 hover:bg-rose-100/80';
                          } else if (isToday) {
                            cellClass = 'border-2 border-indigo-400 bg-indigo-50 text-indigo-900';
                          }

                          const cellTitle = holidayEntry
                            ? `${isSundayCell ? 'ថ្ងៃអាទិត្យ • ' : ''}${holidayEntry.label}`
                            : isSundayCell
                            ? 'ថ្ងៃអាទិត្យ (សម្រាកប្រចាំសប្តាហ៍)'
                            : undefined;

                          return (
                            <button
                              key={cellIso}
                              type="button"
                              title={cellTitle}
                              onClick={() => {
                                onChange(cellIso);
                                setOpen(false);
                              }}
                              className={`relative flex h-9 items-center justify-center rounded-xl text-xs font-bold transition ${cellClass}`}
                            >
                              <span>{dayNum}</span>
                              {showHolidayHints && (isHolidayCell || isSundayCell) && (
                                <span
                                  className={`absolute bottom-1 h-1 w-1 rounded-full ${
                                    isSelected
                                      ? 'bg-white'
                                      : isHolidayCell
                                      ? 'bg-amber-500'
                                      : 'bg-rose-400'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {showHolidayHints && (
                      <div className="space-y-2 border-t border-slate-100 pt-2.5">
                        {selectedDayOffInfo?.isDayOff && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 min-w-0">
                            <p className="font-extrabold break-words">
                              {selectedDayOffInfo.primaryLabel}
                            </p>
                            <p className="text-[10px] text-amber-800/90 mt-0.5 break-words">
                              ថ្ងៃកំពុងជ្រើស ({formatIsoDobToDmy(selectedDayOffInfo.iso)}) • មិនចាំបាច់ចុះវត្តមាន
                            </p>
                          </div>
                        )}

                        {monthHolidays.length > 0 ? (
                          <div className="space-y-1 min-w-0">
                            <p className="text-[10px] font-extrabold text-slate-500">
                              បុណ្យជាតិក្នុងខែ{KHMER_MONTH_NAMES[viewMonth]} ({monthHolidays.length} ថ្ងៃ)
                            </p>
                            <div className="space-y-1">
                              {monthHolidays.map((h) => {
                                const active = h.iso === selectedIso;
                                return (
                                  <button
                                    key={h.iso}
                                    type="button"
                                    onClick={() => {
                                      onChange(h.iso);
                                      setOpen(false);
                                    }}
                                    className={`flex w-full items-start gap-2 rounded-lg border px-2 py-1.5 text-left text-[10.5px] transition min-w-0 ${
                                      active
                                        ? 'border-indigo-400 bg-indigo-50 text-indigo-900'
                                        : 'border-amber-200/80 bg-amber-50/50 text-amber-950 hover:bg-amber-50'
                                    }`}
                                  >
                                    <span className="font-mono font-extrabold text-amber-800 shrink-0">
                                      {String(h.dayNum).padStart(2, '0')}
                                    </span>
                                    <span className="min-w-0 flex-1 font-semibold leading-snug break-words">
                                      {h.label}
                                      {h.isSunday && (
                                        <span className="ml-1 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-extrabold text-rose-700 whitespace-nowrap">
                                          អាទិត្យ
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <p className="text-[10px] text-slate-400">
                            គ្មានថ្ងៃបុណ្យជាតិក្នុងខែ{KHMER_MONTH_NAMES[viewMonth]} (សម្រាករៀងរាល់ថ្ងៃអាទិត្យ)
                          </p>
                        )}

                        {!viewYearHasLunar && (
                          <p className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] font-semibold text-slate-600 break-words">
                            {getLunarMissingNotice(viewYear)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="shrink-0 flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onChange(todayIso);
                      setOpen(false);
                    }}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800"
                  >
                    ថ្ងៃនេះ
                  </button>
                  {allowClear && selectedIso && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        setTextVal('');
                        setOpen(false);
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600"
                    >
                      សម្អាត
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-bold text-white"
                >
                  បិទ
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
