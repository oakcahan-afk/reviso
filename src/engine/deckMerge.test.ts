import { describe, expect, test } from 'vitest';
import type { Card, HierarchyNode, MediaItem, StudySheet } from '../types';
import {
  areCardsContentEqual,
  areSheetsContentEqual,
  planDeckMerge,
} from './deckMerge';
import type { NormalizedImportBundle } from './deckSchema';

const NOW = '2026-12-22T10:00:00.000Z';

const VALID_MEDIA: MediaItem = {
  id: 'media-1',
  dataUrl:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  mimeType: 'image/png',
  size: 68,
};

function makeNode(
  overrides: Partial<HierarchyNode> & Pick<HierarchyNode, 'id' | 'type' | 'name'>,
): HierarchyNode {
  return {
    parentId: null,
    order: 0,
    seenInClass: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCard(
  overrides: Partial<Card> & Pick<Card, 'id' | 'chapterId'>,
): Card {
  return {
    subchapterId: null,
    type: 'flashcard',
    seenInClass: true,
    tags: ['Cours'],
    front: 'Question',
    back: 'Réponse',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSheet(
  overrides: Partial<StudySheet> & Pick<StudySheet, 'id' | 'chapterId'>,
): StudySheet {
  return {
    subchapterId: null,
    title: 'Fiche chapitre',
    contentMarkdown: '# Résumé\nPoints clés.',
    mediaIds: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('areCardsContentEqual', () => {
  test('retourne true si le contenu effectif est identique malgré des métadonnées différentes', () => {
    const a = makeCard({
      id: 'c-1',
      chapterId: 'ch-1',
      seenInClass: false,
      isOfficial: true,
      locallyModified: true,
      front: '  Question  ',
      back: 'Réponse',
      tags: ['Annale 2025'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const b = makeCard({
      id: 'c-1',
      chapterId: 'ch-2',
      seenInClass: true,
      front: 'Question',
      back: 'Réponse',
      tags: ['Annale 2025'],
      createdAt: NOW,
      updatedAt: NOW,
    });

    expect(areCardsContentEqual(a, b)).toBe(true);
  });

  test('retourne false si le contenu, les options, les étapes, les tags ou les médias diffèrent', () => {
    const base = makeCard({
      id: 'c-qcm',
      chapterId: 'ch-1',
      type: 'qcm',
      front: 'Énoncé',
      back: undefined,
      options: [
        { id: 'A', text: 'Un', isCorrect: true },
        { id: 'B', text: 'Deux', isCorrect: false },
      ],
    });

    expect(
      areCardsContentEqual(base, {
        ...base,
        options: [
          { id: 'A', text: 'Un', isCorrect: true },
          { id: 'B', text: 'Deux', isCorrect: true },
        ],
      }),
    ).toBe(false);

    expect(
      areCardsContentEqual(base, {
        ...base,
        hint: 'Nouvel indice',
      }),
    ).toBe(false);

    expect(
      areCardsContentEqual(base, {
        ...base,
        tags: ['Autre'],
      }),
    ).toBe(false);

    const guided = makeCard({
      id: 'c-guided',
      chapterId: 'ch-1',
      type: 'guided',
      front: 'Problème',
      back: '42',
      guidedSteps: [{ id: 's1', order: 1, prompt: 'P1', solution: 'S1' }],
    });
    expect(areCardsContentEqual(guided, { ...guided })).toBe(true);
    expect(
      areCardsContentEqual(guided, {
        ...guided,
        guidedSteps: [{ id: 's1', order: 1, prompt: 'P1', solution: 'S2' }],
      }),
    ).toBe(false);

    const occlusion = makeCard({
      id: 'c-occ',
      chapterId: 'ch-1',
      type: 'occlusion',
      front: undefined,
      back: undefined,
      occlusionImageId: 'm-1',
      occlusionRects: [{ id: 'r1', x: 10, y: 10, width: 20, height: 20 }],
    });
    expect(
      areCardsContentEqual(occlusion, {
        ...occlusion,
        occlusionMode: 'one_by_one',
      }),
    ).toBe(true);
    expect(
      areCardsContentEqual(occlusion, {
        ...occlusion,
        occlusionMode: 'all_at_once',
      }),
    ).toBe(false);
  });
});

describe('areSheetsContentEqual', () => {
  test('compare title, contentMarkdown et mediaIds', () => {
    const a = makeSheet({
      id: 's-1',
      chapterId: 'ch-1',
      title: 'Alcènes',
      contentMarkdown: '# Titre\nContenu',
      mediaIds: ['m-1'],
    });
    const b = makeSheet({
      id: 's-2',
      chapterId: 'ch-1',
      title: '  Alcènes ',
      contentMarkdown: '# Titre\nContenu',
      mediaIds: ['m-1'],
      updatedAt: NOW,
    });
    const c = makeSheet({
      id: 's-2',
      chapterId: 'ch-1',
      title: 'Alcènes',
      contentMarkdown: '# Titre\nContenu modifié',
      mediaIds: ['m-1'],
    });

    expect(areSheetsContentEqual(a, b)).toBe(true);
    expect(areSheetsContentEqual(a, c)).toBe(false);
  });
});

describe('planDeckMerge — résolution arborescence', () => {
  test('réutilise les nœuds par UUID puis par (parentId, type, name) insensible à la casse et crée les manquants en ordre topologique', () => {
    const existingNodes: HierarchyNode[] = [
      makeNode({
        id: 'local-year',
        type: 'year',
        name: 'PASS',
        order: 0,
        archived: false,
      }),
      makeNode({
        id: 'local-sem',
        parentId: 'local-year',
        type: 'semester',
        name: 'S1',
        order: 0,
      }),
      makeNode({
        id: 'local-subj',
        parentId: 'local-sem',
        type: 'subject',
        name: 'Chimie Organique',
        order: 0,
      }),
      makeNode({
        id: 'local-ch-existing',
        parentId: 'local-subj',
        type: 'chapter',
        name: 'Chapitre existant',
        order: 2,
        seenInClass: false,
      }),
    ];

    const bundle: NormalizedImportBundle = {
      sourceKind: 'deck',
      hierarchyNodes: [
        // Ordre volontairement inversé pour tester le tri topologique
        {
          id: 'inc-ch-new',
          parentId: 'inc-subj',
          type: 'chapter',
          name: 'Alcènes',
          order: 0,
          seenInClass: false,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'inc-subj',
          parentId: 'inc-sem',
          type: 'subject',
          name: 'chimie organique',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'inc-sem',
          parentId: 'local-year', // même UUID que local-sem? Non, mais parent UUID local-year
          type: 'semester',
          name: ' s1 ',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'local-year', // match par UUID
          parentId: null,
          type: 'year',
          name: 'PASS renommé ignoré',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      cards: [
        {
          id: 'card-new',
          sourceChapterId: 'inc-ch-new',
          sourceSubchapterId: null,
          payload: {
            chapterId: 'inc-ch-new',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: ['Cours'],
            front: 'Alcène ?',
            back: 'Double liaison C=C',
            frontMediaIds: ['media-1'],
          },
        },
      ],
      studySheets: [],
      media: [
        VALID_MEDIA,
        {
          ...VALID_MEDIA,
          id: 'media-unused',
        },
      ],
      warnings: [],
    };

    const plan = planDeckMerge({
      bundle,
      existingNodes,
      existingCards: [],
      existingSheets: [],
      strategy: 'ask',
      nowIsoStr: NOW,
    });

    expect(plan.errors).toEqual([]);
    // Seul 'Alcènes' doit être créé, les 3 parents sont réutilisés
    expect(plan.nodesToCreate).toHaveLength(1);
    expect(plan.nodesToCreate[0]).toMatchObject({
      id: 'inc-ch-new',
      parentId: 'local-subj',
      type: 'chapter',
      name: 'Alcènes',
      order: 3, // après local-ch-existing (order 2)
      seenInClass: true,
    });

    expect(plan.cardsToCreate).toHaveLength(1);
    expect(plan.cardsToCreate[0].chapterId).toBe('inc-ch-new');
    expect(plan.mediaToUpsert).toEqual([VALID_MEDIA]);
    expect(plan.countsByType.flashcard).toBe(1);
  });

  test('gère un path IA (crée les niveaux manquants sans dupliquer) et remonte une erreur claire si fallbackChapterId manque', () => {
    const existingNodes: HierarchyNode[] = [
      makeNode({ id: 'y-1', type: 'year', name: 'PASS', order: 0 }),
    ];

    const aiWithPath: NormalizedImportBundle = {
      sourceKind: 'ai',
      hierarchyNodes: [],
      cards: [
        {
          id: 'ai-1',
          path: {
            year: 'pass',
            semester: 'S1',
            subject: 'Biophysique',
            chapter: 'Optique',
            subchapter: 'Lentilles',
          },
          payload: {
            chapterId: '',
            subchapterId: null,
            type: 'cloze',
            seenInClass: true,
            tags: [],
            clozeText: 'Une lentille convergente a une vergence {{positive}}.',
          },
        },
      ],
      studySheets: [],
      media: [],
      warnings: [],
    };

    const planWithPath = planDeckMerge({
      bundle: aiWithPath,
      existingNodes,
      existingCards: [],
      existingSheets: [],
      strategy: 'ask',
      nowIsoStr: NOW,
    });

    expect(planWithPath.errors).toEqual([]);
    // PASS réutilisé ; S1, Biophysique, Optique, Lentilles créés
    expect(planWithPath.nodesToCreate.map((n) => [n.type, n.name])).toEqual([
      ['semester', 'S1'],
      ['subject', 'Biophysique'],
      ['chapter', 'Optique'],
      ['subchapter', 'Lentilles'],
    ]);
    const chapterNode = planWithPath.nodesToCreate.find(
      (n) => n.type === 'chapter',
    )!;
    const subNode = planWithPath.nodesToCreate.find(
      (n) => n.type === 'subchapter',
    )!;
    expect(planWithPath.cardsToCreate[0].chapterId).toBe(chapterNode.id);
    expect(planWithPath.cardsToCreate[0].subchapterId).toBe(subNode.id);

    const aiWithoutPath: NormalizedImportBundle = {
      sourceKind: 'ai',
      hierarchyNodes: [],
      cards: [
        {
          id: 'ai-2',
          payload: {
            chapterId: '',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Q',
            back: 'R',
          },
        },
      ],
      studySheets: [],
      media: [],
      warnings: [],
    };

    const planMissingDest = planDeckMerge({
      bundle: aiWithoutPath,
      existingNodes,
      existingCards: [],
      existingSheets: [],
      strategy: 'ask',
      nowIsoStr: NOW,
    });

    expect(planMissingDest.errors).toEqual([
      'Veuillez sélectionner un chapitre de destination.',
    ]);
    expect(planMissingDest.cardsToCreate).toHaveLength(0);

    const planFallback = planDeckMerge({
      bundle: aiWithoutPath,
      existingNodes: [
        ...existingNodes,
        makeNode({
          id: 'ch-dest',
          parentId: 'y-1',
          type: 'chapter',
          name: 'Dest',
        }),
      ],
      existingCards: [],
      existingSheets: [],
      strategy: 'ask',
      fallbackChapterId: 'ch-dest',
      nowIsoStr: NOW,
    });

    expect(planFallback.errors).toEqual([]);
    expect(planFallback.cardsToCreate[0].chapterId).toBe('ch-dest');
  });
});

describe('planDeckMerge — stratégies de conflit cartes & fiches', () => {
  const chapter = makeNode({
    id: 'ch-1',
    type: 'chapter',
    name: 'Chimie',
  });

  const existingOfficialUntouched = makeCard({
    id: 'c-official-untouched',
    chapterId: 'ch-1',
    front: 'Ancienne version officielle',
    back: 'Réponse v1',
    isOfficial: true,
    sourceDeckId: 'deck-1',
    locallyModified: false,
    seenInClass: false,
  });

  const existingOfficialModified = makeCard({
    id: 'c-official-modified',
    chapterId: 'ch-1',
    front: 'Ma version modifiée',
    back: 'Ma réponse',
    isOfficial: true,
    sourceDeckId: 'deck-1',
    locallyModified: true,
    seenInClass: false,
  });

  const existingPersonalDivergent = makeCard({
    id: 'c-personal-diff',
    chapterId: 'ch-1',
    front: 'Ma carte perso',
    back: 'Ma note',
    seenInClass: true,
  });

  const existingIdentical = makeCard({
    id: 'c-identical',
    chapterId: 'ch-1',
    front: 'Identique',
    back: 'Même verso',
  });

  const bundle: NormalizedImportBundle = {
    sourceKind: 'deck',
    hierarchyNodes: [],
    cards: [
      {
        id: 'c-official-untouched',
        sourceChapterId: 'ch-1',
        payload: {
          chapterId: 'ch-1',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: ['Cours'],
          front: 'Nouvelle version officielle',
          back: 'Réponse v2',
        },
      },
      {
        id: 'c-official-modified',
        sourceChapterId: 'ch-1',
        payload: {
          chapterId: 'ch-1',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: ['Cours'],
          front: 'Version v2 officielle',
          back: 'Réponse v2',
        },
      },
      {
        id: 'c-personal-diff',
        sourceChapterId: 'ch-1',
        payload: {
          chapterId: 'ch-1',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: ['Cours'],
          front: 'Version ami différente',
          back: 'Note ami',
        },
      },
      {
        id: 'c-identical',
        sourceChapterId: 'ch-1',
        payload: {
          chapterId: 'ch-1',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: ['Cours'],
          front: 'Identique',
          back: 'Même verso',
        },
      },
    ],
    studySheets: [],
    media: [],
    warnings: [],
  };

  const existingCards = [
    existingOfficialUntouched,
    existingOfficialModified,
    existingPersonalDivergent,
    existingIdentical,
  ];

  test("stratégie 'ask' : officielle !locallyModified -> update auto ; officielle locallyModified -> conflict ; perso divergente -> conflict ; identique -> skipped", () => {
    const plan = planDeckMerge({
      bundle,
      existingNodes: [chapter],
      existingCards,
      existingSheets: [],
      strategy: 'ask',
      nowIsoStr: NOW,
    });

    expect(plan.cardsSkipped).toBe(1);
    expect(plan.cardsToUpdate).toHaveLength(1);
    expect(plan.cardsToUpdate[0].existing.id).toBe('c-official-untouched');
    expect(plan.cardsToUpdate[0].incoming.seenInClass).toBe(false);
    expect(plan.cardsToUpdate[0].incoming.createdAt).toBe(
      existingOfficialUntouched.createdAt,
    );
    expect(plan.cardsToUpdate[0].incoming.locallyModified).toBe(false);

    expect(plan.conflicts.map((c) => c.cardId)).toEqual([
      'c-official-modified',
      'c-personal-diff',
    ]);
  });

  test("stratégie 'skip' ignore toutes les cartes existantes", () => {
    const plan = planDeckMerge({
      bundle,
      existingNodes: [chapter],
      existingCards,
      existingSheets: [],
      strategy: 'skip',
      nowIsoStr: NOW,
    });

    expect(plan.cardsSkipped).toBe(4);
    expect(plan.cardsToUpdate).toHaveLength(0);
    expect(plan.conflicts).toHaveLength(0);
  });

  test("stratégie 'update' met à jour toutes les cartes divergentes en préservant seenInClass et createdAt", () => {
    const plan = planDeckMerge({
      bundle,
      existingNodes: [chapter],
      existingCards,
      existingSheets: [],
      strategy: 'update',
      nowIsoStr: NOW,
    });

    expect(plan.cardsSkipped).toBe(1);
    expect(plan.conflicts).toHaveLength(0);
    expect(plan.cardsToUpdate).toHaveLength(3);

    const updatedModified = plan.cardsToUpdate.find(
      (u) => u.existing.id === 'c-official-modified',
    )!;
    expect(updatedModified.incoming.seenInClass).toBe(false);
    expect(updatedModified.incoming.createdAt).toBe(
      existingOfficialModified.createdAt,
    );
    expect(updatedModified.incoming.locallyModified).toBe(false);
  });

  test("fiches de synthèse : en mode 'ask', fiche locale différente sur le même (chapterId, subchapterId) passe en sheetConflicts ; fiche identique -> sheetsSkipped", () => {
    const existingSheets: StudySheet[] = [
      makeSheet({
        id: 'sh-local-diff',
        chapterId: 'ch-1',
        subchapterId: null,
        title: 'Mes notes perso',
        contentMarkdown: '# Mon cours',
      }),
      makeSheet({
        id: 'sh-same',
        chapterId: 'ch-1',
        subchapterId: 'sub-1',
        title: 'Fiche identique',
        contentMarkdown: '# Exactement pareil',
        mediaIds: ['media-1'],
      }),
    ];

    const sheetBundle: NormalizedImportBundle = {
      sourceKind: 'deck',
      hierarchyNodes: [],
      cards: [],
      studySheets: [
        {
          id: 'sh-incoming-new-uuid', // UUID différent mais même (chapterId, subchapterId)
          chapterId: 'ch-1',
          subchapterId: null,
          title: 'Fiche du paquet',
          contentMarkdown: '# Nouveau contenu',
          mediaIds: [],
          updatedAt: NOW,
        },
        {
          id: 'sh-same',
          chapterId: 'ch-1',
          subchapterId: 'sub-1',
          title: 'Fiche identique',
          contentMarkdown: '# Exactement pareil',
          mediaIds: ['media-1'],
          updatedAt: NOW,
        },
        {
          id: 'sh-brand-new',
          chapterId: 'ch-1',
          subchapterId: 'sub-2',
          title: 'Nouvelle fiche',
          contentMarkdown: '# Fiche 3',
          mediaIds: [],
          updatedAt: NOW,
        },
      ],
      media: [],
      warnings: [],
    };

    const planAsk = planDeckMerge({
      bundle: sheetBundle,
      existingNodes: [chapter],
      existingCards: [],
      existingSheets,
      strategy: 'ask',
      nowIsoStr: NOW,
    });

    expect(planAsk.sheetsSkipped).toBe(1);
    expect(planAsk.sheetsToCreate).toHaveLength(1);
    expect(planAsk.sheetsToCreate[0].id).toBe('sh-brand-new');
    expect(planAsk.sheetConflicts).toHaveLength(1);
    expect(planAsk.sheetConflicts[0].existing.id).toBe('sh-local-diff');
    expect(planAsk.sheetConflicts[0].incoming.id).toBe('sh-local-diff');
    expect(planAsk.sheetConflicts[0].incoming.contentMarkdown).toBe(
      '# Nouveau contenu',
    );
  });
});
