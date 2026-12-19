import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { buildNodeIndex, type NodeIndex } from '../engine/hierarchy';

export function useNodeIndex(): NodeIndex | undefined {
  return useLiveQuery(async () => {
    const nodes = await db.hierarchyNodes.toArray();
    return buildNodeIndex(nodes);
  });
}
