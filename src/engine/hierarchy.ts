import type { Card, HierarchyNode, NodeType } from '../types';

export const CHILD_TYPE: Record<NodeType, NodeType | null> = {
  year: 'semester',
  semester: 'subject',
  subject: 'chapter',
  chapter: 'subchapter',
  subchapter: null,
};

export interface NodeIndex {
  byId: Map<string, HierarchyNode>;
  childrenOf: Map<string | null, HierarchyNode[]>;
}

export interface NodeEffectiveState {
  archived: boolean;
  archivedInherited: boolean;
  paused: boolean;
  pausedInherited: boolean;
}

function isPauseableType(type: NodeType): boolean {
  return type === 'chapter' || type === 'subchapter';
}

/**
 * Construit un index en mémoire des nœuds hiérarchiques avec leurs enfants triés par `order`.
 */
export function buildNodeIndex(nodes: HierarchyNode[]): NodeIndex {
  const byId = new Map<string, HierarchyNode>();
  const childrenOf = new Map<string | null, HierarchyNode[]>();

  for (const node of nodes) {
    byId.set(node.id, node);
    const siblings = childrenOf.get(node.parentId);
    if (siblings) {
      siblings.push(node);
    } else {
      childrenOf.set(node.parentId, [node]);
    }
  }

  for (const siblings of childrenOf.values()) {
    siblings.sort((a, b) => a.order - b.order);
  }

  return { byId, childrenOf };
}

/**
 * Renvoie les enfants directs d'un parent (triés par `order`), ou un tableau vide si aucun.
 */
export function getChildren(
  index: NodeIndex,
  parentId: string | null,
): HierarchyNode[] {
  return index.childrenOf.get(parentId) ?? [];
}

/**
 * Renvoie les ancêtres d'un nœud de la racine vers son parent direct (nœud cible exclu).
 * S'arrête proprement si l'id est absent, si un lien parentId est rompu ou en cas de cycle.
 */
export function getAncestors(index: NodeIndex, id: string): HierarchyNode[] {
  const start = index.byId.get(id);
  if (!start) return [];

  const ancestors: HierarchyNode[] = [];
  const visited = new Set<string>([id]);
  let currentParentId = start.parentId;

  while (currentParentId !== null) {
    if (visited.has(currentParentId)) break;
    const parent = index.byId.get(currentParentId);
    if (!parent) break;
    visited.add(parent.id);
    ancestors.push(parent);
    currentParentId = parent.parentId;
  }

  return ancestors.reverse();
}

/**
 * Renvoie les identifiants de tous les descendants d'un nœud (nœud cible exclu).
 */
export function getDescendantIds(index: NodeIndex, id: string): string[] {
  const result: string[] = [];
  const visited = new Set<string>([id]);
  const queue = [...getChildren(index, id)];

  while (queue.length > 0) {
    const child = queue.shift()!;
    if (visited.has(child.id)) continue;
    visited.add(child.id);
    result.push(child.id);
    for (const grandChild of getChildren(index, child.id)) {
      if (!visited.has(grandChild.id)) {
        queue.push(grandChild);
      }
    }
  }

  return result;
}

/**
 * Calcule l'état effectif (archivage et pause propres ou hérités) d'un nœud.
 */
export function getNodeEffectiveState(
  index: NodeIndex,
  id: string,
): NodeEffectiveState {
  const node = index.byId.get(id);
  if (!node) {
    return {
      archived: false,
      archivedInherited: false,
      paused: false,
      pausedInherited: false,
    };
  }

  const ancestors = getAncestors(index, id);

  return {
    archived: node.archived === true,
    archivedInherited: ancestors.some((a) => a.archived === true),
    paused: isPauseableType(node.type) && !node.seenInClass,
    pausedInherited: ancestors.some(
      (a) => isPauseableType(a.type) && !a.seenInClass,
    ),
  };
}

/**
 * Détermine si une carte est éligible aux révisions selon sa chaîne hiérarchique et ses drapeaux `seenInClass`.
 */
export function isCardEligible(
  card: Pick<Card, 'chapterId' | 'subchapterId' | 'seenInClass'>,
  index: NodeIndex,
): boolean {
  const chapter = index.byId.get(card.chapterId);
  if (!chapter) return false;

  let sub: HierarchyNode | undefined;
  if (card.subchapterId !== undefined && card.subchapterId !== null) {
    sub = index.byId.get(card.subchapterId);
    if (!sub) return false;
  }

  const chain: HierarchyNode[] = [...getAncestors(index, chapter.id), chapter];
  if (sub) {
    chain.push(sub);
  }
  if (chain.some((n) => n.archived === true)) {
    return false;
  }

  return chapter.seenInClass && (sub?.seenInClass ?? true) && card.seenInClass;
}

/**
 * Retourne toutes les matières actives (non archivées directement ou par héritage) dans l'ordre hiérarchique.
 */
export function collectActiveSubjects(index: NodeIndex): HierarchyNode[] {
  const subjects: HierarchyNode[] = [];

  const visit = (parentId: string | null) => {
    for (const node of getChildren(index, parentId)) {
      const state = getNodeEffectiveState(index, node.id);
      if (state.archived || state.archivedInherited) continue;
      if (node.type === 'subject') {
        subjects.push(node);
      } else {
        visit(node.id);
      }
    }
  };

  visit(null);
  return subjects;
}
