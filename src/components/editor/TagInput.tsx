import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { CardError, normalizeCardTags } from '../../engine/cardValidation';

export interface TagInputProps {
  tags: string[];
  suggestions: string[];
  onChange: (next: string[]) => void;
}

export function TagInput({ tags, suggestions, onChange }: TagInputProps) {
  const inputId = useId();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const selectedKeys = useMemo(
    () => new Set(tags.map((tag) => tag.trim().toLowerCase())),
    [tags],
  );

  const filteredSuggestions = useMemo(() => {
    const query = draft.trim().toLowerCase();
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of suggestions) {
      const candidate = raw.trim();
      if (candidate.length === 0) continue;
      const key = candidate.toLowerCase();
      if (selectedKeys.has(key) || seen.has(key)) continue;
      if (query.length > 0 && !key.includes(query)) continue;
      seen.add(key);
      list.push(candidate);
      if (list.length >= 8) break;
    }
    return list;
  }, [draft, selectedKeys, suggestions]);

  const addTag = (raw: string) => {
    const candidate = raw.trim();
    if (candidate.length === 0) return;
    try {
      const next = normalizeCardTags([...tags, candidate]);
      setError(null);
      setDraft('');
      if (next.length !== tags.length) {
        onChange(next);
      }
    } catch (err) {
      if (err instanceof CardError) {
        setError(err.message);
      } else {
        setError('Tag invalide.');
      }
    }
  };

  const removeTag = (target: string) => {
    setError(null);
    onChange(tags.filter((tag) => tag !== target));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    }
  };

  return (
    <div className="space-y-2">
      <label
        htmlFor={inputId}
        className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
      >
        Tags
      </label>

      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <li
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-neutral-100 py-1 pl-2.5 pr-1.5 text-xs font-medium text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
            >
              <span>{tag}</span>
              <button
                type="button"
                aria-label={`Retirer le tag ${tag}`}
                onClick={() => removeTag(tag)}
                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-200 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-2">
        <input
          id={inputId}
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Ex. Annale 2025, Mécanisme"
          aria-invalid={error ? 'true' : undefined}
          className="min-w-0 flex-1 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
        />
        <button
          type="button"
          onClick={() => addTag(draft)}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Ajouter
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}

      {filteredSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Suggestions :
          </span>
          {filteredSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => addTag(suggestion)}
              className="rounded-full border border-dashed border-neutral-300 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700 transition-colors hover:border-neutral-400 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
