import { State } from 'ts-fsrs';
import type { Card, HierarchyNode } from '../types';
import { buildNodeIndex } from '../engine/hierarchy';
import { toLocalDateKey } from '../engine/fsrs';
import { db } from './database';
import { HierarchyError, createNode, setSeenInClass, updateNode } from './hierarchy';
import {
  logReviewSession,
  recordCardReview,
  sendExamErrorsToReview,
  smoothOverdueCards,
} from './reviews';

const BASE_TS = '2026-01-01T00:00:00.000Z';

function makeCard(overrides: Partial<Card> & Pick<Card, 'id' | 'chapterId'>): Card {
  return {
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    front: 'Question',
    back: 'Réponse',
    createdAt: BASE_TS,
    updatedAt: BASE_TS,
    ...overrides,
  };
}

async function seedHierarchy() {
  const year = await createNode(null, 'L2');
  const semester = await createNode(year.id, 'S3');
  const subject = await createNode(semester.id, 'Anatomie');
  const chapter = await createNode(subject.id, 'Thorax');
  const pausedChapter = await createNode(subject.id, 'Abdomen');
  await setSeenInClass(pausedChapter.id, false);
  const allNodes = await db.hierarchyNodes.toArray();
  return {
    year,
    semester,
    subject,
    chapter,
    pausedChapter,
    index: buildNodeIndex(allNodes as HierarchyNode[]),
  };
}

describe('recordCardReview', () => {
  test('updateFsrs: true crée puis met à jour cardProgress, incrémente dailyActivity et active isWeakPoint dès 3 lapses', async () => {
    const { chapter } = await seedHierarchy();
    await db.cards.add(makeCard({ id: 'c1', chapterId: chapter.id }));

    const t1 = new Date(2026, 4, 15, 10, 0, 0, 0);
    const first = await recordCardReview({
      cardId: 'c1',
      grade: 3,
      updateFsrs: true,
      retention: 0.9,
      now: t1,
    });

    expect(first.progress).not.toBeNull();
    expect(first.progress?.reps).toBe(1);
    expect(first.progress?.firstReviewedAt).toBe(t1.toISOString());

    const stored = await db.cardProgress.get('c1');
    expect(stored?.reps).toBe(1);

    const activity = await db.dailyActivity.get(toLocalDateKey(t1));
    expect(activity).toEqual({
      date: toLocalDateKey(t1),
      cardsReviewed: 1,
      studySeconds: 0,
    });

    // Simule une carte Review avec 2 lapses existants -> À revoir (1) passe lapses à 3 et isWeakPoint à true
    await db.cardProgress.put({
      cardId: 'c1',
      due: new Date(2026, 4, 15, 9, 0, 0, 0).toISOString(),
      stability: 5,
      difficulty: 5,
      elapsed_days: 5,
      scheduled_days: 5,
      learning_steps: 0,
      reps: 4,
      lapses: 2,
      state: State.Review,
      last_review: new Date(2026, 4, 10, 9, 0, 0, 0).toISOString(),
      firstReviewedAt: t1.toISOString(),
      isWeakPoint: false,
      totalAttempts: 4,
      correctAttempts: 2,
    });

    const t2 = new Date(2026, 4, 15, 11, 0, 0, 0);
    const second = await recordCardReview({
      cardId: 'c1',
      grade: 1,
      updateFsrs: true,
      retention: 0.9,
      now: t2,
    });

    expect(second.progress?.lapses).toBe(3);
    expect(second.progress?.isWeakPoint).toBe(true);
    expect(second.requeueInSession).toBe(true);

    const activityAfter = await db.dailyActivity.get(toLocalDateKey(t2));
    expect(activityAfter?.cardsReviewed).toBe(2);
  });

  test('updateFsrs: false ne touche pas à cardProgress mais incrémente dailyActivity.cardsReviewed', async () => {
    const { chapter } = await seedHierarchy();
    await db.cards.add(makeCard({ id: 'c-free', chapterId: chapter.id }));

    const now = new Date(2026, 4, 15, 15, 0, 0, 0);
    const res = await recordCardReview({
      cardId: 'c-free',
      updateFsrs: false,
      retention: 0.9,
      now,
    });

    expect(res).toEqual({ progress: null, requeueInSession: false });
    expect(await db.cardProgress.get('c-free')).toBeUndefined();

    const activity = await db.dailyActivity.get(toLocalDateKey(now));
    expect(activity?.cardsReviewed).toBe(1);
  });
});

describe('smoothOverdueCards', () => {
  test('met à jour uniquement due sur les cartes réellement en retard et conserve stability/difficulty/reps/lapses', async () => {
    const now = new Date(2026, 4, 15, 12, 0, 0, 0);

    await db.cardProgress.bulkAdd([
      {
        cardId: 'over-1',
        due: new Date(2026, 4, 10, 8, 0).toISOString(),
        stability: 12.5,
        difficulty: 4.2,
        elapsed_days: 5,
        scheduled_days: 10,
        learning_steps: 0,
        reps: 6,
        lapses: 1,
        state: State.Review,
        isWeakPoint: false,
        totalAttempts: 6,
        correctAttempts: 5,
      },
      {
        cardId: 'over-2',
        due: new Date(2026, 4, 12, 8, 0).toISOString(),
        stability: 8.1,
        difficulty: 6.3,
        elapsed_days: 3,
        scheduled_days: 6,
        learning_steps: 0,
        reps: 3,
        lapses: 0,
        state: State.Review,
        isWeakPoint: false,
        totalAttempts: 3,
        correctAttempts: 3,
      },
      {
        cardId: 'due-today-not-overdue',
        due: new Date(2026, 4, 15, 18, 0).toISOString(),
        stability: 4.0,
        difficulty: 5.0,
        elapsed_days: 1,
        scheduled_days: 4,
        learning_steps: 0,
        reps: 2,
        lapses: 0,
        state: State.Review,
        isWeakPoint: false,
        totalAttempts: 2,
        correctAttempts: 2,
      },
    ]);

    const smoothedCount = await smoothOverdueCards(
      ['over-1', 'over-2', 'due-today-not-overdue', 'missing'],
      3,
      now,
    );

    expect(smoothedCount).toBe(2);

    const p1 = await db.cardProgress.get('over-1');
    const p2 = await db.cardProgress.get('over-2');
    const pToday = await db.cardProgress.get('due-today-not-overdue');

    expect(p1?.due).toBe(now.toISOString());
    expect(p1?.stability).toBe(12.5);
    expect(p1?.difficulty).toBe(4.2);
    expect(p1?.reps).toBe(6);
    expect(p1?.lapses).toBe(1);

    expect(p2?.due).toBe(new Date(2026, 4, 16, 0, 0, 0, 0).toISOString());
    expect(pToday?.due).toBe(new Date(2026, 4, 15, 18, 0).toISOString());
  });
});

describe('sendExamErrorsToReview', () => {
  test('crée ou met due=now sans modifier lapses ni seenInClass et retourne pausedCount exact', async () => {
    const { chapter, pausedChapter, index } = await seedHierarchy();
    const now = new Date(2026, 4, 15, 16, 0, 0, 0);

    await db.cards.bulkAdd([
      makeCard({ id: 'err-new', chapterId: chapter.id, type: 'qcm' }),
      makeCard({ id: 'err-existing', chapterId: chapter.id, type: 'qcm' }),
      makeCard({ id: 'err-paused-ch', chapterId: pausedChapter.id, type: 'qcm' }),
      makeCard({ id: 'err-paused-card', chapterId: chapter.id, type: 'qcm', seenInClass: false }),
    ]);

    await db.cardProgress.put({
      cardId: 'err-existing',
      due: new Date(2026, 5, 1, 8, 0).toISOString(),
      stability: 14,
      difficulty: 4.5,
      elapsed_days: 7,
      scheduled_days: 20,
      learning_steps: 0,
      reps: 5,
      lapses: 1,
      state: State.Review,
      isWeakPoint: false,
      totalAttempts: 5,
      correctAttempts: 4,
    });

    const result = await sendExamErrorsToReview(
      ['err-new', 'err-existing', 'err-paused-ch', 'err-paused-card', 'err-new'],
      index,
      now,
    );

    expect(result).toEqual({ scheduledCount: 4, pausedCount: 2 });

    const created = await db.cardProgress.get('err-new');
    expect(created?.due).toBe(now.toISOString());
    expect(created?.firstReviewedAt).toBe(now.toISOString());

    const existing = await db.cardProgress.get('err-existing');
    expect(existing?.due).toBe(now.toISOString());
    expect(existing?.lapses).toBe(1);
    expect(existing?.stability).toBe(14);

    // Ne modifie JAMAIS seenInClass
    expect((await db.hierarchyNodes.get(pausedChapter.id))?.seenInClass).toBe(false);
    expect((await db.cards.get('err-paused-card'))?.seenInClass).toBe(false);
  });
});

describe('logReviewSession', () => {
  test('enregistre studySessions, additionne studySeconds, conditionne incrementDailyCards et ignore sessions vides', async () => {
    const { subject } = await seedHierarchy();
    const ended = new Date(2026, 4, 15, 17, 0, 0, 0);
    const started = new Date(2026, 4, 15, 16, 45, 0, 0);
    const dateKey = toLocalDateKey(ended);

    // Session vide (< 5s et 0 carte) -> ignorée
    await logReviewSession({
      subjectId: subject.id,
      durationSeconds: 3,
      cardsReviewed: 0,
      startedAt: started.toISOString(),
      endedAt: ended.toISOString(),
    });
    expect(await db.studySessions.count()).toBe(0);

    // Session de révision (incrementDailyCards absent / false -> cardsReviewed déjà compté carte par carte)
    await logReviewSession({
      subjectId: subject.id,
      durationSeconds: 900,
      cardsReviewed: 12,
      startedAt: started.toISOString(),
      endedAt: ended.toISOString(),
    });

    const sessions1 = await db.studySessions.toArray();
    expect(sessions1).toHaveLength(1);
    expect(sessions1[0]).toMatchObject({
      subjectId: subject.id,
      mode: 'review',
      durationSeconds: 900,
      cardsReviewed: 12,
    });
    expect(await db.dailyActivity.get(dateKey)).toEqual({
      date: dateKey,
      cardsReviewed: 0,
      studySeconds: 900,
    });

    // Session d'examen (incrementDailyCards: true -> ajoute cardsReviewed au bilan journalier)
    await logReviewSession({
      subjectId: subject.id,
      durationSeconds: 600,
      cardsReviewed: 18,
      startedAt: started.toISOString(),
      endedAt: ended.toISOString(),
      incrementDailyCards: true,
    });

    expect(await db.studySessions.count()).toBe(2);
    expect(await db.dailyActivity.get(dateKey)).toEqual({
      date: dateKey,
      cardsReviewed: 18,
      studySeconds: 1500,
    });
  });
});

describe('updateNode customGradingScale', () => {
  test('persiste sur matière, efface avec null, rejette sur chapitre ou barème invalide', async () => {
    const { subject, chapter } = await seedHierarchy();
    const scale = {
      zeroErrors: 1,
      oneError: 0.6,
      twoErrors: 0.25,
      threeOrMore: 0,
    };

    await updateNode(subject.id, { customGradingScale: scale });
    expect((await db.hierarchyNodes.get(subject.id))?.customGradingScale).toEqual(scale);

    await updateNode(subject.id, { customGradingScale: null });
    expect((await db.hierarchyNodes.get(subject.id))?.customGradingScale).toBeUndefined();

    await expect(
      updateNode(chapter.id, { customGradingScale: scale }),
    ).rejects.toThrow(HierarchyError);

    await expect(
      updateNode(subject.id, {
        customGradingScale: {
          zeroErrors: 0.5,
          oneError: 0.8,
          twoErrors: 0.2,
          threeOrMore: 0,
        },
      }),
    ).rejects.toThrow(HierarchyError);
  });
});
