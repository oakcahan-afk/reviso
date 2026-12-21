import { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { ChevronRight, Eye } from 'lucide-react';
import type { Card, MediaItem } from '../../types';
import { MathText } from '../common/MathText';
import { CardMediaGallery } from './CardMediaGallery';

export interface GuidedViewHandle {
  triggerPrimaryAction: () => boolean;
}

export interface GuidedViewProps {
  card: Card;
  mediaMap: Map<string, MediaItem>;
  revealed: boolean;
  onRevealChange: (next: boolean) => void;
}

export const GuidedView = forwardRef<GuidedViewHandle, GuidedViewProps>(
  function GuidedView({ card, mediaMap, revealed, onRevealChange }, ref) {
  const steps = useMemo(
    () => [...(card.guidedSteps ?? [])].sort((a, b) => a.order - b.order),
    [card.guidedSteps],
  );

  const hasFinalBack = Boolean(
    card.back || (card.backMediaIds && card.backMediaIds.length > 0),
  );

  const [unlockedCount, setUnlockedCount] = useState(0);
  const [prevRevealed, setPrevRevealed] = useState(revealed);
  if (prevRevealed !== revealed) {
    setPrevRevealed(revealed);
    if (!revealed) {
      setUnlockedCount(0);
    }
  }

  const effectiveUnlocked = revealed ? steps.length : unlockedCount;
  const visibleSteps = steps.slice(0, effectiveUnlocked);

  const revealNextStep = () => {
    const next = Math.min(steps.length, unlockedCount + 1);
    setUnlockedCount(next);
    if (next >= steps.length && !hasFinalBack) {
      onRevealChange(true);
    }
  };

  const revealAll = () => {
    setUnlockedCount(steps.length);
    onRevealChange(true);
  };

  useImperativeHandle(ref, () => ({
    triggerPrimaryAction: () => {
      if (revealed) return false;
      if (unlockedCount < steps.length) {
        revealNextStep();
      } else {
        revealAll();
      }
      return true;
    },
  }));

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        {card.front && (
          <div className="text-base leading-relaxed text-neutral-900 dark:text-neutral-100">
            <MathText text={card.front} />
          </div>
        )}
        <CardMediaGallery
          mediaIds={card.frontMediaIds}
          mediaMap={mediaMap}
          altPrefix="Illustration de l’énoncé"
        />
      </div>

      {steps.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {effectiveUnlocked} / {steps.length}{' '}
            {steps.length > 1 ? 'étapes révélées' : 'étape révélée'}
          </p>

          {visibleSteps.map((step, idx) => (
            <div
              key={step.id}
              data-testid={`guided-step-${idx}`}
              className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/60"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Étape {idx + 1}
              </p>
              {step.prompt && (
                <div className="text-sm font-medium leading-relaxed text-neutral-800 dark:text-neutral-200">
                  <MathText text={step.prompt} />
                </div>
              )}
              {step.solution && (
                <div className="border-t border-neutral-200/80 pt-2 text-sm leading-relaxed text-neutral-900 dark:border-neutral-800 dark:text-neutral-100">
                  <MathText text={step.solution} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!revealed && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {unlockedCount < steps.length ? (
            <>
              <button
                type="button"
                onClick={revealNextStep}
                className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
              >
                Révéler l&apos;étape suivante
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={revealAll}
                className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Tout révéler
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={revealAll}
              className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              Révéler la solution finale
            </button>
          )}
        </div>
      )}

      {revealed && hasFinalBack && (
        <div className="space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            Solution finale
          </p>
          {card.back && (
            <div className="text-base leading-relaxed text-neutral-900 dark:text-neutral-100">
              <MathText text={card.back} />
            </div>
          )}
          <CardMediaGallery
            mediaIds={card.backMediaIds}
            mediaMap={mediaMap}
            altPrefix="Illustration de la solution"
          />
        </div>
      )}
    </div>
  );
});
