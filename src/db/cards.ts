import {
  CardError,
  getCardMediaIds,
  validateAndNormalizeCardPayload,
  type CardPayload,
} from '../engine/cardValidation';
import { buildNodeIndex, getAncestors } from '../engine/hierarchy';
import { newId, nowIso } from '../lib/ids';
import type { Card, MediaItem } from '../types';
import { db } from './database';
import { deleteOrphanMediaInTx } from './media';
import { DEFAULT_SETTINGS } from './settings';

export { CardError };

export type CreateCardInput = Omit<
  Card,
  'id' | 'createdAt' | 'updatedAt' | 'seenInClass'
> & {
  seenInClass?: boolean;
  newMedia?: MediaItem[];
};

export type UpdateCardInput = Partial<
  Omit<Card, 'id' | 'createdAt' | 'updatedAt'>
> & {
  newMedia?: MediaItem[];
};

async function assertValidPlacement(
  chapterId: string,
  subchapterId: string | null | undefined,
): Promise<void> {
  const chapter = await db.hierarchyNodes.get(chapterId);
  if (!chapter || chapter.type !== 'chapter') {
    throw new CardError('Chapitre introuvable.');
  }

  if (subchapterId != null) {
    const sub = await db.hierarchyNodes.get(subchapterId);
    if (!sub || sub.type !== 'subchapter' || sub.parentId !== chapterId) {
      throw new CardError(
        'Le sous-chapitre ne correspond pas au chapitre sélectionné.',
      );
    }
  }
}

function pickReferencedMedia(
  newMedia: MediaItem[] | undefined,
  referencedIds: Set<string>,
): MediaItem[] {
  if (!newMedia || newMedia.length === 0 || referencedIds.size === 0) {
    return [];
  }
  const byId = new Map<string, MediaItem>();
  for (const item of newMedia) {
    if (referencedIds.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return [...byId.values()];
}

function applyOriginFields(
  target: Card,
  sourceDeckId: string | undefined,
  isOfficial: boolean | undefined,
  locallyModified: boolean | undefined,
): void {
  if (sourceDeckId !== undefined) {
    target.sourceDeckId = sourceDeckId;
  }
  if (isOfficial !== undefined) {
    target.isOfficial = isOfficial;
  }
  if (locallyModified !== undefined) {
    target.locallyModified = locallyModified;
  }
}

/**
 * Crée une carte dans une transaction unique en validant l'emplacement,
 * en stockant uniquement les nouveaux médias référencés et en incrémentant
 * `appSettings.cardsCreatedSinceBackup`.
 */
export async function createCard(input: CreateCardInput): Promise<Card> {
  const {
    newMedia,
    sourceDeckId,
    isOfficial,
    locallyModified,
    seenInClass,
    ...rest
  } = input;

  const normalized = validateAndNormalizeCardPayload({
    ...rest,
    seenInClass: seenInClass ?? true,
  });
  const referencedIds = new Set(getCardMediaIds(normalized));
  const usedNewMedia = pickReferencedMedia(newMedia, referencedIds);

  return db.transaction(
    'rw',
    [db.hierarchyNodes, db.cards, db.media, db.appSettings],
    async () => {
      await assertValidPlacement(normalized.chapterId, normalized.subchapterId);

      if (usedNewMedia.length > 0) {
        await db.media.bulkPut(usedNewMedia);
      }

      const timestamp = nowIso();
      const card: Card = {
        ...normalized,
        id: newId(),
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      applyOriginFields(card, sourceDeckId, isOfficial, locallyModified);

      await db.cards.add(card);

      const currentSettings =
        (await db.appSettings.get('settings')) ??
        structuredClone(DEFAULT_SETTINGS);
      await db.appSettings.put({
        ...currentSettings,
        id: 'settings',
        cardsCreatedSinceBackup: currentSettings.cardsCreatedSinceBackup + 1,
      });

      return card;
    },
  );
}

/**
 * Met à jour une carte dans une transaction unique :
 * normalise selon le format final, resynchronise les questions liées si le chapitre
 * change, force `locallyModified` pour les cartes officielles et nettoie les médias orphelins.
 */
export async function updateCard(
  id: string,
  patch: UpdateCardInput,
): Promise<Card> {
  const { newMedia, ...cardPatch } = patch;

  return db.transaction(
    'rw',
    [db.hierarchyNodes, db.cards, db.studySheets, db.questions, db.media],
    async () => {
      const existing = await db.cards.get(id);
      if (!existing) {
        throw new CardError('Carte introuvable.');
      }

      const mergedDraft: CardPayload = {
        chapterId: cardPatch.chapterId ?? existing.chapterId,
        subchapterId:
          cardPatch.subchapterId !== undefined
            ? cardPatch.subchapterId
            : existing.subchapterId,
        type: cardPatch.type ?? existing.type,
        seenInClass: cardPatch.seenInClass ?? existing.seenInClass,
        tags: cardPatch.tags ?? existing.tags,
        hint: cardPatch.hint !== undefined ? cardPatch.hint : existing.hint,
        explanation:
          cardPatch.explanation !== undefined
            ? cardPatch.explanation
            : existing.explanation,
        front: cardPatch.front !== undefined ? cardPatch.front : existing.front,
        back: cardPatch.back !== undefined ? cardPatch.back : existing.back,
        frontMediaIds:
          cardPatch.frontMediaIds !== undefined
            ? cardPatch.frontMediaIds
            : existing.frontMediaIds,
        backMediaIds:
          cardPatch.backMediaIds !== undefined
            ? cardPatch.backMediaIds
            : existing.backMediaIds,
        clozeText:
          cardPatch.clozeText !== undefined
            ? cardPatch.clozeText
            : existing.clozeText,
        options:
          cardPatch.options !== undefined ? cardPatch.options : existing.options,
        occlusionImageId:
          cardPatch.occlusionImageId !== undefined
            ? cardPatch.occlusionImageId
            : existing.occlusionImageId,
        occlusionRects:
          cardPatch.occlusionRects !== undefined
            ? cardPatch.occlusionRects
            : existing.occlusionRects,
        occlusionMode:
          cardPatch.occlusionMode !== undefined
            ? cardPatch.occlusionMode
            : existing.occlusionMode,
        guidedSteps:
          cardPatch.guidedSteps !== undefined
            ? cardPatch.guidedSteps
            : existing.guidedSteps,
      };

      const normalized = validateAndNormalizeCardPayload(mergedDraft);
      await assertValidPlacement(normalized.chapterId, normalized.subchapterId);

      const nextMediaIds = new Set(getCardMediaIds(normalized));
      const usedNewMedia = pickReferencedMedia(newMedia, nextMediaIds);
      if (usedNewMedia.length > 0) {
        await db.media.bulkPut(usedNewMedia);
      }

      const oldMediaIds = getCardMediaIds(existing);
      const removedMediaIds = oldMediaIds.filter(
        (mediaId) => !nextMediaIds.has(mediaId),
      );

      const nextSourceDeckId =
        cardPatch.sourceDeckId !== undefined
          ? cardPatch.sourceDeckId
          : existing.sourceDeckId;
      const nextIsOfficial =
        cardPatch.isOfficial !== undefined
          ? cardPatch.isOfficial
          : existing.isOfficial;
      const nextLocallyModified =
        existing.isOfficial || existing.sourceDeckId
          ? true
          : cardPatch.locallyModified !== undefined
            ? cardPatch.locallyModified
            : existing.locallyModified;

      const updated: Card = {
        ...normalized,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: nowIso(),
      };
      applyOriginFields(
        updated,
        nextSourceDeckId,
        nextIsOfficial,
        nextLocallyModified,
      );

      await db.cards.put(updated);

      if (updated.chapterId !== existing.chapterId) {
        const allNodes = await db.hierarchyNodes.toArray();
        const index = buildNodeIndex(allNodes);
        const subject = getAncestors(index, updated.chapterId).find(
          (node) => node.type === 'subject',
        );
        if (!subject) {
          throw new CardError(
            'Matière parente introuvable pour ce chapitre.',
          );
        }
        await db.questions.where('cardId').equals(id).modify({
          chapterId: updated.chapterId,
          subjectId: subject.id,
        });
      }

      if (removedMediaIds.length > 0) {
        await deleteOrphanMediaInTx(removedMediaIds);
      }

      return updated;
    },
  );
}

/**
 * Met à jour uniquement l'état « Vu en cours » d'une carte sans modifier `locallyModified`.
 */
export async function setCardSeenInClass(
  id: string,
  seenInClass: boolean,
): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const existing = await db.cards.get(id);
    if (!existing) {
      throw new CardError('Carte introuvable.');
    }
    await db.cards.update(id, { seenInClass, updatedAt: nowIso() });
  });
}

/**
 * Supprime une carte, sa progression, les questions liées et les médias devenus orphelins.
 */
export async function deleteCard(id: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.cards, db.cardProgress, db.studySheets, db.questions, db.media],
    async () => {
      const existing = await db.cards.get(id);
      if (!existing) {
        throw new CardError('Carte introuvable.');
      }
      const oldMediaIds = getCardMediaIds(existing);
      await db.cards.delete(id);
      await db.cardProgress.delete(id);
      await db.questions.where('cardId').equals(id).delete();
      if (oldMediaIds.length > 0) {
        await deleteOrphanMediaInTx(oldMediaIds);
      }
    },
  );
}
