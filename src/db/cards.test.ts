import { describe, expect, test } from 'vitest';
import type {
  CardProgress,
  HierarchyNode,
  MediaItem,
  Question,
  StudySheet,
} from '../types';
import {
  CardError,
  createCard,
  deleteCard,
  setCardSeenInClass,
  updateCard,
} from './cards';
import { db } from './database';
import { DEFAULT_SETTINGS } from './settings';

const NOW = '2026-01-01T00:00:00.000Z';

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

async function seedTwoSubjects() {
  const nodes: HierarchyNode[] = [
    makeNode({ id: 'y1', type: 'year', name: 'L1' }),
    makeNode({ id: 'sem1', parentId: 'y1', type: 'semester', name: 'S1' }),
    makeNode({ id: 'subj1', parentId: 'sem1', type: 'subject', name: 'Chimie' }),
    makeNode({ id: 'subj2', parentId: 'sem1', type: 'subject', name: 'Biochimie' }),
    makeNode({ id: 'ch1', parentId: 'subj1', type: 'chapter', name: 'Acides' }),
    makeNode({ id: 'sub1', parentId: 'ch1', type: 'subchapter', name: 'pH' }),
    makeNode({ id: 'ch2', parentId: 'subj2', type: 'chapter', name: 'Tampons' }),
    makeNode({ id: 'sub2', parentId: 'ch2', type: 'subchapter', name: 'Tampon phosphate' }),
  ];
  await db.hierarchyNodes.bulkAdd(nodes);
}

describe('src/db/cards', () => {
  test('createCard vérifie la hiérarchie, stocke newMedia référencés et incrémente cardsCreatedSinceBackup', async () => {
    await seedTwoSubjects();
    const usedMedia = makeMedia('m-used');
    const unusedDraftMedia = makeMedia('m-unused');

    const card = await createCard({
      chapterId: 'ch1',
      subchapterId: 'sub1',
      type: 'flashcard',
      tags: [' Annale 2025 ', 'annale 2025'],
      front: 'Question',
      frontMediaIds: [usedMedia.id],
      back: 'Réponse',
      newMedia: [usedMedia, unusedDraftMedia],
    });

    expect(card.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(card.seenInClass).toBe(true);
    expect(card.tags).toEqual(['Annale 2025']);
    expect(await db.cards.get(card.id)).toEqual(card);
    expect(await db.media.get(usedMedia.id)).toEqual(usedMedia);
    expect(await db.media.get(unusedDraftMedia.id)).toBeUndefined();

    const settings = await db.appSettings.get('settings');
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      cardsCreatedSinceBackup: 1,
    });

    await createCard({
      chapterId: 'ch1',
      type: 'cloze',
      tags: [],
      clozeText: 'Le {{pH}} mesure l\'acidité.',
    });
    expect((await db.appSettings.get('settings'))?.cardsCreatedSinceBackup).toBe(2);
  });

  test('createCard refuse un chapterId invalide ou un subchapterId d\'un autre chapitre', async () => {
    await seedTwoSubjects();

    await expect(
      createCard({
        chapterId: 'subj1',
        type: 'flashcard',
        tags: [],
        front: 'Q',
        back: 'R',
      }),
    ).rejects.toBeInstanceOf(CardError);

    await expect(
      createCard({
        chapterId: 'ch1',
        subchapterId: 'sub2',
        type: 'flashcard',
        tags: [],
        front: 'Q',
        back: 'R',
        newMedia: [makeMedia('m-rollback')],
      }),
    ).rejects.toBeInstanceOf(CardError);

    expect(await db.cards.count()).toBe(0);
    expect(await db.media.count()).toBe(0);
    expect(await db.appSettings.count()).toBe(0);
  });

  test('updateCard déplace une carte et resynchronise questions.chapterId et subjectId', async () => {
    await seedTwoSubjects();
    const card = await createCard({
      chapterId: 'ch1',
      subchapterId: 'sub1',
      type: 'flashcard',
      tags: [],
      front: 'Q',
      back: 'R',
    });

    const linkedQuestion: Question = {
      id: 'q1',
      subjectId: 'subj1',
      chapterId: 'ch1',
      cardId: card.id,
      text: 'Pourquoi ce signe moins ?',
      resolved: false,
      createdAt: NOW,
    };
    const otherQuestion: Question = {
      id: 'q2',
      subjectId: 'subj1',
      chapterId: 'ch1',
      cardId: 'other-card',
      text: 'Autre question',
      resolved: false,
      createdAt: NOW,
    };
    await db.questions.bulkAdd([linkedQuestion, otherQuestion]);

    const updated = await updateCard(card.id, {
      chapterId: 'ch2',
      subchapterId: null,
    });

    expect(updated.chapterId).toBe('ch2');
    expect(updated.subchapterId).toBeNull();
    expect(await db.questions.get('q1')).toMatchObject({
      subjectId: 'subj2',
      chapterId: 'ch2',
    });
    expect(await db.questions.get('q2')).toMatchObject({
      subjectId: 'subj1',
      chapterId: 'ch1',
    });
  });

  test('updateCard changeant de format nettoie les médias orphelins mais garde les médias partagés', async () => {
    await seedTwoSubjects();
    const orphanMedia = makeMedia('m-orphan');
    const sharedCardMedia = makeMedia('m-shared-card');
    const sharedSheetMedia = makeMedia('m-shared-sheet');
    const newUsed = makeMedia('m-new-used');
    const newUnused = makeMedia('m-new-unused');

    const card = await createCard({
      chapterId: 'ch1',
      type: 'occlusion',
      tags: [],
      front: 'Consigne',
      occlusionImageId: orphanMedia.id,
      occlusionRects: [{ id: 'r1', x: 10, y: 10, width: 20, height: 20 }],
      newMedia: [orphanMedia],
    });
    // Stocke un champ média partagé via une deuxième carte et une fiche
    await db.cards.update(card.id, {
      frontMediaIds: [sharedCardMedia.id, sharedSheetMedia.id],
    });
    await db.media.bulkAdd([sharedCardMedia, sharedSheetMedia]);
    await createCard({
      chapterId: 'ch1',
      type: 'flashcard',
      tags: [],
      frontMediaIds: [sharedCardMedia.id],
      back: 'Partagé avec une autre carte',
    });
    const sheet: StudySheet = {
      id: 'sheet1',
      chapterId: 'ch1',
      title: 'Fiche',
      contentMarkdown: 'Contenu',
      mediaIds: [sharedSheetMedia.id],
      updatedAt: NOW,
    };
    await db.studySheets.add(sheet);

    const updated = await updateCard(card.id, {
      type: 'flashcard',
      front: 'Nouveau recto',
      frontMediaIds: [newUsed.id],
      back: 'Nouveau verso',
      newMedia: [newUsed, newUnused],
    });

    expect(updated.occlusionImageId).toBeUndefined();
    expect(updated.occlusionRects).toBeUndefined();
    expect(updated.occlusionMode).toBeUndefined();

    const stored = await db.cards.get(card.id);
    expect(stored).not.toHaveProperty('occlusionImageId');
    expect(stored).not.toHaveProperty('occlusionRects');
    expect(stored).not.toHaveProperty('occlusionMode');

    expect(await db.media.get(orphanMedia.id)).toBeUndefined();
    expect(await db.media.get(sharedCardMedia.id)).toEqual(sharedCardMedia);
    expect(await db.media.get(sharedSheetMedia.id)).toEqual(sharedSheetMedia);
    expect(await db.media.get(newUsed.id)).toEqual(newUsed);
    expect(await db.media.get(newUnused.id)).toBeUndefined();
  });

  test('updateCard pose locallyModified=true sur une carte officielle, pas setCardSeenInClass', async () => {
    await seedTwoSubjects();
    const official = await createCard({
      chapterId: 'ch1',
      type: 'flashcard',
      tags: [],
      front: 'Officielle',
      back: 'Réponse',
      isOfficial: true,
      sourceDeckId: 'deck-chimie-v1',
    });
    const personal = await createCard({
      chapterId: 'ch1',
      type: 'flashcard',
      tags: [],
      front: 'Perso',
      back: 'Réponse',
    });

    await setCardSeenInClass(official.id, false);
    const afterSeen = await db.cards.get(official.id);
    expect(afterSeen?.seenInClass).toBe(false);
    expect(afterSeen?.locallyModified).toBeUndefined();

    const afterOfficialEdit = await updateCard(official.id, {
      front: 'Officielle modifiée',
    });
    expect(afterOfficialEdit.locallyModified).toBe(true);

    const afterPersonalEdit = await updateCard(personal.id, {
      front: 'Perso modifiée',
    });
    expect(afterPersonalEdit.locallyModified).toBeUndefined();
  });

  test('deleteCard supprime cardProgress, questions(cardId) et médias orphelins', async () => {
    await seedTwoSubjects();
    const orphanMedia = makeMedia('m-del-orphan');
    const sharedMedia = makeMedia('m-del-shared');

    const card = await createCard({
      chapterId: 'ch1',
      type: 'flashcard',
      tags: [],
      frontMediaIds: [orphanMedia.id, sharedMedia.id],
      back: 'Verso',
      newMedia: [orphanMedia, sharedMedia],
    });
    await createCard({
      chapterId: 'ch1',
      type: 'flashcard',
      tags: [],
      frontMediaIds: [sharedMedia.id],
      back: 'Autre carte',
    });

    const progress: CardProgress = {
      cardId: card.id,
      due: NOW,
      stability: 1,
      difficulty: 5,
      elapsed_days: 0,
      scheduled_days: 1,
      learning_steps: 0,
      reps: 1,
      lapses: 0,
      state: 2,
      last_review: NOW,
      isWeakPoint: false,
      totalAttempts: 1,
      correctAttempts: 1,
    };
    await db.cardProgress.add(progress);
    await db.questions.bulkAdd([
      {
        id: 'q-del',
        subjectId: 'subj1',
        chapterId: 'ch1',
        cardId: card.id,
        text: 'Liée à la carte',
        resolved: false,
        createdAt: NOW,
      },
      {
        id: 'q-keep',
        subjectId: 'subj1',
        chapterId: 'ch1',
        text: 'Non liée',
        resolved: false,
        createdAt: NOW,
      },
    ]);

    await deleteCard(card.id);

    expect(await db.cards.get(card.id)).toBeUndefined();
    expect(await db.cardProgress.get(card.id)).toBeUndefined();
    expect(await db.questions.get('q-del')).toBeUndefined();
    expect(await db.questions.get('q-keep')).toBeDefined();
    expect(await db.media.get(orphanMedia.id)).toBeUndefined();
    expect(await db.media.get(sharedMedia.id)).toEqual(sharedMedia);
  });

  test('updateCard, setCardSeenInClass et deleteCard rejettent un id introuvable ou un déplacement invalide', async () => {
    await seedTwoSubjects();
    const card = await createCard({
      chapterId: 'ch1',
      type: 'flashcard',
      tags: [],
      front: 'Q',
      back: 'R',
    });

    await expect(updateCard('missing', { front: 'X' })).rejects.toBeInstanceOf(
      CardError,
    );
    await expect(setCardSeenInClass('missing', false)).rejects.toBeInstanceOf(
      CardError,
    );
    await expect(deleteCard('missing')).rejects.toBeInstanceOf(CardError);
    await expect(
      updateCard(card.id, { chapterId: 'ch2', subchapterId: 'sub1' }),
    ).rejects.toBeInstanceOf(CardError);
    expect((await db.cards.get(card.id))?.chapterId).toBe('ch1');
  });
});
