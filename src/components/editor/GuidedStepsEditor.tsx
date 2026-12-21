import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { newId } from '../../lib/ids';
import type { GuidedStep } from '../../types';
import type { FocusFieldHandler } from './QcmOptionsEditor';

export interface GuidedStepsEditorProps {
  steps: GuidedStep[];
  onChange: (next: GuidedStep[]) => void;
  onFocusField: FocusFieldHandler;
}

function normalizeStepOrders(steps: GuidedStep[]): GuidedStep[] {
  return steps.map((step, idx) => ({ ...step, order: idx }));
}

export function GuidedStepsEditor({
  steps,
  onChange,
  onFocusField,
}: GuidedStepsEditorProps) {
  const latestStepsRef = useRef(steps);
  useEffect(() => {
    latestStepsRef.current = steps;
  }, [steps]);

  const updateStepField = (
    stepId: string,
    field: 'prompt' | 'solution',
    value: string,
  ) => {
    const next = latestStepsRef.current.map((step) =>
      step.id === stepId ? { ...step, [field]: value } : step,
    );
    onChange(normalizeStepOrders(next));
  };

  const moveStep = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= steps.length) return;
    const copy = [...steps];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    onChange(normalizeStepOrders(copy));
  };

  const removeStep = (stepId: string) => {
    if (steps.length <= 1) return;
    onChange(normalizeStepOrders(steps.filter((step) => step.id !== stepId)));
  };

  const addStep = () => {
    onChange(
      normalizeStepOrders([
        ...steps,
        { id: newId(), order: steps.length, prompt: '', solution: '' },
      ]),
    );
  };

  return (
    <div className="space-y-3">
      <span className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">
        Étapes de résolution
      </span>

      <ol className="space-y-3">
        {steps.map((step, idx) => (
          <li
            key={step.id}
            className="space-y-2.5 rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Étape {idx + 1}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => moveStep(idx, -1)}
                  disabled={idx === 0}
                  aria-label={`Monter l'étape ${idx + 1}`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => moveStep(idx, 1)}
                  disabled={idx === steps.length - 1}
                  aria-label={`Descendre l'étape ${idx + 1}`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => removeStep(step.id)}
                  disabled={steps.length <= 1}
                  aria-label={`Supprimer l'étape ${idx + 1}`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <textarea
                rows={2}
                value={step.prompt}
                onChange={(e) =>
                  updateStepField(step.id, 'prompt', e.target.value)
                }
                onFocus={(e) =>
                  onFocusField(e.currentTarget, (nextValue) =>
                    updateStepField(step.id, 'prompt', nextValue),
                  )
                }
                aria-label={`Indice de l'étape ${idx + 1}`}
                placeholder="Indice ou question intermédiaire"
                className="w-full resize-y rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
              />
              <textarea
                rows={2}
                value={step.solution}
                onChange={(e) =>
                  updateStepField(step.id, 'solution', e.target.value)
                }
                onFocus={(e) =>
                  onFocusField(e.currentTarget, (nextValue) =>
                    updateStepField(step.id, 'solution', nextValue),
                  )
                }
                aria-label={`Solution de l'étape ${idx + 1}`}
                placeholder="Solution de l'étape"
                className="w-full resize-y rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
              />
            </div>
          </li>
        ))}
      </ol>

      <button
        type="button"
        onClick={addStep}
        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Ajouter une étape
      </button>
    </div>
  );
}
