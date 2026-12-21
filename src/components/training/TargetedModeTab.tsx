import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertCircle,
  Flame,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { CARD_TYPE_LABEL } from '../../engine/cardValidation';
import type { NodeIndex } from '../../engine/hierarchy';
import { buildTargetedQueue, isCardArchived } from '../../engine/sessionQueue';
import type {
  Card,
  CardProgress,
  CardType,
  StudySessionConfig,
} from '../../types';
import { ScopeSelect } from './ScopeSelect';
import { getScopeLabel, resolveScopeSubjectId } from './scopeHelpers';

export interface TargetedModeTabProps {
  cards: Card[];
  progressMap: Map<string, CardProgress>;
  index: NodeIndex;
}

const ALL_CARD_TYPES: readonly CardType[] = [
  'flashcard',
  'cloze',
  'qcm',
  'qcs',
  'occlusion',
  'guided',
];

export function TargetedModeTab({
  cards,
  progressMap,
  index,
}: TargetedModeTabProps) {
  const navigate = useNavigate();

  const [scopeNodeId, setScopeNodeId] = useState<string | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [weakPointsOnly, setWeakPointsOnly] = useState(false);
  const [highYieldOnly, setHighYieldOnly] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<CardType[]>([]);
  const [includePaused, setIncludePaused] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [updateFsrs, setUpdateFsrs] = useState(false);

  const availableTags = useMemo(() => {
    const seen = new Map<string, string>();
    for (const card of cards) {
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

  // Calcul pur sans mélange pendant le rendu
  const matchedCards = useMemo(
    () =>
      buildTargetedQueue({
        cards,
        progressMap,
        index,
        scopeNodeId,
        tags: selectedTags,
        weakPointsOnly,
        highYieldOnly,
        types: selectedTypes,
        includePaused,
        shuffle: false,
      }),
    [
      cards,
      progressMap,
      index,
      scopeNodeId,
      selectedTags,
      weakPointsOnly,
      highYieldOnly,
      selectedTypes,
      includePaused,
    ],
  );

  const hasActiveFilters =
    scopeNodeId !== null ||
    selectedTags.length > 0 ||
    weakPointsOnly ||
    highYieldOnly ||
    selectedTypes.length > 0 ||
    includePaused ||
    shuffle;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const toggleType = (type: CardType) => {
    setSelectedTypes((prev) =>
      prev.includes(type)
        ? prev.filter((item) => item !== type)
        : [...prev, type],
    );
  };

  const handleResetFilters = () => {
    setScopeNodeId(null);
    setSelectedTags([]);
    setWeakPointsOnly(false);
    setHighYieldOnly(false);
    setSelectedTypes([]);
    setIncludePaused(false);
    setShuffle(false);
  };

  const handleLaunchTargeted = () => {
    const finalQueue = shuffle
      ? buildTargetedQueue({
          cards,
          progressMap,
          index,
          scopeNodeId,
          tags: selectedTags,
          weakPointsOnly,
          highYieldOnly,
          types: selectedTypes,
          includePaused,
          shuffle: true,
        })
      : matchedCards;

    if (finalQueue.length === 0) return;

    const scopeLabel = getScopeLabel(scopeNodeId, index);
    const subjectId = resolveScopeSubjectId(scopeNodeId, index);
    const config: StudySessionConfig = {
      mode: 'targeted',
      title:
        scopeNodeId === null
          ? 'Révision ciblée'
          : `Révision ciblée — ${scopeLabel}`,
      cardIds: finalQueue.map((card) => card.id),
      updateFsrs,
      ...(subjectId !== undefined ? { subjectId } : {}),
      returnTo: '/entrainement?tab=targeted',
    };
    navigate('/session', { state: config });
  };

  return (
    <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Révision ciblée
            </h2>
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Combinez librement périmètre, Points faibles, notions les plus
            tombées, tags et formats pour une session sur mesure.
          </p>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Réinitialiser
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ScopeSelect
          index={index}
          value={scopeNodeId}
          onChange={setScopeNodeId}
          label="Périmètre"
        />

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
            Priorités
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={weakPointsOnly}
              onClick={() => setWeakPointsOnly((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                weakPointsOnly
                  ? 'border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-500 dark:text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Points faibles uniquement
            </button>

            <button
              type="button"
              aria-pressed={highYieldOnly}
              onClick={() => setHighYieldOnly((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                highYieldOnly
                  ? 'border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-500 dark:text-neutral-950'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              Notions les plus tombées (« Tombé X× »)
            </button>
          </div>
        </div>
      </div>

      {/* Formats de carte */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
          Formats de carte
        </p>
        <div className="flex flex-wrap gap-1.5">
          {ALL_CARD_TYPES.map((type) => {
            const selected = selectedTypes.includes(type);
            return (
              <button
                key={type}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleType(type)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                  selected
                    ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                }`}
              >
                {CARD_TYPE_LABEL[type]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tags */}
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

      {/* Options */}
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
            checked={shuffle}
            onChange={(event) => setShuffle(event.target.checked)}
            className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-950"
          />
          <span>Ordre mélangé</span>
        </label>

        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
          <input
            type="checkbox"
            checked={updateFsrs}
            onChange={(event) => setUpdateFsrs(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-950"
          />
          <span>
            <span className="block font-medium">
              Mettre à jour mon planning FSRS
            </span>
            <span className="block text-xs text-neutral-500 dark:text-neutral-400">
              Décoché par défaut : vous révisez librement sans décaler vos
              prochaines échéances.
            </span>
          </span>
        </label>
      </div>

      {/* Pied de carte + lancement */}
      <div className="flex flex-col gap-3 border-t border-neutral-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">
          <strong
            data-testid="targeted-count"
            className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
          >
            {matchedCards.length}
          </strong>{' '}
          {matchedCards.length > 1
            ? 'cartes correspondent à vos filtres'
            : 'carte correspond à vos filtres'}
        </p>

        <button
          type="button"
          disabled={matchedCards.length === 0}
          onClick={handleLaunchTargeted}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          Lancer la révision ciblée
        </button>
      </div>
    </div>
  );
}
