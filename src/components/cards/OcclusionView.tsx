import { forwardRef, useImperativeHandle, useState } from 'react';
import { Eye } from 'lucide-react';
import type { Card, MediaItem } from '../../types';
import { MathText } from '../common/MathText';

export interface OcclusionViewHandle {
  triggerPrimaryAction: () => boolean;
}

export interface OcclusionViewProps {
  card: Card;
  mediaMap: Map<string, MediaItem>;
  revealed: boolean;
  onRevealChange: (next: boolean) => void;
}

export const OcclusionView = forwardRef<
  OcclusionViewHandle,
  OcclusionViewProps
>(function OcclusionView({ card, mediaMap, revealed, onRevealChange }, ref) {
  const rects = card.occlusionRects ?? [];
  const mode = card.occlusionMode ?? 'one_by_one';
  const image = card.occlusionImageId
    ? mediaMap.get(card.occlusionImageId)
    : undefined;

  const [revealedIds, setRevealedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [prevRevealed, setPrevRevealed] = useState(revealed);
  if (prevRevealed !== revealed) {
    setPrevRevealed(revealed);
    if (!revealed) {
      setRevealedIds(new Set());
    }
  }

  const isRectRevealed = (id: string): boolean =>
    revealed || revealedIds.has(id);

  const activeIndex = rects.findIndex((rect) => !isRectRevealed(rect.id));
  const allRevealed = revealed || activeIndex === -1;

  const revealAll = () => {
    setRevealedIds(new Set(rects.map((rect) => rect.id)));
    onRevealChange(true);
  };

  const revealRect = (rectId: string) => {
    if (mode === 'all_at_once') {
      revealAll();
      return;
    }
    if (revealedIds.has(rectId)) return;
    const next = new Set(revealedIds);
    next.add(rectId);
    setRevealedIds(next);
    if (rects.every((rect) => next.has(rect.id))) {
      onRevealChange(true);
    }
  };

  const revealNext = () => {
    const nextRect = rects[activeIndex];
    if (!nextRect) return;
    revealRect(nextRect.id);
  };

  useImperativeHandle(ref, () => ({
    triggerPrimaryAction: () => {
      if (rects.length === 0 || allRevealed) return false;
      if (mode === 'one_by_one') {
        revealNext();
      } else {
        revealAll();
      }
      return true;
    },
  }));

  const revealedLabeledRects = rects
    .map((rect, idx) => ({ rect, idx }))
    .filter(({ rect }) => isRectRevealed(rect.id) && Boolean(rect.label));

  return (
    <div className="space-y-4">
      {card.front && (
        <div className="text-base leading-relaxed text-neutral-900 dark:text-neutral-100">
          <MathText text={card.front} />
        </div>
      )}

      {!image ? (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900/50 dark:text-neutral-400">
          Image d’occlusion introuvable.
        </div>
      ) : (
        <div className="relative inline-block w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950">
          <img
            src={image.dataUrl}
            alt="Schéma d’occlusion"
            className="block h-auto w-full select-none"
            draggable={false}
          />
          {rects.map((rect, idx) => {
            const shown = isRectRevealed(rect.id);
            const isActive = mode === 'one_by_one' && idx === activeIndex;
            const rectStyle = {
              left: `${rect.x}%`,
              top: `${rect.y}%`,
              width: `${rect.width}%`,
              height: `${rect.height}%`,
            };

            if (shown) {
              return (
                <div
                  key={rect.id}
                  style={rectStyle}
                  aria-hidden="true"
                  className="pointer-events-none absolute rounded-md border-2 border-emerald-500/80 bg-emerald-500/10"
                />
              );
            }

            return (
              <button
                key={rect.id}
                type="button"
                style={rectStyle}
                aria-label={
                  mode === 'one_by_one'
                    ? `Révéler le cache ${idx + 1}`
                    : `Cache ${idx + 1} — tout révéler`
                }
                onClick={() => revealRect(rect.id)}
                className={`absolute flex items-center justify-center rounded-md border-2 text-xs font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                  isActive
                    ? 'border-sky-400 bg-sky-600 text-white ring-2 ring-sky-400/60 hover:bg-sky-700 focus-visible:ring-sky-500'
                    : 'border-neutral-600 bg-neutral-800 text-neutral-100 hover:bg-neutral-700 focus-visible:ring-neutral-400'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      )}

      {revealedLabeledRects.length > 0 && (
        <ul className="space-y-1.5 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 text-sm dark:border-neutral-800 dark:bg-neutral-900/60">
          {revealedLabeledRects.map(({ rect, idx }) => (
            <li
              key={rect.id}
              className="flex items-start gap-2 text-neutral-800 dark:text-neutral-200"
            >
              <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-emerald-100 px-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                {idx + 1}
              </span>
              <MathText text={rect.label ?? ''} />
            </li>
          ))}
        </ul>
      )}

      {!allRevealed && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {mode === 'one_by_one' && (
            <button
              type="button"
              onClick={revealNext}
              className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              Révéler le cache suivant
            </button>
          )}
          <button
            type="button"
            onClick={revealAll}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-900 ${
              mode === 'all_at_once'
                ? 'bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200'
                : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
            }`}
          >
            Tout révéler
          </button>
        </div>
      )}
    </div>
  );
});
