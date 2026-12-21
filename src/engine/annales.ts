import type { Card, HierarchyNode } from '../types';
import { getAncestors } from './hierarchy';
import type { NodeIndex } from './hierarchy';

const ANNALE_TAG_REGEX = /^annales?(?:\b|\s|$)/i;
const YEAR_REGEX = /\b(19|20)\d{2}\b/;

/**
 * Indique si un tag correspond à une annale (ex. "Annale", "Annale 2025", "annales 2024").
 */
export function isAnnaleTag(tag: string): boolean {
  return ANNALE_TAG_REGEX.test(tag.trim());
}

/**
 * Extrait l'année à 4 chiffres d'un tag d'annale valide, ou `null` si absente / tag non-annale.
 */
export function extractAnnaleYear(tag: string): string | null {
  if (!isAnnaleTag(tag)) {
    return null;
  }
  const match = YEAR_REGEX.exec(tag);
  return match ? match[0] : null;
}

/**
 * Indique si une carte possède au moins un tag d'annale.
 */
export function isAnnaleCard(card: Pick<Card, 'tags'>): boolean {
  return card.tags.some(isAnnaleTag);
}

/**
 * Retourne les années uniques extraites des tags d'annale d'une carte, triées par ordre décroissant.
 */
export function getCardAnnaleYears(card: Pick<Card, 'tags'>): string[] {
  const years = new Set<string>();
  for (const tag of card.tags) {
    const year = extractAnnaleYear(tag);
    if (year !== null) {
      years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

/**
 * Compte les cartes d'annales par nœud hiérarchique (du sous-chapitre jusqu'à l'année).
 * Par défaut `includeArchived = false` ; les cartes en pause (`seenInClass: false`) non archivées sont comptées.
 */
export function countAnnalesByNode(
  cards: Card[],
  index: NodeIndex,
  options?: { includeArchived?: boolean },
): Map<string, number> {
  const includeArchived = options?.includeArchived ?? false;
  const counts = new Map<string, number>();

  for (const card of cards) {
    if (!isAnnaleCard(card)) continue;

    const chapter = index.byId.get(card.chapterId);
    if (!chapter) continue;

    let sub: HierarchyNode | undefined;
    if (card.subchapterId !== undefined && card.subchapterId !== null) {
      sub = index.byId.get(card.subchapterId);
      if (!sub) continue;
    }

    const chain: HierarchyNode[] = [...getAncestors(index, chapter.id), chapter];
    if (sub) {
      chain.push(sub);
    }

    if (!includeArchived && chain.some((node) => node.archived === true)) {
      continue;
    }

    for (const node of chain) {
      counts.set(node.id, (counts.get(node.id) ?? 0) + 1);
    }
  }

  return counts;
}

/**
 * Retourne la liste dédoublonnée des années d'annales disponibles, triées par ordre décroissant.
 */
export function getAvailableAnnaleYears(cards: Card[]): string[] {
  const years = new Set<string>();
  for (const card of cards) {
    for (const year of getCardAnnaleYears(card)) {
      years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}
