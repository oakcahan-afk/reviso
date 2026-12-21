import { getAncestors, type NodeIndex } from '../../engine/hierarchy';

/**
 * Résout l'identifiant de la matière associée à un périmètre sélectionné, si applicable.
 */
export function resolveScopeSubjectId(
  scopeNodeId: string | null,
  index: NodeIndex,
): string | undefined {
  if (scopeNodeId === null) return undefined;
  const node = index.byId.get(scopeNodeId);
  if (!node) return undefined;
  if (node.type === 'subject') return node.id;
  const subject = getAncestors(index, node.id).find(
    (ancestor) => ancestor.type === 'subject',
  );
  return subject?.id;
}

/**
 * Retourne le libellé lisible d'un périmètre sélectionné.
 */
export function getScopeLabel(
  scopeNodeId: string | null,
  index: NodeIndex,
): string {
  if (scopeNodeId === null) return 'Tout le programme';
  return index.byId.get(scopeNodeId)?.name ?? 'Tout le programme';
}
