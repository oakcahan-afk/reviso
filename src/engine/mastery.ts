import type { AppSettings, Card, CardProgress, HierarchyNode } from '../types';
import { countAnnalesByNode } from './annales';
import {
  getAncestors,
  getNodeEffectiveState,
  isCardEligible,
  type NodeIndex,
} from './hierarchy';
import {
  buildDailyQueue,
  buildTargetedQueue,
  isCardArchived,
  isCardInScope,
} from './sessionQueue';

export type MasteryLevel = 0 | 1 | 2 | 3 | 4;

export interface MasteryMeta {
  level: MasteryLevel;
  label: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export const MASTERY_LEVELS: readonly MasteryMeta[] = [
  {
    level: 0,
    label: 'Non vu',
    description: 'Non vu / Non commencé',
    badgeClass:
      'bg-neutral-900 text-white dark:bg-neutral-950 dark:border dark:border-neutral-600',
    dotClass: 'bg-neutral-900 dark:bg-neutral-200',
  },
  {
    level: 1,
    label: 'En difficulté',
    description: 'En difficulté',
    badgeClass: 'bg-red-600 text-white',
    dotClass: 'bg-red-600',
  },
  {
    level: 2,
    label: 'En cours',
    description: "En cours d'acquisition",
    badgeClass: 'bg-amber-500 text-white',
    dotClass: 'bg-amber-500',
  },
  {
    level: 3,
    label: 'Acquis',
    description: 'Acquis',
    badgeClass: 'bg-lime-500 text-neutral-950',
    dotClass: 'bg-lime-500',
  },
  {
    level: 4,
    label: 'Maîtrisé',
    description: 'Maîtrisé',
    badgeClass: 'bg-emerald-700 text-white',
    dotClass: 'bg-emerald-700',
  },
] as const;

export interface NodeMasteryStats {
  nodeId: string;
  level: MasteryLevel;
  autoLevel: MasteryLevel;
  isManual: boolean;
  lastReviewAt: string | null;
  totalPasses: number;
  successRate: number | null;
  totalCards: number;
  reviewedCards: number;
  annaleCount: number;
}

export interface HighYieldChapter {
  chapter: HierarchyNode;
  subject: HierarchyNode | null;
  annaleCount: number;
  mastery: NodeMasteryStats;
  dailyCardIds: string[];
  eligibleCardIds: string[];
}

/**
 * Sélectionne les cartes actives d'un chapitre ou sous-chapitre pour le calcul de maîtrise.
 * Exclut les cartes archivées et les sous-chapitres mis en pause, mais conserve les cartes
 * `seenInClass` d'un chapitre mis en pause afin de ne pas effacer son historique.
 */
export function getNodeCardsForMastery(
  node: HierarchyNode,
  cards: Card[],
  index: NodeIndex,
): Card[] {
  if (node.type === 'subchapter') {
    return cards.filter(
      (card) =>
        card.subchapterId === node.id &&
        card.seenInClass &&
        !isCardArchived(card, index),
    );
  }

  if (node.type === 'chapter') {
    return cards.filter((card) => {
      if (card.chapterId !== node.id || !card.seenInClass) return false;
      if (isCardArchived(card, index)) return false;
      if (card.subchapterId !== undefined && card.subchapterId !== null) {
        const sub = index.byId.get(card.subchapterId);
        if (!sub || !sub.seenInClass) return false;
      }
      return true;
    });
  }

  return cards.filter((card) => {
    if (!card.seenInClass) return false;
    if (isCardArchived(card, index)) return false;
    if (!isCardInScope(card, node.id, index)) return false;
    if (card.subchapterId !== undefined && card.subchapterId !== null) {
      const sub = index.byId.get(card.subchapterId);
      if (!sub || !sub.seenInClass) return false;
    }
    return true;
  });
}

/**
 * Calcule le niveau de maîtrise automatique (0–4) à partir du taux de réussite,
 * de la stabilité FSRS moyenne et de la couverture des cartes actives.
 */
export function computeAutoMastery(
  cards: Card[],
  progressMap: Map<string, CardProgress>,
): MasteryLevel {
  if (cards.length === 0) return 0;

  let reviewedCount = 0;
  let totalAttempts = 0;
  let correctAttempts = 0;
  let stabilitySum = 0;

  for (const card of cards) {
    const progress = progressMap.get(card.id);
    if (!progress || progress.totalAttempts <= 0) continue;
    reviewedCount += 1;
    totalAttempts += progress.totalAttempts;
    correctAttempts += progress.correctAttempts;
    stabilitySum += progress.stability;
  }

  if (reviewedCount === 0 || totalAttempts === 0) return 0;

  const successRate = correctAttempts / totalAttempts;
  const avgStability = stabilitySum / reviewedCount;
  const coverage = reviewedCount / cards.length;

  if (successRate >= 0.85 && avgStability >= 14 && coverage >= 0.8) {
    return 4;
  }
  if (successRate >= 0.75 && avgStability >= 5 && coverage >= 0.6) {
    return 3;
  }
  if (successRate >= 0.5) {
    return 2;
  }
  return 1;
}

/**
 * Calcule les statistiques complètes de maîtrise hybride (auto + forçage manuel) d'un nœud.
 */
export function computeNodeMastery(
  node: HierarchyNode,
  cards: Card[],
  progressMap: Map<string, CardProgress>,
  index: NodeIndex,
  annaleCounts: Map<string, number>,
): NodeMasteryStats {
  const nodeCards = getNodeCardsForMastery(node, cards, index);
  const autoLevel = computeAutoMastery(nodeCards, progressMap);
  const isManual =
    node.manualMastery !== null && node.manualMastery !== undefined;
  const level: MasteryLevel = isManual ? node.manualMastery! : autoLevel;

  let reviewedCards = 0;
  let totalPasses = 0;
  let correctAttempts = 0;
  let lastReviewAt: string | null = null;
  let lastReviewMs = -Infinity;

  for (const card of nodeCards) {
    const progress = progressMap.get(card.id);
    if (!progress || progress.totalAttempts <= 0) continue;

    reviewedCards += 1;
    totalPasses += progress.totalAttempts;
    correctAttempts += progress.correctAttempts;

    if (progress.last_review) {
      const ms = new Date(progress.last_review).getTime();
      if (!Number.isNaN(ms) && ms > lastReviewMs) {
        lastReviewMs = ms;
        lastReviewAt = progress.last_review;
      } else if (lastReviewAt === null && Number.isNaN(ms)) {
        lastReviewAt = progress.last_review;
      }
    }
  }

  return {
    nodeId: node.id,
    level,
    autoLevel,
    isManual,
    lastReviewAt,
    totalPasses,
    successRate: totalPasses > 0 ? correctAttempts / totalPasses : null,
    totalCards: nodeCards.length,
    reviewedCards,
    annaleCount: annaleCounts.get(node.id) ?? 0,
  };
}

/**
 * Classe les chapitres actifs vus en cours à haut rendement :
 * présence d'annales (`annaleCount > 0`) et faible maîtrise (`level <= 2`).
 */
export function computeHighYieldChapters(params: {
  index: NodeIndex;
  cards: Card[];
  progressMap: Map<string, CardProgress>;
  settings: AppSettings;
  now: Date;
  limit?: number;
}): HighYieldChapter[] {
  const { index, cards, progressMap, settings, now, limit = 5 } = params;
  if (limit <= 0) return [];

  const annaleCounts = countAnnalesByNode(cards, index);
  const candidates: Array<{ chapter: HierarchyNode; mastery: NodeMasteryStats }> =
    [];

  for (const node of index.byId.values()) {
    if (node.type !== 'chapter') continue;
    if (!node.seenInClass) continue;

    const state = getNodeEffectiveState(index, node.id);
    if (state.archived || state.archivedInherited) continue;

    const mastery = computeNodeMastery(
      node,
      cards,
      progressMap,
      index,
      annaleCounts,
    );
    if (mastery.annaleCount <= 0 || mastery.level > 2) continue;

    candidates.push({ chapter: node, mastery });
  }

  candidates.sort((a, b) => {
    const scoreA = a.mastery.annaleCount * (3 - a.mastery.level);
    const scoreB = b.mastery.annaleCount * (3 - b.mastery.level);
    if (scoreB !== scoreA) return scoreB - scoreA;

    if (b.mastery.annaleCount !== a.mastery.annaleCount) {
      return b.mastery.annaleCount - a.mastery.annaleCount;
    }
    if (a.mastery.level !== b.mastery.level) {
      return a.mastery.level - b.mastery.level;
    }
    return a.chapter.name.localeCompare(b.chapter.name, 'fr');
  });

  return candidates.slice(0, limit).map(({ chapter, mastery }) => {
    const subject =
      getAncestors(index, chapter.id).find((n) => n.type === 'subject') ?? null;

    const dailyQueue = buildDailyQueue({
      cards,
      progressMap,
      index,
      settings,
      scopeNodeId: chapter.id,
      now,
    });

    const eligibleCards = buildTargetedQueue({
      cards,
      progressMap,
      index,
      scopeNodeId: chapter.id,
      tags: [],
      weakPointsOnly: false,
      highYieldOnly: false,
      types: [],
    }).filter((card) => isCardEligible(card, index));

    return {
      chapter,
      subject,
      annaleCount: mastery.annaleCount,
      mastery,
      dailyCardIds: dailyQueue.queue.map((c) => c.id),
      eligibleCardIds: eligibleCards.map((c) => c.id),
    };
  });
}
