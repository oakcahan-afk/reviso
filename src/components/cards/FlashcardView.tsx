import { Eye } from 'lucide-react';
import type { Card, MediaItem } from '../../types';
import { MathText } from '../common/MathText';
import { CardMediaGallery } from './CardMediaGallery';

export interface FlashcardViewProps {
  card: Card;
  mediaMap: Map<string, MediaItem>;
  revealed: boolean;
  onRevealChange: (next: boolean) => void;
}

export function FlashcardView({
  card,
  mediaMap,
  revealed,
  onRevealChange,
}: FlashcardViewProps) {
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
          altPrefix="Illustration du recto"
        />
      </div>

      {!revealed ? (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => onRevealChange(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Révéler la réponse
          </button>
        </div>
      ) : (
        <div className="space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            Réponse
          </p>
          {card.back && (
            <div className="text-base leading-relaxed text-neutral-900 dark:text-neutral-100">
              <MathText text={card.back} />
            </div>
          )}
          <CardMediaGallery
            mediaIds={card.backMediaIds}
            mediaMap={mediaMap}
            altPrefix="Illustration du verso"
          />
        </div>
      )}
    </div>
  );
}
