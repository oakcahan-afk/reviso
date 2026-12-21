import { useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { LoadDemoButton } from '../components/common/LoadDemoButton';
import { DailyModeTab } from '../components/training/DailyModeTab';
import { ExamModeTab } from '../components/training/ExamModeTab';
import { GuidedModeTab } from '../components/training/GuidedModeTab';
import { TargetedModeTab } from '../components/training/TargetedModeTab';
import { db } from '../db/database';
import { DEFAULT_SETTINGS } from '../db/settings';
import { useNodeIndex } from '../hooks/useNodeIndex';
import type { CardProgress } from '../types';

type TrainingTabId = 'daily' | 'exam' | 'targeted' | 'guided';

interface TrainingTabDef {
  id: TrainingTabId;
  label: string;
}

const TRAINING_TABS: readonly TrainingTabDef[] = [
  { id: 'daily', label: 'Session du jour' },
  { id: 'exam', label: 'Examen & Annales' },
  { id: 'targeted', label: 'Révision ciblée' },
  { id: 'guided', label: 'Résolution guidée' },
];

function parseTrainingTab(raw: string | null): TrainingTabId {
  if (
    raw === 'daily' ||
    raw === 'exam' ||
    raw === 'targeted' ||
    raw === 'guided'
  ) {
    return raw;
  }
  return 'daily';
}

export function TrainingPage() {
  const tabsPrefix = useId();
  const [searchParams, setSearchParams] = useSearchParams();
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

  const activeTab = parseTrainingTab(searchParams.get('tab'));

  const handleSelectTab = (tabId: TrainingTabId) => {
    if (tabId === 'daily') {
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      setSearchParams(next, { replace: true });
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  if (
    !index ||
    cards === undefined ||
    progressList === undefined ||
    settings === undefined
  ) {
    return (
      <section className="py-8 text-sm text-neutral-500 dark:text-neutral-400">
        Chargement…
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          Entraînement
        </h1>
      </div>

      {index.byId.size === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-6 dark:border-neutral-700 dark:bg-neutral-900/40">
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Votre programme est vide. Chargez un exemple pour explorer les 4
            modes d’entraînement ou créez votre première année dans Programme.
          </p>
          <LoadDemoButton />
        </div>
      ) : (
        <>
          <div
            role="tablist"
            aria-label="Modes d’entraînement"
            className="flex flex-wrap gap-1 border-b border-neutral-200 dark:border-neutral-800"
          >
            {TRAINING_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`${tabsPrefix}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`${tabsPrefix}-panel-${tab.id}`}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`-mb-px border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    isActive
                      ? 'border-neutral-900 text-neutral-900 dark:border-neutral-100 dark:text-neutral-100'
                      : 'border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            id={`${tabsPrefix}-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`${tabsPrefix}-tab-${activeTab}`}
          >
            {activeTab === 'daily' && (
              <DailyModeTab
                cards={cards}
                progressMap={progressMap}
                index={index}
                settings={settings}
                now={now}
              />
            )}
            {activeTab === 'exam' && (
              <ExamModeTab cards={cards} index={index} />
            )}
            {activeTab === 'targeted' && (
              <TargetedModeTab
                cards={cards}
                progressMap={progressMap}
                index={index}
              />
            )}
            {activeTab === 'guided' && (
              <GuidedModeTab cards={cards} index={index} />
            )}
          </div>
        </>
      )}
    </section>
  );
}
