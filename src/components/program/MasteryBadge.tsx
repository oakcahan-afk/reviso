import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import {
  MASTERY_LEVELS,
  type MasteryLevel,
  type MasteryMeta,
  type NodeMasteryStats,
} from '../../engine/mastery';

export interface MasteryBadgeProps {
  stats: NodeMasteryStats;
  size?: 'sm' | 'md';
}

export interface MasteryPickerProps {
  nodeId: string;
  stats: NodeMasteryStats;
  onSelect: (level: MasteryLevel | null) => Promise<void>;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
}

function getMasteryMeta(level: MasteryLevel): MasteryMeta {
  return MASTERY_LEVELS[level] ?? MASTERY_LEVELS[0];
}

export function MasteryBadge({ stats, size = 'md' }: MasteryBadgeProps) {
  const meta = getMasteryMeta(stats.level);
  const autoMeta = getMasteryMeta(stats.autoLevel);
  const sizeClass =
    size === 'sm' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs';

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 rounded-md font-medium ${meta.badgeClass} ${sizeClass}`}
      >
        <span className="tabular-nums">{meta.level}</span>
        <span aria-hidden="true">·</span>
        <span>{meta.label}</span>
      </span>
      {stats.isManual && (
        <span
          title={`Note manuelle (calcul auto : ${autoMeta.level} — ${autoMeta.label})`}
          className="rounded bg-neutral-200/80 px-1.5 py-0.5 text-[10px] font-medium text-neutral-700 dark:bg-neutral-700/80 dark:text-neutral-200"
        >
          Manuel
        </span>
      )}
    </span>
  );
}

export function MasteryPicker({
  nodeId,
  stats,
  onSelect,
  size = 'md',
  align = 'left',
}: MasteryPickerProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (
      triggerRect.bottom < 0 ||
      triggerRect.top > viewportHeight ||
      triggerRect.right < 0 ||
      triggerRect.left > viewportWidth
    ) {
      setOpen(false);
      return;
    }

    const popoverEl = popoverRef.current;
    const popoverRect = popoverEl?.getBoundingClientRect();
    const popoverWidth =
      popoverRect && popoverRect.width > 0 ? popoverRect.width : 232;
    const popoverHeight =
      popoverRect && popoverRect.height > 0
        ? popoverRect.height
        : stats.isManual
          ? 272
          : 232;

    const margin = 8;
    const gap = 4;
    const belowTop = triggerRect.bottom + gap;
    const aboveTop = triggerRect.top - gap - popoverHeight;

    let top: number;
    if (
      belowTop + popoverHeight > viewportHeight - margin &&
      aboveTop >= margin
    ) {
      top = aboveTop;
    } else {
      top = Math.max(
        margin,
        Math.min(belowTop, Math.max(margin, viewportHeight - popoverHeight - margin)),
      );
    }

    const rawLeft =
      align === 'right' ? triggerRect.right - popoverWidth : triggerRect.left;
    const left = Math.max(
      margin,
      Math.min(rawLeft, Math.max(margin, viewportWidth - popoverWidth - margin)),
    );

    setPosition({ top, left });
  }, [align, stats.isManual]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const inTrigger = containerRef.current?.contains(target) ?? false;
      const inPopover = popoverRef.current?.contains(target) ?? false;
      if (!inTrigger && !inPopover) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    const handleViewportChange = () => {
      updatePosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updatePosition]);

  const autoMeta = getMasteryMeta(stats.autoLevel);

  const handleSelect = async (level: MasteryLevel | null) => {
    if (busy) return;
    setBusy(true);
    try {
      await onSelect(level);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const popover =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choisir le niveau de maîtrise"
            style={{ top: `${position.top}px`, left: `${position.left}px` }}
            onClick={(event) => event.stopPropagation()}
            className="fixed z-50 min-w-[230px] rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="mb-1 flex items-center gap-1.5 border-b border-neutral-100 px-2 py-1 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${autoMeta.dotClass}`}
                aria-hidden="true"
              />
              <span>
                Auto : {autoMeta.level} — {autoMeta.label}
              </span>
            </div>

            <div className="space-y-0.5">
              {MASTERY_LEVELS.map((meta) => {
                const isSelected = stats.level === meta.level;
                return (
                  <button
                    key={meta.level}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={busy}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleSelect(meta.level);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-neutral-100 disabled:opacity-60 dark:hover:bg-neutral-800 ${
                      isSelected
                        ? 'bg-neutral-100/80 font-semibold text-neutral-950 dark:bg-neutral-800/80 dark:text-neutral-50'
                        : 'text-neutral-700 dark:text-neutral-200'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`}
                        aria-hidden="true"
                      />
                      <span>
                        {meta.level} — {meta.label}
                      </span>
                    </span>
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-300"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {stats.isManual && (
              <>
                <div className="my-1 h-px bg-neutral-100 dark:bg-neutral-800" />
                <button
                  type="button"
                  disabled={busy}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleSelect(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-60 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Revenir en auto</span>
                </button>
              </>
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      ref={containerRef}
      data-node-id={nodeId}
      className="relative inline-block"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title="Modifier le niveau de maîtrise"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="inline-flex items-center gap-1 rounded-lg p-0.5 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:hover:bg-neutral-800"
      >
        <MasteryBadge stats={stats} size={size} />
        <ChevronDown
          className="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500"
          aria-hidden="true"
        />
      </button>

      {popover}
    </div>
  );
}
