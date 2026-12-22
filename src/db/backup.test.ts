import { describe, expect, test } from 'vitest';
import { planDeckMerge } from '../engine/deckMerge';
import type { NormalizedImportBundle } from '../engine/deckSchema';
import type {
  AppSettings,
  Card,
  CardProgress,
  DailyActivity,
  HierarchyNode,
  InstalledDeck,
  MediaItem,
  Question,
  StudySession,
  StudySheet,
} from '../types';
import {
  BackupError,
  applyDeckMerge,
  buildFullBackupSnapshot,
  exportFullBackup,
  exportSelectiveDeck,
  restoreFullBackup,
} from './backup';
import { db } from './database';
import { DEFAULT_SETTINGS } from './settings';

const NOW = '2026-01-10T10:00:00.000Z';

function makeNode(
  overrides: Partial<HierarchyNode> & Pick<HierarchyNode, 'id' | 'type' | 'name'>,
): HierarchyNode {
  return {
    parentId: null,
    order: 0,
    seenInClass: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeMedia(id: string): MediaItem {
  return {
    id,
    dataUrl: 'data:image/webp;base64,UklGRg==',
    mimeType: 'image/webp',
    size: 4,
  };
}

function makeCard(
  overrides: Partial<Card> & Pick<Card, 'id' | 'chapterId'>,
): Card {
  return {
    subchapterId: null,
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    front: 'Recto',
    back: 'Verso',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeProgress(cardId: string): CardProgress {
  return {
    cardId,
    due: '2026-01-20T10:00:00.000Z',
    stability: 4.5,
    difficulty: 5.1,
    elapsed_days: 2,
    scheduled_days: 10,
    reps: 3,
    lapses: 0,
    state: 2,
    last_review: NOW,
    firstReviewedAt: '2026-01-01T10:00:00.000Z',
    isWeakPoint: true,
    totalAttempts: 4,
    correctAttempts: 3,
  };
}

async function seedRichWorkspace() {
  const nodes: HierarchyNode[] = [
    makeNode({ id: 'y1', type: 'year', name: 'L2' }),
    makeNode({ id: 'sem1', parentId: 'y1', type: 'semester', name: 'S3' }),
    makeNode({ id: 'subj1', parentId: 'sem1', type: 'subject', name: 'Chimie' }),
    makeNode({
      id: 'ch1',
      parentId: 'subj1',
      type: 'chapter',
      name: 'Cinétique',
      manualMastery: 3,
      offAnkiTasks: {
        courseRead: true,
        tdDone: false,
        paperAnnalesDone: true,
        lastUpdated: NOW,
      },
    }),
    makeNode({ id: 'sub1', parentId: 'ch1', type: 'subchapter', name: 'Ordre 1' }),
    makeNode({
      id: 'sub-arch',
      parentId: 'ch1',
      type: 'subchapter',
      name: 'Archivé',
      archived: true,
    }),
    makeNode({ id: 'ch2', parentId: 'subj1', type: 'chapter', name: 'Thermodynamique' }),
  ];

  const media: MediaItem[] = [
    makeMedia('m-card1'),
    makeMedia('m-sheet1'),
    makeMedia('m-ch2'),
    makeMedia('m-arch'),
  ];

  const cards: Card[] = [
    makeCard({
      id: '11111111-1111-4111-8111-111111111111',
      chapterId: 'ch1',
      subchapterId: 'sub1',
      tags: ['Annale 2025', 'Points faibles', 'Sangsue'],
      hint: 'Indice secret',
      front: 'Vitesse ordre 1 ?',
      back: 'v = k[A]',
      frontMediaIds: ['m-card1'],
      isOfficial: true,
      sourceDeckId: 'official-chimie',
      locallyModified: true,
    }),
    makeCard({
      id: '22222222-2222-4222-8222-222222222222',
      chapterId: 'ch1',
      subchapterId: 'sub-arch',
      front: 'Carte archivée',
      back: 'Ne pas exporter',
      frontMediaIds: ['m-arch'],
    }),
    makeCard({
      id: '33333333-3333-4333-8333-333333333333',
      chapterId: 'ch2',
      front: 'Autre chapitre',
      back: 'Hors périmètre',
      backMediaIds: ['m-ch2'],
    }),
  ];

  const sheets: StudySheet[] = [
    {
      id: 'sheet-1',
      chapterId: 'ch1',
      subchapterId: 'sub1',
      title: 'Fiche Cinétique',
      contentMarkdown: '# Résumé',
      mediaIds: ['m-sheet1'],
      updatedAt: NOW,
    },
    {
      id: 'sheet-arch',
      chapterId: 'ch1',
      subchapterId: 'sub-arch',
      title: 'Fiche archivée',
      contentMarkdown: '# Archivée',
      mediaIds: ['m-arch'],
      updatedAt: NOW,
    },
    {
      id: 'sheet-2',
      chapterId: 'ch2',
      subchapterId: null,
      title: 'Fiche Thermo',
      contentMarkdown: '# Thermo',
      mediaIds: ['m-ch2'],
      updatedAt: NOW,
    },
  ];

  await db.hierarchyNodes.bulkPut(nodes);
  await db.media.bulkPut(media);
  await db.cards.bulkPut(cards);
  await db.studySheets.bulkPut(sheets);
  await db.cardProgress.put(makeProgress('11111111-1111-4111-8111-111111111111'));
}

describe('src/db/backup', () => {
  test('exportSelectiveDeck respecte les options, exclut FSRS/données perso/Points faibles et filtre les médias', async () => {
    await seedRichWorkspace();

    const pkgWithoutExtras = await exportSelectiveDeck({
      scopeNodeId: 'ch1',
      includeHints: false,
      includeTags: false,
      includeSheets: false,
      meta: { title: 'Cinétique L2' },
    });

    expect(pkgWithoutExtras.kind).toBe('reviso-deck');
    expect(pkgWithoutExtras.schemaVersion).toBe(1);
    expect(pkgWithoutExtras.meta?.title).toBe('Cinétique L2');

    // Ancêtres + ch1 + sub1 uniquement (sub-arch et ch2 exclus)
    const exportedNodeIds = pkgWithoutExtras.hierarchyNodes.map((n) => n.id);
    expect(exportedNodeIds).toEqual(
      expect.arrayContaining(['y1', 'sem1', 'subj1', 'ch1', 'sub1']),
    );
    expect(exportedNodeIds).not.toContain('sub-arch');
    expect(exportedNodeIds).not.toContain('ch2');

    for (const node of pkgWithoutExtras.hierarchyNodes) {
      expect('manualMastery' in node).toBe(false);
      expect('offAnkiTasks' in node).toBe(false);
    }

    // Uniquement la carte de sub1, sans données personnelles ni indice/tags
    expect(pkgWithoutExtras.cards).toHaveLength(1);
    const exportedCard = pkgWithoutExtras.cards[0];
    expect(exportedCard.id).toBe('11111111-1111-4111-8111-111111111111');
    expect(exportedCard.hint).toBeUndefined();
    expect(exportedCard.tags).toEqual([]);
    expect('locallyModified' in exportedCard).toBe(false);
    expect('isOfficial' in exportedCard).toBe(false);
    expect('sourceDeckId' in exportedCard).toBe(false);
    expect('cardProgress' in pkgWithoutExtras).toBe(false);

    // Fiches exclues et média de fiche non embarqué
    expect(pkgWithoutExtras.studySheets).toEqual([]);
    expect(pkgWithoutExtras.media?.map((m) => m.id)).toEqual(['m-card1']);

    // Avec hints + tags + sheets : "Points faibles" / "Sangsue" toujours strippés
    const pkgWithExtras = await exportSelectiveDeck({
      scopeNodeId: 'ch1',
      includeHints: true,
      includeTags: true,
      includeSheets: true,
    });
    expect(pkgWithExtras.cards[0].hint).toBe('Indice secret');
    expect(pkgWithExtras.cards[0].tags).toEqual(['Annale 2025']);
    expect(pkgWithExtras.studySheets?.map((s) => s.id)).toEqual(['sheet-1']);
    expect(pkgWithExtras.media?.map((m) => m.id).sort()).toEqual([
      'm-card1',
      'm-sheet1',
    ]);

    // Export ciblé sur un sous-chapitre spécifique
    await db.cards.put(
      makeCard({
        id: '44444444-4444-4444-8444-444444444444',
        chapterId: 'ch1',
        subchapterId: null,
        front: 'Carte ch1 sans sous-chapitre',
        back: 'Doit être exclue si scope=sub1',
      }),
    );
    const subScopePkg = await exportSelectiveDeck({
      scopeNodeId: 'sub1',
      includeHints: true,
      includeTags: true,
      includeSheets: true,
    });
    expect(subScopePkg.cards.map((c) => c.id)).toEqual([
      '11111111-1111-4111-8111-111111111111',
    ]);
    expect(subScopePkg.studySheets?.map((s) => s.id)).toEqual(['sheet-1']);
  });

  test('applyDeckMerge préserve cardProgress & seenInClass, nettoie médias orphelins et gère markAsOfficial', async () => {
    await db.hierarchyNodes.bulkPut([
      makeNode({ id: 'y1', type: 'year', name: 'L1' }),
      makeNode({ id: 'sem1', parentId: 'y1', type: 'semester', name: 'S1' }),
      makeNode({ id: 'subj1', parentId: 'sem1', type: 'subject', name: 'Bio' }),
      makeNode({ id: 'ch1', parentId: 'subj1', type: 'chapter', name: 'Cellule' }),
    ]);

    const oldCardMedia = makeMedia('m-old-card');
    const sharedMedia = makeMedia('m-shared');
    const oldSheetMedia = makeMedia('m-old-sheet');
    const newCardMedia = makeMedia('m-new-card');
    const rejectedConflictMedia = makeMedia('m-rejected-conflict');

    await db.media.bulkPut([oldCardMedia, sharedMedia, oldSheetMedia]);

    const existingOfficial: Card = makeCard({
      id: 'c-official-update',
      chapterId: 'ch1',
      seenInClass: false,
      front: 'Ancien recto officiel',
      back: 'Ancien verso',
      frontMediaIds: ['m-old-card', 'm-shared'],
      isOfficial: true,
      sourceDeckId: 'bio-deck',
      locallyModified: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    const existingModifiedConflict: Card = makeCard({
      id: 'c-conflict-keep',
      chapterId: 'ch1',
      seenInClass: false,
      front: 'Ma version locale',
      back: 'Réponse locale',
      isOfficial: true,
      sourceDeckId: 'bio-deck',
      locallyModified: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    const existingTakeIncomingConflict: Card = makeCard({
      id: 'c-conflict-take',
      chapterId: 'ch1',
      seenInClass: false,
      front: 'Ancienne version modifiée',
      back: 'Ancienne réponse',
      isOfficial: true,
      sourceDeckId: 'bio-deck',
      locallyModified: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    const existingSharedKeeper: Card = makeCard({
      id: 'c-shared-keeper',
      chapterId: 'ch1',
      front: 'Garde m-shared',
      back: 'Ok',
      frontMediaIds: ['m-shared'],
    });

    const existingPersonalUpdate: Card = makeCard({
      id: 'c-personal-update',
      chapterId: 'ch1',
      seenInClass: false,
      front: 'Ancienne carte perso',
      back: 'Ancien verso perso',
    });

    await db.cards.bulkPut([
      existingOfficial,
      existingModifiedConflict,
      existingTakeIncomingConflict,
      existingSharedKeeper,
      existingPersonalUpdate,
    ]);

    const existingProgress = makeProgress('c-official-update');
    const existingTakeProgress = makeProgress('c-conflict-take');
    await db.cardProgress.bulkPut([existingProgress, existingTakeProgress]);

    const existingSheet: StudySheet = {
      id: 'sheet-1',
      chapterId: 'ch1',
      subchapterId: null,
      title: 'Ancienne fiche',
      contentMarkdown: 'Ancien contenu',
      mediaIds: ['m-old-sheet'],
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await db.studySheets.put(existingSheet);

    const bundle: NormalizedImportBundle = {
      sourceKind: 'deck',
      hierarchyNodes: [],
      cards: [
        {
          id: 'c-official-update',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: ['Maj'],
            front: 'Nouveau recto officiel',
            back: 'Nouveau verso',
            frontMediaIds: ['m-new-card'],
          },
        },
        {
          id: 'c-conflict-keep',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Version distante rejetée',
            back: 'Rejetée',
            frontMediaIds: ['m-rejected-conflict'],
          },
        },
        {
          id: 'c-conflict-take',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Version distante acceptée',
            back: 'Acceptée',
          },
        },
        {
          id: 'c-brand-new',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Nouvelle carte',
            back: 'Réponse',
          },
        },
        {
          id: 'c-personal-update',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Carte perso mise à jour',
            back: 'Verso perso mis à jour',
          },
        },
      ],
      studySheets: [
        {
          id: 'sheet-1',
          chapterId: 'ch1',
          subchapterId: null,
          title: 'Nouvelle fiche',
          contentMarkdown: 'Nouveau contenu',
          mediaIds: [],
          updatedAt: NOW,
        },
      ],
      media: [newCardMedia, rejectedConflictMedia],
      warnings: [],
    };

    const plan = planDeckMerge({
      bundle,
      existingNodes: await db.hierarchyNodes.toArray(),
      existingCards: await db.cards.toArray(),
      existingSheets: await db.studySheets.toArray(),
      strategy: 'ask',
      nowIsoStr: NOW,
    });

    // Premier test : import utilisateur NON officiel (markAsOfficial=false)
    const userResult = await applyDeckMerge({
      plan,
      conflictResolutions: {
        'c-conflict-keep': 'keep_local',
        'c-conflict-take': 'use_incoming',
        'c-personal-update': 'use_incoming',
      },
      sheetConflictResolutions: {
        'ch1::': 'use_incoming',
      },
      markAsOfficial: false,
      sourceDeckId: 'should-be-ignored',
      deckVersion: 'v9.9',
    });

    expect(userResult).toEqual({
      nodesCreated: 0,
      cardsCreated: 1,
      cardsUpdated: 3,
      cardsSkipped: 1,
      sheetsCreated: 0,
      sheetsUpdated: 1,
      sheetsSkipped: 0,
    });

    // Nouvelle carte non officielle : pas de flags officiels et installedDecks vide
    const createdCard = await db.cards.get('c-brand-new');
    expect(createdCard?.isOfficial).toBeUndefined();
    expect(createdCard?.sourceDeckId).toBeUndefined();
    expect(createdCard?.locallyModified).toBeUndefined();
    expect(await db.installedDecks.count()).toBe(0);

    // Carte personnelle mise à jour par un paquet non officiel : pas de locallyModified
    const updatedPersonal = await db.cards.get('c-personal-update');
    expect(updatedPersonal?.front).toBe('Carte perso mise à jour');
    expect(updatedPersonal?.seenInClass).toBe(false);
    expect(updatedPersonal && 'locallyModified' in updatedPersonal).toBe(false);

    // Règle FR-1 : une carte officielle écrasée par un import NON officiel passe à locallyModified=true
    const updatedOfficial = await db.cards.get('c-official-update');
    expect(updatedOfficial?.front).toBe('Nouveau recto officiel');
    expect(updatedOfficial?.seenInClass).toBe(false);
    expect(updatedOfficial?.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(updatedOfficial?.isOfficial).toBe(true);
    expect(updatedOfficial?.sourceDeckId).toBe('bio-deck');
    expect(updatedOfficial?.locallyModified).toBe(true);

    const updatedConflict = await db.cards.get('c-conflict-take');
    expect(updatedConflict?.front).toBe('Version distante acceptée');
    expect(updatedConflict?.seenInClass).toBe(false);
    expect(updatedConflict?.isOfficial).toBe(true);
    expect(updatedConflict?.sourceDeckId).toBe('bio-deck');
    expect(updatedConflict?.locallyModified).toBe(true);

    const keptConflict = await db.cards.get('c-conflict-keep');
    expect(keptConflict?.front).toBe('Ma version locale');
    expect(keptConflict?.locallyModified).toBe(true);

    expect(await db.cardProgress.get('c-official-update')).toEqual(
      existingProgress,
    );
    expect(await db.cardProgress.get('c-conflict-take')).toEqual(
      existingTakeProgress,
    );

    // Médias : nouveau inséré, rejeté non inséré, orphelins nettoyés, partagé conservé
    expect(await db.media.get('m-new-card')).toEqual(newCardMedia);
    expect(await db.media.get('m-rejected-conflict')).toBeUndefined();
    expect(await db.media.get('m-old-card')).toBeUndefined();
    expect(await db.media.get('m-old-sheet')).toBeUndefined();
    expect(await db.media.get('m-shared')).toEqual(sharedMedia);

    // cardsCreatedSinceBackup incrémenté de 1 uniquement (pas des 2 updates)
    expect((await db.appSettings.get('settings'))?.cardsCreatedSinceBackup).toBe(
      1,
    );

    // Deuxième test : import officiel (markAsOfficial=true) avec mise à jour d'une carte localement modifiée
    const officialBundle: NormalizedImportBundle = {
      sourceKind: 'deck',
      hierarchyNodes: [],
      cards: [
        {
          id: 'c-official-new',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'cloze',
            seenInClass: true,
            tags: [],
            clozeText: 'ATP = {{énergie}}',
          },
        },
        {
          id: 'c-conflict-take',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Version officielle v1.2',
            back: 'Réponse officielle v1.2',
          },
        },
        {
          id: 'c-conflict-keep',
          sourceChapterId: 'ch1',
          payload: {
            chapterId: 'ch1',
            subchapterId: null,
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Version officielle v1.2 keep->update',
            back: 'Réponse v1.2',
          },
        },
      ],
      studySheets: [],
      media: [],
      warnings: [],
    };
    const officialAskPlan = planDeckMerge({
      bundle: officialBundle,
      existingNodes: await db.hierarchyNodes.toArray(),
      existingCards: await db.cards.toArray(),
      existingSheets: await db.studySheets.toArray(),
      strategy: 'ask',
      nowIsoStr: NOW,
    });
    // Grâce à FR-1, c-conflict-take reste en conflit en mode 'ask' après un import non officiel
    expect(officialAskPlan.conflicts.map((c) => c.cardId)).toEqual([
      'c-conflict-take',
      'c-conflict-keep',
    ]);
    await applyDeckMerge({
      plan: officialAskPlan,
      conflictResolutions: {
        'c-conflict-take': 'use_incoming',
        'c-conflict-keep': 'keep_local',
      },
      markAsOfficial: true,
      sourceDeckId: 'bio-deck',
      deckVersion: 'v1.2',
    });

    const officialCreated = await db.cards.get('c-official-new');
    expect(officialCreated?.isOfficial).toBe(true);
    expect(officialCreated?.sourceDeckId).toBe('bio-deck');
    expect(officialCreated?.locallyModified).toBe(false);

    // Import officiel accepté via use_incoming -> réinitialise locallyModified à false
    const officialResetViaAsk = await db.cards.get('c-conflict-take');
    expect(officialResetViaAsk?.front).toBe('Version officielle v1.2');
    expect(officialResetViaAsk?.locallyModified).toBe(false);
    expect(officialResetViaAsk?.seenInClass).toBe(false);

    // Import officiel en stratégie 'update' -> réinitialise aussi locallyModified à false
    const officialForcePlan = planDeckMerge({
      bundle: officialBundle,
      existingNodes: await db.hierarchyNodes.toArray(),
      existingCards: await db.cards.toArray(),
      existingSheets: await db.studySheets.toArray(),
      strategy: 'update',
      nowIsoStr: NOW,
    });
    await applyDeckMerge({
      plan: officialForcePlan,
      markAsOfficial: true,
      sourceDeckId: 'bio-deck',
      deckVersion: 'v1.3',
    });
    const officialResetViaUpdate = await db.cards.get('c-conflict-keep');
    expect(officialResetViaUpdate?.front).toBe('Version officielle v1.2 keep->update');
    expect(officialResetViaUpdate?.locallyModified).toBe(false);

    const installed = await db.installedDecks.get('bio-deck');
    expect(installed?.version).toBe('v1.3');
    expect((await db.appSettings.get('settings'))?.cardsCreatedSinceBackup).toBe(
      2,
    );
  });

  test('exportFullBackup et restoreFullBackup gèrent les 10 tables atomiquement et rejettent les entrées invalides', async () => {
    await seedRichWorkspace();

    const extraQuestion: Question = {
      id: 'q1',
      subjectId: 'subj1',
      chapterId: 'ch1',
      text: 'Pourquoi ?',
      resolved: false,
      createdAt: NOW,
    };
    const extraSession: StudySession = {
      id: 'sess1',
      subjectId: 'subj1',
      mode: 'review',
      durationSeconds: 300,
      cardsReviewed: 10,
      startedAt: NOW,
      endedAt: NOW,
    };
    const extraActivity: DailyActivity = {
      date: '2026-01-10',
      cardsReviewed: 10,
      studySeconds: 300,
    };
    const extraDeck: InstalledDeck = {
      deckId: 'official-chimie',
      version: 'v1.0',
      installedAt: NOW,
    };
    const initialSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      cardsCreatedSinceBackup: 42,
      lastBackupDate: null,
    };

    await db.questions.put(extraQuestion);
    await db.studySessions.put(extraSession);
    await db.dailyActivity.put(extraActivity);
    await db.installedDecks.put(extraDeck);
    await db.appSettings.put(initialSettings);

    // buildFullBackupSnapshot ne doit pas muter Dexie avant la confirmation du téléchargement
    const snapshotOnly = await buildFullBackupSnapshot();
    expect(snapshotOnly.data.appSettings[0].cardsCreatedSinceBackup).toBe(0);
    expect(snapshotOnly.data.appSettings[0].lastBackupDate).toBe(
      snapshotOnly.exportedAt,
    );
    const settingsBeforeCommit = await db.appSettings.get('settings');
    expect(settingsBeforeCommit?.cardsCreatedSinceBackup).toBe(42);
    expect(settingsBeforeCommit?.lastBackupDate).toBeNull();

    const backup = await exportFullBackup();
    expect(backup.kind).toBe('reviso-backup');
    expect(backup.schemaVersion).toBe(1);
    expect(backup.data.hierarchyNodes).toHaveLength(7);
    expect(backup.data.cards).toHaveLength(3);
    expect(backup.data.media).toHaveLength(4);
    expect(backup.data.cardProgress).toHaveLength(1);
    expect(backup.data.studySheets).toHaveLength(3);
    expect(backup.data.questions).toHaveLength(1);
    expect(backup.data.studySessions).toHaveLength(1);
    expect(backup.data.dailyActivity).toHaveLength(1);
    expect(backup.data.installedDecks).toHaveLength(1);
    expect(backup.data.appSettings[0].cardsCreatedSinceBackup).toBe(0);
    expect(backup.data.appSettings[0].lastBackupDate).toBe(backup.exportedAt);

    const settingsAfterExport = await db.appSettings.get('settings');
    expect(settingsAfterExport?.cardsCreatedSinceBackup).toBe(0);
    expect(settingsAfterExport?.lastBackupDate).toBe(backup.exportedAt);

    // Tentatives invalides : lèvent BackupError et n'altèrent pas la base
    await expect(restoreFullBackup('{bad json')).rejects.toBeInstanceOf(
      BackupError,
    );
    await expect(
      restoreFullBackup(
        JSON.stringify({
          kind: 'reviso-deck',
          schemaVersion: 1,
          exportedAt: NOW,
          hierarchyNodes: [],
          cards: [],
        }),
      ),
    ).rejects.toBeInstanceOf(BackupError);
    expect(await db.cards.count()).toBe(3);

    // Ajout d'une donnée parasite qui doit disparaître après restauration atomique
    await db.cards.put(
      makeCard({
        id: 'parasite-card',
        chapterId: 'ch1',
        front: 'Parasite',
        back: 'Doit disparaître',
      }),
    );
    expect(await db.cards.count()).toBe(4);

    const summary = await restoreFullBackup(JSON.stringify(backup));
    expect(summary).toEqual({
      nodes: 7,
      cards: 3,
      progress: 1,
      sheets: 3,
      questions: 1,
      sessions: 1,
    });
    expect(await db.cards.count()).toBe(3);
    expect(await db.cards.get('parasite-card')).toBeUndefined();
    expect((await db.appSettings.get('settings'))?.cardsCreatedSinceBackup).toBe(
      0,
    );
  });
});
