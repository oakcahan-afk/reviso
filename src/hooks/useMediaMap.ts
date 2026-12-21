import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import type { MediaItem } from '../types';

const EMPTY_MEDIA_MAP = new Map<string, MediaItem>();

/**
 * Charge de manière réactive les `MediaItem` associés aux identifiants fournis.
 * Retourne une `Map` vide référentiellement stable lorsque `ids` est vide.
 */
export function useMediaMap(ids: readonly string[]): Map<string, MediaItem> {
  const idsKey = useMemo(() => {
    const unique = Array.from(new Set(ids)).filter((id) => id.length > 0);
    unique.sort();
    return unique.join('\u0000');
  }, [ids]);

  const mediaMap = useLiveQuery(async () => {
    if (idsKey === '') {
      return EMPTY_MEDIA_MAP;
    }
    const uniqueIds = idsKey.split('\u0000');
    const items = await db.media.bulkGet(uniqueIds);
    const map = new Map<string, MediaItem>();
    for (const item of items) {
      if (item !== undefined) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [idsKey]);

  if (idsKey === '') {
    return EMPTY_MEDIA_MAP;
  }

  return mediaMap ?? EMPTY_MEDIA_MAP;
}
