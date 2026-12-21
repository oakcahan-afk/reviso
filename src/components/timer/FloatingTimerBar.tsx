import { useState } from 'react';
import { Link } from 'react-router';
import { Check, Coffee, Pause, Play, SkipForward, Timer, X } from 'lucide-react';
import { formatClockMmSs, useTimer } from '../../contexts/timerTypes';
import { useNodeIndex } from '../../hooks/useNodeIndex';

export interface FloatingTimerBarProps {
  compact?: boolean;
  className?: string;
}

export function FloatingTimerBar({
  compact = false,
  className = '',
}: FloatingTimerBarProps) {
  const timer = useTimer();
  const nodeIndex = useNodeIndex();
  const [isSaving, setIsSaving] = useState(false);

  if (timer.status === 'idle' && timer.lastNotice === null) {
    return null;
  }

  const handleStopAndSave = () => {
    if (isSaving) return;
    setIsSaving(true);
    void timer
      .stopAndSave()
      .catch(() => {
        /* handled via timer.lastNotice */
      })
      .finally(() => {
        setIsSaving(false);
      });
  };

  const subject =
    timer.subjectId && nodeIndex ? nodeIndex.byId.get(timer.subjectId) : undefined;

  const isBreakPrompt =
    timer.mode === 'pomodoro' &&
    timer.phase === 'break' &&
    timer.status === 'paused' &&
    timer.accumulatedSeconds === 0 &&
    timer.lastNotice !== null;

  const modeLabel =
    timer.mode === 'stopwatch'
      ? 'Chronomètre'
      : timer.phase === 'break'
        ? 'Pomodoro · Pause'
        : 'Pomodoro · Travail';

  return (
    <div className={className}>
      <section
        aria-label="Chronomètre actif"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white/95 text-neutral-900 shadow-xs backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95 dark:text-neutral-100 ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-sm'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-medium ${
              timer.phase === 'break'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
            }`}
          >
            {timer.phase === 'break' ? (
              <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{modeLabel}</span>
          </span>

          {subject && (
            <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300">
              {subject.color && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: subject.color }}
                />
              )}
              <span className="truncate max-w-[12rem]">{subject.name}</span>
            </span>
          )}

          {timer.status !== 'idle' && (
            <span className="font-mono text-sm font-semibold tabular-nums tracking-tight text-neutral-900 dark:text-neutral-100">
              {formatClockMmSs(timer.displaySeconds)}
            </span>
          )}

          {timer.lastNotice && (
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
              {timer.lastNotice}
            </span>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {timer.status === 'idle' && timer.lastNotice !== null ? (
            <>
              <button
                type="button"
                onClick={() => timer.start()}
                className="inline-flex items-center gap-1 rounded-lg bg-neutral-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Nouveau cycle
              </button>
              {!compact && (
                <Link
                  to="/outils?tab=timer"
                  className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  Ouvrir
                </Link>
              )}
              <button
                type="button"
                onClick={() => timer.dismissNotice()}
                aria-label="Fermer la notification"
                className="inline-flex items-center justify-center rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          ) : isBreakPrompt ? (
            <>
              <button
                type="button"
                onClick={() => timer.startBreak()}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Démarrer la pause
              </button>
              <button
                type="button"
                onClick={() => timer.skipBreak()}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                Passer
              </button>
              {!compact && (
                <Link
                  to="/outils?tab=timer"
                  className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  Ouvrir
                </Link>
              )}
            </>
          ) : (
            <>
              {timer.status === 'running' ? (
                <button
                  type="button"
                  onClick={() => timer.pause()}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => timer.resume()}
                  className="inline-flex items-center gap-1 rounded-lg bg-neutral-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Reprendre
                </button>
              )}

              {timer.phase === 'work' ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleStopAndSave}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {isSaving ? 'Enregistrement…' : 'Terminer'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => timer.skipBreak()}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                  Passer la pause
                </button>
              )}

              {!compact && (
                <Link
                  to="/outils?tab=timer"
                  className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  Ouvrir
                </Link>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
