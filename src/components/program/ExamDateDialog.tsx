import { useId, useState, type FormEvent } from 'react';
import { HierarchyError } from '../../db/hierarchy';
import type { HierarchyNode } from '../../types';
import { Modal } from '../common/Modal';

export interface ExamDateDialogProps {
  node: HierarchyNode | null;
  onSubmit: (node: HierarchyNode, examDate: string | null) => Promise<void>;
  onClose: () => void;
}

function ExamDateDialogForm({
  node,
  onSubmit,
  onClose,
}: {
  node: HierarchyNode;
  onSubmit: (node: HierarchyNode, examDate: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const inputId = useId();
  const [value, setValue] = useState(node.examDate ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (nextDate: string | null) => {
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(node, nextDate);
      onClose();
    } catch (err) {
      if (err instanceof HierarchyError) {
        setError(err.message);
      } else {
        setError("Impossible d'enregistrer la date d'examen.");
      }
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const trimmed = value.trim();
    void save(trimmed.length > 0 ? trimmed : null);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-neutral-700 dark:text-neutral-300"
        >
          Date d'examen
        </label>
        <input
          id={inputId}
          type="date"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
        />
        {error && (
          <p
            role="alert"
            className="text-xs font-medium text-red-600 dark:text-red-400"
          >
            {error}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div>
          {(value.length > 0 || node.examDate) && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void save(null)}
              className="rounded-lg px-2.5 py-2 text-sm font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              Effacer
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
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
      </div>
    </form>
  );
}

export function ExamDateDialog({
  node,
  onSubmit,
  onClose,
}: ExamDateDialogProps) {
  return (
    <Modal open={node !== null} onClose={onClose} title="Date d'examen">
      {node && (
        <ExamDateDialogForm
          key={node.id}
          node={node}
          onSubmit={onSubmit}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
