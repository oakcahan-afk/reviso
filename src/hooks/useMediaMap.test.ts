import { renderHook, waitFor } from '@testing-library/react';
import { db } from '../db/database';
import type { MediaItem } from '../types';
import { useMediaMap } from './useMediaMap';

function makeMedia(id: string): MediaItem {
  return {
    id,
    dataUrl: `data:image/webp;base64,${id}`,
    mimeType: 'image/webp',
    size: 10,
  };
}

test('retourne une Map vide référentiellement stable quand ids est vide', () => {
  const { result, rerender } = renderHook(
    ({ ids }: { ids: string[] }) => useMediaMap(ids),
    { initialProps: { ids: [] } },
  );

  const first = result.current;
  expect(first.size).toBe(0);

  rerender({ ids: [] });
  expect(result.current).toBe(first);
});

test('charge les médias depuis db.media et ignore les IDs absents', async () => {
  const m1 = makeMedia('m1');
  const m2 = makeMedia('m2');
  await db.media.bulkAdd([m1, m2]);

  const { result, rerender } = renderHook(
    ({ ids }: { ids: string[] }) => useMediaMap(ids),
    { initialProps: { ids: ['m2', 'm1', 'm2', 'missing'] } },
  );

  await waitFor(() => {
    expect(result.current.size).toBe(2);
  });

  expect(result.current.get('m1')).toEqual(m1);
  expect(result.current.get('m2')).toEqual(m2);
  expect(result.current.has('missing')).toBe(false);

  // Même ensemble d'IDs dans un autre ordre -> conserve la Map chargée
  const loaded = result.current;
  rerender({ ids: ['m1', 'missing', 'm2'] });
  expect(result.current).toBe(loaded);
});
