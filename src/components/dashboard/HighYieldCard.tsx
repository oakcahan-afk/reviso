import { Link } from 'react-router';
import { Flame, Play } from 'lucide-react';
import type { HighYieldChapter } from '../../engine/mastery';
import { MasteryBadge } from '../program/MasteryBadge';

export interface HighYieldCardProps {
  chapters: HighYieldChapter[];
  onReviewChapter: (item: HighYieldChapter) => void;
}

export function HighYieldCard({
  chapters,
  onReviewChapter,
}: HighYieldCardProps) {
  return (
    <section
      data-testid="dashboard-high-yield-card"
      aria-labelledby="dashboard-high-yield-heading"
      className="flex flex-col rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flame
            className="h-4 w-4 text-amber-500 dark:text-amber-400"
            aria-hidden="true"
          />
          <h2
            id="dashboard-high-yield-heading"
            className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
          >
            Chapitres prioritaires
          </h2>
          <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            Haut rendement
          </span>
        </div>

        <Link
          to="/programme?view=table"
          className="text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:text-neutral-100"
        >
          Tableau de suivi
        </Link>
      </div>

      {chapters.length === 0 ? (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Aucun chapitre prioritaire pour le moment. Les chapitres vus en cours
          avec des annales et une maîtrise ≤ 2 apparaîtront ici.
        </p>
      ) : (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
          {chapters.map((item) => {
            const canReview =
              item.dailyCardIds.length > 0 || item.eligibleCardIds.length > 0;

            return (
              <li
                key={item.chapter.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {item.chapter.name}
                    </span>
                    <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 tabular-nums dark:bg-neutral-800 dark:text-neutral-200">
                      Tombé {item.annaleCount}×
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.subject && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {item.subject.color && (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: item.subject.color }}
                          />
                        )}
                        <span className="truncate">{item.subject.name}</span>
                      </span>
                    )}
                    <MasteryBadge stats={item.mastery} size="sm" />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canReview}
                  aria-label={`Réviser ${item.chapter.name}`}
                  onClick={() => onReviewChapter(item)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-45 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Réviser</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
