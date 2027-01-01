import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react';

/**
 * Shared reactive mobile breakpoint hook (`< 640px`) with resize listener
 * so popovers/menus adapt cleanly when rotating or resizing viewports.
 */
export function useIsMobile(breakpointPx = 640): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < breakpointPx : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobile(window.innerWidth < breakpointPx);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpointPx]);

  return isMobile;
}

interface CompactAccordionProps {
  title: string;
  summary?: string;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (next: boolean) => void;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Slim collapsible section for Print Studio sidebars.
 * Saves vertical space by keeping advanced groups collapsed with a concise live summary.
 */
export const CompactAccordion: React.FC<CompactAccordionProps> = ({
  title,
  summary,
  icon,
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
  rightSlot,
  children,
  className = '',
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (onToggle) onToggle(next);
    else setInternalOpen(next);
  };

  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-white overflow-hidden ${className}`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggle();
          }
        }}
        className="w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-slate-50/75 hover:bg-slate-100/80 cursor-pointer select-none transition"
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}
          {icon && <span className="shrink-0 text-indigo-600">{icon}</span>}
          <span className="text-[11px] font-extrabold text-slate-800 truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {summary && !isOpen && (
            <span className="text-[9.5px] font-bold text-slate-500 truncate max-w-[96px]">
              {summary}
            </span>
          )}
          {rightSlot && (
            <div onClick={(e) => e.stopPropagation()} className="flex items-center">
              {rightSlot}
            </div>
          )}
        </div>
      </div>
      {isOpen && (
        <div className="p-2 space-y-2 border-t border-slate-100 bg-white">{children}</div>
      )}
    </div>
  );
};

export interface CompactSelectOption {
  value: string;
  label: string;
  subLabel?: string;
  swatch?: string;
  disabled?: boolean;
}

interface CompactSelectMenuProps {
  value: string;
  options: CompactSelectOption[];
  onChange: (value: string) => void;
  title?: string;
  prefix?: string;
  className?: string;
  buttonClassName?: string;
}

/**
 * Mobile-safe compact dropdown menu (uses .ks-picker-backdrop z-[65] bottom sheet on <640px,
 * clamped fixed popover on desktop) per AGENTS.md — never uses browser-native <select>.
 */
export const CompactSelectMenu: React.FC<CompactSelectMenuProps> = ({
  value,
  options,
  onChange,
  title,
  prefix,
  className = '',
  buttonClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top: number; width: number }>({
    left: 16,
    top: 120,
    width: 220,
  });

  const current = options.find((o) => o.value === value) || options[0];
  const isMobile = useIsMobile(640);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const handleOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const w = Math.max(180, Math.min(260, r.width + 56));
    const estH = Math.min(300, options.length * 36 + 24);
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left));
    const fitsBelow = r.bottom + 4 + estH <= window.innerHeight - 8;
    const top = fitsBelow
      ? Math.max(8, r.bottom + 4)
      : Math.max(8, Math.min(window.innerHeight - estH - 8, r.top - estH - 4));
    setAnchor({ left, top, width: w });
    setOpen(true);
  };

  const listBody = (
    <div className="p-1.5 space-y-0.5 max-h-[55dvh] sm:max-h-[280px] overflow-y-auto">
      {title && (
        <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-slate-100 mb-1 sm:hidden">
          <span className="text-xs font-extrabold text-slate-900 truncate">{title}</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
            aria-label="បិទ"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.disabled}
            onClick={(e) => {
              e.stopPropagation();
              onChange(opt.value);
              setOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition disabled:opacity-40 ${
              active
                ? 'bg-indigo-50 text-indigo-900 font-extrabold'
                : 'text-slate-700 hover:bg-slate-50 font-semibold'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {opt.swatch && (
                <span
                  className="h-3.5 w-3.5 rounded border border-slate-200 shrink-0"
                  style={{ backgroundColor: opt.swatch }}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] truncate">{opt.label}</p>
                {opt.subLabel && (
                  <p className="text-[9.5px] text-slate-500 truncate">{opt.subLabel}</p>
                )}
              </div>
            </div>
            {active && <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className={`min-w-0 ${className}`}>
      <button
        type="button"
        onClick={handleOpen}
        aria-expanded={open}
        className={`w-full inline-flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2 h-7 text-[11px] font-bold text-slate-800 transition min-w-0 ${buttonClassName}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 whitespace-nowrap">
          {current?.swatch && (
            <span
              className="h-3 w-3 rounded border border-slate-200 shrink-0"
              style={{ backgroundColor: current.swatch }}
            />
          )}
          <span className="truncate">
            {prefix ? `${prefix}: ` : ''}
            {current?.label || value}
          </span>
        </span>
        <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="ks-picker-backdrop no-print"
              data-ks-keep-edit="1"
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div className="ks-modal-sheet max-w-sm rounded-t-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
                {listBody}
              </div>
            </div>
          ) : (
            <div
              className="fixed inset-0 z-[65] no-print"
              data-ks-keep-edit="1"
              onClick={() => setOpen(false)}
            >
              <div
                data-ks-keep-edit="1"
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${anchor.left}px`,
                  top: `${anchor.top}px`,
                  width: `${anchor.width}px`,
                }}
                className="fixed rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden"
              >
                {listBody}
              </div>
            </div>
          ),
          document.body
        )}
    </div>
  );
};
