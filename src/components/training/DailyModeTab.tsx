import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  Play,
} from 'lucide-react';
import { DEFAULT_OVERDUE_THRESHOLD } from '../../engine/fsrs';
import type { NodeIndex } from '../../engine/hierarchy';
import { buildDailyQueue } from '../../engine/sessionQueue';
import type {
  AppSettings,
  Card,
  CardProgress,
  StudySessionConfig,
} from '../../types';
import { ScopeSelect } from './ScopeSelect';
import { getScopeLabel, resolveScopeSubjectId } from './scopeHelpers';
import { SmoothOverdueModal } from './SmoothOverdueModal';

export interface DailyModeTabProps {
  cards: Card[];
  progressMap: Map<string, CardProgress>;
  index: NodeIndex;
  settings: AppSettings;
  now: Date;
}

export function DailyModeTab({
  cards,
  progressMap,
  index,
  settings,
  now,
}: DailyModeTabProps) {
  const navigate = useNavigate();
  const [scopeNodeId, setScopeNodeId] = useState<string | null>(null);
  const [smoothModalOpen, setSmoothModalOpen] = useState(false);
  const [smoothedMessage, setSmoothedMessage] = useState<string | null>(null);

  const daily = useMemo(
    () =>
      buildDailyQueue({
        cards,
        progressMap,
        index,
        settings,
        scopeNodeId,
        now,
      }),
    [cards, progressMap, index, settings, scopeNodeId, now],
  );

  const overdueThreshold =
    settings.overdueSmoothingThreshold ?? DEFAULT_OVERDUE_THRESHOLD;

  const overdueProgress = useMemo(
    () =>
      daily.overdueCards
        .map((card) => progressMap.get(card.id))
        .filter((item): item is CardProgress => item !== undefined),
    [daily.overdueCards, progressMap],
  );

  const showSmoothBanner = daily.overdueCards.length >= overdueThreshold;
  const totalInQueue = daily.queue.length;
  const scopeLabel = getScopeLabel(scopeNodeId, index);

  const handleLaunchSession = () => {
    if (totalInQueue === 0) return;
    const subjectId = resolveScopeSubjectId(scopeNodeId, index);
    const sessionConfig: StudySessionConfig = {
      mode: 'daily',
      title:
        scopeNodeId === null
          ? 'Session du jour'
          : `Session du jour — ${scopeLabel}`,
      cardIds: daily.queue.map((card) => card.id),
      updateFsrs: true,
      ...(subjectId !== undefined ? { subjectId } : {}),
      returnTo: '/entrainement',
    };
    navigate('/session', { state: sessionConfig });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Session du jour (FSRS)
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Révisez vos cartes dues et introduisez de nouvelles notions dans
              la limite de votre plafond quotidien.
            </p>
          </div>
          <ScopeSelect
            index={index}
            value={scopeNodeId}
            onChange={(next) => {
              setScopeNodeId(next);
              setSmoothedMessage(null);
            }}
            label="Périmètre de révision"
            className="w-full sm:w-72"
          />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/60">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Cartes dues aujourd’hui
            </p>
            <p
              data-testid="daily-due-count"
              className="mt-1 text-2xl font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
            >
              {daily.dueCards.length}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Échéances du jour et en retard
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/60">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Nouvelles cartes aujourd’hui
            </p>
            <p
              data-testid="daily-new-count"
              className="mt-1 text-2xl font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
            >
              {daily.newCards.length}
            </p>
            <p className="mt-1 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
              {daily.totalAvailableNew}{' '}
              {daily.totalAvailableNew > 1 ? 'disponibles' : 'disponible'} ·
              plafond restant : {daily.remainingGlobalNewCap}
            </p>
          </div>

          <div
            className={`rounded-xl border p-4 ${
              daily.overdueCards.length > 0
                ? 'border-amber-200 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/30'
                : 'border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-950/60'
            }`}
          >
            <p
              className={`text-xs font-medium ${
                daily.overdueCards.length > 0
                  ? 'text-amber-800 dark:text-amber-300'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              En retard
            </p>
            <p
              data-testid="daily-overdue-count"
              className={`mt-1 text-2xl font-semibold tabular-nums ${
                daily.overdueCards.length > 0
                  ? 'text-amber-900 dark:text-amber-200'
                  : 'text-neutral-900 dark:text-neutral-100'
              }`}
            >
              {daily.overdueCards.length}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Échéance dépassée avant aujourd’hui
            </p>
          </div>
        </div>

        {showSmoothBanner && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/40">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-amber-950 dark:text-amber-100">
                  {daily.overdueCards.length} cartes en retard dans ce périmètre
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  Vous pouvez étaler ce retard sur plusieurs jours sans pénaliser
                  votre algorithme FSRS.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSmoothModalOpen(true)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 dark:border-amber-700 dark:bg-neutral-900 dark:text-amber-200 dark:hover:bg-amber-950/60"
            >
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              Lisser mon retard
            </button>
          </div>
        )}

        {smoothedMessage && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{smoothedMessage}</span>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3 border-t border-neutral-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            {totalInQueue === 0 ? (
              'Vous êtes à jour pour aujourd’hui sur ce périmètre.'
            ) : (
              <>
                <strong className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {totalInQueue} {totalInQueue > 1 ? 'cartes' : 'carte'}
                </strong>{' '}
                prêtes pour votre session ({daily.dueCards.length}{' '}
                {daily.dueCards.length > 1 ? 'dues' : 'due'} +{' '}
                {daily.newCards.length}{' '}
                {daily.newCards.length > 1 ? 'nouvelles' : 'nouvelle'}).
              </>
            )}
          </p>
          <button
            type="button"
            disabled={totalInQueue === 0}
            onClick={handleLaunchSession}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Lancer la session
            {totalInQueue > 0 ? ` (${totalInQueue})` : ''}
          </button>
        </div>
      </div>

      <SmoothOverdueModal
        open={smoothModalOpen}
        onClose={() => setSmoothModalOpen(false)}
        overdueProgress={overdueProgress}
        now={now}
        onSmoothed={(count, days) => {
          setSmoothedMessage(
            `${count} ${count > 1 ? 'cartes réparties' : 'carte répartie'} sur ${days} jours.`,
          );
        }}
      />
    </div>
  );
}
