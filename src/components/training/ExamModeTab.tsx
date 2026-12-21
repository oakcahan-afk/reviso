import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { BookMarked, Clock, FileCheck2, Play } from 'lucide-react';
import {
  countAnnalesByNode,
  getAvailableAnnaleYears,
  getCardAnnaleYears,
  isAnnaleCard,
} from '../../engine/annales';
import {
  getAncestors,
  getChildren,
  type NodeIndex,
} from '../../engine/hierarchy';
import { buildExamQueue, isCardArchived } from '../../engine/sessionQueue';
import type {
  Card,
  ExamSessionConfig,
  HierarchyNode,
  StudySessionConfig,
} from '../../types';
import { ScopeSelect } from './ScopeSelect';
import { getScopeLabel, resolveScopeSubjectId } from './scopeHelpers';

export interface ExamModeTabProps {
  cards: Card[];
  index: NodeIndex;
}

const QUESTION_COUNT_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 30, label: '30' },
  { value: null, label: 'Toutes' },
];

const DURATION_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '60 min' },
  { value: null, label: 'Sans limite' },
];

interface AnnaleChapterRow {
  chapter: HierarchyNode;
  subject: HierarchyNode | null;
  totalAnnaleCount: number;
  matchingCards: Card[];
}

function collectActiveNodesByType(
  index: NodeIndex,
  targetType: 'subject' | 'chapter',
): HierarchyNode[] {
  const result: HierarchyNode[] = [];
  const visit = (parentId: string | null) => {
    for (const node of getChildren(index, parentId)) {
      if (node.archived === true) continue;
      if (node.type === targetType) {
        result.push(node);
      }
      visit(node.id);
    }
  };
  visit(null);
  return result;
}

const DETERMINISTIC_RNG = () => 0;

export function ExamModeTab({ cards, index }: ExamModeTabProps) {
  const navigate = useNavigate();
  const bankSubjectId = useId();
  const bankYearId = useId();

  // État — Banque d'annales
  const [selectedBankSubjectId, setSelectedBankSubjectId] = useState<string>('');
  const [selectedBankYear, setSelectedBankYear] = useState<string>('');

  // État — Générateur d'examen blanc
  const [examScopeNodeId, setExamScopeNodeId] = useState<string | null>(null);
  const [annalesOnly, setAnnalesOnly] = useState(true);
  const [selectedExamYears, setSelectedExamYears] = useState<string[]>([]);
  const [includePaused, setIncludePaused] = useState(false);
  const [questionCount, setQuestionCount] = useState<number | null>(20);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(30);
  const [hideHint, setHideHint] = useState(true);

  const nonArchivedCards = useMemo(
    () => cards.filter((card) => !isCardArchived(card, index)),
    [cards, index],
  );

  const availableYears = useMemo(
    () => getAvailableAnnaleYears(nonArchivedCards),
    [nonArchivedCards],
  );

  const activeSubjects = useMemo(
    () => collectActiveNodesByType(index, 'subject'),
    [index],
  );

  const activeChapters = useMemo(
    () => collectActiveNodesByType(index, 'chapter'),
    [index],
  );

  const totalAnnaleCounts = useMemo(
    () => countAnnalesByNode(nonArchivedCards, index),
    [nonArchivedCards, index],
  );

  const annaleChapterRows = useMemo<AnnaleChapterRow[]>(() => {
    const annalesByChapter = new Map<string, Card[]>();
    for (const card of nonArchivedCards) {
      if (!isAnnaleCard(card)) continue;
      if (selectedBankYear) {
        const cardYears = getCardAnnaleYears(card);
        if (!cardYears.includes(selectedBankYear)) continue;
      }
      const list = annalesByChapter.get(card.chapterId);
      if (list) {
        list.push(card);
      } else {
        annalesByChapter.set(card.chapterId, [card]);
      }
    }

    const rows: AnnaleChapterRow[] = [];
    for (const chapter of activeChapters) {
      const totalCount = totalAnnaleCounts.get(chapter.id) ?? 0;
      if (totalCount <= 0) continue;

      const matchingCards = annalesByChapter.get(chapter.id) ?? [];
      if (matchingCards.length === 0) continue;

      const subject =
        getAncestors(index, chapter.id).find((n) => n.type === 'subject') ??
        null;
      if (selectedBankSubjectId && subject?.id !== selectedBankSubjectId) {
        continue;
      }

      rows.push({
        chapter,
        subject,
        totalAnnaleCount: totalCount,
        matchingCards,
      });
    }

    rows.sort((a, b) => b.totalAnnaleCount - a.totalAnnaleCount);
    return rows;
  }, [
    nonArchivedCards,
    selectedBankYear,
    activeChapters,
    totalAnnaleCounts,
    index,
    selectedBankSubjectId,
  ]);

  const effectiveExamYears = useMemo(
    () => (annalesOnly ? selectedExamYears : []),
    [annalesOnly, selectedExamYears],
  );

  // Comptage pur (sans Math.random pendant le rendu) des QCM/QCS éligibles à l'examen
  const availableExamCount = useMemo(
    () =>
      buildExamQueue({
        cards,
        index,
        scopeNodeId: examScopeNodeId,
        annalesOnly,
        annaleYears: effectiveExamYears,
        questionCount: null,
        includePaused,
        rng: DETERMINISTIC_RNG,
      }).length,
    [
      cards,
      index,
      examScopeNodeId,
      annalesOnly,
      effectiveExamYears,
      includePaused,
    ],
  );

  const toggleExamYear = (year: string) => {
    setSelectedExamYears((prev) =>
      prev.includes(year)
        ? prev.filter((item) => item !== year)
        : [...prev, year],
    );
  };

  const handleReviewChapterAnnales = (row: AnnaleChapterRow) => {
    if (row.matchingCards.length === 0) return;
    const title = selectedBankYear
      ? `Annales ${selectedBankYear} — ${row.chapter.name}`
      : `Annales — ${row.chapter.name}`;
    const config: StudySessionConfig = {
      mode: 'targeted',
      title,
      cardIds: row.matchingCards.map((card) => card.id),
      updateFsrs: false,
      ...(row.subject ? { subjectId: row.subject.id } : {}),
      returnTo: '/entrainement?tab=exam',
    };
    navigate('/session', { state: config });
  };

  const handleStartExam = () => {
    const selectedCards = buildExamQueue({
      cards,
      index,
      scopeNodeId: examScopeNodeId,
      annalesOnly,
      annaleYears: effectiveExamYears,
      questionCount,
      includePaused,
    });
    if (selectedCards.length === 0) return;

    const scopeLabel = getScopeLabel(examScopeNodeId, index);
    const subjectId = resolveScopeSubjectId(examScopeNodeId, index);
    const examConfig: ExamSessionConfig = {
      title:
        examScopeNodeId === null
          ? 'Examen blanc'
          : `Examen blanc — ${scopeLabel}`,
      cardIds: selectedCards.map((card) => card.id),
      durationMinutes,
      hideHint,
      ...(subjectId !== undefined ? { subjectId } : {}),
      returnTo: '/entrainement?tab=exam',
    };
    navigate('/examen', { state: examConfig });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* 1. Banque d'annales */}
      <section
        data-testid="annales-bank"
        className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookMarked
              className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Banque d’annales
            </h2>
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Repérez les chapitres les plus tombés aux examens et révisez leurs
            annales en un clic.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor={bankSubjectId}
              className="block text-xs font-medium text-neutral-600 dark:text-neutral-300"
            >
              Matière
            </label>
            <select
              id={bankSubjectId}
              value={selectedBankSubjectId}
              onChange={(event) => setSelectedBankSubjectId(event.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            >
              <option value="">Toutes les matières</option>
              {activeSubjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={bankYearId}
              className="block text-xs font-medium text-neutral-600 dark:text-neutral-300"
            >
              Année d’annale
            </label>
            <select
              id={bankYearId}
              value={selectedBankYear}
              onChange={(event) => setSelectedBankYear(event.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            >
              <option value="">Toutes les années</option>
              {availableYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex-1">
          {annaleChapterRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 p-5 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950/50 dark:text-neutral-400">
              Aucun chapitre contenant des annales ne correspond à ces filtres.
            </div>
          ) : (
            <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {annaleChapterRows.map((row) => (
                <li
                  key={row.chapter.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        {row.chapter.name}
                      </span>
                      <span className="inline-flex shrink-0 items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium tabular-nums text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                        Tombé {row.totalAnnaleCount}×
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {row.subject ? row.subject.name : 'Programme'}
                      {selectedBankYear
                        ? ` · ${row.matchingCards.length} en ${selectedBankYear}`
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleReviewChapterAnnales(row)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Réviser
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 2. Générateur d'examen blanc */}
      <section
        data-testid="exam-generator"
        className="flex flex-col space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileCheck2
              className="h-4 w-4 text-neutral-500 dark:text-neutral-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Générateur d’examen blanc
            </h2>
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Composez un sujet QCM/QCS chronométré avec correction détaillée et
            note sur 20.
          </p>
        </div>

        <ScopeSelect
          index={index}
          value={examScopeNodeId}
          onChange={setExamScopeNodeId}
          label="Périmètre de l’examen"
        />

        <div className="space-y-2.5">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
            <input
              type="checkbox"
              checked={annalesOnly}
              onChange={(event) => setAnnalesOnly(event.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-950"
            />
            <span>Annales uniquement</span>
          </label>

          {annalesOnly && availableYears.length > 0 && (
            <div className="space-y-1.5 pl-6">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Filtrer par année d’annale (optionnel)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableYears.map((year) => {
                  const selected = selectedExamYears.includes(year);
                  return (
                    <button
                      key={year}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleExamYear(year)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                        selected
                          ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                          : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {year}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
            <input
              type="checkbox"
              checked={includePaused}
              onChange={(event) => setIncludePaused(event.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-950"
            />
            <span>Inclure les cartes non vues en cours</span>
          </label>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
            Nombre de questions
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUESTION_COUNT_OPTIONS.map((option) => {
              const selected = questionCount === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setQuestionCount(option.value)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    selected
                      ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Durée</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {DURATION_OPTIONS.map((option) => {
              const selected = durationMinutes === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setDurationMinutes(option.value)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    selected
                      ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
          <input
            type="checkbox"
            checked={hideHint}
            onChange={(event) => setHideHint(event.target.checked)}
            className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-400 dark:border-neutral-600 dark:bg-neutral-950"
          />
          <span>Masquer le bouton Indice 💡</span>
        </label>

        <div className="mt-auto flex flex-col gap-3 border-t border-neutral-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            <strong
              data-testid="exam-available-count"
              className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
            >
              {availableExamCount}
            </strong>{' '}
            {availableExamCount > 1
              ? 'QCM/QCS disponibles'
              : 'QCM/QCS disponible'}
            {questionCount !== null && availableExamCount > questionCount
              ? ` (${questionCount} tirés au sort)`
              : ''}
          </p>

          <button
            type="button"
            disabled={availableExamCount === 0}
            onClick={handleStartExam}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Démarrer l’examen
          </button>
        </div>
      </section>
    </div>
  );
}
