import { State } from 'ts-fsrs';
import type { Card, CardProgress, HierarchyNode } from '../types';
import { buildNodeIndex } from './hierarchy';
import {
  DEFAULT_OVERDUE_THRESHOLD,
  INTRA_SESSION_WINDOW_MS,
  applyReview,
  clampRetention,
  computeSmoothedDueDates,
  countIntroducedToday,
  endOfLocalDay,
  formatIntervalLabel,
  isDueToday,
  isOverdue,
  previewRatings,
  progressToFsrsCard,
  startOfLocalDay,
  toLocalDateKey,
} from './fsrs';

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

function makeNode(
  id: string,
  type: HierarchyNode['type'],
  parentId: string | null,
): HierarchyNode {
  const ts = '2026-01-01T00:00:00.000Z';
  return {
    id,
    parentId,
    type,
    name: id,
    order: 0,
    seenInClass: true,
    createdAt: ts,
    updatedAt: ts,
  };
}

function makeCard(id: string, chapterId: string): Card {
  const ts = '2026-01-01T00:00:00.000Z';
  return {
    id,
    chapterId,
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    front: `Q ${id}`,
    back: `R ${id}`,
    createdAt: ts,
    updatedAt: ts,
  };
}

describe('constantes et bornage de rétention', () => {
  test('expose les constantes attendues', () => {
    expect(INTRA_SESSION_WINDOW_MS).toBe(20 * 60 * 1000);
    expect(DEFAULT_OVERDUE_THRESHOLD).toBe(20);
  });

  test('clampRetention borne dans [0.7, 0.97] et replie sur 0.9 si non fini', () => {
    expect(clampRetention(0.5)).toBe(0.7);
    expect(clampRetention(0.7)).toBe(0.7);
    expect(clampRetention(0.88)).toBe(0.88);
    expect(clampRetention(0.97)).toBe(0.97);
    expect(clampRetention(1.2)).toBe(0.97);
    expect(clampRetention(Number.NaN)).toBe(0.9);
    expect(clampRetention(Number.POSITIVE_INFINITY)).toBe(0.9);
  });
});

describe('helpers de dates locales', () => {
  test('toLocalDateKey, startOfLocalDay et endOfLocalDay gèrent 00:05 et 23:55 en heure locale', () => {
    const early = new Date(2026, 4, 15, 0, 5, 12, 345);
    const late = new Date(2026, 4, 15, 23, 55, 50, 900);

    expect(toLocalDateKey(early)).toBe('2026-05-15');
    expect(toLocalDateKey(late)).toBe('2026-05-15');

    const startEarly = startOfLocalDay(early);
    const startLate = startOfLocalDay(late);
    expect(startEarly.getFullYear()).toBe(2026);
    expect(startEarly.getMonth()).toBe(4);
    expect(startEarly.getDate()).toBe(15);
    expect(startEarly.getHours()).toBe(0);
    expect(startEarly.getMinutes()).toBe(0);
    expect(startEarly.getSeconds()).toBe(0);
    expect(startEarly.getMilliseconds()).toBe(0);
    expect(startLate.getTime()).toBe(startEarly.getTime());

    const endEarly = endOfLocalDay(early);
    const endLate = endOfLocalDay(late);
    expect(endEarly.getFullYear()).toBe(2026);
    expect(endEarly.getMonth()).toBe(4);
    expect(endEarly.getDate()).toBe(15);
    expect(endEarly.getHours()).toBe(23);
    expect(endEarly.getMinutes()).toBe(59);
    expect(endEarly.getSeconds()).toBe(59);
    expect(endEarly.getMilliseconds()).toBe(999);
    expect(endLate.getTime()).toBe(endEarly.getTime());
  });
});

describe('formatIntervalLabel', () => {
  test('formate correctement les durées des secondes aux années', () => {
    expect(formatIntervalLabel(30 * 1000)).toBe('< 1 min');
    expect(formatIntervalLabel(10 * MS_PER_MINUTE)).toBe('10 min');
    expect(formatIntervalLabel(2 * MS_PER_HOUR)).toBe('2 h');
    expect(formatIntervalLabel(4 * MS_PER_DAY)).toBe('4 j');
    expect(formatIntervalLabel(45 * MS_PER_DAY)).toBe('2 mois');
    expect(formatIntervalLabel(400 * MS_PER_DAY)).toBe('1,1 an');
    expect(formatIntervalLabel(730 * MS_PER_DAY)).toBe('2 ans');
  });
});

describe('previewRatings et progressToFsrsCard', () => {
  test('previewRatings(null, 0.9, now) renvoie 4 entrées ordonnées avec libellés français', () => {
    const now = new Date(2026, 4, 15, 10, 0, 0, 0);
    const previews = previewRatings(null, 0.9, now);

    expect(previews).toHaveLength(4);
    expect(previews.map((p) => p.grade)).toEqual([1, 2, 3, 4]);
    expect(previews.map((p) => p.label)).toEqual([
      'À revoir',
      'Difficile',
      'Bien',
      'Facile',
    ]);

    for (const preview of previews) {
      expect(Number.isNaN(new Date(preview.nextDue).getTime())).toBe(false);
      expect(preview.intervalMs).toBeGreaterThan(0);
      expect(preview.intervalLabel.length).toBeGreaterThan(0);
    }

    expect(previews[0].intervalMs).toBeLessThan(previews[1].intervalMs);
    expect(previews[1].intervalMs).toBeLessThan(previews[2].intervalMs);
    expect(previews[2].intervalMs).toBeLessThan(previews[3].intervalMs);
  });

  test('progressToFsrsCard convertit une progression sans learning_steps défini', () => {
    const now = new Date('2026-05-15T10:00:00.000Z');
    const fsrsNew = progressToFsrsCard(null, now);
    expect(fsrsNew.state).toBe(State.New);
    expect(fsrsNew.learning_steps).toBe(0);

    const progress: CardProgress = {
      cardId: 'c1',
      due: '2026-05-14T10:00:00.000Z',
      stability: 5.5,
      difficulty: 4.8,
      elapsed_days: 3,
      scheduled_days: 5,
      reps: 3,
      lapses: 0,
      state: State.Review,
      last_review: '2026-05-09T10:00:00.000Z',
      isWeakPoint: false,
      totalAttempts: 3,
      correctAttempts: 3,
    };

    const converted = progressToFsrsCard(progress, now);
    expect(converted.learning_steps).toBe(0);
    expect(converted.state).toBe(State.Review);
    expect(converted.due.toISOString()).toBe('2026-05-14T10:00:00.000Z');
    expect(converted.last_review?.toISOString()).toBe('2026-05-09T10:00:00.000Z');
  });
});

describe('applyReview', () => {
  test('sur nouvelle carte : initialise firstReviewedAt, compteurs et requeueInSession', () => {
    const now = new Date('2026-05-15T10:00:00.000Z');

    const goodRes = applyReview('c1', null, 3, 0.9, now);
    expect(goodRes.progress.cardId).toBe('c1');
    expect(goodRes.progress.firstReviewedAt).toBe(now.toISOString());
    expect(goodRes.progress.last_review).toBe(now.toISOString());
    expect(goodRes.progress.totalAttempts).toBe(1);
    expect(goodRes.progress.correctAttempts).toBe(1);
    expect(goodRes.progress.isWeakPoint).toBe(false);

    const againRes = applyReview('c2', null, 1, 0.9, now);
    expect(againRes.progress.cardId).toBe('c2');
    expect(againRes.progress.firstReviewedAt).toBe(now.toISOString());
    expect(againRes.progress.totalAttempts).toBe(1);
    expect(againRes.progress.correctAttempts).toBe(0);
    expect(againRes.requeueInSession).toBe(true);
  });

  test('carte Review avec lapses = 2 puis À revoir (1) -> lapses = 3 et isWeakPoint = true conservé ensuite', () => {
    const firstSeen = '2026-05-01T09:00:00.000Z';
    const reviewNow = new Date('2026-05-15T10:00:00.000Z');
    const reviewProgress: CardProgress = {
      cardId: 'c3',
      due: '2026-05-15T08:00:00.000Z',
      stability: 6.0,
      difficulty: 6.2,
      elapsed_days: 6,
      scheduled_days: 6,
      learning_steps: 0,
      reps: 5,
      lapses: 2,
      state: State.Review,
      last_review: '2026-05-09T08:00:00.000Z',
      firstReviewedAt: firstSeen,
      isWeakPoint: false,
      totalAttempts: 7,
      correctAttempts: 5,
    };

    const failRes = applyReview('c3', reviewProgress, 1, 0.9, reviewNow);
    expect(failRes.progress.lapses).toBe(3);
    expect(failRes.progress.isWeakPoint).toBe(true);
    expect(failRes.progress.firstReviewedAt).toBe(firstSeen);
    expect(failRes.progress.totalAttempts).toBe(8);
    expect(failRes.progress.correctAttempts).toBe(5);
    expect(failRes.requeueInSession).toBe(true);

    const later = new Date('2026-05-15T10:15:00.000Z');
    const passRes = applyReview('c3', failRes.progress, 3, 0.9, later);
    expect(passRes.progress.firstReviewedAt).toBe(firstSeen);
    expect(passRes.progress.isWeakPoint).toBe(true);
    expect(passRes.progress.totalAttempts).toBe(9);
    expect(passRes.progress.correctAttempts).toBe(6);
  });
});

describe('countIntroducedToday', () => {
  test('compte uniquement firstReviewedAt du jour local, globalement et par matière', () => {
    const year = makeNode('y', 'year', null);
    const sem = makeNode('s', 'semester', 'y');
    const subjA = makeNode('subjA', 'subject', 's');
    const subjB = makeNode('subjB', 'subject', 's');
    const chA = makeNode('chA', 'chapter', 'subjA');
    const chB = makeNode('chB', 'chapter', 'subjB');
    const index = buildNodeIndex([year, sem, subjA, subjB, chA, chB]);

    const cardsById = new Map<string, Card>([
      ['c1', makeCard('c1', 'chA')],
      ['c2', makeCard('c2', 'chA')],
      ['c3', makeCard('c3', 'chB')],
      ['c4', makeCard('c4', 'chB')],
    ]);

    const now = new Date(2026, 4, 15, 16, 0, 0, 0);
    const todayMorning = new Date(2026, 4, 15, 9, 0, 0, 0).toISOString();
    const todayAfternoon = new Date(2026, 4, 15, 14, 0, 0, 0).toISOString();
    const yesterday = new Date(2026, 4, 14, 22, 0, 0, 0).toISOString();

    const makeProg = (
      cardId: string,
      reps: number,
      firstReviewedAt?: string,
      lastReview = todayMorning,
    ): CardProgress => ({
      cardId,
      due: todayAfternoon,
      stability: 1,
      difficulty: 5,
      elapsed_days: 0,
      scheduled_days: 1,
      reps,
      lapses: 0,
      state: State.Learning,
      last_review: lastReview,
      firstReviewedAt,
      isWeakPoint: false,
      totalAttempts: reps,
      correctAttempts: reps,
    });

    const progressList: CardProgress[] = [
      // Notée 2 fois aujourd'hui (reps=2) -> compte 1 seule fois
      makeProg('c1', 2, todayMorning, todayAfternoon),
      // Introduite hier, revue aujourd'hui -> ne compte pas
      makeProg('c2', 3, yesterday, todayAfternoon),
      // Introduite aujourd'hui dans subjB
      makeProg('c3', 1, todayAfternoon, todayAfternoon),
      // Ancienne carte sans firstReviewedAt -> ne compte pas
      makeProg('c4', 4, undefined, todayAfternoon),
    ];

    const counts = countIntroducedToday(progressList, cardsById, index, now);
    expect(counts.global).toBe(2);
    expect(counts.bySubject.get('subjA')).toBe(1);
    expect(counts.bySubject.get('subjB')).toBe(1);
  });
});

describe('isDueToday et isOverdue', () => {
  test('distingue en retard, due aujourd hui 18h et due demain 00:00', () => {
    const now = new Date(2026, 4, 15, 10, 0, 0, 0);
    const yesterday = new Date(2026, 4, 14, 18, 0, 0, 0).toISOString();
    const todayEvening = new Date(2026, 4, 15, 18, 0, 0, 0).toISOString();
    const tomorrowMidnight = new Date(2026, 4, 16, 0, 0, 0, 0).toISOString();

    const makeWithDue = (cardId: string, due: string): CardProgress => ({
      cardId,
      due,
      stability: 3,
      difficulty: 5,
      elapsed_days: 1,
      scheduled_days: 3,
      reps: 2,
      lapses: 0,
      state: State.Review,
      isWeakPoint: false,
      totalAttempts: 2,
      correctAttempts: 2,
    });

    const pYesterday = makeWithDue('p1', yesterday);
    expect(isOverdue(pYesterday, now)).toBe(true);
    expect(isDueToday(pYesterday, now)).toBe(true);

    const pTodayEvening = makeWithDue('p2', todayEvening);
    expect(isOverdue(pTodayEvening, now)).toBe(false);
    expect(isDueToday(pTodayEvening, now)).toBe(true);

    const pTomorrow = makeWithDue('p3', tomorrowMidnight);
    expect(isOverdue(pTomorrow, now)).toBe(false);
    expect(isDueToday(pTomorrow, now)).toBe(false);
  });
});

describe('computeSmoothedDueDates', () => {
  test('lisse 7 cartes en retard sur 3 jours avec tri par due croissant et répartition équilibrée', () => {
    const now = new Date(2026, 4, 15, 11, 30, 0, 0);
    const makeOverdue = (cardId: string, daysAgo: number): CardProgress => ({
      cardId,
      due: new Date(2026, 4, 15 - daysAgo, 9, 0, 0, 0).toISOString(),
      stability: 2,
      difficulty: 5,
      elapsed_days: 2,
      scheduled_days: 2,
      reps: 2,
      lapses: 0,
      state: State.Review,
      isWeakPoint: false,
      totalAttempts: 2,
      correctAttempts: 2,
    });

    // Ordre volontairement mélangé
    const overdue = [
      makeOverdue('c-3d', 3),
      makeOverdue('c-7d', 7),
      makeOverdue('c-1d', 1),
      makeOverdue('c-5d', 5),
      makeOverdue('c-2d', 2),
      makeOverdue('c-6d', 6),
      makeOverdue('c-4d', 4),
    ];

    const updates = computeSmoothedDueDates(overdue, 3, now);
    expect(updates).toHaveLength(7);

    // Plus anciennes en premier (c-7d, c-6d, c-5d à dayOffset=0)
    expect(updates.map((u) => u.cardId)).toEqual([
      'c-7d',
      'c-6d',
      'c-5d',
      'c-4d',
      'c-3d',
      'c-2d',
      'c-1d',
    ]);

    const byOffset = new Map<number, number>();
    for (const u of updates) {
      byOffset.set(u.dayOffset, (byOffset.get(u.dayOffset) ?? 0) + 1);
    }
    expect(byOffset.get(0)).toBe(3);
    expect(byOffset.get(1)).toBe(2);
    expect(byOffset.get(2)).toBe(2);

    // dayOffset = 0 a due === now.toISOString()
    expect(updates[0].newDue).toBe(now.toISOString());
    expect(updates[2].newDue).toBe(now.toISOString());

    // dayOffset = 1 et 2 tombent sur J+1 et J+2 locaux
    expect(toLocalDateKey(new Date(updates[3].newDue))).toBe('2026-05-16');
    expect(toLocalDateKey(new Date(updates[5].newDue))).toBe('2026-05-17');
  });

  test('refuse days < 2 ou > 14 et gère une liste vide', () => {
    const now = new Date(2026, 4, 15, 10, 0, 0, 0);
    expect(computeSmoothedDueDates([], 3, now)).toEqual([]);
    expect(() => computeSmoothedDueDates([], 1, now)).toThrow();
    expect(() => computeSmoothedDueDates([], 15, now)).toThrow();
    expect(() => computeSmoothedDueDates([], 2.5, now)).toThrow();
  });
});
