import type { ButtonHTMLAttributes, CSSProperties } from 'react';
import { Archive, GripVertical, Play } from 'lucide-react';
import type { NodeEffectiveState } from '../../engine/hierarchy';
import type { NodeMasteryStats } from '../../engine/mastery';
import type { HierarchyNode, NodeType } from '../../types';
import { Switch } from '../common/Switch';
import { MasteryBadge } from './MasteryBadge';
import { NodeActionsMenu } from './NodeActionsMenu';
import { formatChildCount, formatExamDate } from './labels';

export interface NodeRowProps {
  node: HierarchyNode;
  childCount: number;
  childType: NodeType | null;
  state: NodeEffectiveState;
  onNavigate: (id: string) => void;
  onToggleSeenInClass: (node: HierarchyNode, next: boolean) => void;
  onRename: (node: HierarchyNode) => void;
  onColor: (node: HierarchyNode) => void;
  onExamDate: (node: HierarchyNode) => void;
  onToggleArchive: (node: HierarchyNode) => void;
  onDelete: (node: HierarchyNode) => void;
  dueCount?: number;
  annaleCount?: number;
  mastery?: NodeMasteryStats;
  onReview?: (node: HierarchyNode) => void;
  onGradingScale?: (node: HierarchyNode) => void;
  rowRef?: (element: HTMLElement | null) => void;
  rowStyle?: CSSProperties;
  isDragging?: boolean;
  dragHandleProps?: ButtonHTMLAttributes<HTMLButtonElement>;
}

export function NodeRow({
  node,
  childCount,
  childType,
  state,
  onNavigate,
  onToggleSeenInClass,
  onRename,
  onColor,
  onExamDate,
  onToggleArchive,
  onDelete,
  dueCount,
  annaleCount = 0,
  mastery,
  onReview,
  onGradingScale,
  rowRef,
  rowStyle,
  isDragging = false,
  dragHandleProps,
}: NodeRowProps) {
  const isArchived = state.archived || state.archivedInherited;
  const isPaused = state.paused || state.pausedInherited;
  const isDimmed = isArchived || isPaused;
  const isPauseable = node.type === 'chapter' || node.type === 'subchapter';
  const showExamDate =
    (node.type === 'semester' || node.type === 'subject') &&
    Boolean(node.examDate);
  const isReviewableLevel =
    node.type === 'subject' ||
    node.type === 'chapter' ||
    node.type === 'subchapter';
  const showAnnaleBadge = isReviewableLevel && annaleCount > 0;
  const showReviewButton =
    isReviewableLevel && !isArchived && onReview !== undefined;
  const reviewCount = dueCount ?? 0;

  return (
    <div
      ref={rowRef}
      style={rowStyle}
      data-node-row=""
      onClick={() => onNavigate(node.id)}
      className={`group relative flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors has-[[aria-expanded="true"]]:z-30 ${
        isDragging ? 'z-20 shadow-md ' : ''
      }${
        isDimmed
          ? 'border-neutral-200/60 bg-neutral-50/70 hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-800/70 dark:bg-neutral-900/30 dark:hover:border-neutral-700 dark:hover:bg-neutral-900/60'
          : 'border-neutral-200/80 bg-white hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-700 dark:hover:bg-neutral-900'
      }`}
    >
      {dragHandleProps && (
        <button
          type="button"
          {...dragHandleProps}
          aria-label={`Réorganiser ${node.name}`}
          onClick={(event) => {
            event.stopPropagation();
            dragHandleProps.onClick?.(event);
          }}
          className="-ml-1 shrink-0 cursor-grab touch-none rounded p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 active:cursor-grabbing dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-300"
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      <div
        data-node-content=""
        className={`min-w-0 flex-1 space-y-1 ${isDimmed ? 'opacity-60' : ''}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {node.type === 'subject' && node.color && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: node.color }}
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onNavigate(node.id);
            }}
            className="truncate text-left text-sm font-medium text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:rounded dark:text-neutral-100"
          >
            {node.name}
          </button>
        </div>

        {(childCount > 0 ||
          showExamDate ||
          showAnnaleBadge ||
          mastery !== undefined ||
          isArchived ||
          isPaused) && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
            {childType !== null && childCount > 0 && (
              <span>{formatChildCount(childType, childCount)}</span>
            )}
            {mastery !== undefined && (
              <MasteryBadge stats={mastery} size="sm" />
            )}
            {showExamDate && node.examDate && (
              <span
                title={node.examDate}
                className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
              >
                {formatExamDate(node.examDate)}
              </span>
            )}
            {showAnnaleBadge && (
              <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                Tombé {annaleCount}×
              </span>
            )}
            {isArchived && (
              <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                <Archive className="h-3 w-3" aria-hidden="true" />
                Archivé
              </span>
            )}
            {isPaused && (
              <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                En pause
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {showReviewButton && (
          <button
            type="button"
            disabled={reviewCount === 0}
            onClick={(event) => {
              event.stopPropagation();
              onReview(node);
            }}
            title={
              reviewCount === 0
                ? "Aucune carte à réviser aujourd'hui"
                : `Réviser ${node.name} (${reviewCount})`
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <Play className="h-3 w-3" aria-hidden="true" />
            <span>Réviser</span>{' '}
            <span className="rounded bg-neutral-100 px-1 py-0.5 text-[11px] tabular-nums text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
              ({reviewCount})
            </span>
          </button>
        )}
        {isPauseable && (
          <Switch
            label="Vu en cours"
            checked={node.seenInClass}
            onChange={(next) => onToggleSeenInClass(node, next)}
            className={isDimmed ? 'opacity-60' : undefined}
          />
        )}
        <NodeActionsMenu
          node={node}
          onRename={() => onRename(node)}
          onColor={node.type === 'subject' ? () => onColor(node) : undefined}
          onExamDate={
            node.type === 'semester' || node.type === 'subject'
              ? () => onExamDate(node)
              : undefined
          }
          onGradingScale={
            node.type === 'subject' && onGradingScale !== undefined
              ? () => onGradingScale(node)
              : undefined
          }
          onToggleArchive={() => onToggleArchive(node)}
          onDelete={() => onDelete(node)}
        />
      </div>
    </div>
  );
}
