import type {
  AppSettings,
  Card,
  CardProgress,
  CardType,
  HierarchyNode,
  NodeType,
} from '../types';
import { countAnnalesByNode, getCardAnnaleYears, isAnnaleCard } from './annales';
import {
  countIntroducedToday,
  isDueToday,
  isOverdue,
} from './fsrs';
import {
  type NodeIndex,
  getAncestors,
  getChildren,
  isCardEligible,
} from './hierarchy';

export interface DailyQueueResult {
  queue: Card[];
  dueCards: Card[];
  overdueCards: Card[];
  newCards: Card[];
  totalAvailableNew: number;
  remainingGlobalNewCap: number;
}

export interface ScopeOption {
  id: string | null;
  label: string;
  depth: number;
  type: NodeType | 'all';
}

function getCardNodeChain(
  card: Pick<Card, 'chapterId' | 'subchapterId'>,
  index: NodeIndex,
): HierarchyNode[] | null {
  const chapter = index.byId.get(card.chapterId);
  if (!chapter) return null;

  let sub: HierarchyNode | undefined;
  if (card.subchapterId !== undefined && card.subchapterId !== null) {
    sub = index.byId.get(card.subchapterId);
    if (!sub) return null;
  }

  const chain: HierarchyNode[] = [...getAncestors(index, chapter.id), chapter];
  if (sub) {
    chain.push(sub);
  }
  return chain;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareCardsByHierarchyOrder(
  a: Card,
  b: Card,
  index: NodeIndex,
): number {
  const chainA = getCardNodeChain(a, index) ?? [];
  const chainB = getCardNodeChain(b, index) ?? [];
  const minLen = Math.min(chainA.length, chainB.length);

  for (let i = 0; i < minLen; i += 1) {
    const orderDiff = chainA[i].order - chainB[i].order;
    if (orderDiff !== 0) return orderDiff;
  }

  if (chainA.length !== chainB.length) {
    return chainA.length - chainB.length;
  }

  const createdDiff = compareStrings(a.createdAt, b.createdAt);
  if (createdDiff !== 0) return createdDiff;

  return compareStrings(a.id, b.id);
}

function shuffleCards(cards: Card[], rng: () => number): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeTagFilter(tags: string[]): Set<string> {
  return new Set(
    tags.map((tag) => tag.trim().toLowerCase()).filter((tag) => tag.length > 0),
  );
}

function cardHasAnyTag(card: Card, normalizedTags: Set<string>): boolean {
  if (normalizedTags.size === 0) return true;
  return card.tags.some((tag) => normalizedTags.has(tag.trim().toLowerCase()));
}

/**
 * Retourne l'identifiant de la matière ancêtre d'une carte, ou `null` si introuvable.
 */
export function getCardSubjectId(
  card: Pick<Card, 'chapterId'>,
  index: NodeIndex,
): string | null {
  const chapter = index.byId.get(card.chapterId);
  if (!chapter) return null;
  if (chapter.type === 'subject') return chapter.id;

  const subject = getAncestors(index, chapter.id).find(
    (node) => node.type === 'subject',
  );
  return subject?.id ?? null;
}

/**
 * Indique si la carte appartient à un chapitre, sous-chapitre ou ancêtre archivé (ou manquant).
 */
export function isCardArchived(
  card: Pick<Card, 'chapterId' | 'subchapterId'>,
  index: NodeIndex,
): boolean {
  const chain = getCardNodeChain(card, index);
  if (!chain) return true;
  return chain.some((node) => node.archived === true);
}

/**
 * Indique si une carte relève du périmètre `scopeNodeId` (`null` = tout le programme).
 */
export function isCardInScope(
  card: Pick<Card, 'chapterId' | 'subchapterId'>,
  scopeNodeId: string | null,
  index: NodeIndex,
): boolean {
  if (scopeNodeId === null) return true;
  if (card.subchapterId === scopeNodeId || card.chapterId === scopeNodeId) {
    return true;
  }

  const chapter = index.byId.get(card.chapterId);
  if (!chapter) return false;

  return getAncestors(index, chapter.id).some((node) => node.id === scopeNodeId);
}

/**
 * Construit la liste ordonnée des périmètres sélectionnables (nœuds non archivés uniquement).
 */
export function buildScopeOptions(index: NodeIndex): ScopeOption[] {
  const options: ScopeOption[] = [
    { id: null, label: 'Tout le programme', depth: 0, type: 'all' },
  ];

  const visit = (parentId: string | null, depth: number): void => {
    for (const node of getChildren(index, parentId)) {
      if (node.archived === true) continue;
      options.push({
        id: node.id,
        label: node.name,
        depth,
        type: node.type,
      });
      visit(node.id, depth + 1);
    }
  };

  visit(null, 0);
  return options;
}

/**
 * Construit la file quotidienne FSRS : cartes dues triées par échéance puis nouvelles cartes
 * plafonnées globalement et par matière selon `firstReviewedAt` du jour sur toute la base.
 */
export function buildDailyQueue(params: {
  cards: Card[];
  progressMap: Map<string, CardProgress>;
  index: NodeIndex;
  settings: AppSettings;
  scopeNodeId: string | null;
  now: Date;
}): DailyQueueResult {
  const { cards, progressMap, index, settings, scopeNodeId, now } = params;

  const cardsById = new Map<string, Card>();
  for (const card of cards) {
    cardsById.set(card.id, card);
  }

  // Décompte global et par matière sur TOUTE la base (indépendant du périmètre choisi).
  const { global: globalUsed, bySubject: subjectUsed } = countIntroducedToday(
    Array.from(progressMap.values()),
    cardsById,
    index,
    now,
  );
  const remainingGlobalNewCap = Math.max(
    0,
    settings.dailyNewCardLimit - globalUsed,
  );

  const dueCards: Card[] = [];
  const allNewInScope: Card[] = [];

  for (const card of cards) {
    if (!isCardEligible(card, index)) continue;
    if (!isCardInScope(card, scopeNodeId, index)) continue;

    const progress = progressMap.get(card.id);
    if (!progress) {
      allNewInScope.push(card);
    } else if (isDueToday(progress, now)) {
      dueCards.push(card);
    }
  }

  dueCards.sort((a, b) => {
    const progA = progressMap.get(a.id)!;
    const progB = progressMap.get(b.id)!;
    const timeDiff = new Date(progA.due).getTime() - new Date(progB.due).getTime();
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    const isoDiff = compareStrings(progA.due, progB.due);
    if (isoDiff !== 0) return isoDiff;
    return compareStrings(a.id, b.id);
  });

  const overdueCards = dueCards.filter((card) =>
    isOverdue(progressMap.get(card.id)!, now),
  );

  allNewInScope.sort((a, b) => compareCardsByHierarchyOrder(a, b, index));

  const newCards: Card[] = [];
  let globalRemaining = remainingGlobalNewCap;
  const usedBySubject = new Map(subjectUsed);

  for (const card of allNewInScope) {
    if (globalRemaining <= 0) break;

    const subjectId = getCardSubjectId(card, index);
    if (subjectId !== null) {
      const subjectCap =
        settings.subjectNewCardLimits[subjectId] ?? settings.dailyNewCardLimit;
      const usedInSubject = usedBySubject.get(subjectId) ?? 0;
      if (usedInSubject >= subjectCap) {
        continue;
      }
      usedBySubject.set(subjectId, usedInSubject + 1);
    }

    globalRemaining -= 1;
    newCards.push(card);
  }

  return {
    queue: [...dueCards, ...newCards],
    dueCards,
    overdueCards,
    newCards,
    totalAvailableNew: allNewInScope.length,
    remainingGlobalNewCap,
  };
}

/**
 * Construit la file d'un examen blanc (QCM/QCS hors archivés, filtrage annales/années et mélange).
 */
export function buildExamQueue(params: {
  cards: Card[];
  index: NodeIndex;
  scopeNodeId: string | null;
  annalesOnly: boolean;
  annaleYears: string[];
  questionCount: number | null;
  includePaused?: boolean;
  rng?: () => number;
}): Card[] {
  const {
    cards,
    index,
    scopeNodeId,
    annalesOnly,
    annaleYears,
    questionCount,
    includePaused = false,
    rng = Math.random,
  } = params;

  const yearFilter = new Set(annaleYears);

  const filtered = cards.filter((card) => {
    if (card.type !== 'qcm' && card.type !== 'qcs') return false;
    if (isCardArchived(card, index)) return false;
    if (!includePaused && !isCardEligible(card, index)) return false;
    if (!isCardInScope(card, scopeNodeId, index)) return false;
    if (annalesOnly && !isAnnaleCard(card)) return false;
    if (yearFilter.size > 0) {
      const cardYears = getCardAnnaleYears(card);
      if (!cardYears.some((year) => yearFilter.has(year))) return false;
    }
    return true;
  });

  const shuffled = shuffleCards(filtered, rng);
  if (questionCount !== null && questionCount >= 0) {
    return shuffled.slice(0, questionCount);
  }
  return shuffled;
}

/**
 * Construit la file d'une révision ciblée avec filtres combinables (tags, Points faibles, Tombé X×, formats).
 */
export function buildTargetedQueue(params: {
  cards: Card[];
  progressMap: Map<string, CardProgress>;
  index: NodeIndex;
  scopeNodeId: string | null;
  tags: string[];
  weakPointsOnly: boolean;
  highYieldOnly: boolean;
  types: CardType[];
  includePaused?: boolean;
  shuffle?: boolean;
  rng?: () => number;
}): Card[] {
  const {
    cards,
    progressMap,
    index,
    scopeNodeId,
    tags,
    weakPointsOnly,
    highYieldOnly,
    types,
    includePaused = false,
    shuffle = false,
    rng = Math.random,
  } = params;

  const normalizedTags = normalizeTagFilter(tags);
  const typeFilter = new Set(types);
  const annaleCounts = highYieldOnly ? countAnnalesByNode(cards, index) : null;

  const filtered = cards.filter((card) => {
    if (isCardArchived(card, index)) return false;
    if (!includePaused && !isCardEligible(card, index)) return false;
    if (!isCardInScope(card, scopeNodeId, index)) return false;
    if (!cardHasAnyTag(card, normalizedTags)) return false;
    if (weakPointsOnly && progressMap.get(card.id)?.isWeakPoint !== true) {
      return false;
    }
    if (highYieldOnly) {
      const chapterAnnales = annaleCounts?.get(card.chapterId) ?? 0;
      if (!isAnnaleCard(card) && chapterAnnales <= 0) {
        return false;
      }
    }
    if (typeFilter.size > 0 && !typeFilter.has(card.type)) {
      return false;
    }
    return true;
  });

  if (shuffle) {
    return shuffleCards(filtered, rng);
  }

  if (highYieldOnly && annaleCounts) {
    return [...filtered].sort((a, b) => {
      const countDiff =
        (annaleCounts.get(b.chapterId) ?? 0) -
        (annaleCounts.get(a.chapterId) ?? 0);
      if (countDiff !== 0) return countDiff;

      const annaleDiff =
        (isAnnaleCard(b) ? 1 : 0) - (isAnnaleCard(a) ? 1 : 0);
      if (annaleDiff !== 0) return annaleDiff;

      return compareCardsByHierarchyOrder(a, b, index);
    });
  }

  return [...filtered].sort((a, b) => compareCardsByHierarchyOrder(a, b, index));
}

/**
 * Construit la file des exercices de résolution guidée (`type === 'guided'`).
 */
export function buildGuidedQueue(params: {
  cards: Card[];
  index: NodeIndex;
  scopeNodeId: string | null;
  tags: string[];
  includePaused?: boolean;
}): Card[] {
  const { cards, index, scopeNodeId, tags, includePaused = false } = params;
  const normalizedTags = normalizeTagFilter(tags);

  return cards
    .filter((card) => {
      if (card.type !== 'guided') return false;
      if (isCardArchived(card, index)) return false;
      if (!includePaused && !isCardEligible(card, index)) return false;
      if (!isCardInScope(card, scopeNodeId, index)) return false;
      if (!cardHasAnyTag(card, normalizedTags)) return false;
      return true;
    })
    .sort((a, b) => compareCardsByHierarchyOrder(a, b, index));
}
