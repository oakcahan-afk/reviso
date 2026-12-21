import {
  forwardRef,
  useId,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import { AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import type { Card, MediaItem } from '../../types';
import { MathText } from '../common/MathText';
import { CardMediaGallery } from './CardMediaGallery';

export interface QcmViewHandle {
  triggerPrimaryAction: () => boolean;
}

export interface QcmViewProps {
  card: Card;
  mediaMap: Map<string, MediaItem>;
  revealed: boolean;
  onRevealChange: (next: boolean) => void;
  onQcmSubmit?: (selectedOptionIds: string[]) => void;
  selectedIds?: string[];
  onSelectedIdsChange?: (selectedOptionIds: string[]) => void;
  hideSubmitButton?: boolean;
}

export const QcmView = forwardRef<QcmViewHandle, QcmViewProps>(function QcmView(
  {
    card,
    mediaMap,
    revealed,
    onRevealChange,
    onQcmSubmit,
    selectedIds,
    onSelectedIdsChange,
    hideSubmitButton = false,
  },
  ref,
) {
  const groupName = useId();
  const isMulti = card.type === 'qcm';
  const options = card.options ?? [];

  const [internalSelectedSet, setInternalSelectedSet] = useState<Set<string>>(
    () => new Set(),
  );
  const [prevRevealed, setPrevRevealed] = useState(revealed);
  if (prevRevealed !== revealed) {
    setPrevRevealed(revealed);
    if (!revealed) {
      setInternalSelectedSet(new Set());
    }
  }

  const selectedSet = useMemo(
    () =>
      selectedIds !== undefined
        ? new Set(selectedIds)
        : internalSelectedSet,
    [selectedIds, internalSelectedSet],
  );

  const toggleOption = (optionId: string) => {
    if (revealed) return;
    const next = new Set(isMulti ? selectedSet : []);
    if (isMulti && next.has(optionId)) {
      next.delete(optionId);
    } else {
      next.add(optionId);
    }
    if (selectedIds === undefined) {
      setInternalSelectedSet(next);
    }
    const orderedIds = options
      .filter((option) => next.has(option.id))
      .map((option) => option.id);
    onSelectedIdsChange?.(orderedIds);
  };

  const handleSubmit = () => {
    const orderedIds = options
      .filter((option) => selectedSet.has(option.id))
      .map((option) => option.id);
    onQcmSubmit?.(orderedIds);
    onRevealChange(true);
  };

  useImperativeHandle(ref, () => ({
    triggerPrimaryAction: () => {
      if (revealed) return false;
      handleSubmit();
      return true;
    },
  }));

  return (
    <div className="space-y-4">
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

      <fieldset className="space-y-2.5">
        <legend className="mb-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
          {isMulti ? 'Plusieurs réponses possibles' : 'Une seule réponse possible'}
        </legend>

        {options.map((option) => {
          const isSelected = selectedSet.has(option.id);

          let cardClass =
            'border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700';
          if (!revealed && isSelected) {
            cardClass =
              'border-sky-500 bg-sky-50/70 dark:border-sky-500 dark:bg-sky-950/40';
          } else if (revealed) {
            if (isSelected && option.isCorrect) {
              cardClass =
                'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/40';
            } else if (isSelected && !option.isCorrect) {
              cardClass =
                'border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/40';
            } else if (!isSelected && option.isCorrect) {
              cardClass =
                'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/40';
            } else {
              cardClass =
                'border-neutral-200 bg-neutral-50/60 opacity-80 dark:border-neutral-800 dark:bg-neutral-900/50';
            }
          }

          return (
            <label
              key={option.id}
              className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${revealed ? 'cursor-default' : 'cursor-pointer'} ${cardClass}`}
            >
              <input
                type={isMulti ? 'checkbox' : 'radio'}
                name={groupName}
                value={option.id}
                checked={isSelected}
                disabled={revealed}
                onChange={() => toggleOption(option.id)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-neutral-900 dark:accent-neutral-100"
              />
              <span className="min-w-0 flex-1 space-y-1.5">
                <span className="flex flex-wrap items-start justify-between gap-2">
                  <span className="flex items-start gap-2 text-sm leading-relaxed text-neutral-900 dark:text-neutral-100">
                    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md bg-neutral-100 px-1 text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      {option.id}
                    </span>
                    <MathText text={option.text} />
                  </span>

                  {revealed && isSelected && option.isCorrect && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Bonne réponse
                    </span>
                  )}
                  {revealed && isSelected && !option.isCorrect && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/60 dark:text-red-200">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Incorrecte
                    </span>
                  )}
                  {revealed && !isSelected && option.isCorrect && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Réponse attendue
                    </span>
                  )}
                </span>

                {revealed && option.explanation && (
                  <span className="block border-t border-black/5 pt-1.5 text-xs leading-relaxed text-neutral-700 dark:border-white/10 dark:text-neutral-300">
                    <MathText text={option.explanation} />
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>

      {!revealed && !hideSubmitButton && (
        <div className="pt-1">
          <button
            type="button"
            onClick={handleSubmit}
            className="inline-flex items-center rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
          >
            Valider
          </button>
        </div>
      )}
    </div>
  );
});
