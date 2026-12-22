import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Clock, Flame, Play, Timer } from 'lucide-react';
import { BackupReminderBanner } from '../components/backup/BackupReminderBanner';
import { LoadDemoButton } from '../components/common/LoadDemoButton';
import { ActivityHeatmap } from '../components/dashboard/ActivityHeatmap';
import { HighYieldCard } from '../components/dashboard/HighYieldCard';
import { UpcomingExamsCard } from '../components/dashboard/UpcomingExamsCard';
import { db } from '../db/database';
import { DEFAULT_SETTINGS } from '../db/settings';
import {
  buildActivityHeatmap,
  computeStreak,
  computeStudyTimeStats,
  formatDurationHuman,
  getSubjectsWithDueCards,
  getUpcomingExams,
  type SubjectDueSummary,
} from '../engine/dashboardStats';
import {
  computeHighYieldChapters,
  type HighYieldChapter,
} from '../engine/mastery';
import { buildDailyQueue } from '../engine/sessionQueue';
import { useNodeIndex } from '../hooks/useNodeIndex';
import type { CardProgress, StudySessionConfig } from '../types';

export function DashboardPage() {
  const navigate = useNavigate();
  const [now] = useState(() => new Date());

  const index = useNodeIndex();
  const cards = useLiveQuery(() => db.cards.toArray());
  const progressList = useLiveQuery(() => db.cardProgress.toArray());
  const activities = useLiveQuery(() => db.dailyActivity.toArray());
  const sessions = useLiveQuery(() => db.studySessions.toArray());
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

  const dashboardData = useMemo(() => {
    if (
      !index ||
      cards === undefined ||
      progressList === undefined ||
      activities === undefined ||
      sessions === undefined ||
      settings === undefined
    ) {
      return null;
    }

    const daily = buildDailyQueue({
      cards,
      progressMap,
      index,
      settings,
      scopeNodeId: null,
      now,
    });

    const subjectsWithDue = getSubjectsWithDueCards({
      cards,
      progressMap,
      index,
      settings,
      now,
    });

    const streak = computeStreak(activities, now);
    const heatmap = buildActivityHeatmap(activities, now, 12);
    const upcomingExams = getUpcomingExams(index, now);
    const studyTime = computeStudyTimeStats(sessions, activities, index, now);
    const highYieldChapters = computeHighYieldChapters({
      index,
      cards,
      progressMap,
      settings,
      now,
      limit: 5,
    });

    return {
      daily,
      subjectsWithDue,
      streak,
      heatmap,
      upcomingExams,
      studyTime,
      highYieldChapters,
    };
  }, [index, cards, progressList, activities, sessions, settings, progressMap, now]);

  if (
    !index ||
    cards === undefined ||
    progressList === undefined ||
    activities === undefined ||
    sessions === undefined ||
    settings === undefined ||
    dashboardData === null
  ) {
    return (
      <section className="py-8 text-sm text-neutral-500 dark:text-neutral-400">
        Chargement…
      </section>
    );
  }

  const {
    daily,
    subjectsWithDue,
    streak,
    heatmap,
    upcomingExams,
    studyTime,
    highYieldChapters,
  } = dashboardData;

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

  const handleReviewSubject = (item: SubjectDueSummary) => {
    if (item.cardIds.length === 0) return;
    const config: StudySessionConfig = {
      mode: 'daily',
      title: item.subject.name,
      cardIds: item.cardIds,
      updateFsrs: true,
      subjectId: item.subject.id,
      returnTo: '/',
    };
    void navigate('/session', { state: config });
  };

  const handleReviewHighYield = (item: HighYieldChapter) => {
    if (item.dailyCardIds.length > 0) {
      const config: StudySessionConfig = {
        mode: 'daily',
        title: item.chapter.name,
        cardIds: item.dailyCardIds,
        updateFsrs: true,
        subjectId: item.subject?.id,
        returnTo: '/',
      };
      void navigate('/session', { state: config });
      return;
    }

    if (item.eligibleCardIds.length > 0) {
      const config: StudySessionConfig = {
        mode: 'targeted',
        title: item.chapter.name,
        cardIds: item.eligibleCardIds,
        updateFsrs: false,
        subjectId: item.subject?.id,
        returnTo: '/',
      };
      void navigate('/session', { state: config });
    }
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
        <div className="space-y-4">
          <BackupReminderBanner />

          {/* 1. Session du jour + matières dues */}
          <div className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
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

            {subjectsWithDue.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800/80">
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  Par matière :
                </span>
                {subjectsWithDue.map((item) => (
                  <button
                    key={item.subject.id}
                    type="button"
                    onClick={() => handleReviewSubject(item)}
                    className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    {item.subject.color && (
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: item.subject.color }}
                      />
                    )}
                    <span>{item.subject.name}</span>
                    <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-neutral-700 tabular-nums dark:bg-neutral-800 dark:text-neutral-200">
                      {item.totalCount}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Ligne Synthèse : Streak + Temps travaillé */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section
              data-testid="dashboard-streak-card"
              aria-labelledby="dashboard-streak-heading"
              className="flex flex-col justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame
                    className="h-4 w-4 text-orange-500 dark:text-orange-400"
                    aria-hidden="true"
                  />
                  <h2
                    id="dashboard-streak-heading"
                    className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
                  >
                    Jours d&apos;affilée
                  </h2>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    streak.activeToday
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {streak.activeToday
                    ? "Validé aujourd'hui"
                    : "À valider aujourd'hui"}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3">
                <p className="text-2xl font-semibold tracking-tight text-neutral-900 tabular-nums dark:text-neutral-100">
                  {streak.currentStreak}{' '}
                  {streak.currentStreak > 1 ? 'jours' : 'jour'}
                </p>
                <p className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                  Record : {streak.longestStreak} j
                </p>
              </div>
            </section>

            <section
              data-testid="dashboard-time-card"
              aria-labelledby="dashboard-time-heading"
              className="flex flex-col justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock
                    className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
                    aria-hidden="true"
                  />
                  <h2
                    id="dashboard-time-heading"
                    className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
                  >
                    Temps travaillé
                  </h2>
                </div>

                <Link
                  to="/outils?tab=timer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Chronomètre</span>
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Aujourd&apos;hui
                  </p>
                  <p className="mt-0.5 text-xl font-semibold tracking-tight text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatDurationHuman(studyTime.todaySeconds)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Cette semaine
                  </p>
                  <p className="mt-0.5 text-xl font-semibold tracking-tight text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatDurationHuman(studyTime.weekSeconds)}
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* 3. Calendrier d'activité (12 semaines) */}
          <ActivityHeatmap heatmap={heatmap} />

          {/* 4. Examens à venir & Chapitres prioritaires */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <UpcomingExamsCard exams={upcomingExams} />
            <HighYieldCard
              chapters={highYieldChapters}
              onReviewChapter={handleReviewHighYield}
            />
          </div>
        </div>
      )}
    </section>
  );
}
