import React from 'react';
import { StudentNote } from '../types';
import { getNoteDisplayLabel, getNoteTagMeta } from '../utils/studentNotes';

interface StudentNoteTagBadgeProps {
  note: Pick<StudentNote, 'tagKey' | 'customTag'>;
  count?: number;
  size?: 'xs' | 'sm';
  maxLabelWidthClass?: string;
  title?: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * Unified Student Assessment Tag Badge (Single Source of Truth UI).
 * Always includes `no-print`, `min-w-0`, and `truncate` so badges look identical
 * across Students, Seating Chart, Student Picker, Attendance, and Notes Modal.
 */
export const StudentNoteTagBadge: React.FC<StudentNoteTagBadgeProps> = ({
  note,
  count,
  size = 'sm',
  maxLabelWidthClass = 'max-w-[110px]',
  title,
  className = '',
  onClick,
}) => {
  const meta = getNoteTagMeta(note.tagKey);
  const label = getNoteDisplayLabel(note);
  const sizeCls =
    size === 'xs'
      ? 'px-1.5 py-0 text-[8.5px] leading-4 gap-1'
      : 'px-2 py-0.5 text-[10px] leading-tight gap-1';
  const dotCls = size === 'xs' ? 'h-1.5 w-1.5' : 'h-1.5 w-1.5';
  const baseCls = `no-print inline-flex items-center rounded-full border font-bold min-w-0 max-w-full shrink-0 ${sizeCls} ${meta.badgeClass} ${className}`;
  const content = (
    <>
      <span className={`rounded-full shrink-0 ${dotCls} ${meta.dotClass}`} />
      <span className={`truncate ${maxLabelWidthClass}`}>{label}</span>
      {typeof count === 'number' && count > 1 && (
        <span className="opacity-70 shrink-0 tabular-nums">({count})</span>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || `${label}${typeof count === 'number' ? ` (${count})` : ''}`}
        className={`${baseCls} hover:opacity-90 active:scale-[0.98] transition cursor-pointer`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      title={title || `${label}${typeof count === 'number' ? ` (${count})` : ''}`}
      className={baseCls}
    >
      {content}
    </span>
  );
};
