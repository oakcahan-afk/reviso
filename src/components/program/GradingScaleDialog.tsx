import { useId, useState, type FormEvent } from 'react';
import { HierarchyError, updateNode } from '../../db/hierarchy';
import {
  DEFAULT_QCM_GRADING_SCALE,
  validateGradingScale,
} from '../../engine/grading';
import type { HierarchyNode, QcmGradingScale } from '../../types';
import { Modal } from '../common/Modal';

export interface GradingScaleDialogProps {
  node: HierarchyNode | null;
  defaultScale?: QcmGradingScale;
  onClose: () => void;
}

function parseNumericInput(raw: string): number {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) return Number.NaN;
  return Number(trimmed);
}

function GradingScaleDialogForm({
  node,
  defaultScale,
  submitting,
  onSubmittingChange,
  onClose,
}: {
  node: HierarchyNode;
  defaultScale: QcmGradingScale;
  submitting: boolean;
  onSubmittingChange: (submitting: boolean) => void;
  onClose: () => void;
}) {
  const zeroId = useId();
  const oneId = useId();
  const twoId = useId();
  const threeId = useId();

  const initial = node.customGradingScale ?? defaultScale;
  const [zeroErrors, setZeroErrors] = useState(() => String(initial.zeroErrors));
  const [oneError, setOneError] = useState(() => String(initial.oneError));
  const [twoErrors, setTwoErrors] = useState(() => String(initial.twoErrors));
  const [threeOrMore, setThreeOrMore] = useState(() =>
    String(initial.threeOrMore),
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const scale: QcmGradingScale = {
      zeroErrors: parseNumericInput(zeroErrors),
      oneError: parseNumericInput(oneError),
      twoErrors: parseNumericInput(twoErrors),
      threeOrMore: parseNumericInput(threeOrMore),
    };

    const validationError = validateGradingScale(scale);
    if (validationError !== null) {
      setError(validationError);
      return;
    }

    onSubmittingChange(true);
    setError(null);
    try {
      await updateNode(node.id, { customGradingScale: scale });
      onSubmittingChange(false);
      onClose();
    } catch (err) {
      if (err instanceof HierarchyError) {
        setError(err.message);
      } else {
        setError("Impossible d'enregistrer le barème QCM.");
      }
      onSubmittingChange(false);
    }
  };

  const handleReset = async () => {
    if (submitting) return;
    onSubmittingChange(true);
    setError(null);
    try {
      await updateNode(node.id, { customGradingScale: null });
      onSubmittingChange(false);
      onClose();
    } catch (err) {
      if (err instanceof HierarchyError) {
        setError(err.message);
      } else {
        setError('Impossible de réinitialiser le barème QCM.');
      }
      onSubmittingChange(false);
    }
  };

  const fields: Array<{
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
  }> = [
    {
      id: zeroId,
      label: '0 faute',
      value: zeroErrors,
      onChange: setZeroErrors,
    },
    {
      id: oneId,
      label: '1 faute',
      value: oneError,
      onChange: setOneError,
    },
    {
      id: twoId,
      label: '2 fautes',
      value: twoErrors,
      onChange: setTwoErrors,
    },
    {
      id: threeId,
      label: '3+ fautes',
      value: threeOrMore,
      onChange: setThreeOrMore,
    },
  ];

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        Définissez la note attribuée (entre 0 et 1) selon le nombre d&apos;erreurs
        pour la matière « {node.name} ».
      </p>

      <div className="grid grid-cols-2 gap-3">
        {fields.map((field) => (
          <div key={field.id} className="space-y-1">
            <label
              htmlFor={field.id}
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              {field.label}
            </label>
            <input
              id={field.id}
              type="number"
              step="any"
              min="0"
              max="1"
              value={field.value}
              onChange={(event) => {
                field.onChange(event.target.value);
                if (error) setError(null);
              }}
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            />
          </div>
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleReset()}
          className="rounded-lg px-2.5 py-2 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          Revenir au barème par défaut
        </button>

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

export function GradingScaleDialog({
  node,
  defaultScale = DEFAULT_QCM_GRADING_SCALE,
  onClose,
}: GradingScaleDialogProps) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <Modal
      open={node !== null}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Barème QCM"
      closeDisabled={submitting}
    >
      {node && (
        <GradingScaleDialogForm
          key={node.id}
          node={node}
          defaultScale={defaultScale}
          submitting={submitting}
          onSubmittingChange={setSubmitting}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
