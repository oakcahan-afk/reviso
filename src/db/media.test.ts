import type { Card, MediaItem, StudySheet } from '../types';
import { db } from './database';
import { deleteOrphanMediaInTx, saveCompressedImage } from './media';

const NOW = '2026-01-01T00:00:00.000Z';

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
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeSheet(
  overrides: Partial<StudySheet> & Pick<StudySheet, 'id' | 'chapterId'>,
): StudySheet {
  return {
    title: 'Fiche',
    contentMarkdown: '# Contenu',
    mediaIds: [],
    updatedAt: NOW,
    ...overrides,
  };
}

test('saveCompressedImage stocke un MediaItem UUID dans db.media', async () => {
  const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], {
    type: 'image/svg+xml',
  });

  const item = await saveCompressedImage(svg);

  expect(item.id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );
  expect(item.mimeType).toBe('image/svg+xml');
  expect(item.dataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
  expect(item.size).toBeGreaterThan(0);

  const stored = await db.media.get(item.id);
  expect(stored).toEqual(item);
});

test('deleteOrphanMediaInTx supprime uniquement les médias non référencés par cards ou studySheets', async () => {
  const m1 = makeMedia('m1');
  const m2 = makeMedia('m2');
  const m3 = makeMedia('m3');
  const m4 = makeMedia('m4');
  const m5 = makeMedia('m5');
  const m6 = makeMedia('m6');
  await db.media.bulkAdd([m1, m2, m3, m4, m5, m6]);

  await db.cards.bulkAdd([
    makeCard({ id: 'c1', chapterId: 'ch1', frontMediaIds: [m2.id] }),
    makeCard({
      id: 'c2',
      chapterId: 'ch1',
      backMediaIds: [m4.id],
      occlusionImageId: m5.id,
    }),
  ]);
  await db.studySheets.add(
    makeSheet({ id: 's1', chapterId: 'ch1', mediaIds: [m3.id] }),
  );

  await db.transaction(
    'rw',
    [db.cards, db.studySheets, db.media],
    async () => {
      await deleteOrphanMediaInTx([m1.id, m2.id, m3.id, m4.id, m5.id]);
    },
  );

  expect(await db.media.get(m1.id)).toBeUndefined();
  expect(await db.media.get(m2.id)).toEqual(m2);
  expect(await db.media.get(m3.id)).toEqual(m3);
  expect(await db.media.get(m4.id)).toEqual(m4);
  expect(await db.media.get(m5.id)).toEqual(m5);
  expect(await db.media.get(m6.id)).toEqual(m6);
});

test('deleteOrphanMediaInTx ne fait rien si candidateIds est vide', async () => {
  const m1 = makeMedia('m1');
  await db.media.add(m1);

  await db.transaction(
    'rw',
    [db.cards, db.studySheets, db.media],
    async () => {
      await deleteOrphanMediaInTx([]);
    },
  );

  expect(await db.media.get(m1.id)).toEqual(m1);
});
