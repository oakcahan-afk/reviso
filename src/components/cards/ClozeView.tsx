import { useMemo, useState } from 'react';
import { Eye } from 'lucide-react';
import { parseClozeSegments } from '../../engine/cloze';
import { renderMath } from '../../lib/katex';
import type { Card, MediaItem } from '../../types';
import { MathText } from '../common/MathText';
import { CardMediaGallery } from './CardMediaGallery';

export interface ClozeViewProps {
  card: Card;
  mediaMap: Map<string, MediaItem>;
  revealed: boolean;
  onRevealChange: (next: boolean) => void;
}

export function ClozeView({
  card,
  mediaMap,
  revealed,
  onRevealChange,
}: ClozeViewProps) {
  const units = useMemo(
    () => parseClozeSegments(card.clozeText ?? ''),
    [card.clozeText],
  );

  const allBlankIndices = useMemo(() => {
    const indices: number[] = [];
    for (const unit of units) {
      if (unit.type === 'cloze') {
        indices.push(unit.index);
      } else if (unit.type === 'math-with-cloze') {
        for (const part of unit.parts) {
          if (part.type === 'cloze') {
            indices.push(part.index);
          }
        }
      }
    }
    return indices;
  }, [units]);

  const [revealedIndices, setRevealedIndices] = useState<Set<number>>(
    () => new Set(),
  );
  const [prevRevealed, setPrevRevealed] = useState(revealed);
  if (prevRevealed !== revealed) {
    setPrevRevealed(revealed);
    if (!revealed) {
      setRevealedIndices(new Set());
    }
  }

  const isBlankRevealed = (index: number): boolean =>
    revealed || revealedIndices.has(index);

  const allRevealed =
    revealed ||
    (allBlankIndices.length > 0 &&
      allBlankIndices.every((index) => revealedIndices.has(index)));

  const revealBlank = (index: number) => {
    if (revealedIndices.has(index)) return;
    const next = new Set(revealedIndices);
    next.add(index);
    setRevealedIndices(next);
    if (allBlankIndices.every((i) => next.has(i))) {
      onRevealChange(true);
    }
  };

  const revealAll = () => {
    setRevealedIndices(new Set(allBlankIndices));
    onRevealChange(true);
  };

  return (
    <div className="space-y-5">
      <div className="text-base leading-relaxed text-neutral-900 dark:text-neutral-100">
        {units.map((unit, unitIdx) => {
          if (unit.type === 'text') {
            return <MathText key={unitIdx} text={unit.value} />;
          }

          if (unit.type === 'cloze') {
            const shown = isBlankRevealed(unit.index);
            if (shown) {
              return (
                <span
                  key={unitIdx}
                  className="mx-0.5 inline-flex items-baseline rounded-md bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800"
                >
                  <MathText text={unit.answer} />
                </span>
              );
            }
            return (
              <button
                key={unitIdx}
                type="button"
                aria-label={`Révéler le trou ${unit.index + 1}`}
                onClick={() => revealBlank(unit.index)}
                className="mx-0.5 inline-flex min-w-[3.25rem] items-center justify-center rounded-md border border-dashed border-sky-400 bg-sky-50 px-2 py-0.5 text-sm font-semibold text-sky-700 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
              >
                ?
              </button>
            );
          }

          const clozeParts = unit.parts.filter(
            (part): part is Extract<typeof part, { type: 'cloze' }> =>
              part.type === 'cloze',
          );
          const firstIndex = clozeParts[0]?.index ?? unitIdx;
          const hiddenParts = clozeParts.filter(
            (part) => !isBlankRevealed(part.index),
          );
          const expr = unit.parts
            .map((part) => {
              if (part.type === 'raw') return part.value;
              return isBlankRevealed(part.index)
                ? `\\textcolor{#059669}{${part.answer}}`
                : '\\boxed{\\text{?}}';
            })
            .join('');
          const html = renderMath(expr, unit.display);

          if (unit.display) {
            return (
              <span
                key={unitIdx}
                data-testid={`cloze-math-${firstIndex}`}
                className="my-2 block space-y-2 text-center"
              >
                <span
                  className="block overflow-x-auto"
                  dangerouslySetInnerHTML={{ __html: html }}
                />
                {hiddenParts.length > 0 && (
                  <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
                    {hiddenParts.map((part) => (
                      <button
                        key={part.index}
                        type="button"
                        aria-label={`Révéler le trou ${part.index + 1}`}
                        onClick={() => revealBlank(part.index)}
                        className="inline-flex items-center rounded-md border border-dashed border-sky-400 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
                      >
                        {clozeParts.length > 1
                          ? `Trou ${part.index + 1}`
                          : 'Révéler'}
                      </button>
                    ))}
                  </span>
                )}
              </span>
            );
          }

          return (
            <span
              key={unitIdx}
              data-testid={`cloze-math-${firstIndex}`}
              className="inline-flex flex-wrap items-baseline gap-1.5"
            >
              <span dangerouslySetInnerHTML={{ __html: html }} />
              {hiddenParts.map((part) => (
                <button
                  key={part.index}
                  type="button"
                  aria-label={`Révéler le trou ${part.index + 1}`}
                  onClick={() => revealBlank(part.index)}
                  className="inline-flex items-center rounded-md border border-dashed border-sky-400 bg-sky-50 px-1.5 py-0.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
                >
                  {clozeParts.length > 1 ? `? #${part.index + 1}` : '?'}
                </button>
              ))}
            </span>
          );
        })}
      </div>

      <CardMediaGallery
        mediaIds={card.frontMediaIds}
        mediaMap={mediaMap}
        altPrefix="Illustration"
      />

      {!allRevealed && (
        <div className="pt-1">
          <button
            type="button"
            onClick={revealAll}
            className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Tout révéler
          </button>
        </div>
      )}
    </div>
  );
}
