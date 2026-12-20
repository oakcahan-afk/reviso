import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { HierarchyError, updateNode } from '../../db/hierarchy';
import {
  getAncestors,
  getChildren,
  getNodeEffectiveState,
  type NodeIndex,
} from '../../engine/hierarchy';
import type { HierarchyNode } from '../../types';

export interface ProgramTreeProps {
  index: NodeIndex;
  selectedId: string | null;
  showArchived: boolean;
  onSelect: (id: string | null) => void;
}

export function ProgramTree({
  index,
  selectedId,
  showArchived,
  onSelect,
}: ProgramTreeProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [lastAutoKey, setLastAutoKey] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const settledRef = useRef(false);

  const ancestorIds = useMemo(() => {
    if (!selectedId || !index.byId.has(selectedId)) return [];
    return getAncestors(index, selectedId).map((node) => node.id);
  }, [index, selectedId]);

  const autoKey = selectedId ? `${selectedId}:${ancestorIds.join(',')}` : '';
  if (autoKey !== lastAutoKey) {
    setLastAutoKey(autoKey);
    if (ancestorIds.length > 0) {
      let changed = false;
      const next = new Set(expandedIds);
      for (const id of ancestorIds) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      if (changed) {
        setExpandedIds(next);
      }
    }
  }

  useEffect(() => {
    if (editingId !== null && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const startEditing = (node: HierarchyNode) => {
    settledRef.current = false;
    setRenameError(null);
    setDraft(node.name);
    setEditingId(node.id);
  };

  const cancelEditing = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    setEditingId(null);
  };

  const commitEditing = (node: HierarchyNode) => {
    if (settledRef.current) return;
    settledRef.current = true;
    const trimmed = draft.trim();
    setEditingId(null);
    if (trimmed.length === 0 || trimmed === node.name) {
      return;
    }
    setRenameError(null);
    void updateNode(node.id, { name: trimmed }).catch((err: unknown) => {
      setRenameError(
        err instanceof HierarchyError
          ? err.message
          : 'Impossible de renommer cet élément.',
      );
    });
  };

  const getVisibleChildren = (parentId: string | null): HierarchyNode[] => {
    const children = getChildren(index, parentId);
    if (showArchived) return children;
    return children.filter((child) => {
      const state = getNodeEffectiveState(index, child.id);
      return !state.archived && !state.archivedInherited;
    });
  };

  const allRoots = getChildren(index, null);
  const visibleRoots = getVisibleChildren(null);
  const hasHiddenArchivedRoots =
    !showArchived && allRoots.length > visibleRoots.length;

  const renderNodes = (nodes: HierarchyNode[], depth: number) => (
    <ul className="space-y-0.5">
      {nodes.map((node) => {
        const children = getVisibleChildren(node.id);
        const hasChildren = children.length > 0;
        const isExpanded = hasChildren && expandedIds.has(node.id);
        const isSelected = selectedId === node.id;
        const isEditing = editingId === node.id;
        const state = getNodeEffectiveState(index, node.id);
        const isArchived = state.archived || state.archivedInherited;
        const isPaused = state.paused || state.pausedInherited;
        const isDimmed = isArchived || isPaused;

        return (
          <li key={node.id}>
            <div
              className={`flex min-w-0 items-center gap-1 rounded-lg py-1 pr-2 text-sm transition-colors ${
                isSelected
                  ? 'bg-neutral-200/75 text-neutral-950 dark:bg-neutral-800 dark:text-neutral-50'
                  : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800/60 dark:hover:text-neutral-100'
              }`}
              style={{ paddingLeft: `${depth * 14 + 6}px` }}
            >
              {hasChildren ? (
                <button
                  type="button"
                  aria-label={`${isExpanded ? 'Replier' : 'Déplier'} ${node.name}`}
                  aria-expanded={isExpanded}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleExpand(node.id);
                  }}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}

              {isEditing ? (
                <input
                  ref={inputRef}
                  type="text"
                  aria-label={`Renommer ${node.name}`}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      event.stopPropagation();
                      commitEditing(node);
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      cancelEditing();
                    }
                  }}
                  onBlur={() => commitEditing(node)}
                  className="min-w-0 flex-1 rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-sm text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100"
                />
              ) : (
                <div
                  className={`flex min-w-0 flex-1 items-center gap-1.5 ${
                    isDimmed ? 'opacity-60' : ''
                  }`}
                >
                  <button
                    type="button"
                    aria-current={isSelected ? 'page' : undefined}
                    onClick={() => onSelect(node.id)}
                    onDoubleClick={(event) => {
                      event.stopPropagation();
                      startEditing(node);
                    }}
                    className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                      isSelected ? 'font-medium' : 'font-normal'
                    }`}
                  >
                    {node.type === 'subject' && node.color && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: node.color }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{node.name}</span>
                  </button>
                  {isArchived && (
                    <span className="shrink-0 rounded bg-neutral-100 px-1 py-0.5 text-[10px] font-medium leading-none text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                      Archivé
                    </span>
                  )}
                  {isPaused && (
                    <span className="shrink-0 rounded bg-amber-50 px-1 py-0.5 text-[10px] font-medium leading-none text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                      En pause
                    </span>
                  )}
                </div>
              )}
            </div>

            {isExpanded && renderNodes(children, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav aria-label="Arborescence du programme" className="space-y-2">
      {renameError && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          {renameError}
        </p>
      )}

      {visibleRoots.length === 0 ? (
        <p className="px-2 py-3 text-xs text-neutral-500 dark:text-neutral-400">
          {hasHiddenArchivedRoots
            ? 'Toutes les années sont archivées.'
            : 'Aucune année.'}
        </p>
      ) : (
        renderNodes(visibleRoots, 0)
      )}
    </nav>
  );
}
