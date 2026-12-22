import { newId, nowIso } from '../lib/ids';
import type {
  Card,
  CardType,
  HierarchyNode,
  MediaItem,
  NodeType,
  StudySheet,
} from '../types';
import { getCardMediaIds } from './cardValidation';
import type {
  ExportedHierarchyNode,
  NodePathSpec,
  NormalizedImportBundle,
} from './deckSchema';

export type ConflictStrategy = 'update' | 'skip' | 'ask';
export type ConflictResolution = 'keep_local' | 'use_incoming';

export interface CardConflict {
  cardId: string;
  existing: Card;
  incoming: Card;
}

export interface SheetConflict {
  key: string;
  existing: StudySheet;
  incoming: StudySheet;
}

export interface DeckMergePlan {
  nodesToCreate: HierarchyNode[];
  cardsToCreate: Card[];
  cardsToUpdate: Array<{ existing: Card; incoming: Card }>;
  cardsSkipped: number;
  conflicts: CardConflict[];
  sheetsToCreate: StudySheet[];
  sheetsToUpdate: Array<{ existing: StudySheet; incoming: StudySheet }>;
  sheetsSkipped: number;
  sheetConflicts: SheetConflict[];
  mediaToUpsert: MediaItem[];
  countsByType: Record<CardType, number>;
  warnings: string[];
  errors: string[];
}

const NODE_TYPE_RANK: Record<NodeType, number> = {
  year: 0,
  semester: 1,
  subject: 2,
  chapter: 3,
  subchapter: 4,
};

function normText(value?: string | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normStringList(values?: string[]): string[] {
  if (!values || values.length === 0) return [];
  return values.map((v) => v.trim()).filter((v) => v.length > 0);
}

function stringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function optionsEqual(a: Card['options'], b: Card['options']): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    const optA = listA[i];
    const optB = listB[i];
    if (
      optA.id.trim() !== optB.id.trim() ||
      optA.text.trim() !== optB.text.trim() ||
      Boolean(optA.isCorrect) !== Boolean(optB.isCorrect) ||
      normText(optA.explanation) !== normText(optB.explanation)
    ) {
      return false;
    }
  }
  return true;
}

function rectsEqual(
  a: Card['occlusionRects'],
  b: Card['occlusionRects'],
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    const rectA = listA[i];
    const rectB = listB[i];
    if (
      rectA.id.trim() !== rectB.id.trim() ||
      rectA.x !== rectB.x ||
      rectA.y !== rectB.y ||
      rectA.width !== rectB.width ||
      rectA.height !== rectB.height ||
      normText(rectA.label) !== normText(rectB.label)
    ) {
      return false;
    }
  }
  return true;
}

function stepsEqual(a: Card['guidedSteps'], b: Card['guidedSteps']): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    const stepA = listA[i];
    const stepB = listB[i];
    if (
      stepA.id.trim() !== stepB.id.trim() ||
      stepA.order !== stepB.order ||
      stepA.prompt.trim() !== stepB.prompt.trim() ||
      stepA.solution.trim() !== stepB.solution.trim()
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Compare le contenu pédagogique effectif de deux cartes (hors métadonnées
 * locales comme `seenInClass`, `chapterId`, `createdAt`, `locallyModified`).
 */
export function areCardsContentEqual(a: Card, b: Card): boolean {
  if (a.type !== b.type) return false;
  if (normText(a.front) !== normText(b.front)) return false;
  if (normText(a.back) !== normText(b.back)) return false;
  if (normText(a.clozeText) !== normText(b.clozeText)) return false;
  if (normText(a.hint) !== normText(b.hint)) return false;
  if (normText(a.explanation) !== normText(b.explanation)) return false;
  if (normText(a.occlusionImageId) !== normText(b.occlusionImageId)) {
    return false;
  }

  if (a.type === 'occlusion') {
    const modeA = a.occlusionMode ?? 'one_by_one';
    const modeB = b.occlusionMode ?? 'one_by_one';
    if (modeA !== modeB) return false;
  }

  if (
    !stringArraysEqual(
      normStringList(a.frontMediaIds),
      normStringList(b.frontMediaIds),
    )
  ) {
    return false;
  }
  if (
    !stringArraysEqual(
      normStringList(a.backMediaIds),
      normStringList(b.backMediaIds),
    )
  ) {
    return false;
  }
  if (!stringArraysEqual(normStringList(a.tags), normStringList(b.tags))) {
    return false;
  }

  if (!optionsEqual(a.options, b.options)) return false;
  if (!rectsEqual(a.occlusionRects, b.occlusionRects)) return false;
  if (!stepsEqual(a.guidedSteps, b.guidedSteps)) return false;

  return true;
}

/**
 * Compare le contenu effectif de deux fiches de synthèse (`title`, `contentMarkdown`, `mediaIds`).
 */
export function areSheetsContentEqual(a: StudySheet, b: StudySheet): boolean {
  return (
    a.title.trim() === b.title.trim() &&
    a.contentMarkdown.trim() === b.contentMarkdown.trim() &&
    stringArraysEqual(normStringList(a.mediaIds), normStringList(b.mediaIds))
  );
}

function makeNodeLookupKey(
  parentId: string | null,
  type: NodeType,
  name: string,
): string {
  return `${parentId ?? ''}::${type}::${name.trim().toLowerCase()}`;
}

function makeSheetNodeKey(
  chapterId: string,
  subchapterId?: string | null,
): string {
  return `${chapterId}::${subchapterId ?? ''}`;
}

function sortNodesTopologically(
  nodes: ExportedHierarchyNode[],
): ExportedHierarchyNode[] {
  const sortedBase = [...nodes].sort(
    (a, b) => NODE_TYPE_RANK[a.type] - NODE_TYPE_RANK[b.type] || a.order - b.order,
  );
  const bundleIds = new Set(sortedBase.map((n) => n.id));
  const processed = new Set<string>();
  const result: ExportedHierarchyNode[] = [];
  let remaining = sortedBase;

  while (remaining.length > 0) {
    const nextRemaining: ExportedHierarchyNode[] = [];
    let progressed = false;

    for (const node of remaining) {
      const parentReady =
        node.parentId === null ||
        !bundleIds.has(node.parentId) ||
        processed.has(node.parentId);
      if (parentReady) {
        result.push(node);
        processed.add(node.id);
        progressed = true;
      } else {
        nextRemaining.push(node);
      }
    }

    if (!progressed) {
      // Repli déterministe si un cycle ou parent manquant est présent dans le lot
      result.push(...nextRemaining);
      break;
    }

    remaining = nextRemaining;
  }

  return result;
}

/**
 * Calcule un plan pur de fusion par UUID pour un paquet importé (Reviso JSON ou IA)
 * sans aucune écriture en base de données.
 */
export function planDeckMerge(params: {
  bundle: NormalizedImportBundle;
  existingNodes: HierarchyNode[];
  existingCards: Card[];
  existingSheets: StudySheet[];
  strategy: ConflictStrategy;
  fallbackChapterId?: string | null;
  fallbackSubchapterId?: string | null;
  nowIsoStr?: string;
}): DeckMergePlan {
  const nowStr = params.nowIsoStr ?? nowIso();
  const warnings = [...params.bundle.warnings];
  const errors: string[] = [];
  let missingDestinationReported = false;

  const reportMissingDestination = (): void => {
    if (!missingDestinationReported) {
      errors.push('Veuillez sélectionner un chapitre de destination.');
      missingDestinationReported = true;
    }
  };

  const nodesToCreate: HierarchyNode[] = [];
  const allNodesById = new Map<string, HierarchyNode>();
  const nodeByKey = new Map<string, HierarchyNode>();
  const maxOrderByParent = new Map<string | null, number>();

  const registerNode = (node: HierarchyNode): void => {
    allNodesById.set(node.id, node);
    const key = makeNodeLookupKey(node.parentId, node.type, node.name);
    if (!nodeByKey.has(key)) {
      nodeByKey.set(key, node);
    }
    const prevMax = maxOrderByParent.get(node.parentId);
    if (prevMax === undefined || node.order > prevMax) {
      maxOrderByParent.set(node.parentId, node.order);
    }
  };

  for (const node of params.existingNodes) {
    registerNode(node);
  }

  const nextOrderForParent = (parentId: string | null): number => {
    const prevMax = maxOrderByParent.get(parentId);
    const nextOrder = prevMax === undefined ? 0 : prevMax + 1;
    maxOrderByParent.set(parentId, nextOrder);
    return nextOrder;
  };

  // 1. Résolution topologique des nœuds d'un paquet Reviso
  const nodeIdMap = new Map<string, string>();
  const orderedBundleNodes = sortNodesTopologically(params.bundle.hierarchyNodes);

  for (const inc of orderedBundleNodes) {
    const resolvedParentId =
      inc.parentId === null ? null : (nodeIdMap.get(inc.parentId) ?? inc.parentId);

    const matchById = allNodesById.get(inc.id);
    if (matchById && matchById.type === inc.type) {
      nodeIdMap.set(inc.id, matchById.id);
      continue;
    }

    const matchByKey = nodeByKey.get(
      makeNodeLookupKey(resolvedParentId, inc.type, inc.name),
    );
    if (matchByKey) {
      nodeIdMap.set(inc.id, matchByKey.id);
      continue;
    }

    const targetId = allNodesById.has(inc.id) ? newId() : inc.id;
    const created: HierarchyNode = {
      id: targetId,
      parentId: resolvedParentId,
      type: inc.type,
      name: inc.name.trim(),
      order: nextOrderForParent(resolvedParentId),
      seenInClass: true,
      ...(inc.color !== undefined ? { color: inc.color } : {}),
      ...(inc.archived !== undefined ? { archived: inc.archived } : {}),
      ...(inc.examDate !== undefined ? { examDate: inc.examDate } : {}),
      ...(inc.customGradingScale !== undefined
        ? { customGradingScale: inc.customGradingScale }
        : {}),
      createdAt: inc.createdAt || nowStr,
      updatedAt: inc.updatedAt || nowStr,
    };

    nodesToCreate.push(created);
    registerNode(created);
    nodeIdMap.set(inc.id, targetId);
  }

  const resolveOrCreateNodeLevel = (
    parentId: string | null,
    type: NodeType,
    rawName: string,
  ): HierarchyNode => {
    const trimmedName = rawName.trim();
    const key = makeNodeLookupKey(parentId, type, trimmedName);
    const existing = nodeByKey.get(key);
    if (existing) {
      return existing;
    }

    const created: HierarchyNode = {
      id: newId(),
      parentId,
      type,
      name: trimmedName,
      order: nextOrderForParent(parentId),
      seenInClass: true,
      createdAt: nowStr,
      updatedAt: nowStr,
    };
    nodesToCreate.push(created);
    registerNode(created);
    return created;
  };

  const resolveOrCreatePath = (
    spec: NodePathSpec,
  ): { chapterId: string; subchapterId: string | null } => {
    const year = resolveOrCreateNodeLevel(null, 'year', spec.year);
    const semester = resolveOrCreateNodeLevel(year.id, 'semester', spec.semester);
    const subject = resolveOrCreateNodeLevel(semester.id, 'subject', spec.subject);
    const chapter = resolveOrCreateNodeLevel(subject.id, 'chapter', spec.chapter);
    const subName = spec.subchapter?.trim();
    const subchapter =
      subName && subName.length > 0
        ? resolveOrCreateNodeLevel(chapter.id, 'subchapter', subName)
        : null;
    return {
      chapterId: chapter.id,
      subchapterId: subchapter ? subchapter.id : null,
    };
  };

  const resolveFallbackDestination = (): {
    chapterId: string;
    subchapterId: string | null;
  } | null => {
    const fallbackChapter = params.fallbackChapterId?.trim() ?? '';
    if (fallbackChapter.length === 0) {
      return null;
    }
    const fallbackSub = params.fallbackSubchapterId?.trim() ?? '';
    return {
      chapterId: fallbackChapter,
      subchapterId: fallbackSub.length > 0 ? fallbackSub : null,
    };
  };

  // 2. Résolution des cartes
  const existingCardsById = new Map<string, Card>();
  for (const card of params.existingCards) {
    existingCardsById.set(card.id, card);
  }

  const countsByType: Record<CardType, number> = {
    flashcard: 0,
    cloze: 0,
    qcm: 0,
    qcs: 0,
    occlusion: 0,
    guided: 0,
  };

  const cardsToCreate: Card[] = [];
  const cardsToUpdate: Array<{ existing: Card; incoming: Card }> = [];
  let cardsSkipped = 0;
  const conflicts: CardConflict[] = [];

  for (const normCard of params.bundle.cards) {
    countsByType[normCard.payload.type] += 1;

    let resolvedChapterId: string;
    let resolvedSubchapterId: string | null;

    if (normCard.sourceChapterId !== undefined) {
      resolvedChapterId =
        nodeIdMap.get(normCard.sourceChapterId) ?? normCard.sourceChapterId;
      resolvedSubchapterId = normCard.sourceSubchapterId
        ? (nodeIdMap.get(normCard.sourceSubchapterId) ??
          normCard.sourceSubchapterId)
        : null;
    } else if (normCard.path) {
      const resolved = resolveOrCreatePath(normCard.path);
      resolvedChapterId = resolved.chapterId;
      resolvedSubchapterId = resolved.subchapterId;
    } else {
      const fallback = resolveFallbackDestination();
      if (!fallback) {
        reportMissingDestination();
        continue;
      }
      resolvedChapterId = fallback.chapterId;
      resolvedSubchapterId = fallback.subchapterId;
    }

    const incomingCard: Card = {
      ...normCard.payload,
      id: normCard.id,
      chapterId: resolvedChapterId,
      subchapterId: resolvedSubchapterId,
      seenInClass: normCard.payload.seenInClass,
      createdAt: nowStr,
      updatedAt: nowStr,
    };

    const existing = existingCardsById.get(normCard.id);
    if (!existing) {
      cardsToCreate.push(incomingCard);
      continue;
    }

    if (areCardsContentEqual(existing, incomingCard)) {
      cardsSkipped += 1;
      continue;
    }

    const isOfficialExisting = Boolean(
      existing.isOfficial || existing.sourceDeckId,
    );
    const preparedIncoming: Card = {
      ...incomingCard,
      seenInClass: existing.seenInClass,
      createdAt: existing.createdAt,
      ...(existing.sourceDeckId !== undefined
        ? { sourceDeckId: existing.sourceDeckId }
        : {}),
      ...(existing.isOfficial !== undefined
        ? { isOfficial: existing.isOfficial }
        : {}),
      ...(isOfficialExisting ? { locallyModified: false } : {}),
    };

    if (params.strategy === 'skip') {
      cardsSkipped += 1;
    } else if (params.strategy === 'update') {
      cardsToUpdate.push({ existing, incoming: preparedIncoming });
    } else if (isOfficialExisting && !existing.locallyModified) {
      cardsToUpdate.push({ existing, incoming: preparedIncoming });
    } else {
      conflicts.push({
        cardId: existing.id,
        existing,
        incoming: preparedIncoming,
      });
    }
  }

  // 3. Résolution des fiches de synthèse
  const existingSheetsById = new Map<string, StudySheet>();
  const existingSheetsByNode = new Map<string, StudySheet>();
  for (const sheet of params.existingSheets) {
    existingSheetsById.set(sheet.id, sheet);
    const key = makeSheetNodeKey(sheet.chapterId, sheet.subchapterId ?? null);
    if (!existingSheetsByNode.has(key)) {
      existingSheetsByNode.set(key, sheet);
    }
  }

  const sheetsToCreate: StudySheet[] = [];
  const sheetsToUpdate: Array<{ existing: StudySheet; incoming: StudySheet }> = [];
  let sheetsSkipped = 0;
  const sheetConflicts: SheetConflict[] = [];

  for (const rawSheet of params.bundle.studySheets) {
    let resolvedChapterId: string;
    let resolvedSubchapterId: string | null;

    if (rawSheet.chapterId.trim().length > 0) {
      resolvedChapterId = nodeIdMap.get(rawSheet.chapterId) ?? rawSheet.chapterId;
      resolvedSubchapterId = rawSheet.subchapterId
        ? (nodeIdMap.get(rawSheet.subchapterId) ?? rawSheet.subchapterId)
        : null;
    } else if (rawSheet.path) {
      const resolved = resolveOrCreatePath(rawSheet.path);
      resolvedChapterId = resolved.chapterId;
      resolvedSubchapterId = resolved.subchapterId;
    } else {
      const fallback = resolveFallbackDestination();
      if (!fallback) {
        reportMissingDestination();
        continue;
      }
      resolvedChapterId = fallback.chapterId;
      resolvedSubchapterId = fallback.subchapterId;
    }

    const incomingSheet: StudySheet = {
      id: rawSheet.id,
      chapterId: resolvedChapterId,
      subchapterId: resolvedSubchapterId,
      title: rawSheet.title.trim(),
      contentMarkdown: rawSheet.contentMarkdown,
      mediaIds: [...rawSheet.mediaIds],
      updatedAt: rawSheet.updatedAt || nowStr,
    };

    const existing =
      existingSheetsById.get(incomingSheet.id) ??
      existingSheetsByNode.get(
        makeSheetNodeKey(resolvedChapterId, resolvedSubchapterId),
      );

    if (!existing) {
      sheetsToCreate.push(incomingSheet);
      continue;
    }

    const preparedIncoming: StudySheet = {
      ...incomingSheet,
      id: existing.id,
    };

    if (areSheetsContentEqual(existing, preparedIncoming)) {
      sheetsSkipped += 1;
      continue;
    }

    if (params.strategy === 'skip') {
      sheetsSkipped += 1;
    } else if (params.strategy === 'update') {
      sheetsToUpdate.push({ existing, incoming: preparedIncoming });
    } else {
      sheetConflicts.push({
        key: makeSheetNodeKey(resolvedChapterId, resolvedSubchapterId),
        existing,
        incoming: preparedIncoming,
      });
    }
  }

  // 4. Médias référencés par les éléments retenus (ou en attente de résolution)
  const referencedMediaIds = new Set<string>();
  const collectCardMedia = (card: Card): void => {
    for (const id of getCardMediaIds(card)) {
      referencedMediaIds.add(id);
    }
  };
  for (const card of cardsToCreate) collectCardMedia(card);
  for (const item of cardsToUpdate) collectCardMedia(item.incoming);
  for (const conflict of conflicts) collectCardMedia(conflict.incoming);

  const collectSheetMedia = (sheet: StudySheet): void => {
    for (const id of sheet.mediaIds) {
      if (id.trim().length > 0) {
        referencedMediaIds.add(id);
      }
    }
  };
  for (const sheet of sheetsToCreate) collectSheetMedia(sheet);
  for (const item of sheetsToUpdate) collectSheetMedia(item.incoming);
  for (const conflict of sheetConflicts) collectSheetMedia(conflict.incoming);

  const mediaById = new Map<string, MediaItem>();
  for (const item of params.bundle.media) {
    if (referencedMediaIds.has(item.id) && !mediaById.has(item.id)) {
      mediaById.set(item.id, item);
    }
  }

  return {
    nodesToCreate,
    cardsToCreate,
    cardsToUpdate,
    cardsSkipped,
    conflicts,
    sheetsToCreate,
    sheetsToUpdate,
    sheetsSkipped,
    sheetConflicts,
    mediaToUpsert: [...mediaById.values()],
    countsByType,
    warnings,
    errors,
  };
}
