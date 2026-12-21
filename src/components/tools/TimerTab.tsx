import { useId, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Clock,
  Coffee,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';
import {
  formatClockMmSs,
  useTimer,
  type TimerMode,
} from '../../contexts/timerTypes';
import { db } from '../../db/database';
import {
  computeStudyTimeStats,
  formatDurationHuman,
} from '../../engine/dashboardStats';
import { collectActiveSubjects, type NodeIndex } from '../../engine/hierarchy';

const MODE_OPTIONS: readonly { id: TimerMode; label: string }[] = [
  { id: 'stopwatch', label: 'Chronomètre libre' },
  { id: 'pomodoro', label: 'Pomodoro' },
];

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatSessionDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return DATE_TIME_FORMATTER.format(parsed);
}

export function TimerTab({ index }: { index: NodeIndex }) {
  const clockHeadingId = useId();
  const statsHeadingId = useId();
  const historyHeadingId = useId();
  const subjectSelectId = useId();
  const workInputId = useId();
  const breakInputId = useId();

  const timer = useTimer();
  const [now] = useState(() => new Date());

  const sessions = useLiveQuery(() => db.studySessions.toArray());
  const activities = useLiveQuery(() => db.dailyActivity.toArray());

  const [prevWorkMinutes, setPrevWorkMinutes] = useState(timer.workMinutes);
  const [prevBreakMinutes, setPrevBreakMinutes] = useState(timer.breakMinutes);
  const [workDraft, setWorkDraft] = useState(() => String(timer.workMinutes));
  const [breakDraft, setBreakDraft] = useState(() =>
    String(timer.breakMinutes),
  );
  const [durationError, setDurationError] = useState<string | null>(null);
  const [durationSaved, setDurationSaved] = useState(false);

  const [savingSession, setSavingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  if (
    timer.workMinutes !== prevWorkMinutes ||
    timer.breakMinutes !== prevBreakMinutes
  ) {
    setPrevWorkMinutes(timer.workMinutes);
    setPrevBreakMinutes(timer.breakMinutes);
    setWorkDraft(String(timer.workMinutes));
    setBreakDraft(String(timer.breakMinutes));
  }

  const activeSubjects = useMemo(() => collectActiveSubjects(index), [index]);

  const stats = useMemo(
    () =>
      computeStudyTimeStats(
        sessions ?? [],
        activities ?? [],
        index,
        now,
      ),
    [sessions, activities, index, now],
  );

  const recentTimerSessions = useMemo(() => {
    if (!sessions) return [];
    return sessions
      .filter((s) => s.mode === 'stopwatch' || s.mode === 'pomodoro')
      .sort((a, b) => b.endedAt.localeCompare(a.endedAt))
      .slice(0, 10);
  }, [sessions]);

  const maxSubjectSeconds = stats.bySubject[0]?.seconds ?? 1;

  const isModeDisabled =
    timer.status === 'running' || timer.status === 'paused';
  const areDurationsDisabled =
    timer.status === 'running' ||
    (timer.status === 'paused' && timer.phase === 'work');

  const isBreakPrompt =
    timer.mode === 'pomodoro' &&
    timer.phase === 'break' &&
    timer.status === 'paused' &&
    timer.accumulatedSeconds === 0;

  const phaseBadgeLabel =
    timer.mode === 'stopwatch'
      ? 'Chronomètre libre'
      : timer.phase === 'break'
        ? 'Pomodoro · Pause'
        : 'Pomodoro · Travail';

  const selectedSubjectValue =
    timer.subjectId &&
    activeSubjects.some((subject) => subject.id === timer.subjectId)
      ? timer.subjectId
      : '';

  const handleApplyDurations = (event: FormEvent) => {
    event.preventDefault();
    if (areDurationsDisabled) return;

    const parsedWork = Number(workDraft.trim());
    const parsedBreak = Number(breakDraft.trim());
    if (
      !Number.isInteger(parsedWork) ||
      parsedWork < 1 ||
      parsedWork > 120
    ) {
      setDurationError('La durée de travail doit être un entier entre 1 et 120 min.');
      setDurationSaved(false);
      return;
    }
    if (
      !Number.isInteger(parsedBreak) ||
      parsedBreak < 1 ||
      parsedBreak > 60
    ) {
      setDurationError('La durée de pause doit être un entier entre 1 et 60 min.');
      setDurationSaved(false);
      return;
    }

    setDurationError(null);
    timer.setPomodoroDurations(parsedWork, parsedBreak);
    setDurationSaved(true);
  };

  const handleStopAndSave = async () => {
    if (savingSession) return;
    setSavingSession(true);
    setSessionError(null);
    try {
      await timer.stopAndSave();
    } catch {
      setSessionError("Impossible d'enregistrer la session.");
    } finally {
      setSavingSession(false);
    }
  };

  return (
    <div className="space-y-6">
      <section
        aria-labelledby={clockHeadingId}
        className="space-y-5 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2
              id={clockHeadingId}
              className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
            >
              Chronomètre &amp; Pomodoro
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Chronométrez vos séances par matière sans quitter vos révisions.
            </p>
          </div>

          <div
            role="group"
            aria-label="Mode du chronomètre"
            className="inline-flex rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800/80"
          >
            {MODE_OPTIONS.map((option) => {
              const active = timer.mode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={isModeDisabled}
                  aria-pressed={active}
                  onClick={() => {
                    timer.setMode(option.id);
                    setDurationError(null);
                    setDurationSaved(false);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-60 ${
                    active
                      ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-neutral-100'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {timer.lastNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <span>{timer.lastNotice}</span>
            <button
              type="button"
              onClick={() => timer.dismissNotice()}
              aria-label="Fermer la notification"
              className="rounded-lg p-1 text-emerald-700 transition-colors hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="flex flex-col items-center gap-4 rounded-2xl border border-neutral-200/80 bg-neutral-50/60 px-4 py-6 dark:border-neutral-800 dark:bg-neutral-950/40">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              timer.phase === 'break'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                : 'bg-neutral-200/70 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200'
            }`}
          >
            {timer.phase === 'break' ? (
              <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{phaseBadgeLabel}</span>
          </span>

          <div
            aria-live="off"
            className="font-mono text-5xl font-semibold tabular-nums tracking-tight text-neutral-900 sm:text-6xl dark:text-neutral-100"
          >
            {formatClockMmSs(timer.displaySeconds)}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {timer.status === 'idle' ? (
              <button
                type="button"
                onClick={() => timer.start()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Démarrer
              </button>
            ) : isBreakPrompt ? (
              <>
                <button
                  type="button"
                  onClick={() => timer.startBreak()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Démarrer la pause
                </button>
                <button
                  type="button"
                  onClick={() => timer.skipBreak()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <SkipForward className="h-4 w-4" aria-hidden="true" />
                  Passer la pause
                </button>
              </>
            ) : timer.phase === 'break' ? (
              <>
                {timer.status === 'running' ? (
                  <button
                    type="button"
                    onClick={() => timer.pause()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => timer.resume()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Reprendre
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => timer.skipBreak()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <SkipForward className="h-4 w-4" aria-hidden="true" />
                  Passer la pause
                </button>
              </>
            ) : (
              <>
                {timer.status === 'running' ? (
                  <button
                    type="button"
                    onClick={() => timer.pause()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => timer.resume()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Reprendre
                  </button>
                )}

                <button
                  type="button"
                  disabled={savingSession}
                  onClick={() => void handleStopAndSave()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {savingSession ? 'Enregistrement…' : 'Terminer et enregistrer'}
                </button>

                <button
                  type="button"
                  disabled={savingSession}
                  onClick={() => timer.resetDiscard()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Réinitialiser
                </button>
              </>
            )}
          </div>

          {sessionError && (
            <p
              role="alert"
              className="text-xs font-medium text-red-600 dark:text-red-400"
            >
              {sessionError}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor={subjectSelectId}
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              Matière associée
            </label>
            <select
              id={subjectSelectId}
              value={selectedSubjectValue}
              onChange={(event) =>
                timer.setSubjectId(event.target.value || null)
              }
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            >
              <option value="">Général / Sans matière</option>
              {activeSubjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>

          {timer.mode === 'pomodoro' && (
            <form
              noValidate
              onSubmit={handleApplyDurations}
              className="space-y-2"
            >
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor={workInputId}
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    Travail (min)
                  </label>
                  <input
                    id={workInputId}
                    type="number"
                    min="1"
                    max="120"
                    step="1"
                    disabled={areDurationsDisabled}
                    value={workDraft}
                    onChange={(event) => {
                      setWorkDraft(event.target.value);
                      if (durationError) setDurationError(null);
                      if (durationSaved) setDurationSaved(false);
                    }}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={breakInputId}
                    className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    Pause (min)
                  </label>
                  <input
                    id={breakInputId}
                    type="number"
                    min="1"
                    max="60"
                    step="1"
                    disabled={areDurationsDisabled}
                    value={breakDraft}
                    onChange={(event) => {
                      setBreakDraft(event.target.value);
                      if (durationError) setDurationError(null);
                      if (durationSaved) setDurationSaved(false);
                    }}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                {durationError ? (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {durationError}
                  </p>
                ) : (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {durationSaved ? 'Durées appliquées.' : ''}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={areDurationsDisabled}
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
                >
                  Appliquer
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      <section
        aria-labelledby={statsHeadingId}
        className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
      >
        <div className="flex items-center gap-2">
          <Clock
            className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
            aria-hidden="true"
          />
          <h2
            id={statsHeadingId}
            className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
          >
            Statistiques de temps
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-950/40">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Aujourd&apos;hui
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-neutral-900 dark:text-neutral-100">
              {formatDurationHuman(stats.todaySeconds)}
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-950/40">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Cette semaine
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-neutral-900 dark:text-neutral-100">
              {formatDurationHuman(stats.weekSeconds)}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 border-t border-neutral-100 pt-4 dark:border-neutral-800">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Répartition par matière (semaine)
          </h3>

          {stats.bySubject.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Aucune session enregistrée cette semaine.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {stats.bySubject.map((item) => {
                const widthPercent = Math.max(
                  4,
                  Math.round((item.seconds / maxSubjectSeconds) * 100),
                );
                return (
                  <li
                    key={item.subjectId ?? '__general__'}
                    className="space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2 font-medium text-neutral-800 dark:text-neutral-200">
                        {item.color && (
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                        )}
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-neutral-600 dark:text-neutral-400">
                        {formatDurationHuman(item.seconds)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                      <div
                        className="h-full rounded-full bg-neutral-800 transition-all dark:bg-neutral-200"
                        style={{
                          width: `${widthPercent}%`,
                          ...(item.color
                            ? { backgroundColor: item.color }
                            : {}),
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section
        aria-labelledby={historyHeadingId}
        className="space-y-3 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
      >
        <h2
          id={historyHeadingId}
          className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
        >
          Historique récent
        </h2>

        {sessions === undefined ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Chargement…
          </p>
        ) : recentTimerSessions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-neutral-200 px-4 py-5 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
            Aucune session chronométrée enregistrée pour le moment.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {recentTimerSessions.map((session) => {
              const subject = session.subjectId
                ? index.byId.get(session.subjectId)
                : undefined;
              const subjectLabel = session.subjectId
                ? (subject?.name ?? 'Matière supprimée')
                : 'Général';

              return (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      {session.mode === 'pomodoro' ? 'Pomodoro' : 'Chronomètre'}
                    </span>

                    <span className="flex min-w-0 items-center gap-1.5 font-medium text-neutral-900 dark:text-neutral-100">
                      {subject?.color && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: subject.color }}
                        />
                      )}
                      <span className="truncate">{subjectLabel}</span>
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
                    <span>{formatSessionDateTime(session.endedAt)}</span>
                    <span className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                      {formatDurationHuman(session.durationSeconds)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
