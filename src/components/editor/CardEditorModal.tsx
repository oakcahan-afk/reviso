import { useState } from 'react';
import type { Card } from '../../types';
import { Modal } from '../common/Modal';
import { CardEditor } from './CardEditor';

export interface CardEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialCard?: Card;
  defaultChapterId?: string;
  defaultSubchapterId?: string | null;
  onSaved?: (card: Card) => void;
  onClose: () => void;
}

export function CardEditorModal({
  open,
  mode,
  initialCard,
  defaultChapterId,
  defaultSubchapterId = null,
  onSaved,
  onClose,
}: CardEditorModalProps) {
  const [submitting, setSubmitting] = useState(false);

  if (!open && submitting) {
    setSubmitting(false);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'Nouvelle carte' : 'Modifier la carte'}
      size="xl"
      closeDisabled={submitting}
    >
      <CardEditor
        key={initialCard?.id ?? 'new'}
        mode={mode}
        initialCard={initialCard}
        defaultChapterId={defaultChapterId}
        defaultSubchapterId={defaultSubchapterId}
        inModal
        onSubmittingChange={setSubmitting}
        onSaved={(card) => {
          setSubmitting(false);
          onSaved?.(card);
          onClose();
        }}
        onCancel={onClose}
      />
    </Modal>
  );
}
