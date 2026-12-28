import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface FileDropZoneProps {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  accept?: string;
  multiple?: boolean;
  className?: string;
  activeOverlayLabel?: string;
  /** Render the wrapper purely as a drop target around existing content with an overlay on dragover. */
  overlayMode?: boolean;
  children: React.ReactNode;
}

function fileMatchesAccept(file: File, accept?: string): boolean {
  if (!accept || !accept.trim()) return true;
  const tokens = accept
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const mime = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();

  return tokens.some((tok) => {
    if (tok === '*/*') return true;
    if (tok.startsWith('.')) return name.endsWith(tok);
    if (tok.endsWith('/*')) return mime.startsWith(tok.slice(0, -1));
    return mime === tok;
  });
}

/**
 * Reusable mobile-safe Drag & Drop wrapper.
 * Uses a drag-depth counter to prevent border flickering when dragging over child elements.
 */
export const FileDropZone: React.FC<FileDropZoneProps> = ({
  onFiles,
  disabled = false,
  accept,
  multiple = false,
  className = '',
  activeOverlayLabel = 'ទម្លាក់ឯកសារទីនេះ',
  overlayMode = false,
  children,
}) => {
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);

  const hasDraggedFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types || []).includes('Files');

  const handleDragEnter = (e: React.DragEvent) => {
    if (disabled || !hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    if (!isDragging) setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (disabled || !hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (disabled || !hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length === 0) return;

    const filtered = accept
      ? dropped.filter((f) => fileMatchesAccept(f, accept) || (accept.includes('image/*') && f.type === ''))
      : dropped;
    if (filtered.length === 0) return;

    onFiles(multiple ? filtered : [filtered[0]]);
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative min-w-0 max-w-full ${className}`}
    >
      {children}
      {isDragging && overlayMode && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-indigo-500 bg-indigo-50/90 px-3 text-center text-indigo-700 backdrop-blur-[1px]">
          <Upload className="h-6 w-6" />
          <span className="text-xs font-extrabold">{activeOverlayLabel}</span>
        </div>
      )}
    </div>
  );
};
