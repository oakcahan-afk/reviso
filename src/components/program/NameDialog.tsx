import { useId, useState, type FormEvent } from 'react';
import { HierarchyError } from '../../db/hierarchy';
import { Modal } from '../common/Modal';

export interface NameDialogProps {
  open: boolean;
  title: string;
  label?: string;
  initialValue?: string;
  placeholder?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

interface NameDialogFormProps {
  label: string;
  initialValue: string;
  placeholder?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

function NameDialogForm({
  label,
  initialValue,
  placeholder,
  submitLabel,
  onSubmit,
  onClose,
}: NameDialogFormProps) {
  const inputId = useId();
  const [value, setValue] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEmpty = value.trim().length === 0;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isEmpty || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(value);
      onClose();
    } catch (err) {
      if (err instanceof HierarchyError) {
        setError(err.message);
      } else {
        setError("Une erreur est survenue lors de l'enregistrement.");
      }
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <div className="space-y-1.5">
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-neutral-700 dark:text-neutral-300"
        >
          {label}
        </label>
        <input
          id={inputId}
          type="text"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          placeholder={placeholder}
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500"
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
          disabled={isEmpty || submitting}
          className="rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
        >
          {submitting ? 'En cours…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function NameDialog({
  open,
  title,
  label = 'Nom',
  initialValue = '',
  placeholder,
  submitLabel,
  onSubmit,
  onClose,
}: NameDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {open && (
        <NameDialogForm
          key={`${title}-${initialValue}`}
          label={label}
          initialValue={initialValue}
          placeholder={placeholder}
          submitLabel={submitLabel}
          onSubmit={onSubmit}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}
