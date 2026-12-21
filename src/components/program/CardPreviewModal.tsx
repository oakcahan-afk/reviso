import { useMemo } from 'react';
import { Pencil } from 'lucide-react';
import { CARD_TYPE_LABEL, getCardMediaIds } from '../../engine/cardValidation';
import { useMediaMap } from '../../hooks/useMediaMap';
import type { Card } from '../../types';
import { CardViewer } from '../cards/CardViewer';
import { Modal } from '../common/Modal';

const EMPTY_MEDIA_IDS: string[] = [];

export interface CardPreviewModalProps {
  card: Card | null;
  onClose: () => void;
  onEdit: (card: Card) => void;
}

export function CardPreviewModal({
  card,
  onClose,
  onEdit,
}: CardPreviewModalProps) {
  const mediaIds = useMemo(
    () => (card ? getCardMediaIds(card) : EMPTY_MEDIA_IDS),
    [card],
  );
  const mediaMap = useMediaMap(mediaIds);

  return (
    <Modal
      open={card !== null}
      onClose={onClose}
      title={card ? CARD_TYPE_LABEL[card.type] : 'Aperçu'}
      size="lg"
    >
      {card && (
        <div className="space-y-4">
          <CardViewer card={card} mediaMap={mediaMap} />
          <div className="flex items-center justify-end gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => onEdit(card)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Modifier
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
