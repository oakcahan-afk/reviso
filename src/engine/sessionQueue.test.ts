import type { AppSettings, Card, CardProgress, HierarchyNode } from '../types';
import { buildNodeIndex } from './hierarchy';
import {
  buildDailyQueue,
  buildExamQueue,
  buildGuidedQueue,
  buildScopeOptions,
  buildTargetedQueue,
  getCardSubjectId,
  isCardArchived,
  isCardInScope,
} from './sessionQueue';

const BASE_TS = '2026-01-01T00:00:00.000Z';

function makeNode(
  overrides: Partial<HierarchyNode> & Pick<HierarchyNode, 'id' | 'type' | 'parentId'>,
): HierarchyNode {
  return {
    name: overrides.id,
    order: 0,
    seenInClass: true,
    createdAt: BASE_TS,
    updatedAt: BASE_TS,
    ...overrides,
  };
}

function makeCard(overrides: Partial<Card> & Pick<Card, 'id' | 'chapterId'>): Card {
  return {
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    front: `Front ${overrides.id}`,
    back: `Back ${overrides.id}`,
    createdAt: BASE_TS,
    updatedAt: BASE_TS,
    ...overrides,
  };
}

function makeProgress(
  overrides: Partial<CardProgress> & Pick<CardProgress, 'cardId' | 'due'>,
): CardProgress {
  return {
    stability: 4,
    difficulty: 5,
    elapsed_days: 1,
    scheduled_days: 4,
    learning_steps: 0,
    reps: 1,
    lapses: 0,
    state: 2,
    isWeakPoint: false,
    totalAttempts: 1,
    correctAttempts: 1,
    ...overrides,
  };
}

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'settings',
    theme: 'system',
    fsrsRetention: 0.9,
    dailyNewCardLimit: 20,
    subjectNewCardLimits: {},
    overdueSmoothingThreshold: 20,
    defaultQcmGradingScale: {
      zeroErrors: 1,
      oneError: 0.5,
      twoErrors: 0.2,
      threeOrMore: 0,
    },
    lastBackupDate: null,
    cardsCreatedSinceBackup: 0,
    demoRootIds: [],
    ...overrides,
  };
}

function buildSampleHierarchy() {
  const nodes: HierarchyNode[] = [
    makeNode({ id: 'y1', type: 'year', parentId: null, name: 'L2', order: 0 }),
    makeNode({ id: 's1', type: 'semester', parentId: 'y1', name: 'S3', order: 0 }),
    makeNode({ id: 'subj1', type: 'subject', parentId: 's1', name: 'Anatomie', order: 0 }),
    makeNode({ id: 'subj2', type: 'subject', parentId: 's1', name: 'Biochimie', order: 1 }),
    makeNode({ id: 'ch1', type: 'chapter', parentId: 'subj1', name: 'Thorax', order: 0 }),
    makeNode({ id: 'sub1', type: 'subchapter', parentId: 'ch1', name: 'Cœur', order: 0 }),
    makeNode({
      id: 'subPaused',
      type: 'subchapter',
      parentId: 'ch1',
      name: 'Plèvre',
      order: 1,
      seenInClass: false,
    }),
    makeNode({
      id: 'chPaused',
      type: 'chapter',
      parentId: 'subj1',
      name: 'Abdomen',
      order: 1,
      seenInClass: false,
    }),
    makeNode({ id: 'ch2', type: 'chapter', parentId: 'subj2', name: 'Enzymes', order: 0 }),
    makeNode({
      id: 'sArchived',
      type: 'semester',
      parentId: 'y1',
      name: 'S2 Archivé',
      order: 1,
      archived: true,
    }),
    makeNode({ id: 'subjArchived', type: 'subject', parentId: 'sArchived', name: 'Embryo', order: 0 }),
    makeNode({ id: 'chArchived', type: 'chapter', parentId: 'subjArchived', name: 'Semaine 1', order: 0 }),
  ];
  return buildNodeIndex(nodes);
}

describe('helpers hiérarchiques de périmètre', () => {
  test('getCardSubjectId, isCardArchived, isCardInScope et buildScopeOptions', () => {
    const index = buildSampleHierarchy();

    const cNormal = makeCard({ id: 'c1', chapterId: 'ch1', subchapterId: 'sub1' });
    const cArchived = makeCard({ id: 'c2', chapterId: 'chArchived' });

    expect(getCardSubjectId(cNormal, index)).toBe('subj1');
    expect(getCardSubjectId(makeCard({ id: 'cx', chapterId: 'missing' }), index)).toBeNull();

    expect(isCardArchived(cNormal, index)).toBe(false);
    expect(isCardArchived(cArchived, index)).toBe(true);

    expect(isCardInScope(cNormal, null, index)).toBe(true);
    expect(isCardInScope(cNormal, 'y1', index)).toBe(true);
    expect(isCardInScope(cNormal, 'subj1', index)).toBe(true);
    expect(isCardInScope(cNormal, 'ch1', index)).toBe(true);
    expect(isCardInScope(cNormal, 'sub1', index)).toBe(true);
    expect(isCardInScope(cNormal, 'subj2', index)).toBe(false);

    const options = buildScopeOptions(index);
    expect(options.map((o) => o.id)).toEqual([
      null,
      'y1',
      's1',
      'subj1',
      'ch1',
      'sub1',
      'subPaused',
      'chPaused',
      'subj2',
      'ch2',
    ]);
    expect(options[0]).toEqual({
      id: null,
      label: 'Tout le programme',
      depth: 0,
      type: 'all',
    });
    expect(options.some((o) => o.id === 'sArchived' || o.id === 'chArchived')).toBe(false);
  });
});

describe('buildDailyQueue', () => {
  test('exclut cartes archivées et en pause aux 3 niveaux, trie dues par due croissant', () => {
    const index = buildSampleHierarchy();
    const now = new Date(2026, 4, 15, 14, 0, 0, 0);

    const cDueLate = makeCard({ id: 'due-late', chapterId: 'ch1' });
    const cDueEarly = makeCard({ id: 'due-early', chapterId: 'ch1', subchapterId: 'sub1' });
    const cFuture = makeCard({ id: 'future', chapterId: 'ch1' });
    const cPausedSub = makeCard({ id: 'paused-sub', chapterId: 'ch1', subchapterId: 'subPaused' });
    const cPausedCh = makeCard({ id: 'paused-ch', chapterId: 'chPaused' });
    const cPausedCard = makeCard({ id: 'paused-card', chapterId: 'ch1', seenInClass: false });
    const cArchived = makeCard({ id: 'archived', chapterId: 'chArchived' });
    const cNew = makeCard({ id: 'new-1', chapterId: 'ch2' });

    const cards = [
      cDueLate,
      cDueEarly,
      cFuture,
      cPausedSub,
      cPausedCh,
      cPausedCard,
      cArchived,
      cNew,
    ];

    const progressMap = new Map<string, CardProgress>([
      ['due-late', makeProgress({ cardId: 'due-late', due: new Date(2026, 4, 15, 10, 0).toISOString() })],
      ['due-early', makeProgress({ cardId: 'due-early', due: new Date(2026, 4, 13, 9, 0).toISOString() })],
      ['future', makeProgress({ cardId: 'future', due: new Date(2026, 4, 16, 8, 0).toISOString() })],
      ['paused-sub', makeProgress({ cardId: 'paused-sub', due: new Date(2026, 4, 10, 8, 0).toISOString() })],
      ['paused-ch', makeProgress({ cardId: 'paused-ch', due: new Date(2026, 4, 10, 8, 0).toISOString() })],
      ['paused-card', makeProgress({ cardId: 'paused-card', due: new Date(2026, 4, 10, 8, 0).toISOString() })],
      ['archived', makeProgress({ cardId: 'archived', due: new Date(2026, 4, 10, 8, 0).toISOString() })],
    ]);

    const res = buildDailyQueue({
      cards,
      progressMap,
      index,
      settings: makeSettings(),
      scopeNodeId: null,
      now,
    });

    expect(res.dueCards.map((c) => c.id)).toEqual(['due-early', 'due-late']);
    expect(res.overdueCards.map((c) => c.id)).toEqual(['due-early']);
    expect(res.newCards.map((c) => c.id)).toEqual(['new-1']);
    expect(res.queue.map((c) => c.id)).toEqual(['due-early', 'due-late', 'new-1']);
    expect(res.totalAvailableNew).toBe(1);
    expect(res.remainingGlobalNewCap).toBe(20);
  });

  test('respecte plafond global ET par matière en déduisant firstReviewedAt du jour sur TOUTE la base', () => {
    const index = buildSampleHierarchy();
    const now = new Date(2026, 4, 15, 14, 0, 0, 0);
    const todayMorning = new Date(2026, 4, 15, 8, 30, 0, 0).toISOString();
    const yesterday = new Date(2026, 4, 14, 18, 0, 0, 0).toISOString();

    const cards: Card[] = [
      // Déjà introduites aujourd'hui dans subj2 (hors périmètre subj1 !)
      makeCard({ id: 'intro-subj2-a', chapterId: 'ch2' }),
      makeCard({ id: 'intro-subj2-b', chapterId: 'ch2' }),
      // Déjà introduite aujourd'hui dans subj1
      makeCard({ id: 'intro-subj1-a', chapterId: 'ch1' }),
      // Introduite hier -> ne consomme pas le plafond du jour
      makeCard({ id: 'intro-yesterday', chapterId: 'ch1' }),
      // Nouvelles candidates dans subj1
      makeCard({ id: 'new-subj1-1', chapterId: 'ch1', createdAt: '2026-01-01T01:00:00.000Z' }),
      makeCard({ id: 'new-subj1-2', chapterId: 'ch1', createdAt: '2026-01-01T02:00:00.000Z' }),
      makeCard({ id: 'new-subj1-3', chapterId: 'ch1', createdAt: '2026-01-01T03:00:00.000Z' }),
      // Nouvelle candidate dans subj2
      makeCard({ id: 'new-subj2-1', chapterId: 'ch2', createdAt: '2026-01-01T04:00:00.000Z' }),
    ];

    const futureDue = new Date(2026, 4, 20, 10, 0).toISOString();
    const progressMap = new Map<string, CardProgress>([
      ['intro-subj2-a', makeProgress({ cardId: 'intro-subj2-a', due: futureDue, firstReviewedAt: todayMorning })],
      ['intro-subj2-b', makeProgress({ cardId: 'intro-subj2-b', due: futureDue, firstReviewedAt: todayMorning })],
      ['intro-subj1-a', makeProgress({ cardId: 'intro-subj1-a', due: futureDue, firstReviewedAt: todayMorning })],
      ['intro-yesterday', makeProgress({ cardId: 'intro-yesterday', due: futureDue, firstReviewedAt: yesterday })],
    ]);

    // Plafond global = 5 -> 3 déjà utilisées sur toute la base -> reste 2 globalement.
    // Plafond subj1 = 2 -> 1 déjà utilisée dans subj1 -> reste 1 pour subj1.
    const settings = makeSettings({
      dailyNewCardLimit: 5,
      subjectNewCardLimits: { subj1: 2 },
    });

    const scopedSubj1 = buildDailyQueue({
      cards,
      progressMap,
      index,
      settings,
      scopeNodeId: 'subj1',
      now,
    });

    expect(scopedSubj1.remainingGlobalNewCap).toBe(2);
    expect(scopedSubj1.totalAvailableNew).toBe(3);
    expect(scopedSubj1.newCards.map((c) => c.id)).toEqual(['new-subj1-1']);

    // Sur tout le programme : 1 prise dans subj1 + 1 restante du plafond global dans subj2 = 2
    const globalResult = buildDailyQueue({
      cards,
      progressMap,
      index,
      settings,
      scopeNodeId: null,
      now,
    });

    expect(globalResult.remainingGlobalNewCap).toBe(2);
    expect(globalResult.totalAvailableNew).toBe(4);
    expect(globalResult.newCards.map((c) => c.id)).toEqual(['new-subj1-1', 'new-subj2-1']);
  });
});

describe('buildExamQueue', () => {
  test('filtre qcm/qcs hors archivés, annalesOnly, annaleYears, includePaused et tronque avec rng déterministe', () => {
    const index = buildSampleHierarchy();
    const cards: Card[] = [
      makeCard({ id: 'flash', type: 'flashcard', chapterId: 'ch1', tags: ['Annale 2025'] }),
      makeCard({ id: 'qcm-2025', type: 'qcm', chapterId: 'ch1', tags: ['Annale 2025'] }),
      makeCard({ id: 'qcs-2024', type: 'qcs', chapterId: 'ch1', tags: ['Annales 2024'] }),
      makeCard({ id: 'qcm-non-annale', type: 'qcm', chapterId: 'ch1', tags: ['Cours'] }),
      makeCard({
        id: 'qcm-paused',
        type: 'qcm',
        chapterId: 'chPaused',
        tags: ['Annale 2025'],
      }),
      makeCard({
        id: 'qcm-archived',
        type: 'qcm',
        chapterId: 'chArchived',
        tags: ['Annale 2025'],
      }),
    ];

    const annales2025 = buildExamQueue({
      cards,
      index,
      scopeNodeId: null,
      annalesOnly: true,
      annaleYears: ['2025'],
      questionCount: null,
      includePaused: false,
      rng: () => 0.5,
    });
    expect(annales2025.map((c) => c.id)).toEqual(['qcm-2025']);

    // includePaused = true inclut qcm-paused mais jamais qcm-archived
    const withPaused = buildExamQueue({
      cards,
      index,
      scopeNodeId: null,
      annalesOnly: true,
      annaleYears: [],
      questionCount: 2,
      includePaused: true,
      rng: () => 0.25,
    });
    expect(withPaused).toHaveLength(2);
    expect(withPaused.every((c) => c.id !== 'qcm-archived' && c.id !== 'flash')).toBe(true);

    // Déterminisme avec rng fixe
    const runA = buildExamQueue({
      cards,
      index,
      scopeNodeId: null,
      annalesOnly: false,
      annaleYears: [],
      questionCount: 3,
      includePaused: false,
      rng: () => 0.1,
    });
    const runB = buildExamQueue({
      cards,
      index,
      scopeNodeId: null,
      annalesOnly: false,
      annaleYears: [],
      questionCount: 3,
      includePaused: false,
      rng: () => 0.1,
    });
    expect(runA.map((c) => c.id)).toEqual(runB.map((c) => c.id));
    expect(runA).toHaveLength(3);
  });
});

describe('buildTargetedQueue', () => {
  test('combine scope, tags insensibles à la casse, weakPointsOnly, highYieldOnly (tri Tombé X× décroissant), types et includePaused', () => {
    const index = buildSampleHierarchy();
    const cards: Card[] = [
      // ch1 a 1 annale
      makeCard({ id: 'ch1-annale', chapterId: 'ch1', type: 'qcm', tags: ['Annale 2025', 'Cardio'] }),
      makeCard({ id: 'ch1-other', chapterId: 'ch1', type: 'flashcard', tags: ['cardio'] }),
      // ch2 a 2 annales -> score Tombé X× plus élevé que ch1
      makeCard({ id: 'ch2-annale-1', chapterId: 'ch2', type: 'qcm', tags: ['Annale 2024', 'Enzymo'] }),
      makeCard({ id: 'ch2-annale-2', chapterId: 'ch2', type: 'qcs', tags: ['Annale 2025', 'Enzymo'] }),
      makeCard({ id: 'ch2-course', chapterId: 'ch2', type: 'flashcard', tags: ['Enzymo'] }),
      makeCard({ id: 'paused-wp', chapterId: 'chPaused', type: 'flashcard', tags: ['Cardio'] }),
      makeCard({ id: 'archived-wp', chapterId: 'chArchived', type: 'flashcard', tags: ['Cardio'] }),
    ];

    const progressMap = new Map<string, CardProgress>([
      ['ch1-other', makeProgress({ cardId: 'ch1-other', due: BASE_TS, isWeakPoint: true, lapses: 3 })],
      ['paused-wp', makeProgress({ cardId: 'paused-wp', due: BASE_TS, isWeakPoint: true, lapses: 4 })],
      ['archived-wp', makeProgress({ cardId: 'archived-wp', due: BASE_TS, isWeakPoint: true, lapses: 5 })],
    ]);

    // highYieldOnly sans shuffle -> ch2 (2 annales) avant ch1 (1 annale), annales en premier dans chaque chapitre
    const highYield = buildTargetedQueue({
      cards,
      progressMap,
      index,
      scopeNodeId: null,
      tags: [],
      weakPointsOnly: false,
      highYieldOnly: true,
      types: [],
      includePaused: false,
      shuffle: false,
    });
    expect(highYield.map((c) => c.id)).toEqual([
      'ch2-annale-1',
      'ch2-annale-2',
      'ch2-course',
      'ch1-annale',
      'ch1-other',
    ]);

    // weakPointsOnly + tag insensible à la casse + includePaused
    const weakPaused = buildTargetedQueue({
      cards,
      progressMap,
      index,
      scopeNodeId: 'subj1',
      tags: ['CARDIO'],
      weakPointsOnly: true,
      highYieldOnly: false,
      types: ['flashcard'],
      includePaused: true,
      shuffle: false,
    });
    expect(weakPaused.map((c) => c.id)).toEqual(['ch1-other', 'paused-wp']);

    const weakActiveOnly = buildTargetedQueue({
      cards,
      progressMap,
      index,
      scopeNodeId: 'subj1',
      tags: ['CARDIO'],
      weakPointsOnly: true,
      highYieldOnly: false,
      types: ['flashcard'],
      includePaused: false,
      shuffle: false,
    });
    expect(weakActiveOnly.map((c) => c.id)).toEqual(['ch1-other']);
  });
});

describe('buildGuidedQueue', () => {
  test('garde uniquement type guided hors archivés, respecte scope, tags et includePaused', () => {
    const index = buildSampleHierarchy();
    const cards: Card[] = [
      makeCard({ id: 'g-1', type: 'guided', chapterId: 'ch1', tags: ['Cinétique'] }),
      makeCard({ id: 'g-2', type: 'guided', chapterId: 'ch2', tags: ['Cinétique'] }),
      makeCard({ id: 'g-paused', type: 'guided', chapterId: 'chPaused', tags: ['Cinétique'] }),
      makeCard({ id: 'g-archived', type: 'guided', chapterId: 'chArchived', tags: ['Cinétique'] }),
      makeCard({ id: 'f-1', type: 'flashcard', chapterId: 'ch1', tags: ['Cinétique'] }),
    ];

    expect(
      buildGuidedQueue({
        cards,
        index,
        scopeNodeId: 'subj1',
        tags: ['cinétique'],
        includePaused: false,
      }).map((c) => c.id),
    ).toEqual(['g-1']);

    expect(
      buildGuidedQueue({
        cards,
        index,
        scopeNodeId: 'subj1',
        tags: [],
        includePaused: true,
      }).map((c) => c.id),
    ).toEqual(['g-1', 'g-paused']);
  });
});
