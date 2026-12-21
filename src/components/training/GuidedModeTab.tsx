import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ListChecks, Play } from 'lucide-react';
import { getAncestors, type NodeIndex } from '../../engine/hierarchy';
import {
  buildGuidedQueue,
  getCardSubjectId,
  isCardArchived,
} from '../../engine/sessionQueue';
import type { Card, StudySessionConfig } from '../../types';
import { MathText } from '../common/MathText';
import { ScopeSelect } from './ScopeSelect';
import { getScopeLabel, resolveScopeSubjectId } from './scopeHelpers';

export interface GuidedModeTabProps {
  cards: Card[];
  index: NodeIndex;
}

function getExerciseBreadcrumb(card: Card, index: NodeIndex): string | null {
  const chapter = index.byId.get(card.chapterId);
  if (!chapter) return null;
  const subchapter = card.subchapterId
    ? index.byId.get(card.subchapterId)
    : undefined;
  const subject = getAncestors(index, chapter.id).find(
    (node) => node.type === 'subject',
  );
  const parts = [subject?.name, chapter.name, subchapter?.name].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(' › ') : null;
}

export function GuidedModeTab({ cards, index }: GuidedModeTabProps) {
  const navigate = useNavigate();

  const [scopeNodeId, setScopeNodeId] = useState<string | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [includePaused, setIncludePaused] = useState(false);
  const [updateFsrs, setUpdateFsrs] = useState(false);

  const availableTags = useMemo(() => {
    const seen = new Map<string, string>();
    for (const card of cards) {
      if (card.type !== 'guided') continue;
      if (isCardArchived(card, index)) continue;
      for (const rawTag of card.tags) {
        const trimmed = rawTag.trim();
        if (trimmed.length === 0) continue;
        const key = trimmed.toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, trimmed);
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [cards, index]);

  const exercises = useMemo(
    () =>
      buildGuidedQueue({
        cards,
        index,
        scopeNodeId,
        tags: selectedTags,
        includePaused,
      }),
    [cards, index, scopeNodeId, selectedTags, includePaused],
  );

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleLaunchAll = () => {
    if (exercises.length === 0) return;
    const scopeLabel = getScopeLabel(scopeNodeId, index);
    const subjectId = resolveScopeSubjectId(scopeNodeId, index);
    const config: StudySessionConfig = {
      mode: 'guided',
      title:
        scopeNodeId === null
          ? 'Résolution guidée'
          : `Résolution guidée — ${scopeLabel}`,
      cardIds: exercises.map((card) => card.id),
      updateFsrs,
      ...(subjectId !== undefined ? { subjectId } : {}),
      returnTo: '/entrainement?tab=guided',
    };
    navigate('/session', { state: config });
  };

  const handleLaunchSingle = (card: Card) => {
    const chapter = index.byId.get(card.chapterId);
    const subjectId = getCardSubjectId(card, index) ?? undefined;
    const config: StudySessionConfig = {
      mode: 'guided',
      title: chapter
        ? `Résolution guidée — ${chapter.name}`
        : 'Résolution guidée',
      cardIds: [card.id],
      updateFsrs,
      ...(subjectId !== undefined ? { subjectId } : {}),
      returnTo: '/entrainement?tab=guided',
    };
    navigate('/session', { state: config });
  };

  return (
    <div className="space-y-5">
      <div className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ListChecks
              className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Résolution guidée
            </h2>
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Avancez étape par étape sur des exercices de démonstration, de
            calcul ou de synthèse.
          </p>
        </div>

        <ScopeSelect
          index={index}
          value={scopeNodeId}
          onChange={setScopeNodeId}
          label="Périmètre"
          className="max-w-md"
        />

        {availableTags.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
              Tags
            </p>
            <div className="flex flex-wrap gap-1.5">
              {availableTags.map((tag) => {
                const selected = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleTag(tag)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                      selected
                        ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2.5 border-t border-neutral-100 pt-4 dark:border-neutral-800">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
            <input
              type="checkbox"
              checked={includePaused}
              onChange={(event) => setIncludePaused(event.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-950"
            />
            <span>Inclure les cartes non vues en cours</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
            <input
              type="checkbox"
              checked={updateFsrs}
              onChange={(event) => setUpdateFsrs(event.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-950"
            />
            <span>Mettre à jour mon planning FSRS</span>
          </label>
        </div>

        <div className="flex flex-col gap-3 border-t border-neutral-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            <strong
              data-testid="guided-count"
              className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
            >
              {exercises.length}
            </strong>{' '}
            {exercises.length > 1
              ? 'exercices guidés disponibles'
              : 'exercice guidé disponible'}
          </p>

          <button
            type="button"
            disabled={exercises.length === 0}
            onClick={handleLaunchAll}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Lancer la résolution guidée
          </button>
        </div>
      </div>

      {/* Liste des exercices disponibles */}
      {exercises.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900/40 dark:text-neutral-400">
          Aucun exercice de résolution guidée ne correspond à vos filtres.
        </div>
      ) : (
        <ul className="space-y-3">
          {exercises.map((exercise) => {
            const breadcrumb = getExerciseBreadcrumb(exercise, index);
            const stepsCount = exercise.guidedSteps?.length ?? 0;

            return (
              <li
                key={exercise.id}
                className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="min-w-0 space-y-1.5">
                  {breadcrumb && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {breadcrumb}
                    </p>
                  )}
                  <div className="text-sm font-medium leading-snug text-neutral-900 dark:text-neutral-100">
                    <MathText text={exercise.front ?? 'Exercice guidé'} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 tabular-nums dark:bg-neutral-800 dark:text-neutral-200">
                      {stepsCount} {stepsCount > 1 ? 'étapes' : 'étape'}
                    </span>
                    {exercise.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-neutral-200 px-2 py-0.5 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleLaunchSingle(exercise)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Lancer cet exercice
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
