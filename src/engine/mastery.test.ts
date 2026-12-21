import { describe, expect, it } from 'vitest';
import type { AppSettings, Card, CardProgress, HierarchyNode } from '../types';
import { buildNodeIndex } from './hierarchy';
import {
  MASTERY_LEVELS,
  computeAutoMastery,
  computeHighYieldChapters,
  computeNodeMastery,
  getNodeCardsForMastery,
} from './mastery';

function makeNode(
  overrides: Partial<HierarchyNode> & Pick<HierarchyNode, 'id' | 'type' | 'name'>,
): HierarchyNode {
  return {
    parentId: null,
    order: 0,
    seenInClass: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCard(
  overrides: Partial<Card> & Pick<Card, 'id' | 'chapterId'>,
): Card {
  return {
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    front: 'Q',
    back: 'A',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeProgress(
  cardId: string,
  overrides: Partial<CardProgress> = {},
): CardProgress {
  return {
    cardId,
    due: '2026-01-10T00:00:00.000Z',
    stability: 10,
    difficulty: 5,
    elapsed_days: 1,
    scheduled_days: 10,
    reps: 1,
    lapses: 0,
    state: 2,
    last_review: '2026-01-05T10:00:00.000Z',
    isWeakPoint: false,
    totalAttempts: 4,
    correctAttempts: 4,
    ...overrides,
  };
}

const DEFAULT_SETTINGS: AppSettings = {
  id: 'settings',
  theme: 'system',
  fsrsRetention: 0.9,
  dailyNewCardLimit: 20,
  subjectNewCardLimits: {},
  defaultQcmGradingScale: {
    zeroErrors: 1,
    oneError: 0.5,
    twoErrors: 0.2,
    threeOrMore: 0,
  },
  lastBackupDate: null,
  cardsCreatedSinceBackup: 0,
  demoRootIds: [],
};

describe('MASTERY_LEVELS', () => {
  it('defines levels 0..4 with the strict colour scale', () => {
    expect(MASTERY_LEVELS.map((m) => m.level)).toEqual([0, 1, 2, 3, 4]);
    expect(MASTERY_LEVELS[0].label).toBe('Non vu');
    expect(MASTERY_LEVELS[1].label).toBe('En difficulté');
    expect(MASTERY_LEVELS[2].label).toBe('En cours');
    expect(MASTERY_LEVELS[3].label).toBe('Acquis');
    expect(MASTERY_LEVELS[4].label).toBe('Maîtrisé');
  });
});

describe('getNodeCardsForMastery', () => {
  it('filters subchapter cards and chapter cards excluding paused subchapters and archived nodes', () => {
    const year = makeNode({ id: 'y1', type: 'year', name: 'L1' });
    const subject = makeNode({ id: 's1', type: 'subject', name: 'Chimie', parentId: 'y1' });
    const chActive = makeNode({ id: 'c1', type: 'chapter', name: 'Atomistique', parentId: 's1', seenInClass: true });
    const chPaused = makeNode({ id: 'c2', type: 'chapter', name: 'Cinétique', parentId: 's1', seenInClass: false });
    const chArchived = makeNode({ id: 'c3', type: 'chapter', name: 'Archivé', parentId: 's1', archived: true });
    const subSeen = makeNode({ id: 'sc1', type: 'subchapter', name: 'Orbitales', parentId: 'c1', seenInClass: true });
    const subPaused = makeNode({ id: 'sc2', type: 'subchapter', name: 'Quantique', parentId: 'c1', seenInClass: false });

    const index = buildNodeIndex([year, subject, chActive, chPaused, chArchived, subSeen, subPaused]);

    const cards = [
      makeCard({ id: 'card-root', chapterId: 'c1', seenInClass: true }),
      makeCard({ id: 'card-sub-seen', chapterId: 'c1', subchapterId: 'sc1', seenInClass: true }),
      makeCard({ id: 'card-sub-paused', chapterId: 'c1', subchapterId: 'sc2', seenInClass: true }),
      makeCard({ id: 'card-unseen', chapterId: 'c1', seenInClass: false }),
      makeCard({ id: 'card-ch-paused', chapterId: 'c2', seenInClass: true }),
      makeCard({ id: 'card-ch-archived', chapterId: 'c3', seenInClass: true }),
    ];

    expect(getNodeCardsForMastery(chActive, cards, index).map((c) => c.id)).toEqual([
      'card-root',
      'card-sub-seen',
    ]);
    expect(getNodeCardsForMastery(subSeen, cards, index).map((c) => c.id)).toEqual([
      'card-sub-seen',
    ]);
    // Keeps history of cards marked seenInClass even if the chapter itself is temporarily paused
    expect(getNodeCardsForMastery(chPaused, cards, index).map((c) => c.id)).toEqual([
      'card-ch-paused',
    ]);
    // Archived chapter yields no active cards
    expect(getNodeCardsForMastery(chArchived, cards, index)).toEqual([]);
  });
});

describe('computeAutoMastery', () => {
  const cards = [
    makeCard({ id: 'c1', chapterId: 'ch1' }),
    makeCard({ id: 'c2', chapterId: 'ch1' }),
    makeCard({ id: 'c3', chapterId: 'ch1' }),
    makeCard({ id: 'c4', chapterId: 'ch1' }),
    makeCard({ id: 'c5', chapterId: 'ch1' }),
  ];

  it('returns 0 when no card has attempts', () => {
    const progressMap = new Map<string, CardProgress>([
      ['c1', makeProgress('c1', { totalAttempts: 0, correctAttempts: 0 })],
    ]);
    expect(computeAutoMastery(cards, progressMap)).toBe(0);
    expect(computeAutoMastery([], new Map())).toBe(0);
  });

  it('returns 1 when successRate < 0.5', () => {
    const progressMap = new Map<string, CardProgress>([
      ['c1', makeProgress('c1', { totalAttempts: 10, correctAttempts: 4, stability: 20 })],
    ]);
    expect(computeAutoMastery(cards, progressMap)).toBe(1);
  });

  it('returns 2 when successRate >= 0.5 but stability < 5 or coverage < 0.6', () => {
    // Low stability (< 5) despite high coverage & successRate
    const lowStab = new Map<string, CardProgress>(
      cards.map((c) => [
        c.id,
        makeProgress(c.id, { totalAttempts: 10, correctAttempts: 9, stability: 4.9 }),
      ]),
    );
    expect(computeAutoMastery(cards, lowStab)).toBe(2);

    // High stability & successRate, but coverage = 2/5 = 0.4 < 0.6
    const lowCov = new Map<string, CardProgress>([
      ['c1', makeProgress('c1', { totalAttempts: 10, correctAttempts: 10, stability: 20 })],
      ['c2', makeProgress('c2', { totalAttempts: 10, correctAttempts: 10, stability: 20 })],
    ]);
    expect(computeAutoMastery(cards, lowCov)).toBe(2);
  });

  it('returns 3 when successRate >= 0.75, stability >= 5 and coverage >= 0.6', () => {
    // 3/5 = 0.6 coverage, 8/10 = 0.8 success, stability 6
    const progressMap = new Map<string, CardProgress>([
      ['c1', makeProgress('c1', { totalAttempts: 10, correctAttempts: 8, stability: 6 })],
      ['c2', makeProgress('c2', { totalAttempts: 10, correctAttempts: 8, stability: 6 })],
      ['c3', makeProgress('c3', { totalAttempts: 10, correctAttempts: 8, stability: 6 })],
    ]);
    expect(computeAutoMastery(cards, progressMap)).toBe(3);

    // 0.85 success & stab 14, but coverage 0.6 < 0.8 -> stays 3
    const partialHigh = new Map<string, CardProgress>([
      ['c1', makeProgress('c1', { totalAttempts: 10, correctAttempts: 9, stability: 20 })],
      ['c2', makeProgress('c2', { totalAttempts: 10, correctAttempts: 9, stability: 20 })],
      ['c3', makeProgress('c3', { totalAttempts: 10, correctAttempts: 9, stability: 20 })],
    ]);
    expect(computeAutoMastery(cards, partialHigh)).toBe(3);
  });

  it('returns 4 when successRate >= 0.85, stability >= 14 and coverage >= 0.8', () => {
    // 4/5 = 0.8 coverage, 17/20 = 0.85 success, avg stability = 14
    const progressMap = new Map<string, CardProgress>([
      ['c1', makeProgress('c1', { totalAttempts: 5, correctAttempts: 5, stability: 14 })],
      ['c2', makeProgress('c2', { totalAttempts: 5, correctAttempts: 4, stability: 14 })],
      ['c3', makeProgress('c3', { totalAttempts: 5, correctAttempts: 4, stability: 14 })],
      ['c4', makeProgress('c4', { totalAttempts: 5, correctAttempts: 4, stability: 14 })],
    ]);
    expect(computeAutoMastery(cards, progressMap)).toBe(4);
  });
});

describe('computeNodeMastery', () => {
  it('supports hybrid override while keeping autoLevel, totalPasses, successRate and lastReviewAt', () => {
    const ch = makeNode({
      id: 'ch1',
      type: 'chapter',
      name: 'Enzymologie',
      manualMastery: 4,
    });
    const index = buildNodeIndex([ch]);
    const cards = [
      makeCard({ id: 'c1', chapterId: 'ch1' }),
      makeCard({ id: 'c2', chapterId: 'ch1' }),
    ];
    const progressMap = new Map<string, CardProgress>([
      [
        'c1',
        makeProgress('c1', {
          totalAttempts: 4,
          correctAttempts: 1,
          stability: 2,
          last_review: '2026-04-01T08:00:00.000Z',
        }),
      ],
      [
        'c2',
        makeProgress('c2', {
          totalAttempts: 6,
          correctAttempts: 2,
          stability: 2,
          last_review: '2026-04-10T14:30:00.000Z',
        }),
      ],
    ]);
    const annaleCounts = new Map<string, number>([['ch1', 3]]);

    const stats = computeNodeMastery(ch, cards, progressMap, index, annaleCounts);
    expect(stats).toEqual({
      nodeId: 'ch1',
      level: 4,
      autoLevel: 1,
      isManual: true,
      lastReviewAt: '2026-04-10T14:30:00.000Z',
      totalPasses: 10,
      successRate: 0.3,
      totalCards: 2,
      reviewedCards: 2,
      annaleCount: 3,
    });
  });

  it('uses autoLevel when manualMastery is null or undefined', () => {
    const ch = makeNode({ id: 'ch1', type: 'chapter', name: 'Glucides', manualMastery: null });
    const index = buildNodeIndex([ch]);
    const stats = computeNodeMastery(ch, [], new Map(), index, new Map());
    expect(stats.level).toBe(0);
    expect(stats.autoLevel).toBe(0);
    expect(stats.isManual).toBe(false);
    expect(stats.successRate).toBeNull();
    expect(stats.lastReviewAt).toBeNull();
  });
});

describe('computeHighYieldChapters', () => {
  it('filters active seen chapters with annales and mastery <= 2, sorts by priority score, and provides daily & eligible card IDs', () => {
    const subject = makeNode({ id: 'sub1', type: 'subject', name: 'Biochimie' });
    const archivedSubject = makeNode({
      id: 'subArch',
      type: 'subject',
      name: 'Ancien S1',
      archived: true,
    });

    // ch1: 2 annales, level 0 -> score 2 * (3 - 0) = 6
    const ch1 = makeNode({ id: 'ch1', type: 'chapter', name: 'Lipides', parentId: 'sub1', order: 1 });
    // ch2: 3 annales, level 2 -> score 3 * (3 - 2) = 3
    const ch2 = makeNode({ id: 'ch2', type: 'chapter', name: 'Acides aminés', parentId: 'sub1', order: 2 });
    // ch3: 4 annales, level 1 -> score 4 * (3 - 1) = 8 (TOP)
    const ch3 = makeNode({ id: 'ch3', type: 'chapter', name: 'Métabolisme', parentId: 'sub1', order: 3 });
    // ch4: 5 annales, level 3 -> excluded (level > 2)
    const ch4 = makeNode({ id: 'ch4', type: 'chapter', name: 'Acquis', parentId: 'sub1', order: 4 });
    // ch5: 3 annales, level 0, seenInClass false -> excluded
    const ch5 = makeNode({ id: 'ch5', type: 'chapter', name: 'Pas encore vu', parentId: 'sub1', order: 5, seenInClass: false });
    // ch6: under archived subject -> excluded
    const ch6 = makeNode({ id: 'ch6', type: 'chapter', name: 'Archivé', parentId: 'subArch', order: 1 });
    // ch7: no annales -> excluded
    const ch7 = makeNode({ id: 'ch7', type: 'chapter', name: 'Sans annale', parentId: 'sub1', order: 6 });

    const index = buildNodeIndex([subject, archivedSubject, ch1, ch2, ch3, ch4, ch5, ch6, ch7]);
    const now = new Date('2026-05-10T10:00:00.000Z');

    const cards: Card[] = [
      // ch1: 2 annale cards, unreviewed -> level 0, new cards -> in daily queue
      makeCard({ id: 'c1-1', chapterId: 'ch1', tags: ['Annale 2024'] }),
      makeCard({ id: 'c1-2', chapterId: 'ch1', tags: ['Annale 2025'] }),
      // ch2: 3 annale cards, reviewed with level 2 (due in future -> dailyCardIds empty, eligibleCardIds non-empty)
      makeCard({ id: 'c2-1', chapterId: 'ch2', tags: ['Annale 2023'] }),
      makeCard({ id: 'c2-2', chapterId: 'ch2', tags: ['Annale 2024'] }),
      makeCard({ id: 'c2-3', chapterId: 'ch2', tags: ['Annale 2025'] }),
      // ch3: 4 annale cards, reviewed with <50% -> level 1, due today
      makeCard({ id: 'c3-1', chapterId: 'ch3', tags: ['Annale 2022'] }),
      makeCard({ id: 'c3-2', chapterId: 'ch3', tags: ['Annale 2023'] }),
      makeCard({ id: 'c3-3', chapterId: 'ch3', tags: ['Annale 2024'] }),
      makeCard({ id: 'c3-4', chapterId: 'ch3', tags: ['Annale 2025'] }),
      // ch4: 5 annales, manual level 3
      makeCard({ id: 'c4-1', chapterId: 'ch4', tags: ['Annale 2025'] }),
      // ch5: paused chapter
      makeCard({ id: 'c5-1', chapterId: 'ch5', tags: ['Annale 2025'] }),
      // ch6: archived subject
      makeCard({ id: 'c6-1', chapterId: 'ch6', tags: ['Annale 2025'] }),
      // ch7: no annale tag
      makeCard({ id: 'c7-1', chapterId: 'ch7', tags: ['Cours'] }),
    ];

    ch4.manualMastery = 3;

    const progressMap = new Map<string, CardProgress>([
      ['c2-1', makeProgress('c2-1', { totalAttempts: 4, correctAttempts: 3, stability: 2, due: '2026-06-01T00:00:00.000Z' })],
      ['c2-2', makeProgress('c2-2', { totalAttempts: 4, correctAttempts: 3, stability: 2, due: '2026-06-01T00:00:00.000Z' })],
      ['c2-3', makeProgress('c2-3', { totalAttempts: 4, correctAttempts: 3, stability: 2, due: '2026-06-01T00:00:00.000Z' })],
      ['c3-1', makeProgress('c3-1', { totalAttempts: 5, correctAttempts: 1, stability: 1, due: '2026-05-09T00:00:00.000Z' })],
      ['c3-2', makeProgress('c3-2', { totalAttempts: 5, correctAttempts: 1, stability: 1, due: '2026-05-09T00:00:00.000Z' })],
      ['c3-3', makeProgress('c3-3', { totalAttempts: 5, correctAttempts: 1, stability: 1, due: '2026-05-09T00:00:00.000Z' })],
      ['c3-4', makeProgress('c3-4', { totalAttempts: 5, correctAttempts: 1, stability: 1, due: '2026-05-09T00:00:00.000Z' })],
    ]);

    const top = computeHighYieldChapters({
      index,
      cards,
      progressMap,
      settings: DEFAULT_SETTINGS,
      now,
      limit: 5,
    });

    expect(top.map((item) => item.chapter.id)).toEqual(['ch3', 'ch1', 'ch2']);
    expect(top[0].subject?.id).toBe('sub1');
    expect(top[0].annaleCount).toBe(4);
    expect(top[0].mastery.level).toBe(1);
    expect(top[0].dailyCardIds).toEqual(['c3-1', 'c3-2', 'c3-3', 'c3-4']);
    expect(top[0].eligibleCardIds).toEqual(['c3-1', 'c3-2', 'c3-3', 'c3-4']);

    // ch2 is mastered at level 2 and all cards are due in the future -> dailyCardIds is empty, eligibleCardIds has 3
    expect(top[2].dailyCardIds).toEqual([]);
    expect(top[2].eligibleCardIds).toEqual(['c2-1', 'c2-2', 'c2-3']);

    // Respects limit parameter
    const limited = computeHighYieldChapters({
      index,
      cards,
      progressMap,
      settings: DEFAULT_SETTINGS,
      now,
      limit: 2,
    });
    expect(limited.map((item) => item.chapter.id)).toEqual(['ch3', 'ch1']);
  });
});
