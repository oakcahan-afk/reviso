import type {
  Card,
  HierarchyNode,
  NodeType,
  QcmGradingScale,
  StudySheet,
} from '../types';
import { validateGradingScale } from '../engine/grading';
import type { MasteryLevel } from '../engine/mastery';
import {
  CHILD_TYPE,
  buildNodeIndex,
  getDescendantIds,
} from '../engine/hierarchy';
import { newId, nowIso } from '../lib/ids';
import { db } from './database';

export class HierarchyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HierarchyError';
  }
}

export interface DeletionImpact {
  descendants: Record<NodeType, number>;
  cards: number;
  studySheets: number;
  questions: number;
}

interface CascadePlan {
  nodeIds: string[];
  subjectIds: Set<string>;
  descendants: Record<NodeType, number>;
  deletedCardIds: string[];
  deletedSheetIds: string[];
  deletedQuestionIds: string[];
  orphanMediaIds: string[];
}

function getSiblings(parentId: string | null): Promise<HierarchyNode[]> {
  if (parentId === null) {
    return db.hierarchyNodes.filter((node) => node.parentId === null).toArray();
  }
  return db.hierarchyNodes.where('parentId').equals(parentId).toArray();
}

function nextOrder(siblings: HierarchyNode[]): number {
  if (siblings.length === 0) return 0;
  let maxOrder = siblings[0].order;
  for (let i = 1; i < siblings.length; i += 1) {
    if (siblings[i].order > maxOrder) {
      maxOrder = siblings[i].order;
    }
  }
  return maxOrder + 1;
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new HierarchyError('Le nom ne peut pas être vide.');
  }
  return trimmed;
}

function addCardMediaIds(card: Card, target: Set<string>): void {
  if (card.frontMediaIds) {
    for (const id of card.frontMediaIds) {
      target.add(id);
    }
  }
  if (card.backMediaIds) {
    for (const id of card.backMediaIds) {
      target.add(id);
    }
  }
  if (card.occlusionImageId !== undefined) {
    target.add(card.occlusionImageId);
  }
}

function addSheetMediaIds(sheet: StudySheet, target: Set<string>): void {
  for (const id of sheet.mediaIds) {
    target.add(id);
  }
}

async function collectCascade(id: string): Promise<CascadePlan> {
  const allNodes = await db.hierarchyNodes.toArray();
  const index = buildNodeIndex(allNodes);
  if (!index.byId.has(id)) {
    throw new HierarchyError('Élément introuvable.');
  }

  const descendantIds = getDescendantIds(index, id);
  const descendants: Record<NodeType, number> = {
    year: 0,
    semester: 0,
    subject: 0,
    chapter: 0,
    subchapter: 0,
  };
  for (const descId of descendantIds) {
    const descNode = index.byId.get(descId);
    if (descNode) {
      descendants[descNode.type] += 1;
    }
  }

  const nodeIds = [id, ...descendantIds];
  const subjectIds = new Set<string>();
  const chapterIds = new Set<string>();
  const subchapterIds = new Set<string>();

  for (const nodeId of nodeIds) {
    const node = index.byId.get(nodeId);
    if (!node) continue;
    if (node.type === 'subject') subjectIds.add(nodeId);
    else if (node.type === 'chapter') chapterIds.add(nodeId);
    else if (node.type === 'subchapter') subchapterIds.add(nodeId);
  }

  const [allCards, allSheets, allQuestions] = await Promise.all([
    db.cards.toArray(),
    db.studySheets.toArray(),
    db.questions.toArray(),
  ]);

  const deletedCardIds: string[] = [];
  const deletedCardIdSet = new Set<string>();
  const candidateMediaIds = new Set<string>();
  const stillReferencedMediaIds = new Set<string>();

  for (const card of allCards) {
    const inDeletedScope =
      chapterIds.has(card.chapterId) ||
      (card.subchapterId != null && subchapterIds.has(card.subchapterId));
    if (inDeletedScope) {
      deletedCardIds.push(card.id);
      deletedCardIdSet.add(card.id);
      addCardMediaIds(card, candidateMediaIds);
    } else {
      addCardMediaIds(card, stillReferencedMediaIds);
    }
  }

  const deletedSheetIds: string[] = [];
  for (const sheet of allSheets) {
    const inDeletedScope =
      chapterIds.has(sheet.chapterId) ||
      (sheet.subchapterId != null && subchapterIds.has(sheet.subchapterId));
    if (inDeletedScope) {
      deletedSheetIds.push(sheet.id);
      addSheetMediaIds(sheet, candidateMediaIds);
    } else {
      addSheetMediaIds(sheet, stillReferencedMediaIds);
    }
  }

  const deletedQuestionIds: string[] = [];
  for (const question of allQuestions) {
    const inDeletedScope =
      subjectIds.has(question.subjectId) ||
      (question.chapterId !== undefined && chapterIds.has(question.chapterId)) ||
      (question.cardId !== undefined && deletedCardIdSet.has(question.cardId));
    if (inDeletedScope) {
      deletedQuestionIds.push(question.id);
    }
  }

  const orphanMediaIds: string[] = [];
  for (const mediaId of candidateMediaIds) {
    if (!stillReferencedMediaIds.has(mediaId)) {
      orphanMediaIds.push(mediaId);
    }
  }

  return {
    nodeIds,
    subjectIds,
    descendants,
    deletedCardIds,
    deletedSheetIds,
    deletedQuestionIds,
    orphanMediaIds,
  };
}

/**
 * Crée un nouveau nœud hiérarchique avec type déduit du parent et ordre en fin de fratrie.
 */
export async function createNode(
  parentId: string | null,
  name: string,
): Promise<HierarchyNode> {
  const trimmedName = normalizeName(name);

  return db.transaction('rw', db.hierarchyNodes, async () => {
    let type: NodeType = 'year';
    if (parentId !== null) {
      const parent = await db.hierarchyNodes.get(parentId);
      if (!parent) {
        throw new HierarchyError('Élément introuvable.');
      }
      const childType = CHILD_TYPE[parent.type];
      if (!childType) {
        throw new HierarchyError(
          "Un sous-chapitre ne peut pas contenir d'élément.",
        );
      }
      type = childType;
    }

    const siblings = await getSiblings(parentId);
    const timestamp = nowIso();
    const node: HierarchyNode = {
      id: newId(),
      parentId,
      type,
      name: trimmedName,
      order: nextOrder(siblings),
      seenInClass: true,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    await db.hierarchyNodes.add(node);
    return node;
  });
}

/**
 * Met à jour les métadonnées éditables d'un nœud en respectant les contraintes par type.
 */
export async function updateNode(
  id: string,
  patch: {
    name?: string;
    color?: string;
    examDate?: string | null;
    customGradingScale?: QcmGradingScale | null;
  },
): Promise<void> {
  await db.transaction('rw', db.hierarchyNodes, async () => {
    const node = await db.hierarchyNodes.get(id);
    if (!node) {
      throw new HierarchyError('Élément introuvable.');
    }

    const next: HierarchyNode = { ...node };

    if (patch.name !== undefined) {
      next.name = normalizeName(patch.name);
    }
    if (patch.color !== undefined) {
      if (node.type !== 'subject') {
        throw new HierarchyError(
          'La couleur ne peut être définie que sur une matière.',
        );
      }
      next.color = patch.color;
    }
    if (patch.examDate !== undefined) {
      if (node.type !== 'semester' && node.type !== 'subject') {
        throw new HierarchyError(
          "La date d'examen ne peut être définie que sur un semestre ou une matière.",
        );
      }
      if (patch.examDate === null) {
        delete next.examDate;
      } else {
        next.examDate = patch.examDate;
      }
    }
    if (patch.customGradingScale !== undefined) {
      if (node.type !== 'subject') {
        throw new HierarchyError(
          'Le barème QCM personnalisé ne peut être défini que sur une matière.',
        );
      }
      if (patch.customGradingScale === null) {
        delete next.customGradingScale;
      } else {
        const validationError = validateGradingScale(patch.customGradingScale);
        if (validationError !== null) {
          throw new HierarchyError(validationError);
        }
        next.customGradingScale = patch.customGradingScale;
      }
    }

    next.updatedAt = nowIso();
    await db.hierarchyNodes.put(next);
  });
}

/**
 * Archive ou désarchive uniquement le nœud cible sans modifier ses descendants.
 */
export async function setArchived(id: string, archived: boolean): Promise<void> {
  await db.transaction('rw', db.hierarchyNodes, async () => {
    const node = await db.hierarchyNodes.get(id);
    if (!node) {
      throw new HierarchyError('Élément introuvable.');
    }
    await db.hierarchyNodes.update(id, { archived, updatedAt: nowIso() });
  });
}

/**
 * Définit l'état "vu en cours" d'un chapitre ou sous-chapitre.
 */
export async function setSeenInClass(
  id: string,
  seenInClass: boolean,
): Promise<void> {
  await db.transaction('rw', db.hierarchyNodes, async () => {
    const node = await db.hierarchyNodes.get(id);
    if (!node) {
      throw new HierarchyError('Élément introuvable.');
    }
    if (node.type !== 'chapter' && node.type !== 'subchapter') {
      throw new HierarchyError(
        'L\'état "vu en cours" ne s\'applique qu\'aux chapitres et sous-chapitres.',
      );
    }
    await db.hierarchyNodes.update(id, { seenInClass, updatedAt: nowIso() });
  });
}

/**
 * Définit ou réinitialise (null) la maîtrise manuelle (0–4) d'un chapitre ou sous-chapitre.
 */
export async function setManualMastery(
  id: string,
  level: MasteryLevel | null,
): Promise<void> {
  if (
    level !== null &&
    level !== 0 &&
    level !== 1 &&
    level !== 2 &&
    level !== 3 &&
    level !== 4
  ) {
    throw new HierarchyError(
      'Le niveau de maîtrise doit être compris entre 0 et 4.',
    );
  }

  await db.transaction('rw', db.hierarchyNodes, async () => {
    const node = await db.hierarchyNodes.get(id);
    if (!node) {
      throw new HierarchyError('Élément introuvable.');
    }
    if (node.type !== 'chapter' && node.type !== 'subchapter') {
      throw new HierarchyError(
        "La maîtrise manuelle ne s'applique qu'aux chapitres et sous-chapitres.",
      );
    }

    const next: HierarchyNode = { ...node, updatedAt: nowIso() };
    if (level === null) {
      delete next.manualMastery;
    } else {
      next.manualMastery = level;
    }
    await db.hierarchyNodes.put(next);
  });
}

/**
 * Met à jour partiellement les tâches hors-Anki d'un chapitre ou sous-chapitre.
 */
export async function setOffAnkiTasks(
  id: string,
  patch: Partial<{
    courseRead: boolean;
    tdDone: boolean;
    paperAnnalesDone: boolean;
  }>,
): Promise<void> {
  await db.transaction('rw', db.hierarchyNodes, async () => {
    const node = await db.hierarchyNodes.get(id);
    if (!node) {
      throw new HierarchyError('Élément introuvable.');
    }
    if (node.type !== 'chapter' && node.type !== 'subchapter') {
      throw new HierarchyError(
        "Les tâches hors-Anki ne s'appliquent qu'aux chapitres et sous-chapitres.",
      );
    }

    const timestamp = nowIso();
    const prev = node.offAnkiTasks ?? {
      courseRead: false,
      tdDone: false,
      paperAnnalesDone: false,
    };

    await db.hierarchyNodes.put({
      ...node,
      offAnkiTasks: {
        courseRead: patch.courseRead ?? prev.courseRead,
        tdDone: patch.tdDone ?? prev.tdDone,
        paperAnnalesDone: patch.paperAnnalesDone ?? prev.paperAnnalesDone,
        lastUpdated: timestamp,
      },
      updatedAt: timestamp,
    });
  });
}

/**
 * Déplace un nœud à la position d'un frère du même parent (sémantique arrayMove)
 * en conservant les frères archivés et en réécrivant order = 0..n-1.
 */
export async function moveNode(id: string, overId: string): Promise<void> {
  await db.transaction('rw', db.hierarchyNodes, async () => {
    const node = await db.hierarchyNodes.get(id);
    if (!node) {
      throw new HierarchyError('Élément introuvable.');
    }
    if (id === overId) {
      return;
    }

    const over = await db.hierarchyNodes.get(overId);
    if (!over) {
      throw new HierarchyError('Élément introuvable.');
    }
    if (node.parentId !== over.parentId) {
      throw new HierarchyError(
        'Déplacement impossible entre deux parents différents.',
      );
    }

    const siblings = (await getSiblings(node.parentId)).sort(
      (a, b) => a.order - b.order,
    );
    const oldIndex = siblings.findIndex((s) => s.id === id);
    const newIndex = siblings.findIndex((s) => s.id === overId);
    if (oldIndex === -1 || newIndex === -1) {
      throw new HierarchyError('Élément introuvable.');
    }

    const [moved] = siblings.splice(oldIndex, 1);
    siblings.splice(newIndex, 0, moved);

    const timestamp = nowIso();
    const updates: HierarchyNode[] = [];
    for (let i = 0; i < siblings.length; i += 1) {
      if (siblings[i].order !== i) {
        updates.push({ ...siblings[i], order: i, updatedAt: timestamp });
      }
    }

    if (updates.length > 0) {
      await db.hierarchyNodes.bulkPut(updates);
    }
  });
}

/**
 * Calcule sans écriture le nombre de descendants (nœud cible exclu) et de contenus supprimés.
 */
export async function getDeletionImpact(id: string): Promise<DeletionImpact> {
  return db.transaction(
    'r',
    [db.hierarchyNodes, db.cards, db.studySheets, db.questions],
    async () => {
      const plan = await collectCascade(id);
      return {
        descendants: plan.descendants,
        cards: plan.deletedCardIds.length,
        studySheets: plan.deletedSheetIds.length,
        questions: plan.deletedQuestionIds.length,
      };
    },
  );
}

/**
 * Supprime un nœud, tout son sous-arbre et ses contenus associés dans une transaction unique,
 * sans toucher aux sessions d'étude ni à l'activité quotidienne.
 */
export async function deleteNodeCascade(id: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.hierarchyNodes,
      db.cards,
      db.cardProgress,
      db.studySheets,
      db.questions,
      db.media,
      db.appSettings,
    ],
    async () => {
      const plan = await collectCascade(id);

      await db.hierarchyNodes.bulkDelete(plan.nodeIds);
      await db.cards.bulkDelete(plan.deletedCardIds);
      await db.cardProgress.bulkDelete(plan.deletedCardIds);
      await db.studySheets.bulkDelete(plan.deletedSheetIds);
      await db.questions.bulkDelete(plan.deletedQuestionIds);
      await db.media.bulkDelete(plan.orphanMediaIds);

      const settings = await db.appSettings.get('settings');
      if (settings) {
        const nodeIdSet = new Set(plan.nodeIds);
        const nextLimits = { ...settings.subjectNewCardLimits };
        let changed = false;

        for (const subjectId of plan.subjectIds) {
          if (Object.hasOwn(nextLimits, subjectId)) {
            delete nextLimits[subjectId];
            changed = true;
          }
        }

        const nextDemoRootIds = settings.demoRootIds.filter(
          (rootId) => !nodeIdSet.has(rootId),
        );
        if (nextDemoRootIds.length !== settings.demoRootIds.length) {
          changed = true;
        }

        if (changed) {
          await db.appSettings.put({
            ...settings,
            subjectNewCardLimits: nextLimits,
            demoRootIds: nextDemoRootIds,
            id: 'settings',
          });
        }
      }
    },
  );
}
