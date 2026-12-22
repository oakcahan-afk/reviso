import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lightbulb,
  Pencil,
  X,
} from 'lucide-react';
import {
  CardViewer,
  type CardViewerHandle,
} from '../components/cards/CardViewer';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Modal } from '../components/common/Modal';
import { CardEditorModal } from '../components/editor/CardEditorModal';
import { useThemeSync } from '../components/layout/theme';
import { RatingBar } from '../components/session/RatingBar';
import {
  SessionSidePanels,
  type SessionSidePanelKind,
} from '../components/session/SessionSidePanels';
import { FloatingTimerBar } from '../components/timer/FloatingTimerBar';
import { useTimer } from '../contexts/timerTypes';
import { updateCard } from '../db/cards';
import { db } from '../db/database';
import { logReviewSession, recordCardReview } from '../db/reviews';
import { DEFAULT_SETTINGS } from '../db/settings';
import { getCardMediaIds } from '../engine/cardValidation';
import {
  clampRetention,
  previewRatings,
  type FsrsGrade,
} from '../engine/fsrs';
import {
  gradeCardAnswer,
  resolveCardGradingScale,
  type GradeResult,
} from '../engine/grading';
import { getAncestors } from '../engine/hierarchy';
import { useMediaMap } from '../hooks/useMediaMap';
import { useNodeIndex } from '../hooks/useNodeIndex';
import type { Card, CardProgress, StudySessionConfig } from '../types';

const MAX_REQUEUES_PER_CARD = 5;
const EMPTY_MEDIA_IDS: string[] = [];

function isStudySessionConfig(value: unknown): value is StudySessionConfig {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  const validMode =
    candidate.mode === 'daily' ||
    candidate.mode === 'targeted' ||
    candidate.mode === 'guided';
  return (
    validMode &&
    typeof candidate.title === 'string' &&
    Array.isArray(candidate.cardIds) &&
    candidate.cardIds.every((id) => typeof id === 'string') &&
    typeof candidate.updateFsrs === 'boolean'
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
    // Laisse Espace valider un QCM/QCS juste après un clic sur une proposition
    if (type === 'checkbox' || type === 'radio') {
      return false;
    }
    return true;
  }
  return false;
}

function formatScorePt(score: number): string {
  const rounded = Math.round(score * 100) / 100;
  return String(rounded).replace('.', ',');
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

export function StudySessionPage() {
  useThemeSync();

  const location = useLocation();
  const navigate = useNavigate();
  const hintFieldId = useId();

  const config = isStudySessionConfig(location.state) ? location.state : null;
  const returnTo = config?.returnTo ?? '/entrainement';

  const [sessionStart] = useState(() => {
    const now = new Date();
    return { ms: now.getTime(), iso: now.toISOString() };
  });

  const [queue, setQueue] = useState<string[]>(() =>
    config ? [...config.cardIds] : [],
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [prevSlotKey, setPrevSlotKey] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [revealedAt, setRevealedAt] = useState<Date | null>(null);
  const [hintVisible, setHintVisible] = useState(false);
  const [qcmGradeResult, setQcmGradeResult] = useState<GradeResult | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [completedDurationSeconds, setCompletedDurationSeconds] = useState(1);

  const [reviewedCount, setReviewedCount] = useState(0);
  const [gradeCounts, setGradeCounts] = useState<Record<FsrsGrade, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  });
  const [newWeakPointIds, setNewWeakPointIds] = useState<string[]>([]);

  const [activePanel, setActivePanel] = useState<SessionSidePanelKind>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [hintEditorOpen, setHintEditorOpen] = useState(false);
  const [hintDraft, setHintDraft] = useState('');
  const [hintSaving, setHintSaving] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [exiting, setExiting] = useState(false);

  const cardViewerRef = useRef<CardViewerHandle>(null);
  const requeueCountRef = useRef<Map<string, number>>(new Map());
  const reviewedCountRef = useRef<number>(0);
  const loggedRef = useRef<boolean>(false);
  const overlapRef = useRef<{ accumMs: number; activeStartMs: number | null }>({
    accumMs: 0,
    activeStartMs: null,
  });
  const timer = useTimer();

  const uniqueQueueIds = useMemo(() => Array.from(new Set(queue)), [queue]);

  const cardsMap = useLiveQuery(async () => {
    if (uniqueQueueIds.length === 0) return new Map<string, Card>();
    const list = await db.cards.bulkGet(uniqueQueueIds);
    const map = new Map<string, Card>();
    for (const item of list) {
      if (item) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [uniqueQueueIds]);

  const progressMap = useLiveQuery(async () => {
    if (uniqueQueueIds.length === 0) return new Map<string, CardProgress>();
    const list = await db.cardProgress.bulkGet(uniqueQueueIds);
    const map = new Map<string, CardProgress>();
    for (const item of list) {
      if (item) {
        map.set(item.cardId, item);
      }
    }
    return map;
  }, [uniqueQueueIds]);

  const settings = useLiveQuery(
    async () => (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS,
  );
  const effectiveSettings = settings ?? DEFAULT_SETTINGS;
  const retention = clampRetention(effectiveSettings.fsrsRetention);

  const nodeIndex = useNodeIndex();

  // Saute proprement toute carte supprimée ou introuvable en base
  let effectiveIndex = currentIndex;
  if (cardsMap !== undefined && !completed) {
    while (
      effectiveIndex < queue.length &&
      !cardsMap.has(queue[effectiveIndex])
    ) {
      effectiveIndex += 1;
    }
  }
  const isQueueExhausted =
    Boolean(config && config.cardIds.length > 0) &&
    cardsMap !== undefined &&
    effectiveIndex >= queue.length;
  const isCompleted = completed || isQueueExhausted;
  const isTimerWorking =
    Boolean(config && config.cardIds.length > 0) &&
    !isCompleted &&
    timer.status === 'running' &&
    timer.phase === 'work';

  useEffect(() => {
    const nowMs = Date.now();
    if (isTimerWorking) {
      if (overlapRef.current.activeStartMs === null) {
        overlapRef.current.activeStartMs = nowMs;
      }
    } else if (overlapRef.current.activeStartMs !== null) {
      overlapRef.current.accumMs += Math.max(
        0,
        nowMs - overlapRef.current.activeStartMs,
      );
      overlapRef.current.activeStartMs = null;
    }
  }, [isTimerWorking]);

  const currentCardId =
    !isCompleted && effectiveIndex < queue.length
      ? queue[effectiveIndex]
      : null;
  const activeSlotKey = currentCardId
    ? `${effectiveIndex}-${currentCardId}`
    : null;

  // Réinitialise l'état par carte dès que le créneau actif change (ex. suppression en cours de carte)
  if (prevSlotKey !== activeSlotKey) {
    setPrevSlotKey(activeSlotKey);
    if (prevSlotKey !== null) {
      setRevealed(false);
      setRevealedAt(null);
      setHintVisible(false);
      setQcmGradeResult(null);
      setPersistenceError(null);
      setEditOpen(false);
      setHintEditorOpen(false);
      if (activeSlotKey === null) {
        setActivePanel(null);
        setExitConfirmOpen(false);
      }
    }
  }

  const currentCard =
    currentCardId && cardsMap ? (cardsMap.get(currentCardId) ?? null) : null;
  const currentProgress =
    currentCardId && progressMap
      ? (progressMap.get(currentCardId) ?? null)
      : null;

  const currentMediaIds = useMemo(
    () => (currentCard ? getCardMediaIds(currentCard) : EMPTY_MEDIA_IDS),
    [currentCard],
  );
  const mediaMap = useMediaMap(currentMediaIds);

  const contextInfo = useMemo(() => {
    if (!currentCard || !nodeIndex) {
      return {
        subjectId: config?.subjectId ?? null,
        chapterId: currentCard?.chapterId ?? null,
        chapterName: null,
        subchapterId: currentCard?.subchapterId ?? null,
        subchapterName: null,
        contextLabel: null,
      };
    }
    const chapter = nodeIndex.byId.get(currentCard.chapterId);
    const subchapter = currentCard.subchapterId
      ? nodeIndex.byId.get(currentCard.subchapterId)
      : undefined;
    const ancestors = chapter ? getAncestors(nodeIndex, chapter.id) : [];
    const subject = ancestors.find((node) => node.type === 'subject');
    const parts = [subject?.name, chapter?.name, subchapter?.name].filter(
      (part): part is string => Boolean(part),
    );
    return {
      subjectId: subject?.id ?? config?.subjectId ?? null,
      chapterId: currentCard.chapterId,
      chapterName: chapter?.name ?? null,
      subchapterId: currentCard.subchapterId ?? null,
      subchapterName: subchapter?.name ?? null,
      contextLabel: parts.length > 0 ? parts.join(' › ') : null,
    };
  }, [currentCard, nodeIndex, config?.subjectId]);

  const logSessionOnce = useCallback(
    async (cardsReviewedOverride?: number): Promise<number | null> => {
      if (loggedRef.current || !config) return null;
      loggedRef.current = true;
      const endedDate = new Date();
      const endedMs = endedDate.getTime();
      let totalOverlapMs = overlapRef.current.accumMs;
      if (overlapRef.current.activeStartMs !== null) {
        totalOverlapMs += Math.max(
          0,
          endedMs - overlapRef.current.activeStartMs,
        );
        overlapRef.current.accumMs = totalOverlapMs;
        overlapRef.current.activeStartMs = null;
      }
      const overlapSeconds = Math.round(totalOverlapMs / 1000);
      const elapsedSeconds = Math.max(
        0,
        Math.round((endedMs - sessionStart.ms) / 1000),
      );
      const dailyStudySeconds = Math.max(0, elapsedSeconds - overlapSeconds);
      const cardsReviewed = cardsReviewedOverride ?? reviewedCountRef.current;

      try {
        await logReviewSession({
          subjectId: config.subjectId,
          durationSeconds: elapsedSeconds,
          cardsReviewed,
          startedAt: sessionStart.iso,
          endedAt: endedDate.toISOString(),
          incrementDailyCards: false,
          dailyStudySeconds,
        });
      } catch {
        // Non-blocking: ne bloque pas la fin de session ni la sortie
      }

      return elapsedSeconds;
    },
    [config, sessionStart.iso, sessionStart.ms],
  );

  // Synchronise la journalisation et la durée affichée si la file se vide suite à la suppression des dernières cartes
  useEffect(() => {
    if (!isQueueExhausted) return;
    let cancelled = false;
    void logSessionOnce().then((elapsedSeconds) => {
      if (!cancelled && elapsedSeconds !== null) {
        setCompletedDurationSeconds(Math.max(1, elapsedSeconds));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isQueueExhausted, logSessionOnce]);

  const finishSession = useCallback(
    (cardsReviewedOverride?: number) => {
      const elapsed = Math.max(
        1,
        Math.round((Date.now() - sessionStart.ms) / 1000),
      );
      setCompletedDurationSeconds(elapsed);
      setCompleted(true);
      setActivePanel(null);
      setEditOpen(false);
      setHintEditorOpen(false);
      setExitConfirmOpen(false);
      void logSessionOnce(cardsReviewedOverride);
    },
    [logSessionOnce, sessionStart.ms],
  );

  const handleRevealChange = useCallback((next: boolean) => {
    setRevealed(next);
    setRevealedAt(next ? new Date() : null);
  }, []);

  const ratingPreviews = useMemo(() => {
    if (!config?.updateFsrs || !revealed || !revealedAt || !currentCard) {
      return [];
    }
    return previewRatings(currentProgress, retention, revealedAt);
  }, [
    config?.updateFsrs,
    revealed,
    revealedAt,
    currentCard,
    currentProgress,
    retention,
  ]);

  const handleQcmSubmit = useCallback(
    (selectedOptionIds: string[]) => {
      if (!currentCard) return;
      if (currentCard.type !== 'qcm' && currentCard.type !== 'qcs') return;
      const scale = nodeIndex
        ? resolveCardGradingScale(currentCard, nodeIndex, effectiveSettings)
        : effectiveSettings.defaultQcmGradingScale;
      const result = gradeCardAnswer(currentCard, selectedOptionIds, scale);
      setQcmGradeResult(result);
    },
    [currentCard, nodeIndex, effectiveSettings],
  );

  const handleRate = useCallback(
    async (grade: FsrsGrade) => {
      if (
        !config ||
        !config.updateFsrs ||
        !currentCard ||
        !revealed ||
        submitting
      ) {
        return;
      }
      setSubmitting(true);
      setPersistenceError(null);
      try {
        const wasWeakPoint = Boolean(currentProgress?.isWeakPoint);
        const { progress, requeueInSession } = await recordCardReview({
          cardId: currentCard.id,
          grade,
          updateFsrs: true,
          retention,
        });

        reviewedCountRef.current += 1;
        setReviewedCount(reviewedCountRef.current);
        setGradeCounts((prev) => ({ ...prev, [grade]: prev[grade] + 1 }));

        if (!wasWeakPoint && progress?.isWeakPoint) {
          setNewWeakPointIds((prev) =>
            prev.includes(currentCard.id) ? prev : [...prev, currentCard.id],
          );
        }

        let nextQueue = queue;
        if (requeueInSession) {
          const requeues = requeueCountRef.current.get(currentCard.id) ?? 0;
          if (requeues < MAX_REQUEUES_PER_CARD) {
            requeueCountRef.current.set(currentCard.id, requeues + 1);
            const insertAt = Math.min(queue.length, effectiveIndex + 4);
            nextQueue = [
              ...queue.slice(0, insertAt),
              currentCard.id,
              ...queue.slice(insertAt),
            ];
            setQueue(nextQueue);
          }
        }

        let nextIndex = effectiveIndex + 1;
        if (cardsMap !== undefined) {
          while (
            nextIndex < nextQueue.length &&
            !cardsMap.has(nextQueue[nextIndex])
          ) {
            nextIndex += 1;
          }
        }

        if (nextIndex >= nextQueue.length) {
          finishSession(reviewedCountRef.current);
        } else {
          setCurrentIndex(nextIndex);
          setRevealed(false);
          setRevealedAt(null);
          setHintVisible(false);
          setQcmGradeResult(null);
        }
      } catch {
        setPersistenceError(
          "Impossible d'enregistrer votre révision. Veuillez réessayer.",
        );
      } finally {
        setSubmitting(false);
      }
    },
    [
      config,
      currentCard,
      currentProgress,
      revealed,
      submitting,
      retention,
      queue,
      effectiveIndex,
      cardsMap,
      finishSession,
    ],
  );

  const handleNextFree = useCallback(async () => {
    if (
      !config ||
      config.updateFsrs ||
      !currentCard ||
      !revealed ||
      submitting
    ) {
      return;
    }
    setSubmitting(true);
    setPersistenceError(null);
    try {
      await recordCardReview({
        cardId: currentCard.id,
        updateFsrs: false,
        retention,
      });

      reviewedCountRef.current += 1;
      setReviewedCount(reviewedCountRef.current);

      let nextIndex = effectiveIndex + 1;
      if (cardsMap !== undefined) {
        while (nextIndex < queue.length && !cardsMap.has(queue[nextIndex])) {
          nextIndex += 1;
        }
      }

      if (nextIndex >= queue.length) {
        finishSession(reviewedCountRef.current);
      } else {
        setCurrentIndex(nextIndex);
        setRevealed(false);
        setRevealedAt(null);
        setHintVisible(false);
        setQcmGradeResult(null);
      }
    } catch {
      setPersistenceError(
        "Impossible d'enregistrer votre progression. Veuillez réessayer.",
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    config,
    currentCard,
    revealed,
    submitting,
    retention,
    effectiveIndex,
    cardsMap,
    queue,
    finishSession,
  ]);

  const handleHintShortcut = useCallback(() => {
    if (!currentCard) return;
    if (currentCard.hint && currentCard.hint.trim().length > 0) {
      setHintVisible((prev) => !prev);
    } else {
      setHintDraft('');
      setHintError(null);
      setHintEditorOpen(true);
    }
  }, [currentCard]);

  const handleSaveHint = async (event: FormEvent) => {
    event.preventDefault();
    if (!currentCard || hintSaving) return;
    const trimmed = hintDraft.trim();
    if (trimmed.length === 0) {
      setHintError("Veuillez saisir un indice avant d'enregistrer.");
      return;
    }
    setHintSaving(true);
    setHintError(null);
    try {
      await updateCard(currentCard.id, { hint: trimmed });
      setHintEditorOpen(false);
      setHintDraft('');
      setHintVisible(true);
    } catch (err) {
      setHintError(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer l'indice.",
      );
    } finally {
      setHintSaving(false);
    }
  };

  const handleConfirmExit = async () => {
    if (exiting) return;
    setExiting(true);
    try {
      await logSessionOnce();
      setExitConfirmOpen(false);
      navigate(returnTo);
    } finally {
      setExiting(false);
    }
  };

  // Raccourcis clavier globaux (SPEC §5)
  useEffect(() => {
    if (!config || config.cardIds.length === 0) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === 'Escape') {
        if (editOpen || hintEditorOpen || exitConfirmOpen) {
          return;
        }
        if (activePanel !== null) {
          if (document.querySelectorAll('[role="dialog"]').length > 1) {
            return;
          }
          event.preventDefault();
          setActivePanel(null);
          return;
        }
        if (!isCompleted) {
          event.preventDefault();
          setExitConfirmOpen(true);
        }
        return;
      }

      if (
        isCompleted ||
        activePanel !== null ||
        editOpen ||
        hintEditorOpen ||
        exitConfirmOpen
      ) {
        return;
      }

      if (
        isTextEditingElement(event.target) ||
        isTextEditingElement(document.activeElement)
      ) {
        return;
      }

      if (event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        if (submitting) return;
        if (!revealed) {
          cardViewerRef.current?.triggerPrimaryAction();
        } else if (!config.updateFsrs) {
          void handleNextFree();
        }
        return;
      }

      if (
        event.key === '1' ||
        event.key === '2' ||
        event.key === '3' ||
        event.key === '4'
      ) {
        if (revealed && config.updateFsrs) {
          event.preventDefault();
          void handleRate(Number(event.key) as FsrsGrade);
        }
        return;
      }

      const lower = event.key.toLowerCase();
      if (lower === 'h') {
        event.preventDefault();
        handleHintShortcut();
        return;
      }
      if (lower === 'e') {
        event.preventDefault();
        if (currentCard) {
          setEditOpen(true);
        }
        return;
      }
      if (lower === 'f') {
        event.preventDefault();
        setActivePanel('sheet');
        return;
      }
      if (lower === 'q') {
        event.preventDefault();
        setActivePanel('question');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    config,
    isCompleted,
    activePanel,
    editOpen,
    hintEditorOpen,
    exitConfirmOpen,
    revealed,
    submitting,
    currentCard,
    handleRate,
    handleNextFree,
    handleHintShortcut,
  ]);

  // 1. Accès direct sans configuration valide ou file vide
  if (!config || config.cardIds.length === 0) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-neutral-50 px-4 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
          <h1 className="text-lg font-semibold tracking-tight">
            Aucune session active
          </h1>
          <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
            Lancez une session depuis l’onglet Entraînement ou directement
            depuis une matière ou un chapitre de votre programme.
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

  // 2. Écran de fin de session
  if (isCompleted) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-neutral-50 px-4 py-8 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <div className="w-full max-w-lg space-y-6 rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs sm:p-8 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="space-y-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight">
              Session terminée
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              {config.title}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-center dark:border-neutral-800 dark:bg-neutral-950/50">
              <p className="text-2xl font-semibold tabular-nums">
                {reviewedCount}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {reviewedCount > 1 ? 'Cartes révisées' : 'Carte révisée'}
              </p>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-center dark:border-neutral-800 dark:bg-neutral-950/50">
              <p className="flex items-center justify-center gap-1.5 text-2xl font-semibold tabular-nums">
                <Clock className="h-4 w-4 text-neutral-400" aria-hidden="true" />
                {formatDuration(completedDurationSeconds)}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Durée de la session
              </p>
            </div>
          </div>

          {config.updateFsrs && reviewedCount > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Répartition des évaluations
              </p>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg border border-red-200/80 bg-red-50/60 p-2.5 dark:border-red-900/50 dark:bg-red-950/30">
                  <p className="text-base font-semibold text-red-700 tabular-nums dark:text-red-300">
                    {gradeCounts[1]}
                  </p>
                  <p className="text-red-700/80 dark:text-red-300/80">
                    À revoir
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="text-base font-semibold text-amber-800 tabular-nums dark:text-amber-300">
                    {gradeCounts[2]}
                  </p>
                  <p className="text-amber-800/80 dark:text-amber-300/80">
                    Difficile
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/60 p-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <p className="text-base font-semibold text-emerald-800 tabular-nums dark:text-emerald-300">
                    {gradeCounts[3]}
                  </p>
                  <p className="text-emerald-800/80 dark:text-emerald-300/80">
                    Bien
                  </p>
                </div>
                <div className="rounded-lg border border-sky-200/80 bg-sky-50/60 p-2.5 dark:border-sky-900/50 dark:bg-sky-950/30">
                  <p className="text-base font-semibold text-sky-800 tabular-nums dark:text-sky-300">
                    {gradeCounts[4]}
                  </p>
                  <p className="text-sky-800/80 dark:text-sky-300/80">Facile</p>
                </div>
              </div>
            </div>
          )}

          {newWeakPointIds.length > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <p>
                {newWeakPointIds.length === 1
                  ? '1 carte a rejoint vos Points faibles.'
                  : `${newWeakPointIds.length} cartes ont rejoint vos Points faibles.`}{' '}
                Vous pourrez les reprendre à tout moment depuis la Révision
                ciblée.
              </p>
            </div>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={() => navigate(returnTo)}
              className="min-h-[44px] w-full rounded-xl bg-neutral-900 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-900"
            >
              Terminer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const totalInQueue = queue.length;
  const progressPercent =
    totalInQueue > 0
      ? Math.min(100, Math.round((effectiveIndex / totalInQueue) * 100))
      : 0;
  const cardHasHint = Boolean(
    currentCard?.hint && currentCard.hint.trim().length > 0,
  );

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Barre supérieure plein écran */}
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setExitConfirmOpen(true)}
              aria-label="Quitter la session"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight">
                  {config.title}
                </h1>
                <span className="shrink-0 rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-300">
                  {Math.min(effectiveIndex + 1, totalInQueue)} / {totalInQueue}
                </span>
              </div>
              {contextInfo.contextLabel && (
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                  {contextInfo.contextLabel}
                </p>
              )}
            </div>
          </div>

          {/* Actions rapides */}
          <div className="flex shrink-0 items-center gap-1">
            {currentCard && !cardHasHint && (
              <button
                type="button"
                onClick={handleHintShortcut}
                title="Ajouter un indice (H)"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">+ Indice</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setEditOpen(true)}
              disabled={!currentCard}
              title="Modifier la carte (E)"
              aria-label="Modifier la carte"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-40 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Modifier</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePanel('sheet')}
              title="Fiche de synthèse (F)"
              aria-label="Ouvrir la fiche de synthèse"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Fiche</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePanel('question')}
              title="Carnet de questions (Q)"
              aria-label="Ouvrir le carnet de questions"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Questions</span>
            </button>
          </div>
        </div>

        {/* Barre de progression fine */}
        <div
          aria-hidden="true"
          className="h-0.5 w-full bg-neutral-100 dark:bg-neutral-800"
        >
          <div
            className="h-full bg-neutral-900 transition-[width] duration-200 dark:bg-neutral-100"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      <FloatingTimerBar
        compact
        className="mx-auto w-full max-w-3xl px-3 pt-3 sm:px-6"
      />

      {/* Zone centrale de révision */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-3 py-5 sm:px-6 sm:py-8">
        {currentCard ? (
          <CardViewer
            key={`${effectiveIndex}-${currentCard.id}`}
            ref={cardViewerRef}
            card={currentCard}
            mediaMap={mediaMap}
            revealed={revealed}
            onRevealChange={handleRevealChange}
            hintVisible={hintVisible}
            onHintVisibleChange={setHintVisible}
            onQcmSubmit={handleQcmSubmit}
            isWeakPoint={Boolean(currentProgress?.isWeakPoint)}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-neutral-500 dark:text-neutral-400">
            Chargement de la carte…
          </div>
        )}
      </main>

      {/* Zone basse : score QCM assisté + notation FSRS / Carte suivante + légende clavier */}
      <footer className="sticky bottom-0 z-10 border-t border-neutral-200/80 bg-neutral-50/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:px-6 dark:border-neutral-800/80 dark:bg-neutral-950/95">
        <div className="mx-auto max-w-3xl space-y-3">
          {revealed && qcmGradeResult && (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium ${
                qcmGradeResult.isPerfect
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : qcmGradeResult.score > 0
                    ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'border-red-200 bg-red-50/80 text-red-900 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-200'
              }`}
            >
              <span>
                Score barème : {formatScorePt(qcmGradeResult.score)} / 1 pt ·{' '}
                {qcmGradeResult.isPerfect
                  ? 'Sans faute'
                  : qcmGradeResult.errors === 1
                    ? '1 faute'
                    : `${qcmGradeResult.errors} fautes`}
              </span>
              {config.updateFsrs && (
                <span className="hidden text-xs opacity-75 sm:inline">
                  Choisissez votre note FSRS ci-dessous
                </span>
              )}
            </div>
          )}

          {persistenceError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {persistenceError}
            </div>
          )}

          {revealed && currentCard && (
            <RatingBar
              updateFsrs={config.updateFsrs}
              previews={ratingPreviews}
              onRate={(grade) => {
                void handleRate(grade);
              }}
              onNext={() => {
                void handleNextFree();
              }}
              disabled={submitting}
            />
          )}

          <p className="hidden items-center justify-center gap-3 text-[11px] text-neutral-400 lg:flex dark:text-neutral-500">
            <span>
              <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                Espace
              </kbd>{' '}
              Révéler / Suivant
            </span>
            {config.updateFsrs && (
              <span>
                <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                  1–4
                </kbd>{' '}
                Noter
              </span>
            )}
            <span>
              <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                H
              </kbd>{' '}
              Indice
            </span>
            <span>
              <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                E
              </kbd>{' '}
              Modifier
            </span>
            <span>
              <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                F
              </kbd>{' '}
              Fiche
            </span>
            <span>
              <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                Q
              </kbd>{' '}
              Questions
            </span>
            <span>
              <kbd className="rounded border border-neutral-200 px-1 py-0.5 font-sans dark:border-neutral-800">
                Échap
              </kbd>{' '}
              Fermer
            </span>
          </p>
        </div>
      </footer>

      {/* Panneaux latéraux F / Q */}
      <SessionSidePanels
        activePanel={activePanel}
        subjectId={contextInfo.subjectId}
        chapterId={contextInfo.chapterId}
        chapterName={contextInfo.chapterName}
        subchapterId={contextInfo.subchapterId}
        subchapterName={contextInfo.subchapterName}
        cardId={currentCard?.id ?? null}
        contextLabel={contextInfo.contextLabel}
        onClose={() => setActivePanel(null)}
      />

      {/* Édition rapide (E) */}
      <CardEditorModal
        open={editOpen}
        mode="edit"
        initialCard={currentCard ?? undefined}
        onClose={() => setEditOpen(false)}
      />

      {/* Ajout d'indice à la volée (H) */}
      <Modal
        open={hintEditorOpen}
        onClose={() => {
          if (!hintSaving) {
            setHintEditorOpen(false);
          }
        }}
        title="Ajouter un indice"
        size="md"
        closeDisabled={hintSaving}
      >
        <form onSubmit={(e) => void handleSaveHint(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor={hintFieldId}
              className="block text-sm font-medium text-neutral-700 dark:text-neutral-200"
            >
              Indice
            </label>
            <textarea
              id={hintFieldId}
              rows={3}
              value={hintDraft}
              onChange={(event) => {
                setHintDraft(event.target.value);
                if (hintError) setHintError(null);
              }}
              placeholder="Ex. Pensez à l'hybridation de l'atome de carbone…"
              className="w-full resize-y rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
            />
            {hintError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-600 dark:text-red-400"
              >
                {hintError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={hintSaving}
              onClick={() => setHintEditorOpen(false)}
              className="rounded-lg border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={hintSaving}
              className="rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              {hintSaving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirmation de sortie anticipée */}
      <ConfirmDialog
        open={exitConfirmOpen}
        title="Quitter la session ?"
        description={
          reviewedCount === 1
            ? 'Votre carte déjà révisée a été enregistrée.'
            : reviewedCount > 1
              ? `Vos ${reviewedCount} cartes déjà révisées ont été enregistrées.`
              : 'Voulez-vous quitter cette session maintenant ?'
        }
        confirmLabel="Quitter"
        cancelLabel="Continuer"
        loading={exiting}
        onConfirm={() => {
          void handleConfirmExit();
        }}
        onCancel={() => {
          if (!exiting) setExitConfirmOpen(false);
        }}
      />
    </div>
  );
}
