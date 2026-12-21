import { useId, useMemo, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { smoothOverdueCards } from '../../db/reviews';
import { computeSmoothedDueDates } from '../../engine/fsrs';
import type { CardProgress } from '../../types';
import { Modal } from '../common/Modal';

export interface SmoothOverdueModalProps {
  open: boolean;
  onClose: () => void;
  overdueProgress: CardProgress[];
  now: Date;
  onSmoothed?: (count: number, days: number) => void;
}

const PRESET_DAYS = [3, 5, 7] as const;
const MIN_DAYS = 2;
const MAX_DAYS = 14;

function formatDayBucketLabel(dayOffset: number, now: Date): string {
  if (dayOffset === 0) return 'Aujourd’hui';
  if (dayOffset === 1) return 'Demain';
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + dayOffset,
  );
  const shortDate = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(target);
  return `J+${dayOffset} · ${shortDate}`;
}

export function SmoothOverdueModal({
  open,
  onClose,
  overdueProgress,
  now,
  onSmoothed,
}: SmoothOverdueModalProps) {
  const customInputId = useId();
  const [daysInput, setDaysInput] = useState('5');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedDays = Number(daysInput);
  const isValidDays =
    daysInput.trim().length > 0 &&
    Number.isInteger(parsedDays) &&
    parsedDays >= MIN_DAYS &&
    parsedDays <= MAX_DAYS;

  const previewBuckets = useMemo(() => {
    if (!isValidDays || overdueProgress.length === 0) return [];
    const updates = computeSmoothedDueDates(overdueProgress, parsedDays, now);
    const countsByOffset = new Map<number, number>();
    for (let offset = 0; offset < parsedDays; offset += 1) {
      countsByOffset.set(offset, 0);
    }
    for (const update of updates) {
      countsByOffset.set(
        update.dayOffset,
        (countsByOffset.get(update.dayOffset) ?? 0) + 1,
      );
    }
    return Array.from(countsByOffset.entries()).map(([dayOffset, count]) => ({
      dayOffset,
      label: formatDayBucketLabel(dayOffset, now),
      count,
    }));
  }, [isValidDays, overdueProgress, parsedDays, now]);

  const handleSelectPreset = (days: number) => {
    setDaysInput(String(days));
    setError(null);
  };

  const handleConfirm = async () => {
    if (!isValidDays || overdueProgress.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const cardIds = overdueProgress.map((item) => item.cardId);
      const smoothedCount = await smoothOverdueCards(cardIds, parsedDays, now);
      onSmoothed?.(smoothedCount, parsedDays);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de lisser votre retard pour le moment.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (submitting) return;
    setError(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Lisser mon retard"
      size="md"
      closeDisabled={submitting}
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
          Répartissez vos{' '}
          <strong className="font-semibold text-neutral-900 dark:text-neutral-100">
            {overdueProgress.length}{' '}
            {overdueProgress.length > 1
              ? 'cartes en retard'
              : 'carte en retard'}
          </strong>{' '}
          sur plusieurs jours. Les cartes les plus anciennes restent programmées
          dès aujourd’hui.
        </p>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
            Durée de répartition
          </p>
          <div className="flex flex-wrap gap-2">
            {PRESET_DAYS.map((preset) => {
              const selected = isValidDays && parsedDays === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectPreset(preset)}
                  className={`rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    selected
                      ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                  }`}
                >
                  {preset} jours
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <label
              htmlFor={customInputId}
              className="text-xs text-neutral-600 dark:text-neutral-300"
            >
              Autre durée (2 à 14 jours)
            </label>
            <input
              id={customInputId}
              type="number"
              min={MIN_DAYS}
              max={MAX_DAYS}
              step={1}
              value={daysInput}
              onChange={(event) => {
                setDaysInput(event.target.value);
                setError(null);
              }}
              className="w-20 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5 text-sm tabular-nums text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            />
          </div>
          {!isValidDays && (
            <p className="text-xs text-red-600 dark:text-red-400">
              Veuillez saisir un nombre entier compris entre 2 et 14 jours.
            </p>
          )}
        </div>

        {previewBuckets.length > 0 && (
          <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
            <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Aperçu de la répartition</span>
            </div>
            <ul className="divide-y divide-neutral-200/70 text-xs dark:divide-neutral-800">
              {previewBuckets.map((bucket) => (
                <li
                  key={bucket.dayOffset}
                  className="flex items-center justify-between py-1.5 first:pt-0 last:pb-0"
                >
                  <span className="text-neutral-700 dark:text-neutral-200">
                    {bucket.label}
                  </span>
                  <span className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                    {bucket.count}{' '}
                    {bucket.count > 1 ? 'cartes' : 'carte'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
          Seules les dates d’échéance sont ajustées : la stabilité, la difficulté
          et votre historique de révision FSRS restent intacts.
        </p>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handleClose}
            className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!isValidDays || overdueProgress.length === 0 || submitting}
            onClick={() => {
              void handleConfirm();
            }}
            className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            {submitting ? 'Application…' : 'Appliquer le lissage'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
