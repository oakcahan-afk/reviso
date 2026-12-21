import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Play } from 'lucide-react';
import { LoadDemoButton } from '../components/common/LoadDemoButton';
import { db } from '../db/database';
import { DEFAULT_SETTINGS } from '../db/settings';
import { buildDailyQueue } from '../engine/sessionQueue';
import { useNodeIndex } from '../hooks/useNodeIndex';
import type { CardProgress, StudySessionConfig } from '../types';

export function DashboardPage() {
  const navigate = useNavigate();
  const [now] = useState(() => new Date());

  const index = useNodeIndex();
  const cards = useLiveQuery(() => db.cards.toArray());
  const progressList = useLiveQuery(() => db.cardProgress.toArray());
  const settings = useLiveQuery(
    async () => (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS,
  );

  const progressMap = useMemo(() => {
    const map = new Map<string, CardProgress>();
    if (!progressList) return map;
    for (const item of progressList) {
      map.set(item.cardId, item);
    }
    return map;
  }, [progressList]);

  const daily = useMemo(() => {
    if (
      !index ||
      cards === undefined ||
      progressList === undefined ||
      settings === undefined
    ) {
      return null;
    }
    return buildDailyQueue({
      cards,
      progressMap,
      index,
      settings,
      scopeNodeId: null,
      now,
    });
  }, [index, cards, progressList, settings, progressMap, now]);

  if (
    !index ||
    cards === undefined ||
    progressList === undefined ||
    settings === undefined ||
    daily === null
  ) {
    return (
      <section className="py-8 text-sm text-neutral-500 dark:text-neutral-400">
        Chargement…
      </section>
    );
  }

  const totalCount = daily.queue.length;
  const dueCount = daily.dueCards.length;
  const newCount = daily.newCards.length;

  const handleReviewAll = () => {
    if (totalCount === 0) return;
    const config: StudySessionConfig = {
      mode: 'daily',
      title: 'Session du jour',
      cardIds: daily.queue.map((card) => card.id),
      updateFsrs: true,
      returnTo: '/',
    };
    void navigate('/session', { state: config });
  };

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
        Accueil
      </h1>

      {index.byId.size === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-6 dark:border-neutral-700 dark:bg-neutral-900/40">
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Votre programme est vide. Chargez un exemple pour explorer Reviso ou
            créez votre première année dans Programme.
          </p>
          <LoadDemoButton />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-4 rounded-2xl border border-neutral-200/80 bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800 dark:bg-neutral-900/40">
            <div className="space-y-1">
              <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                Session du jour
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-300">
                {totalCount === 0 ? (
                  <>
                    <span
                      data-testid="dashboard-daily-total"
                      className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
                    >
                      0
                    </span>{' '}
                    carte à réviser aujourd&apos;hui — vous êtes à jour.
                  </>
                ) : (
                  <>
                    <span
                      data-testid="dashboard-daily-total"
                      className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
                    >
                      {totalCount}
                    </span>{' '}
                    {totalCount > 1 ? 'cartes' : 'carte'} à réviser aujourd&apos;hui
                  </>
                )}
              </p>
              <p className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                {dueCount} {dueCount > 1 ? 'dues' : 'due'} · {newCount}{' '}
                {newCount > 1 ? 'nouvelles' : 'nouvelle'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/entrainement"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              >
                <span>Entraînement</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                disabled={totalCount === 0}
                onClick={handleReviewAll}
                className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Tout réviser</span>
              </button>
            </div>
          </div>

          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Le tableau de bord arrive en Phase 4
          </p>
        </>
      )}
    </section>
  );
}
