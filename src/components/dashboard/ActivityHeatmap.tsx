import {
  formatDurationHuman,
  type ActivityHeatmap as ActivityHeatmapData,
  type HeatmapDay,
} from '../../engine/dashboardStats';

export interface ActivityHeatmapProps {
  heatmap: ActivityHeatmapData;
}

const DAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

const INTENSITY_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-neutral-100 dark:bg-neutral-800/80',
  1: 'bg-emerald-200 dark:bg-emerald-900/70',
  2: 'bg-emerald-400 dark:bg-emerald-700',
  3: 'bg-emerald-500 dark:bg-emerald-600',
  4: 'bg-emerald-700 dark:bg-emerald-400',
};

function formatDayTooltip(day: HeatmapDay): string {
  const cardsLabel = `${day.cardsReviewed} ${day.cardsReviewed === 1 ? 'carte' : 'cartes'}`;
  const minutes = Math.round(day.studySeconds / 60);
  return `${day.date} : ${cardsLabel} · ${minutes} min`;
}

export function ActivityHeatmap({ heatmap }: ActivityHeatmapProps) {
  return (
    <section
      aria-labelledby="dashboard-heatmap-heading"
      className="rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="dashboard-heatmap-heading"
          className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
        >
          Calendrier d&apos;activité
        </h2>
        <p className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
          {heatmap.weeks.length} dernières semaines · {heatmap.totalCards}{' '}
          {heatmap.totalCards === 1 ? 'carte' : 'cartes'} ·{' '}
          {formatDurationHuman(heatmap.totalSeconds)}
        </p>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex min-w-full items-start gap-2">
          <div
            aria-hidden="true"
            className="grid grid-rows-7 gap-1.5 pr-1 text-[10px] leading-3.5 text-neutral-400 sm:leading-4 dark:text-neutral-500"
          >
            {DAY_LABELS.map((label, idx) => (
              <span
                key={label}
                className={idx % 2 === 0 ? 'visible' : 'invisible'}
              >
                {label}
              </span>
            ))}
          </div>

          <div
            role="grid"
            aria-label="Activité des 12 dernières semaines"
            className="flex flex-1 justify-between gap-1.5 sm:justify-start"
          >
            {heatmap.weeks.map((week, weekIndex) => (
              <div
                key={week[0]?.date ?? weekIndex}
                role="row"
                className="grid grid-rows-7 gap-1.5"
              >
                {week.map((day) => {
                  const label = formatDayTooltip(day);
                  const colorClass = day.isFuture
                    ? 'bg-neutral-100/50 opacity-40 dark:bg-neutral-800/30'
                    : INTENSITY_CLASSES[day.intensity];
                  const todayRing = day.isToday
                    ? 'ring-2 ring-neutral-900 ring-offset-1 ring-offset-white dark:ring-neutral-100 dark:ring-offset-neutral-900'
                    : '';

                  return (
                    <div
                      key={day.date}
                      role="gridcell"
                      data-testid="heatmap-day"
                      data-date={day.date}
                      data-intensity={day.intensity}
                      data-today={day.isToday ? 'true' : 'false'}
                      data-future={day.isFuture ? 'true' : 'false'}
                      title={label}
                      aria-label={label}
                      className={`h-3.5 w-3.5 rounded-[4px] transition-colors sm:h-4 sm:w-4 ${colorClass} ${todayRing}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
        <span>Moins</span>
        {([0, 1, 2, 3, 4] as const).map((level) => (
          <span
            key={level}
            aria-hidden="true"
            className={`h-3 w-3 rounded-[3px] ${INTENSITY_CLASSES[level]}`}
          />
        ))}
        <span>Plus</span>
      </div>
    </section>
  );
}
