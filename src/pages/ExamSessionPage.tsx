import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  RotateCcw,
  X,
} from 'lucide-react';
import { CardViewer } from '../components/cards/CardViewer';
import { QcmView } from '../components/cards/QcmView';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { MathText } from '../components/common/MathText';
import { useThemeSync } from '../components/layout/theme';
import { db } from '../db/database';
import { logReviewSession, sendExamErrorsToReview } from '../db/reviews';
import { DEFAULT_SETTINGS } from '../db/settings';
import { CARD_TYPE_LABEL, getCardMediaIds } from '../engine/cardValidation';
import {
  computeExamSummary,
  gradeCardAnswer,
  resolveCardGradingScale,
  type ExamGradedItem,
  type ExamSummary,
} from '../engine/grading';
import {
  buildNodeIndex,
  getAncestors,
  type NodeIndex,
} from '../engine/hierarchy';
import { useMediaMap } from '../hooks/useMediaMap';
import { useNodeIndex } from '../hooks/useNodeIndex';
import type {
  AppSettings,
  Card,
  ExamSessionConfig,
  StudySessionConfig,
} from '../types';

const EMPTY_IDS: string[] = [];

interface ExamResultState {
  items: ExamGradedItem[];
  summary: ExamSummary;
  durationSeconds: number;
}

function isExamSessionConfig(value: unknown): value is ExamSessionConfig {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  const validDuration =
    candidate.durationMinutes === null ||
    (typeof candidate.durationMinutes === 'number' &&
      Number.isFinite(candidate.durationMinutes) &&
      candidate.durationMinutes > 0);
  return (
    typeof candidate.title === 'string' &&
    Array.isArray(candidate.cardIds) &&
    candidate.cardIds.every((id) => typeof id === 'string') &&
    validDuration &&
    typeof candidate.hideHint === 'boolean'
  );
}

function isTextEditingElement(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type.toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      return false;
    }
    return true;
  }
  return false;
}

function formatNumberFr(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded).replace('.', ',');
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) {
    return `${safe} s`;
  }
  const minutes = Math.floor(safe / 60);
  const rem = safe % 60;
  if (rem === 0) {
    return `${minutes} min`;
  }
  return `${minutes} min ${rem} s`;
}

function getCardContextLabel(
  card: Card,
  nodeIndex: NodeIndex | undefined,
): string | null {
  if (!nodeIndex) return null;
  const chapter = nodeIndex.byId.get(card.chapterId);
  const subchapter = card.subchapterId
    ? nodeIndex.byId.get(card.subchapterId)
    : undefined;
  const ancestors = chapter ? getAncestors(nodeIndex, chapter.id) : [];
  const subject = ancestors.find((node) => node.type === 'subject');
  const parts = [subject?.name, chapter?.name, subchapter?.name].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(' › ') : null;
}

function formatItemScoreLabel(item: ExamGradedItem): string {
  const pts = `${formatNumberFr(item.result.score)} / 1 pt`;
  if (item.selectedOptionIds.length === 0) {
    return `${pts} · Non répondue`;
  }
  if (item.result.isPerfect) {
    return `${pts} · Sans faute`;
  }
  if (item.result.errors === 1) {
    return `${pts} · 1 faute`;
  }
  return `${pts} · ${item.result.errors} fautes`;
}

export function ExamSessionPage() {
  useThemeSync();

  const location = useLocation();
  const navigate = useNavigate();

  const config = isExamSessionConfig(location.state) ? location.state : null;
  const returnTo = config?.returnTo ?? '/entrainement';

  const [sessionStart] = useState(() => {
    const now = new Date();
    return { ms: now.getTime(), iso: now.toISOString() };
  });

  const uniqueCardIds = useMemo(
    () => (config ? Array.from(new Set(config.cardIds)) : EMPTY_IDS),
    [config],
  );

  const cardsMap = useLiveQuery(async () => {
    if (uniqueCardIds.length === 0) return new Map<string, Card>();
    const list = await db.cards.bulkGet(uniqueCardIds);
    const map = new Map<string, Card>();
    for (const item of list) {
      if (item && (item.type === 'qcm' || item.type === 'qcs')) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [uniqueCardIds]);

  const orderedCards = useMemo(() => {
    if (!cardsMap) return [];
    const result: Card[] = [];
    for (const id of uniqueCardIds) {
      const card = cardsMap.get(id);
      if (card) {
        result.push(card);
      }
    }
    return result;
  }, [cardsMap, uniqueCardIds]);

  const settings = useLiveQuery(
    async () => (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS,
  );
  const nodeIndex = useNodeIndex();

  const allMediaIds = useMemo(
    () => orderedCards.flatMap((card) => getCardMediaIds(card)),
    [orderedCards],
  );
  const mediaMap = useMediaMap(allMediaIds);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [hintVisible, setHintVisible] = useState(false);
  const [prevCardId, setPrevCardId] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    config && config.durationMinutes !== null
      ? Math.max(1, Math.round(config.durationMinutes * 60))
      : null,
  );
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [examResult, setExamResult] = useState<ExamResultState | null>(null);
  const [correctionFilter, setCorrectionFilter] = useState<'all' | 'errors'>(
    'all',
  );
  const [sendingErrors, setSendingErrors] = useState(false);
  const [errorsSent, setErrorsSent] = useState<{
    scheduledCount: number;
    pausedCount: number;
  } | null>(null);
  const [sendErrorsError, setSendErrorsError] = useState<string | null>(null);
  const [sessionLogError, setSessionLogError] = useState<string | null>(null);

  const submittedRef = useRef(false);
  const answersRef = useRef<Record<string, string[]>>({});
  const orderedCardsRef = useRef<Card[]>([]);
  const nodeIndexRef = useRef<NodeIndex | undefined>(undefined);
  const settingsRef = useRef<AppSettings | undefined>(undefined);
  const deadlineMsRef = useRef<number | null>(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    orderedCardsRef.current = orderedCards;
  }, [orderedCards]);

  useEffect(() => {
    nodeIndexRef.current = nodeIndex;
  }, [nodeIndex]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const safeIndex =
    orderedCards.length > 0
      ? Math.min(currentIndex, orderedCards.length - 1)
      : 0;
  const currentCard = orderedCards[safeIndex] ?? null;
  const activeCardId = currentCard?.id ?? null;

  if (prevCardId !== activeCardId) {
    setPrevCardId(activeCardId);
    setHintVisible(false);
  }

  const handleAnswerChange = useCallback(
    (cardId: string, selectedOptionIds: string[]) => {
      if (submittedRef.current) return;
      const next = { ...answersRef.current, [cardId]: selectedOptionIds };
      answersRef.current = next;
      setAnswers(next);
    },
    [],
  );

  const submitExam = useCallback(
    async (options: { timedOut: boolean }) => {
      if (submittedRef.current || !config) return;
      submittedRef.current = true;

      const endedDate = new Date();
      const durationSeconds = Math.max(
        1,
        Math.round((endedDate.getTime() - sessionStart.ms) / 1000),
      );

      const cardsToGrade = orderedCardsRef.current;
      let effectiveIndex = nodeIndexRef.current;
      if (!effectiveIndex) {
        try {
          effectiveIndex = buildNodeIndex(await db.hierarchyNodes.toArray());
        } catch {
          effectiveIndex = buildNodeIndex([]);
        }
      }
      let currentSettings = settingsRef.current;
      if (!currentSettings) {
        try {
          currentSettings =
            (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS;
        } catch {
          currentSettings = DEFAULT_SETTINGS;
        }
      }
      const currentAnswers = answersRef.current;

      const items: ExamGradedItem[] = cardsToGrade.map((card) => {
        const selectedOptionIds = currentAnswers[card.id] ?? [];
        const scale = resolveCardGradingScale(
          card,
          effectiveIndex,
          currentSettings,
        );
        const result = gradeCardAnswer(card, selectedOptionIds, scale);
        return { card, selectedOptionIds, result };
      });

      const summary = computeExamSummary(items);

      setSubmitConfirmOpen(false);
      setExitConfirmOpen(false);
      setTimedOut(options.timedOut);
      setExamResult({ items, summary, durationSeconds });
      setSubmitted(true);

      try {
        await logReviewSession({
          subjectId: config.subjectId,
          durationSeconds,
          cardsReviewed: summary.answeredCount,
          startedAt: sessionStart.iso,
          endedAt: endedDate.toISOString(),
          incrementDailyCards: true,
        });
      } catch {
        setSessionLogError(
          'Impossible d’enregistrer cette session dans l’historique, mais votre copie et sa correction restent affichées.',
        );
      }
    },
    [config, sessionStart.iso, sessionStart.ms],
  );

  const hasCards = orderedCards.length > 0;

  // Décompte du minuteur ancré sur l'horloge système (résiste à la mise en arrière-plan)
  useEffect(() => {
    if (
      !config ||
      config.durationMinutes === null ||
      submitted ||
      !hasCards
    ) {
      return;
    }

    if (deadlineMsRef.current === null) {
      deadlineMsRef.current =
        Date.now() + config.durationMinutes * 60 * 1000;
    }

    let intervalId = 0;
    const syncRemaining = () => {
      if (deadlineMsRef.current === null || submittedRef.current) return;
      const next = Math.max(
        0,
        Math.ceil((deadlineMsRef.current - Date.now()) / 1000),
      );
      setRemainingSeconds(next);
      if (next <= 0) {
        window.clearInterval(intervalId);
      }
    };

    syncRemaining();
    intervalId = window.setInterval(syncRemaining, 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncRemaining();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [config, submitted, hasCards]);

  // Auto-soumission unique à 00:00
  useEffect(() => {
    if (
      remainingSeconds === 0 &&
      !submitted &&
      !submittedRef.current &&
      hasCards
    ) {
      void submitExam({ timedOut: true });
    }
  }, [remainingSeconds, submitted, hasCards, submitExam]);

  // Raccourci clavier H pour afficher/masquer l'indice (si autorisé)
  useEffect(() => {
    if (!config || submitted || !hasCards) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (submitConfirmOpen || exitConfirmOpen) return;
      if (
        isTextEditingElement(event.target) ||
        isTextEditingElement(document.activeElement)
      ) {
        return;
      }

      if (event.key.toLowerCase() === 'h' && !config.hideHint) {
        if (currentCard?.hint && currentCard.hint.trim().length > 0) {
          event.preventDefault();
          setHintVisible((prev) => !prev);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    config,
    submitted,
    hasCards,
    submitConfirmOpen,
    exitConfirmOpen,
    currentCard,
  ]);

  const answeredCount = useMemo(
    () =>
      orderedCards.filter((card) => (answers[card.id]?.length ?? 0) > 0).length,
    [orderedCards, answers],
  );
  const unansweredCount = Math.max(0, orderedCards.length - answeredCount);

  const handleRequestSubmit = () => {
    if (submittedRef.current || orderedCards.length === 0) return;
    if (unansweredCount > 0) {
      setSubmitConfirmOpen(true);
      return;
    }
    void submitExam({ timedOut: false });
  };

  const handleSendErrorsToReview = async () => {
    if (!examResult || sendingErrors || errorsSent) return;
    const failedIds = examResult.summary.failedCardIds;
    if (failedIds.length === 0) return;

    setSendingErrors(true);
    setSendErrorsError(null);
    try {
      const effectiveIndex =
        nodeIndexRef.current ??
        buildNodeIndex(await db.hierarchyNodes.toArray());
      const res = await sendExamErrorsToReview(failedIds, effectiveIndex);
      setErrorsSent(res);
    } catch (err) {
      setSendErrorsError(
        err instanceof Error
          ? err.message
          : 'Impossible d’ajouter les erreurs à la Session du jour.',
      );
    } finally {
      setSendingErrors(false);
    }
  };

  const handleReviewErrorsNow = () => {
    if (!config || !examResult) return;
    const failedIds = examResult.summary.failedCardIds;
    if (failedIds.length === 0) return;
    const sessionConfig: StudySessionConfig = {
      mode: 'daily',
      title: `Erreurs — ${config.title}`,
      cardIds: failedIds,
      updateFsrs: true,
      ...(config.subjectId !== undefined
        ? { subjectId: config.subjectId }
        : {}),
      returnTo,
    };
    navigate('/session', { state: sessionConfig });
  };

  // 1. Accès direct sans configuration valide ou sans cartes
  if (
    !config ||
    config.cardIds.length === 0 ||
    (cardsMap !== undefined && orderedCards.length === 0 && !submitted)
  ) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-neutral-50 px-4 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
          <h1 className="text-lg font-semibold tracking-tight">
            Aucun examen actif
          </h1>
          <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
            Configurez et lancez un examen blanc depuis l’onglet Entraînement
            pour accéder à l’épreuve chronométrée.
          </p>
          <div className="pt-1">
            <Link
              to="/entrainement"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Retour à l’entraînement
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 2. Phase bilan & correction détaillée
  if (submitted && examResult) {
    const { items, summary, durationSeconds } = examResult;
    const visibleItems = items
      .map((item, idx) => ({ item, number: idx + 1 }))
      .filter(({ item }) =>
        correctionFilter === 'errors' ? !item.result.isPerfect : true,
      );

    return (
      <div className="flex min-h-dvh flex-col bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight">
                Bilan — {config.title}
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {summary.maxScore}{' '}
                {summary.maxScore > 1 ? 'questions' : 'question'} ·{' '}
                {formatDuration(durationSeconds)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(returnTo)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Retour à l’entraînement
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
          {timedOut && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <Clock
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>Temps écoulé — copie rendue automatiquement</span>
            </div>
          )}

          {sessionLogError && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{sessionLogError}</span>
            </div>
          )}

          {/* Carte de synthèse /20 */}
          <section className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs sm:p-6 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                  Note finale
                </p>
                <p className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                  {formatNumberFr(summary.scoreOutOf20)} / 20
                </p>
                <p className="text-sm text-neutral-600 tabular-nums dark:text-neutral-300">
                  Score brut : {formatNumberFr(summary.totalScore)} /{' '}
                  {summary.maxScore}{' '}
                  {summary.maxScore > 1 ? 'pts' : 'pt'}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <p className="text-neutral-500 dark:text-neutral-400">
                    Temps écoulé
                  </p>
                  <p className="mt-0.5 font-semibold tabular-nums">
                    {formatDuration(durationSeconds)}
                  </p>
                </div>
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <p className="text-neutral-500 dark:text-neutral-400">
                    Répondues
                  </p>
                  <p className="mt-0.5 font-semibold tabular-nums">
                    {summary.answeredCount} / {summary.maxScore}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <p className="text-xl font-semibold text-emerald-800 tabular-nums dark:text-emerald-300">
                  {summary.perfectCount}
                </p>
                <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
                  Sans faute
                </p>
              </div>
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
                <p className="text-xl font-semibold text-amber-800 tabular-nums dark:text-amber-300">
                  {summary.partialCount}
                </p>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  Partiel
                </p>
              </div>
              <div className="rounded-xl border border-red-200/80 bg-red-50/60 p-3 dark:border-red-900/50 dark:bg-red-950/30">
                <p className="text-xl font-semibold text-red-700 tabular-nums dark:text-red-300">
                  {summary.zeroCount}
                </p>
                <p className="text-xs text-red-700/80 dark:text-red-300/80">
                  0 pt
                </p>
              </div>
            </div>

            {/* Action erreurs -> révision FSRS */}
            {summary.failedCardIds.length > 0 && (
              <div className="space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                {!errorsSent ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-neutral-600 dark:text-neutral-300">
                      {summary.failedCardIds.length === 1
                        ? '1 question comporte au moins une erreur.'
                        : `${summary.failedCardIds.length} questions comportent au moins une erreur.`}
                    </p>
                    <button
                      type="button"
                      disabled={sendingErrors}
                      onClick={() => {
                        void handleSendErrorsToReview();
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      {sendingErrors
                        ? 'Ajout en cours…'
                        : `Envoyer mes erreurs en révision (${summary.failedCardIds.length})`}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {errorsSent.scheduledCount}{' '}
                        {errorsSent.scheduledCount > 1
                          ? 'erreurs ajoutées'
                          : 'erreur ajoutée'}{' '}
                        à votre Session du jour
                      </span>
                    </div>

                    {errorsSent.pausedCount > 0 && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {errorsSent.pausedCount === 1
                            ? '1 carte provient d’un chapitre actuellement en pause (« Non vu en cours »). Elle reste accessible immédiatement via le bouton ci-dessous et entrera dans votre Session du jour dès que le chapitre sera marqué « Vu en cours ».'
                            : `${errorsSent.pausedCount} cartes proviennent de chapitres actuellement en pause (« Non vu en cours »). Elles restent accessibles immédiatement via le bouton ci-dessous et entreront dans votre Session du jour dès que leurs chapitres seront marqués « Vu en cours ».`}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleReviewErrorsNow}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
                      >
                        Réviser mes erreurs maintenant
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                {sendErrorsError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {sendErrorsError}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Correction détaillée */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold tracking-tight">
                Correction détaillée
              </h2>

              <div
                role="group"
                aria-label="Filtrer la correction"
                className="inline-flex rounded-xl border border-neutral-200 bg-white p-1 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <button
                  type="button"
                  aria-pressed={correctionFilter === 'all'}
                  onClick={() => setCorrectionFilter('all')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    correctionFilter === 'all'
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                  }`}
                >
                  Toutes ({items.length})
                </button>
                <button
                  type="button"
                  aria-pressed={correctionFilter === 'errors'}
                  onClick={() => setCorrectionFilter('errors')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    correctionFilter === 'errors'
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                  }`}
                >
                  Erreurs uniquement ({summary.failedCardIds.length})
                </button>
              </div>
            </div>

            {visibleItems.length === 0 ? (
              <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                Aucune erreur — sans faute sur cet examen !
              </div>
            ) : (
              <div className="space-y-4">
                {visibleItems.map(({ item, number }) => {
                  const contextLabel = getCardContextLabel(
                    item.card,
                    nodeIndex,
                  );
                  const badgeTone = item.result.isPerfect
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : item.result.score > 0
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200'
                      : 'border-red-200 bg-red-50 text-red-700 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-200';

                  return (
                    <article
                      key={item.card.id}
                      className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
                    >
                      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-100 pb-3 dark:border-neutral-800">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                              Question {number}
                            </span>
                            <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                              {CARD_TYPE_LABEL[item.card.type]}
                            </span>
                            {item.card.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-md border border-neutral-200 px-2 py-0.5 text-xs text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                          {contextLabel && (
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              {contextLabel}
                            </p>
                          )}
                        </div>

                        <span
                          className={`inline-flex shrink-0 items-center rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${badgeTone}`}
                        >
                          {formatItemScoreLabel(item)}
                        </span>
                      </header>

                      <QcmView
                        card={item.card}
                        mediaMap={mediaMap}
                        revealed={true}
                        onRevealChange={() => {}}
                        selectedIds={item.selectedOptionIds}
                        hideSubmitButton={true}
                      />

                      {item.card.explanation && (
                        <div className="space-y-1.5 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-3 dark:border-sky-800/80 dark:bg-sky-950/35">
                          <p className="text-xs font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                            Explication
                          </p>
                          <div className="text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                            <MathText text={item.card.explanation} />
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>
    );
  }

  // 3. Phase passage de l'examen
  const totalQuestions = orderedCards.length;
  const currentContextLabel = currentCard
    ? getCardContextLabel(currentCard, nodeIndex)
    : null;
  const isTimerUrgent =
    remainingSeconds !== null && remainingSeconds <= 60;

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Barre supérieure plein écran */}
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setExitConfirmOpen(true)}
              aria-label="Quitter l’examen"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight">
                  {config.title}
                </h1>
                {totalQuestions > 0 && (
                  <span className="shrink-0 rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-300">
                    {safeIndex + 1} / {totalQuestions}
                  </span>
                )}
              </div>
              {currentContextLabel && (
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                  {currentContextLabel}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {remainingSeconds !== null && (
              <div
                aria-label="Temps restant"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums ${
                  isTimerUrgent
                    ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100'
                }`}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formatCountdown(remainingSeconds)}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Palette de navigation numérotée 1..N */}
      {totalQuestions > 0 && (
        <nav
          aria-label="Navigation entre les questions"
          className="border-b border-neutral-200/80 bg-white/70 px-3 py-2.5 sm:px-6 dark:border-neutral-800/80 dark:bg-neutral-900/60"
        >
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {orderedCards.map((card, idx) => {
                const isCurrent = idx === safeIndex;
                const isAnswered = (answers[card.id]?.length ?? 0) > 0;

                let btnStyle =
                  'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800';
                if (isCurrent) {
                  btnStyle =
                    'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-950';
                } else if (isAnswered) {
                  btnStyle =
                    'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-950/80';
                }

                return (
                  <button
                    key={card.id}
                    type="button"
                    aria-label={`Question ${idx + 1}${isAnswered ? ' (répondue)' : ''}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => setCurrentIndex(idx)}
                    className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${btnStyle}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <span className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
              {answeredCount} / {totalQuestions}{' '}
              {answeredCount > 1 ? 'répondues' : 'répondue'}
            </span>
          </div>
        </nav>
      )}

      {/* Question active */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-3 py-5 sm:px-6 sm:py-8">
        {currentCard ? (
          <CardViewer
            key={currentCard.id}
            card={currentCard}
            mediaMap={mediaMap}
            revealed={false}
            hideHint={config.hideHint}
            hintVisible={hintVisible}
            onHintVisibleChange={setHintVisible}
            hideSubmitButton={true}
            qcmSelectedIds={answers[currentCard.id] ?? EMPTY_IDS}
            onQcmSelectedIdsChange={(ids) =>
              handleAnswerChange(currentCard.id, ids)
            }
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-neutral-500 dark:text-neutral-400">
            Chargement de l’examen…
          </div>
        )}
      </main>

      {/* Barre inférieure : Précédent / Suivant / Rendre la copie */}
      <footer className="sticky bottom-0 z-10 border-t border-neutral-200/80 bg-neutral-50/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:px-6 dark:border-neutral-800/80 dark:bg-neutral-950/95">
        <div className="mx-auto max-w-3xl space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIndex <= 0}
                onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Précédent
              </button>

              <button
                type="button"
                disabled={safeIndex >= totalQuestions - 1}
                onClick={() =>
                  setCurrentIndex((prev) =>
                    Math.min(totalQuestions - 1, prev + 1),
                  )
                }
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Suivant
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              disabled={totalQuestions === 0}
              onClick={handleRequestSubmit}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              Rendre la copie
            </button>
          </div>

          {!config.hideHint && (
            <p className="hidden items-center justify-center gap-3 text-[11px] text-neutral-400 lg:flex dark:text-neutral-500">
              <span>
                <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                  H
                </kbd>{' '}
                Indice
              </span>
              <span>
                <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                  Échap
                </kbd>{' '}
                Fermer la confirmation
              </span>
            </p>
          )}
        </div>
      </footer>

      {/* Confirmation si des questions restent sans réponse */}
      <ConfirmDialog
        open={submitConfirmOpen}
        title="Rendre la copie ?"
        description={
          unansweredCount === 1
            ? '1 question reste sans réponse et sera notée 0. Voulez-vous tout de même rendre votre copie ?'
            : `${unansweredCount} questions restent sans réponse et seront notées 0. Voulez-vous tout de même rendre votre copie ?`
        }
        confirmLabel="Confirmer et rendre"
        cancelLabel="Continuer l’examen"
        onConfirm={() => {
          void submitExam({ timedOut: false });
        }}
        onCancel={() => setSubmitConfirmOpen(false)}
      />

      {/* Confirmation de sortie sans rendre la copie */}
      <ConfirmDialog
        open={exitConfirmOpen}
        title="Quitter l’examen ?"
        description="Votre copie ne sera pas corrigée et vos réponses en cours seront perdues."
        confirmLabel="Quitter"
        cancelLabel="Continuer l’examen"
        destructive={true}
        onConfirm={() => {
          setExitConfirmOpen(false);
          navigate(returnTo);
        }}
        onCancel={() => setExitConfirmOpen(false)}
      />
    </div>
  );
}
