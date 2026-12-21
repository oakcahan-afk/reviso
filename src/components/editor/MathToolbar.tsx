import {
  MATH_TOOLBAR_ITEMS,
  type MathSnippet,
} from '../../engine/mathToolbar';

export interface MathToolbarProps {
  onInsert: (snippet: MathSnippet) => void;
  showClozeButton?: boolean;
}

export function MathToolbar({
  onInsert,
  showClozeButton = false,
}: MathToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Barre d'insertion scientifique"
      className="flex flex-wrap items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50/90 p-1.5 dark:border-neutral-800 dark:bg-neutral-900/80"
    >
      {MATH_TOOLBAR_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          title={item.title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onInsert(item.snippet)}
          className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-transparent bg-white px-2 font-mono text-xs font-medium text-neutral-800 shadow-2xs transition-colors hover:border-neutral-300 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:border-neutral-600 dark:hover:bg-neutral-700"
        >
          {item.label}
        </button>
      ))}

      {showClozeButton && (
        <button
          type="button"
          title="Créer un trou ({{...}})"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onInsert({ kind: 'cloze' })}
          className="ml-auto inline-flex h-8 items-center justify-center rounded-lg border border-sky-300 bg-sky-50 px-2.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60"
        >
          {'{{Trou}}'}
        </button>
      )}
    </div>
  );
}
