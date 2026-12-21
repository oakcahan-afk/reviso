import { compressImageFile } from '../engine/imageCompress';
import { newId } from '../lib/ids';
import type { MediaItem } from '../types';
import { db } from './database';

/**
 * Compresse un fichier image localement et l'enregistre dans `db.media` avec un UUID v4.
 */
export async function saveCompressedImage(file: Blob): Promise<MediaItem> {
  const compressed = await compressImageFile(file);
  const item: MediaItem = {
    id: newId(),
    dataUrl: compressed.dataUrl,
    mimeType: compressed.mimeType,
    size: compressed.size,
  };
  await db.media.put(item);
  return item;
}

/**
 * À appeler dans une transaction incluant `cards`, `studySheets` et `media` :
 * supprime uniquement les identifiants candidats qui ne sont plus référencés.
 */
export async function deleteOrphanMediaInTx(
  candidateIds: Iterable<string>,
): Promise<void> {
  const candidates = new Set(candidateIds);
  if (candidates.size === 0) return;

  const [cards, sheets] = await Promise.all([
    db.cards.toArray(),
    db.studySheets.toArray(),
  ]);

  const referenced = new Set<string>();
  for (const card of cards) {
    for (const list of [card.frontMediaIds, card.backMediaIds]) {
      if (!list) continue;
      for (const id of list) {
        referenced.add(id);
      }
    }
    if (card.occlusionImageId) {
      referenced.add(card.occlusionImageId);
    }
  }
  for (const sheet of sheets) {
    for (const id of sheet.mediaIds) {
      referenced.add(id);
    }
  }

  const orphans: string[] = [];
  for (const id of candidates) {
    if (!referenced.has(id)) {
      orphans.push(id);
    }
  }

  if (orphans.length > 0) {
    await db.media.bulkDelete(orphans);
  }
}
