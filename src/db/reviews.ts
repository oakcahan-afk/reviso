import type { CardProgress, StudySession } from '../types';
import {
  type FsrsGrade,
  applyReview,
  computeSmoothedDueDates,
  isOverdue,
  progressToFsrsCard,
  toLocalDateKey,
} from '../engine/fsrs';
import { type NodeIndex, isCardEligible } from '../engine/hierarchy';
import { newId } from '../lib/ids';
import { db } from './database';

/**
 * Enregistre la révision d'une carte : met à jour `cardProgress` si `updateFsrs` est vrai,
 * et incrémente `dailyActivity.cardsReviewed` pour la date locale courante.
 */
export async function recordCardReview(params: {
  cardId: string;
  grade?: FsrsGrade;
  updateFsrs: boolean;
  retention: number;
  now?: Date;
}): Promise<{ progress: CardProgress | null; requeueInSession: boolean }> {
  const { cardId, grade, updateFsrs, retention, now = new Date() } = params;
  const dateKey = toLocalDateKey(now);

  return db.transaction('rw', [db.cardProgress, db.dailyActivity], async () => {
    let progress: CardProgress | null = null;
    let requeueInSession = false;

    if (updateFsrs) {
      if (grade === undefined) {
        throw new Error('Une note FSRS est requise lorsque updateFsrs est activé.');
      }
      const prev = await db.cardProgress.get(cardId);
      const applied = applyReview(cardId, prev ?? null, grade, retention, now);
      await db.cardProgress.put(applied.progress);
      progress = applied.progress;
      requeueInSession = applied.requeueInSession;
    }

    const existingActivity = await db.dailyActivity.get(dateKey);
    await db.dailyActivity.put({
      date: dateKey,
      cardsReviewed: (existingActivity?.cardsReviewed ?? 0) + 1,
      studySeconds: existingActivity?.studySeconds ?? 0,
    });

    return { progress, requeueInSession };
  });
}

/**
 * Répartit les échéances (`due`) des cartes réellement en retard sur `days` jours (2 à 14)
 * sans modifier leur stabilité, difficulté, répétitions ou échecs.
 */
export async function smoothOverdueCards(
  cardIds: string[],
  days: number,
  now: Date = new Date(),
): Promise<number> {
  if (!Number.isInteger(days) || days < 2 || days > 14) {
    throw new RangeError(
      `Le nombre de jours de lissage doit être un entier entre 2 et 14 (reçu : ${days}).`,
    );
  }

  const uniqueIds = Array.from(new Set(cardIds));
  if (uniqueIds.length === 0) return 0;

  return db.transaction('rw', db.cardProgress, async () => {
    const existing = await db.cardProgress.bulkGet(uniqueIds);
    const overdueList: CardProgress[] = [];
    const byId = new Map<string, CardProgress>();

    for (const item of existing) {
      if (item && isOverdue(item, now)) {
        overdueList.push(item);
        byId.set(item.cardId, item);
      }
    }

    if (overdueList.length === 0) return 0;

    const updates = computeSmoothedDueDates(overdueList, days, now);
    const patched: CardProgress[] = updates.map((u) => ({
      ...byId.get(u.cardId)!,
      due: u.newDue,
    }));

    await db.cardProgress.bulkPut(patched);
    return patched.length;
  });
}

/**
 * Planifie les cartes échouées d'un examen blanc pour révision immédiate (`due = now`)
 * sans jamais modifier `seenInClass` ni les compteurs d'échecs existants.
 */
export async function sendExamErrorsToReview(
  cardIds: string[],
  index: NodeIndex,
  now: Date = new Date(),
): Promise<{ scheduledCount: number; pausedCount: number }> {
  const uniqueIds = Array.from(new Set(cardIds));
  if (uniqueIds.length === 0) {
    return { scheduledCount: 0, pausedCount: 0 };
  }

  const nowIsoStr = now.toISOString();

  return db.transaction('rw', [db.cards, db.cardProgress], async () => {
    const [cards, existingProgress] = await Promise.all([
      db.cards.bulkGet(uniqueIds),
      db.cardProgress.bulkGet(uniqueIds),
    ]);

    const toPut: CardProgress[] = [];
    let scheduledCount = 0;
    let pausedCount = 0;

    for (let i = 0; i < uniqueIds.length; i += 1) {
      const card = cards[i];
      if (!card) continue;

      const prev = existingProgress[i];
      if (prev) {
        toPut.push({ ...prev, due: nowIsoStr });
      } else {
        const empty = progressToFsrsCard(null, now);
        toPut.push({
          cardId: card.id,
          due: nowIsoStr,
          stability: empty.stability,
          difficulty: empty.difficulty,
          elapsed_days: empty.elapsed_days,
          scheduled_days: empty.scheduled_days,
          learning_steps: empty.learning_steps,
          reps: empty.reps,
          lapses: empty.lapses,
          state: empty.state,
          firstReviewedAt: nowIsoStr,
          isWeakPoint: false,
          totalAttempts: 1,
          correctAttempts: 0,
        });
      }

      scheduledCount += 1;
      if (!isCardEligible(card, index)) {
        pausedCount += 1;
      }
    }

    if (toPut.length > 0) {
      await db.cardProgress.bulkPut(toPut);
    }

    return { scheduledCount, pausedCount };
  });
}

/**
 * Journalise une session de révision ou d'examen dans `studySessions` et `dailyActivity`.
 */
export async function logReviewSession(params: {
  subjectId?: string;
  durationSeconds: number;
  cardsReviewed: number;
  startedAt: string;
  endedAt: string;
  incrementDailyCards?: boolean;
  dailyStudySeconds?: number;
}): Promise<void> {
  const {
    subjectId,
    durationSeconds,
    cardsReviewed,
    startedAt,
    endedAt,
    incrementDailyCards = false,
    dailyStudySeconds,
  } = params;

  if (cardsReviewed <= 0 && durationSeconds < 5) {
    return;
  }

  const normalizedDuration = Math.max(1, Math.round(durationSeconds));
  const addedStudySeconds =
    dailyStudySeconds !== undefined
      ? Math.max(0, Math.round(dailyStudySeconds))
      : normalizedDuration;
  const endedDate = new Date(endedAt);
  const dateKey = toLocalDateKey(
    Number.isNaN(endedDate.getTime()) ? new Date() : endedDate,
  );

  await db.transaction('rw', [db.studySessions, db.dailyActivity], async () => {
    const session: StudySession = {
      id: newId(),
      mode: 'review',
      durationSeconds: normalizedDuration,
      cardsReviewed,
      startedAt,
      endedAt,
      ...(subjectId !== undefined ? { subjectId } : {}),
    };

    await db.studySessions.add(session);

    const existingActivity = await db.dailyActivity.get(dateKey);
    const addedCards = incrementDailyCards ? Math.max(0, cardsReviewed) : 0;

    await db.dailyActivity.put({
      date: dateKey,
      cardsReviewed: (existingActivity?.cardsReviewed ?? 0) + addedCards,
      studySeconds: (existingActivity?.studySeconds ?? 0) + addedStudySeconds,
    });
  });
}
