import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  MoreHorizontal,
  Palette,
  Pencil,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { HierarchyNode } from '../../types';

export interface NodeActionsMenuProps {
  node: HierarchyNode;
  onRename: () => void;
  onColor?: () => void;
  onExamDate?: () => void;
  onGradingScale?: () => void;
  onToggleArchive: () => void;
  onDelete: () => void;
}

export function NodeActionsMenu({
  node,
  onRename,
  onColor,
  onExamDate,
  onGradingScale,
  onToggleArchive,
  onDelete,
}: NodeActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const runAction = (callback: () => void) => (event: React.MouseEvent) => {
    event.stopPropagation();
    setOpen(false);
    callback();
  };

  const canSetColor = node.type === 'subject' && onColor !== undefined;
  const canSetExamDate =
    (node.type === 'semester' || node.type === 'subject') &&
    onExamDate !== undefined;
  const canSetGradingScale =
    node.type === 'subject' && onGradingScale !== undefined;

  return (
    <div
      ref={containerRef}
      className="relative"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={`Actions pour ${node.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 min-w-[176px] rounded-xl border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
        >
          <button
            type="button"
            role="menuitem"
            onClick={runAction(onRename)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <Pencil className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
            Renommer
          </button>

          {canSetColor && (
            <button
              type="button"
              role="menuitem"
              onClick={runAction(onColor)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Palette className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
              Couleur
            </button>
          )}

          {canSetExamDate && (
            <button
              type="button"
              role="menuitem"
              onClick={runAction(onExamDate)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Calendar className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
              Date d'examen
            </button>
          )}

          {canSetGradingScale && (
            <button
              type="button"
              role="menuitem"
              onClick={runAction(onGradingScale)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <SlidersHorizontal
                className="h-3.5 w-3.5 text-neutral-400"
                aria-hidden="true"
              />
              Barème QCM
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={runAction(onToggleArchive)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            {node.archived ? (
              <ArchiveRestore className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
            ) : (
              <Archive className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
            )}
            {node.archived ? 'Désarchiver' : 'Archiver'}
          </button>

          <div className="my-1 h-px bg-neutral-100 dark:bg-neutral-800" />

          <button
            type="button"
            role="menuitem"
            onClick={runAction(onDelete)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Supprimer
          </button>
        </div>
      )}
    </div>
  );
}
