import { newId, nowIso } from '../lib/ids';
import type { MediaItem, StudySheet } from '../types';
import { db } from './database';
import { deleteOrphanMediaInTx } from './media';

export class StudySheetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StudySheetError';
  }
}

/**
 * Trouve la fiche de synthèse correspondant exactement au couple `(chapterId, subchapterId ?? null)`.
 */
export function findSheetForNode(
  sheets: StudySheet[],
  chapterId: string,
  subchapterId?: string | null,
): StudySheet | undefined {
  const targetSub = subchapterId ?? null;
  return sheets.find(
    (sheet) =>
      sheet.chapterId === chapterId &&
      (sheet.subchapterId ?? null) === targetSub,
  );
}

/**
 * Crée ou met à jour la fiche de synthèse d'un chapitre ou sous-chapitre
 * dans une transaction atomique et nettoie les médias devenus orphelins.
 */
export async function upsertStudySheet(input: {
  id?: string;
  chapterId: string;
  subchapterId?: string | null;
  title: string;
  contentMarkdown: string;
  existingMediaIds: string[];
  newMedia?: MediaItem[];
}): Promise<StudySheet> {
  const normalizedSubId = input.subchapterId ?? null;
  const newMediaList = input.newMedia ?? [];

  const finalMediaIds: string[] = [];
  const seenMediaIds = new Set<string>();
  for (const id of [
    ...input.existingMediaIds,
    ...newMediaList.map((item) => item.id),
  ]) {
    const trimmed = id.trim();
    if (trimmed.length > 0 && !seenMediaIds.has(trimmed)) {
      seenMediaIds.add(trimmed);
      finalMediaIds.push(trimmed);
    }
  }

  if (input.contentMarkdown.trim().length === 0 && finalMediaIds.length === 0) {
    throw new StudySheetError(
      'La fiche doit contenir du texte ou au moins une image.',
    );
  }

  return db.transaction(
    'rw',
    [db.hierarchyNodes, db.cards, db.studySheets, db.media],
    async () => {
      const chapter = await db.hierarchyNodes.get(input.chapterId);
      if (!chapter || chapter.type !== 'chapter') {
        throw new StudySheetError('Chapitre introuvable.');
      }

      let targetNode = chapter;
      if (normalizedSubId !== null) {
        const subchapter = await db.hierarchyNodes.get(normalizedSubId);
        if (
          !subchapter ||
          subchapter.type !== 'subchapter' ||
          subchapter.parentId !== input.chapterId
        ) {
          throw new StudySheetError(
            'Le sous-chapitre ne correspond pas au chapitre sélectionné.',
          );
        }
        targetNode = subchapter;
      }

      let existing: StudySheet | undefined;
      if (input.id !== undefined) {
        existing = await db.studySheets.get(input.id);
      } else {
        const allSheets = await db.studySheets.toArray();
        existing = findSheetForNode(
          allSheets,
          input.chapterId,
          normalizedSubId,
        );
      }

      const removedMediaIds = (existing?.mediaIds ?? []).filter(
        (mediaId) => !seenMediaIds.has(mediaId),
      );

      if (newMediaList.length > 0) {
        await db.media.bulkPut(newMediaList);
      }

      const sheet: StudySheet = {
        id: existing?.id ?? input.id ?? newId(),
        chapterId: input.chapterId,
        subchapterId: normalizedSubId,
        title: input.title.trim() || targetNode.name,
        contentMarkdown: input.contentMarkdown,
        mediaIds: finalMediaIds,
        updatedAt: nowIso(),
      };

      await db.studySheets.put(sheet);

      if (removedMediaIds.length > 0) {
        await deleteOrphanMediaInTx(removedMediaIds);
      }

      return sheet;
    },
  );
}

/**
 * Supprime une fiche de synthèse et nettoie ses médias devenus orphelins.
 */
export async function deleteStudySheet(id: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.cards, db.studySheets, db.media],
    async () => {
      const existing = await db.studySheets.get(id);
      if (!existing) {
        throw new StudySheetError('Fiche de synthèse introuvable.');
      }
      await db.studySheets.delete(id);
      if (existing.mediaIds.length > 0) {
        await deleteOrphanMediaInTx(existing.mediaIds);
      }
    },
  );
}
