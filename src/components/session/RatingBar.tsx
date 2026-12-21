import { ArrowRight } from 'lucide-react';
import type { FsrsGrade, RatingPreview } from '../../engine/fsrs';

export interface RatingBarProps {
  updateFsrs: boolean;
  previews: RatingPreview[];
  onRate: (grade: FsrsGrade) => void;
  onNext: () => void;
  disabled?: boolean;
}

const GRADE_STYLE: Record<FsrsGrade, string> = {
  1: 'border-red-200 bg-red-50/80 text-red-800 hover:bg-red-100/90 focus-visible:ring-red-400 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200 dark:hover:bg-red-950/70',
  2: 'border-amber-200 bg-amber-50/80 text-amber-900 hover:bg-amber-100/90 focus-visible:ring-amber-400 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70',
  3: 'border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100/90 focus-visible:ring-emerald-400 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-950/70',
  4: 'border-sky-200 bg-sky-50/80 text-sky-900 hover:bg-sky-100/90 focus-visible:ring-sky-400 dark:border-sky-900/70 dark:bg-sky-950/40 dark:text-sky-200 dark:hover:bg-sky-950/70',
};

const SHORTCUT_BADGE_STYLE: Record<FsrsGrade, string> = {
  1: 'bg-red-100 text-red-700 dark:bg-red-900/70 dark:text-red-200',
  2: 'bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200',
  3: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200',
  4: 'bg-sky-100 text-sky-800 dark:bg-sky-900/70 dark:text-sky-200',
};

export function RatingBar({
  updateFsrs,
  previews,
  onRate,
  onNext,
  disabled = false,
}: RatingBarProps) {
  if (!updateFsrs) {
    return (
      <div className="flex justify-center">
        <button
          type="button"
          disabled={disabled}
          onClick={onNext}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-neutral-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-56 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-950"
        >
          <span>Carte suivante</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          <kbd className="hidden rounded bg-white/15 px-1.5 py-0.5 font-sans text-[11px] font-medium sm:inline-block dark:bg-black/10">
            Espace
          </kbd>
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Évaluer votre réponse"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
    >
      {previews.map((preview) => (
        <button
          key={preview.grade}
          type="button"
          disabled={disabled}
          onClick={() => onRate(preview.grade)}
          className={`flex min-h-15 flex-col items-center justify-center gap-1 rounded-xl border px-3 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-neutral-950 ${GRADE_STYLE[preview.grade]}`}
        >
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <kbd
              className={`hidden h-5 min-w-5 items-center justify-center rounded px-1 font-sans text-[11px] font-semibold sm:inline-flex ${SHORTCUT_BADGE_STYLE[preview.grade]}`}
            >
              {preview.grade}
            </kbd>
            <span>{preview.label}</span>
          </span>
          <span className="text-xs font-medium opacity-80">
            {preview.intervalLabel}
          </span>
        </button>
      ))}
    </div>
  );
}
