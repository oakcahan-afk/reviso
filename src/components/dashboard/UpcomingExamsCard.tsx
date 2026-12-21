import { Link } from 'react-router';
import { CalendarDays } from 'lucide-react';
import type { UpcomingExam } from '../../engine/dashboardStats';

export interface UpcomingExamsCardProps {
  exams: UpcomingExam[];
}

const EXAM_DATE_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function formatExamDate(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const localDate = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return EXAM_DATE_FORMATTER.format(localDate);
}

export function UpcomingExamsCard({ exams }: UpcomingExamsCardProps) {
  return (
    <section
      data-testid="dashboard-exams-card"
      aria-labelledby="dashboard-exams-heading"
      className="flex flex-col rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays
            className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
            aria-hidden="true"
          />
          <h2
            id="dashboard-exams-heading"
            className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
          >
            Examens à venir
          </h2>
        </div>
        <Link
          to="/programme"
          className="text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:text-neutral-100"
        >
          Programme
        </Link>
      </div>

      {exams.length === 0 ? (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Aucune date d&apos;examen renseignée. Ajoutez vos échéances dans{' '}
          <Link
            to="/programme"
            className="font-medium text-neutral-800 underline underline-offset-2 hover:text-neutral-950 dark:text-neutral-200 dark:hover:text-white"
          >
            Programme
          </Link>
          .
        </p>
      ) : (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
          {exams.map((exam) => {
            const isToday = exam.daysRemaining === 0;
            const isSoon = exam.daysRemaining <= 7;
            const badgeText = isToday
              ? "Aujourd'hui"
              : `J-${exam.daysRemaining}`;
            const badgeClass = isToday
              ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
              : isSoon
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200';

            return (
              <li
                key={exam.node.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {exam.node.type === 'subject' && exam.node.color && (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: exam.node.color }}
                      />
                    )}
                    <span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {exam.node.name}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
                    {formatExamDate(exam.examDate)}
                    {exam.parentLabel ? ` · ${exam.parentLabel}` : ''}
                  </p>
                </div>

                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${badgeClass}`}
                >
                  {badgeText}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
