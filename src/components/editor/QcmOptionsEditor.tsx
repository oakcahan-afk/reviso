import { useEffect, useId, useRef, useState } from 'react';
import { MessageSquareText, Plus, Trash2 } from 'lucide-react';
import { newId } from '../../lib/ids';
import type { QcmOption } from '../../types';

export type FocusFieldHandler = (
  el: HTMLInputElement | HTMLTextAreaElement,
  apply: (nextValue: string) => void,
) => void;

export interface QcmOptionsEditorProps {
  mode: 'qcm' | 'qcs';
  options: QcmOption[];
  onChange: (next: QcmOption[]) => void;
  onFocusField: FocusFieldHandler;
}

function reletterOptions(options: QcmOption[]): QcmOption[] {
  return options.map((opt, idx) => ({
    ...opt,
    id: String.fromCharCode(65 + idx),
  }));
}

export function QcmOptionsEditor({
  mode,
  options,
  onChange,
  onFocusField,
}: QcmOptionsEditorProps) {
  const radioGroupName = useId();
  const [initialState] = useState(() => {
    const keys = options.map(() => newId());
    const expanded = new Set<string>();
    options.forEach((opt, idx) => {
      if (opt.explanation && opt.explanation.length > 0) {
        expanded.add(keys[idx]);
      }
    });
    return { keys, expanded };
  });
  const [rowKeys, setRowKeys] = useState<string[]>(initialState.keys);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(
    initialState.expanded,
  );

  // Maintient la parité rowKeys/options si le parent remplace la liste hors add/remove.
  let syncedKeys = rowKeys;
  if (options.length !== rowKeys.length) {
    syncedKeys =
      options.length < rowKeys.length
        ? rowKeys.slice(0, options.length)
        : [
            ...rowKeys,
            ...Array.from(
              { length: options.length - rowKeys.length },
              () => newId(),
            ),
          ];
    setRowKeys(syncedKeys);
  }

  const latestRef = useRef({ options, rowKeys: syncedKeys });
  useEffect(() => {
    latestRef.current = { options, rowKeys: syncedKeys };
  }, [options, syncedKeys]);

  const updateOptionFieldByKey = (
    rowKey: string,
    field: 'text' | 'explanation',
    value: string,
  ) => {
    const { options: currentOptions, rowKeys: currentKeys } = latestRef.current;
    const idx = currentKeys.indexOf(rowKey);
    if (idx === -1 || !currentOptions[idx]) return;
    const next = reletterOptions(
      currentOptions.map((opt, i) =>
        i === idx ? { ...opt, [field]: value } : opt,
      ),
    );
    latestRef.current = { options: next, rowKeys: currentKeys };
    onChange(next);
  };

  const toggleCorrect = (idx: number) => {
    const next = reletterOptions(
      options.map((opt, i) => {
        if (mode === 'qcs') {
          return { ...opt, isCorrect: i === idx };
        }
        return i === idx ? { ...opt, isCorrect: !opt.isCorrect } : opt;
      }),
    );
    latestRef.current = { options: next, rowKeys: syncedKeys };
    onChange(next);
  };

  const addOption = () => {
    const nextKeys = [...syncedKeys, newId()];
    const next = reletterOptions([
      ...options,
      {
        id: String.fromCharCode(65 + options.length),
        text: '',
        isCorrect: false,
      },
    ]);
    latestRef.current = { options: next, rowKeys: nextKeys };
    setRowKeys(nextKeys);
    onChange(next);
  };

  const removeOption = (idx: number) => {
    if (options.length <= 2) return;
    const removedKey = syncedKeys[idx];
    const nextKeys = syncedKeys.filter((_, i) => i !== idx);
    const next = reletterOptions(options.filter((_, i) => i !== idx));
    latestRef.current = { options: next, rowKeys: nextKeys };
    setRowKeys(nextKeys);
    setExpandedKeys((prev) => {
      if (!prev.has(removedKey)) return prev;
      const updated = new Set(prev);
      updated.delete(removedKey);
      return updated;
    });
    onChange(next);
  };

  const toggleExplanation = (rowKey: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
          Propositions
        </span>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">
          {mode === 'qcs'
            ? 'Cochez exactement 1 bonne réponse'
            : 'Cochez 1 ou plusieurs bonnes réponses'}
        </span>
      </div>

      <ul className="space-y-2.5">
        {options.map((opt, idx) => {
          const rowKey = syncedKeys[idx];
          const letter = String.fromCharCode(65 + idx);
          const hasExplanation = Boolean(opt.explanation?.trim().length);
          const showExplanation = expandedKeys.has(rowKey);

          return (
            <li
              key={rowKey}
              className={`space-y-2 rounded-xl border p-3 transition-colors ${
                opt.isCorrect
                  ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/25'
                  : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type={mode === 'qcs' ? 'radio' : 'checkbox'}
                  name={mode === 'qcs' ? radioGroupName : undefined}
                  checked={opt.isCorrect}
                  onChange={() => toggleCorrect(idx)}
                  aria-label={`Proposition ${letter} correcte`}
                  className="mt-2.5 h-4 w-4 shrink-0 accent-emerald-600"
                />

                <span className="mt-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                  {letter}
                </span>

                <input
                  type="text"
                  value={opt.text}
                  onChange={(e) =>
                    updateOptionFieldByKey(rowKey, 'text', e.target.value)
                  }
                  onFocus={(e) =>
                    onFocusField(e.currentTarget, (nextValue) =>
                      updateOptionFieldByKey(rowKey, 'text', nextValue),
                    )
                  }
                  aria-label={`Texte de la proposition ${letter}`}
                  placeholder={`Proposition ${letter}`}
                  className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
                />

                <button
                  type="button"
                  onClick={() => toggleExplanation(rowKey)}
                  aria-label={`Explication de la proposition ${letter}`}
                  aria-expanded={showExplanation}
                  title={
                    !showExplanation && hasExplanation
                      ? "Afficher l'explication (renseignée)"
                      : 'Explication (facultatif)'
                  }
                  className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    showExplanation
                      ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                      : hasExplanation
                        ? 'border-sky-200 bg-white text-sky-600 hover:bg-sky-50 dark:border-sky-900 dark:bg-neutral-900 dark:text-sky-400 dark:hover:bg-sky-950/40'
                        : 'border-neutral-200 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'
                  }`}
                >
                  <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                  {!showExplanation && hasExplanation && (
                    <span
                      data-testid={`explanation-indicator-${letter}`}
                      aria-hidden="true"
                      className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-sky-500"
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => removeOption(idx)}
                  disabled={options.length <= 2}
                  aria-label={`Supprimer la proposition ${letter}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {showExplanation && (
                <div className="pl-12">
                  <textarea
                    rows={2}
                    value={opt.explanation ?? ''}
                    onChange={(e) =>
                      updateOptionFieldByKey(
                        rowKey,
                        'explanation',
                        e.target.value,
                      )
                    }
                    onFocus={(e) =>
                      onFocusField(e.currentTarget, (nextValue) =>
                        updateOptionFieldByKey(
                          rowKey,
                          'explanation',
                          nextValue,
                        ),
                      )
                    }
                    aria-label={`Justification de la proposition ${letter}`}
                    placeholder="Explication spécifique à cette proposition (facultatif)"
                    className="w-full resize-y rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={addOption}
        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Ajouter une proposition
      </button>
    </div>
  );
}
