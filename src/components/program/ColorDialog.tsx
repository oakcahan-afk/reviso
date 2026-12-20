import { useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { HierarchyError } from '../../db/hierarchy';
import type { HierarchyNode } from '../../types';
import { Modal } from '../common/Modal';
import { SUBJECT_COLORS } from './labels';

export interface ColorDialogProps {
  node: HierarchyNode | null;
  onSubmit: (node: HierarchyNode, color: string) => Promise<void>;
  onClose: () => void;
}

const COLOR_LABELS: Record<string, string> = {
  '#3B82F6': 'Bleu',
  '#10B981': 'Émeraude',
  '#8B5CF6': 'Violet',
  '#F59E0B': 'Ambre',
  '#EF4444': 'Corail',
  '#06B6D4': 'Cyan',
  '#6366F1': 'Indigo',
  '#64748B': 'Ardoise',
};

function ColorDialogForm({
  node,
  onSubmit,
  onClose,
}: {
  node: HierarchyNode;
  onSubmit: (node: HierarchyNode, color: string) => Promise<void>;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(node.color ?? SUBJECT_COLORS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(node, selected);
      onClose();
    } catch (err) {
      if (err instanceof HierarchyError) {
        setError(err.message);
      } else {
        setError('Impossible de modifier la couleur.');
      }
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <div className="grid grid-cols-4 gap-3">
        {SUBJECT_COLORS.map((color) => {
          const isSelected = selected.toUpperCase() === color.toUpperCase();
          return (
            <button
              key={color}
              type="button"
              onClick={() => setSelected(color)}
              aria-label={COLOR_LABELS[color] ?? color}
              aria-pressed={isSelected}
              className={`flex h-11 items-center justify-center rounded-xl transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-900 ${
                isSelected ? 'scale-105 ring-2 ring-neutral-900 ring-offset-2 dark:ring-neutral-100 dark:ring-offset-neutral-900' : 'hover:scale-105'
              }`}
              style={{ backgroundColor: color }}
            >
              {isSelected && (
                <Check className="h-4 w-4 text-white drop-shadow-sm" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="rounded-lg border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          Annuler
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
        >
          {submitting ? 'En cours…' : 'Enregistrer'}
        </button>
      </div>
    </form>
  );
}

export function ColorDialog({ node, onSubmit, onClose }: ColorDialogProps) {
  return (
    <Modal open={node !== null} onClose={onClose} title="Couleur">
      {node && (
        <ColorDialogForm
          key={node.id}
          node={node}
          onSubmit={onSubmit}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
