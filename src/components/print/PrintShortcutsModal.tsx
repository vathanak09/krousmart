import React from 'react';
import { createPortal } from 'react-dom';
import { Keyboard, X } from 'lucide-react';

interface PrintShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl / Cmd + Z', desc: 'ត្រឡប់ក្រោយ (Undo)' },
  { keys: 'Ctrl / Cmd + Y / Shift + Z', desc: 'ធ្វើឡើងវិញ (Redo)' },
  { keys: 'Ctrl / Cmd + D', desc: 'ចម្លង TextBox / រូបភាព R2 / ក្រាប' },
  { keys: 'Delete / Backspace', desc: 'លុបធាតុដែលបានជ្រើស' },
  { keys: '← ↑ → ↓', desc: 'រំកិលធាតុបន្តិចម្ដងៗ (Nudge)' },
  { keys: 'Shift + ← ↑ → ↓', desc: 'រំកិលលឿន (ជំហានធំ)' },
  { keys: 'Ctrl + Alt + T', desc: 'បើក / កំណត់រចនាប័ទ្មតារាង (Table Theme)' },
  { keys: 'Escape', desc: 'បិទ Menu / Dropdown ឬ ដកការជ្រើស' },
  { keys: '?', desc: 'បើកផ្ទាំងផ្លូវកាត់ក្ដារចុចនេះ' },
];

export const PrintShortcutsModal: React.FC<PrintShortcutsModalProps> = ({ open, onClose }) => {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="ks-modal-backdrop no-print"
      data-ks-keep-edit="1"
      role="dialog"
      aria-modal="true"
      aria-label="ផ្លូវកាត់ក្ដារចុច"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ks-modal-sheet max-w-md rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
              <Keyboard className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-extrabold text-slate-900 truncate">
              ផ្លូវកាត់ក្ដារចុច (Shortcuts)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="បិទ"
            className="rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between gap-3 px-3 py-2 bg-white hover:bg-slate-50/70"
            >
              <span className="text-[11px] font-semibold text-slate-700 min-w-0">{s.desc}</span>
              <kbd className="shrink-0 rounded-lg border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-800 font-mono">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-indigo-700"
          >
            យល់ព្រម
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
