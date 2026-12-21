import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  type Card as FsrsCard,
  type Grade,
  type State,
} from 'ts-fsrs';
import type { Card, CardProgress } from '../types';
import { getAncestors, type NodeIndex } from './hierarchy';

export type FsrsGrade = 1 | 2 | 3 | 4;

export interface RatingPreview {
  grade: FsrsGrade;
  label: string;
  nextDue: string;
  intervalMs: number;
  intervalLabel: string;
}

export interface ApplyReviewResult {
  progress: CardProgress;
  requeueInSession: boolean;
}

export interface SmoothedDueUpdate {
  cardId: string;
  newDue: string;
  dayOffset: number;
}

export const INTRA_SESSION_WINDOW_MS = 20 * 60 * 1000;
export const DEFAULT_OVERDUE_THRESHOLD = 20;

const MIN_RETENTION = 0.7;
const MAX_RETENTION = 0.97;
const DEFAULT_RETENTION = 0.9;

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

const GRADE_ORDER: readonly FsrsGrade[] = [1, 2, 3, 4];

const GRADE_LABELS: Record<FsrsGrade, string> = {
  1: 'À revoir',
  2: 'Difficile',
  3: 'Bien',
  4: 'Facile',
};

/**
 * Borne le taux de rétention cible FSRS dans [0.7, 0.97] avec repli sur 0.9 si non fini.
 */
export function clampRetention(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RETENTION;
  return Math.min(MAX_RETENTION, Math.max(MIN_RETENTION, value));
}

function createFsrsInstance(retention: number) {
  const params = generatorParameters({
    request_retention: clampRetention(retention),
    enable_fuzz: true,
    enable_short_term: true,
  });
  return fsrs(params);
}

/**
 * Retourne la clé de date locale au format `YYYY-MM-DD`.
 */
export function toLocalDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Retourne le début de la journée locale (00:00:00.000).
 */
export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/**
 * Retourne la fin de la journée locale (23:59:59.999).
 */
export function endOfLocalDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999,
  );
}

/**
 * Formate une durée en millisecondes vers un libellé français concis pour les boutons FSRS.
 */
export function formatIntervalLabel(intervalMs: number): string {
  if (!Number.isFinite(intervalMs) || intervalMs < MS_PER_MINUTE) {
    return '< 1 min';
  }

  const minutes = Math.round(intervalMs / MS_PER_MINUTE);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.round(intervalMs / MS_PER_HOUR);
  if (hours < 24) return `${hours} h`;

  const days = Math.round(intervalMs / MS_PER_DAY);
  if (days < 30) return `${days} j`;

  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30));
    return `${months} mois`;
  }

  const years = Math.round((days / 365) * 10) / 10;
  const formatted = Number.isInteger(years)
    ? String(years)
    : years.toFixed(1).replace('.', ',');
  return years >= 2 ? `${formatted} ans` : `${formatted} an`;
}

/**
 * Convertit un `CardProgress` persistant (ou `null` pour une nouvelle carte) en `Card` ts-fsrs.
 */
export function progressToFsrsCard(
  progress: CardProgress | null,
  now: Date,
): FsrsCard {
  if (!progress) {
    return createEmptyCard(now);
  }

  const card: FsrsCard = {
    due: new Date(progress.due),
    stability: progress.stability,
    difficulty: progress.difficulty,
    elapsed_days: progress.elapsed_days,
    scheduled_days: progress.scheduled_days,
    learning_steps: progress.learning_steps ?? 0,
    reps: progress.reps,
    lapses: progress.lapses,
    state: progress.state as State,
  };

  if (progress.last_review !== undefined) {
    card.last_review = new Date(progress.last_review);
  }

  return card;
}

/**
 * Précalcule les 4 échéances possibles (À revoir, Difficile, Bien, Facile) pour affichage avant réponse.
 */
export function previewRatings(
  progress: CardProgress | null,
  retention: number,
  now: Date,
): RatingPreview[] {
  const engine = createFsrsInstance(retention);
  const fsrsCard = progressToFsrsCard(progress, now);
  const recordLog = engine.repeat(fsrsCard, now);

  return GRADE_ORDER.map((grade) => {
    const item = recordLog[grade as Grade];
    const intervalMs = Math.max(0, item.card.due.getTime() - now.getTime());
    return {
      grade,
      label: GRADE_LABELS[grade],
      nextDue: item.card.due.toISOString(),
      intervalMs,
      intervalLabel: formatIntervalLabel(intervalMs),
    };
  });
}

/**
 * Applique une note FSRS à une carte et retourne le nouvel état `CardProgress`
 * ainsi que l'indication de réinsertion intra-session.
 */
export function applyReview(
  cardId: string,
  progress: CardProgress | null,
  grade: FsrsGrade,
  retention: number,
  now: Date,
): ApplyReviewResult {
  const engine = createFsrsInstance(retention);
  const fsrsCard = progressToFsrsCard(progress, now);
  const { card: nextCard } = engine.next(fsrsCard, now, grade as Grade);

  const nowIso = now.toISOString();
  // Préserve la date de première révision (et évite de compter d'anciennes cartes pré-Phase 3 comme nouvelles du jour).
  const firstReviewedAt =
    progress?.firstReviewedAt ??
    (progress && progress.reps > 0 ? progress.last_review : undefined) ??
    nowIso;

  const isCorrect = grade >= Rating.Hard;
  const totalAttempts = (progress?.totalAttempts ?? 0) + 1;
  const correctAttempts = (progress?.correctAttempts ?? 0) + (isCorrect ? 1 : 0);
  const isWeakPoint = Boolean(progress?.isWeakPoint) || nextCard.lapses >= 3;

  const nextProgress: CardProgress = {
    cardId,
    due: nextCard.due.toISOString(),
    stability: nextCard.stability,
    difficulty: nextCard.difficulty,
    elapsed_days: nextCard.elapsed_days,
    scheduled_days: nextCard.scheduled_days,
    learning_steps: nextCard.learning_steps,
    reps: nextCard.reps,
    lapses: nextCard.lapses,
    state: nextCard.state,
    last_review: (nextCard.last_review ?? now).toISOString(),
    firstReviewedAt,
    isWeakPoint,
    totalAttempts,
    correctAttempts,
  };

  const intervalMs = nextCard.due.getTime() - now.getTime();
  const requeueInSession =
    grade === Rating.Again || intervalMs <= INTRA_SESSION_WINDOW_MS;

  return {
    progress: nextProgress,
    requeueInSession,
  };
}

/**
 * Indique si la carte est exigible aujourd'hui (due avant ou à la fin du jour local).
 */
export function isDueToday(progress: CardProgress, now: Date): boolean {
  const dueMs = new Date(progress.due).getTime();
  if (Number.isNaN(dueMs)) return false;
  return dueMs <= endOfLocalDay(now).getTime();
}

/**
 * Indique si la carte est en retard (due strictement avant le début du jour local).
 */
export function isOverdue(progress: CardProgress, now: Date): boolean {
  const dueMs = new Date(progress.due).getTime();
  if (Number.isNaN(dueMs)) return false;
  return dueMs < startOfLocalDay(now).getTime();
}

function findSubjectIdForCard(card: Card, index: NodeIndex): string | null {
  const chapter = index.byId.get(card.chapterId);
  if (!chapter) return null;
  if (chapter.type === 'subject') return chapter.id;
  const ancestors = getAncestors(index, chapter.id);
  const subject = ancestors.find((node) => node.type === 'subject');
  return subject?.id ?? null;
}

/**
 * Compte les nouvelles cartes introduites aujourd'hui (heure locale) via `firstReviewedAt`,
 * globalement et par matière.
 */
export function countIntroducedToday(
  progressList: CardProgress[],
  cardsById: Map<string, Card>,
  index: NodeIndex,
  now: Date,
): { global: number; bySubject: Map<string, number> } {
  const todayKey = toLocalDateKey(now);
  let global = 0;
  const bySubject = new Map<string, number>();

  for (const progress of progressList) {
    if (!progress.firstReviewedAt) continue;
    const firstDate = new Date(progress.firstReviewedAt);
    if (Number.isNaN(firstDate.getTime())) continue;
    if (toLocalDateKey(firstDate) !== todayKey) continue;

    global += 1;

    const card = cardsById.get(progress.cardId);
    if (!card) continue;
    const subjectId = findSubjectIdForCard(card, index);
    if (subjectId) {
      bySubject.set(subjectId, (bySubject.get(subjectId) ?? 0) + 1);
    }
  }

  return { global, bySubject };
}

/**
 * Répartit uniformément des cartes en retard sur `days` jours (2 à 14),
 * en conservant les cartes les plus en retard dès aujourd'hui (`dayOffset = 0`).
 */
export function computeSmoothedDueDates(
  overdueList: CardProgress[],
  days: number,
  now: Date,
): SmoothedDueUpdate[] {
  if (!Number.isInteger(days) || days < 2 || days > 14) {
    throw new RangeError(
      `Le nombre de jours de lissage doit être un entier entre 2 et 14 (reçu : ${days}).`,
    );
  }

  const total = overdueList.length;
  if (total === 0) return [];

  const sorted = [...overdueList].sort((a, b) => {
    const dueDiff = new Date(a.due).getTime() - new Date(b.due).getTime();
    if (!Number.isNaN(dueDiff) && dueDiff !== 0) {
      return dueDiff;
    }
    if (a.due !== b.due) {
      return a.due < b.due ? -1 : 1;
    }
    return a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0;
  });

  const nowIso = now.toISOString();
  const baseYear = now.getFullYear();
  const baseMonth = now.getMonth();
  const baseDate = now.getDate();

  return sorted.map((progress, idx) => {
    const dayOffset = Math.floor((idx * days) / total);
    const newDue =
      dayOffset === 0
        ? nowIso
        : new Date(
            baseYear,
            baseMonth,
            baseDate + dayOffset,
            0,
            0,
            0,
            0,
          ).toISOString();
    return {
      cardId: progress.cardId,
      newDue,
      dayOffset,
    };
  });
}
