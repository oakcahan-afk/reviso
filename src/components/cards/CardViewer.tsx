import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { CARD_TYPE_LABEL } from '../../engine/cardValidation';
import type { Card, MediaItem } from '../../types';
import { MathText } from '../common/MathText';
import { ClozeView } from './ClozeView';
import { FlashcardView } from './FlashcardView';
import { GuidedView } from './GuidedView';
import { OcclusionView } from './OcclusionView';
import { QcmView } from './QcmView';

export interface CardViewerHandle {
  triggerPrimaryAction: () => boolean;
}

export interface CardViewerProps {
  card: Card;
  mediaMap: Map<string, MediaItem>;
  revealed?: boolean;
  onRevealChange?: (next: boolean) => void;
  hintVisible?: boolean;
  onHintVisibleChange?: (next: boolean) => void;
  hideHint?: boolean;
  onQcmSubmit?: (selectedOptionIds: string[]) => void;
  qcmSelectedIds?: string[];
  onQcmSelectedIdsChange?: (selectedOptionIds: string[]) => void;
  hideSubmitButton?: boolean;
  isWeakPoint?: boolean;
  className?: string;
}

export const CardViewer = forwardRef<CardViewerHandle, CardViewerProps>(
  function CardViewer(
    {
      card,
      mediaMap,
      revealed,
      onRevealChange,
      hintVisible,
      onHintVisibleChange,
      hideHint = false,
      onQcmSubmit,
      qcmSelectedIds,
      onQcmSelectedIdsChange,
      hideSubmitButton = false,
      isWeakPoint = false,
      className = '',
    },
    ref,
  ) {
    const [internalRevealed, setInternalRevealed] = useState(false);
    const [internalHintVisible, setInternalHintVisible] = useState(false);
    const [prevCardId, setPrevCardId] = useState(card.id);
    const activeViewRef = useRef<CardViewerHandle>(null);

    if (prevCardId !== card.id) {
      setPrevCardId(card.id);
      setInternalRevealed(false);
      setInternalHintVisible(false);
    }

    const isRevealed = revealed ?? internalRevealed;
    const isHintVisible = hintVisible ?? internalHintVisible;
    const showHintControl = Boolean(card.hint) && !hideHint;

    const handleRevealChange = (next: boolean) => {
      if (revealed === undefined) {
        setInternalRevealed(next);
      }
      onRevealChange?.(next);
    };

    const handleHintToggle = () => {
      const next = !isHintVisible;
      if (hintVisible === undefined) {
        setInternalHintVisible(next);
      }
      onHintVisibleChange?.(next);
    };

    useImperativeHandle(ref, () => ({
      triggerPrimaryAction: () => {
        if (card.type === 'flashcard' || card.type === 'cloze') {
          if (!isRevealed) {
            handleRevealChange(true);
            return true;
          }
          return false;
        }
        if (
          card.type === 'qcm' ||
          card.type === 'qcs' ||
          card.type === 'occlusion' ||
          card.type === 'guided'
        ) {
          return activeViewRef.current?.triggerPrimaryAction() ?? false;
        }
        return false;
      },
    }));

    return (
      <article
        className={`space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 text-neutral-900 shadow-xs dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100 ${className}`}
      >
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
              {CARD_TYPE_LABEL[card.type]}
            </span>
            {isWeakPoint && (
              <span className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                Points faibles
              </span>
            )}
            {card.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-neutral-200 px-2 py-0.5 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"
            >
              {tag}
            </span>
          ))}
        </div>

        {showHintControl && (
          <button
            type="button"
            aria-expanded={isHintVisible}
            onClick={handleHintToggle}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              isHintVisible
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            Indice
          </button>
        )}
      </header>

      {showHintControl && isHintVisible && card.hint && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-100">
          <MathText text={card.hint} />
        </div>
      )}

      <div>
        {card.type === 'flashcard' && (
          <FlashcardView
            key={card.id}
            card={card}
            mediaMap={mediaMap}
            revealed={isRevealed}
            onRevealChange={handleRevealChange}
          />
        )}
        {card.type === 'cloze' && (
          <ClozeView
            key={card.id}
            card={card}
            mediaMap={mediaMap}
            revealed={isRevealed}
            onRevealChange={handleRevealChange}
          />
        )}
        {(card.type === 'qcm' || card.type === 'qcs') && (
          <QcmView
            ref={activeViewRef}
            key={card.id}
            card={card}
            mediaMap={mediaMap}
            revealed={isRevealed}
            onRevealChange={handleRevealChange}
            onQcmSubmit={onQcmSubmit}
            selectedIds={qcmSelectedIds}
            onSelectedIdsChange={onQcmSelectedIdsChange}
            hideSubmitButton={hideSubmitButton}
          />
        )}
        {card.type === 'occlusion' && (
          <OcclusionView
            ref={activeViewRef}
            key={card.id}
            card={card}
            mediaMap={mediaMap}
            revealed={isRevealed}
            onRevealChange={handleRevealChange}
          />
        )}
        {card.type === 'guided' && (
          <GuidedView
            ref={activeViewRef}
            key={card.id}
            card={card}
            mediaMap={mediaMap}
            revealed={isRevealed}
            onRevealChange={handleRevealChange}
          />
        )}
      </div>

      {isRevealed && card.explanation && (
        <div className="space-y-1.5 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-3 dark:border-sky-800/80 dark:bg-sky-950/35">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-300">
            Explication
          </p>
          <div className="text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
            <MathText text={card.explanation} />
          </div>
        </div>
      )}
    </article>
  );
});
