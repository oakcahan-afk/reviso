import { CardError } from '../engine/cardValidation';
import { nowIso } from '../lib/ids';
import type { Card } from '../types';
import { db } from './database';

export interface TagSummary {
  tag: string;
  count: number;
}

const RESERVED_TAG_KEYS = new Set(['points faibles', 'sangsue']);

function deduplicateTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function stringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function buildTagUpdatedCard(
  card: Card,
  nextTags: string[],
  timestamp: string,
): Card {
  const updated: Card = {
    ...card,
    tags: nextTags,
    updatedAt: timestamp,
  };
  if (card.isOfficial || card.sourceDeckId) {
    updated.locallyModified = true;
  }
  return updated;
}

/**
 * Liste tous les tags utilisés sur les cartes, agrégés sans sensibilité à la casse
 * et triés par fréquence décroissante puis par ordre alphabétique français.
 */
export async function listAllTags(): Promise<TagSummary[]> {
  const cards = await db.cards.toArray();
  const counts = new Map<string, { tag: string; count: number }>();

  for (const card of cards) {
    const seenOnCard = new Set<string>();
    for (const rawTag of card.tags) {
      const trimmed = rawTag.trim();
      if (trimmed.length === 0) continue;
      const key = trimmed.toLowerCase();
      if (RESERVED_TAG_KEYS.has(key) || seenOnCard.has(key)) continue;
      seenOnCard.add(key);

      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { tag: trimmed, count: 1 });
      }
    }
  }

  return [...counts.values()].sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'fr'),
  );
}

/**
 * Renomme ou fusionne un tag sur l'ensemble des cartes dans une transaction `rw`,
 * de manière insensible à la casse et sans créer de doublons.
 */
export async function renameOrMergeTag(
  fromTag: string,
  toTag: string,
): Promise<{ updatedCards: number; merged: boolean }> {
  const fromTrimmed = fromTag.trim();
  const toTrimmed = toTag.trim();

  if (fromTrimmed.length === 0 || toTrimmed.length === 0) {
    throw new CardError('Le nom du tag ne peut pas être vide.');
  }

  const fromKey = fromTrimmed.toLowerCase();
  const toKey = toTrimmed.toLowerCase();

  if (RESERVED_TAG_KEYS.has(fromKey) || RESERVED_TAG_KEYS.has(toKey)) {
    throw new CardError(
      'Le tag « Points faibles » est géré automatiquement par Reviso.',
    );
  }

  return db.transaction('rw', db.cards, async () => {
    const cards = await db.cards.toArray();
    const targetAlreadyExists =
      fromKey !== toKey &&
      cards.some((card) =>
        card.tags.some((t) => t.trim().toLowerCase() === toKey),
      );

    const timestamp = nowIso();
    const cardsToUpdate: Card[] = [];

    for (const card of cards) {
      const hasSource = card.tags.some(
        (t) => t.trim().toLowerCase() === fromKey,
      );
      if (!hasSource) continue;

      const replaced = card.tags.map((t) =>
        t.trim().toLowerCase() === fromKey ? toTrimmed : t,
      );
      const nextTags = deduplicateTags(replaced);

      if (!stringArraysEqual(card.tags, nextTags)) {
        cardsToUpdate.push(buildTagUpdatedCard(card, nextTags, timestamp));
      }
    }

    if (cardsToUpdate.length > 0) {
      await db.cards.bulkPut(cardsToUpdate);
    }

    return {
      updatedCards: cardsToUpdate.length,
      merged: targetAlreadyExists,
    };
  });
}

/**
 * Supprime globalement un tag (insensible à la casse) sur toutes les cartes
 * dans une transaction `rw` et retourne le nombre de cartes modifiées.
 */
export async function deleteTagGlobally(tag: string): Promise<number> {
  const trimmed = tag.trim();
  if (trimmed.length === 0) {
    return 0;
  }

  const targetKey = trimmed.toLowerCase();
  if (RESERVED_TAG_KEYS.has(targetKey)) {
    throw new CardError(
      'Le tag « Points faibles » est géré automatiquement par Reviso.',
    );
  }

  return db.transaction('rw', db.cards, async () => {
    const cards = await db.cards.toArray();
    const timestamp = nowIso();
    const cardsToUpdate: Card[] = [];

    for (const card of cards) {
      const nextTags = card.tags.filter(
        (t) => t.trim().toLowerCase() !== targetKey,
      );
      if (nextTags.length !== card.tags.length) {
        cardsToUpdate.push(buildTagUpdatedCard(card, nextTags, timestamp));
      }
    }

    if (cardsToUpdate.length > 0) {
      await db.cards.bulkPut(cardsToUpdate);
    }

    return cardsToUpdate.length;
  });
}
