import type { MediaItem } from '../../types';

export interface CardMediaGalleryProps {
  mediaIds?: string[];
  mediaMap: Map<string, MediaItem>;
  altPrefix?: string;
  className?: string;
}

export function CardMediaGallery({
  mediaIds,
  mediaMap,
  altPrefix = 'Illustration',
  className = '',
}: CardMediaGalleryProps) {
  if (!mediaIds || mediaIds.length === 0) return null;

  const items = mediaIds
    .map((id) => mediaMap.get(id))
    .filter((item): item is MediaItem => item !== undefined);

  if (items.length === 0) return null;

  const gridClass =
    items.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1';

  return (
    <div className={`grid gap-3 ${gridClass} ${className}`}>
      {items.map((item, idx) => (
        <figure
          key={item.id}
          className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950"
        >
          <img
            src={item.dataUrl}
            alt={
              items.length > 1 ? `${altPrefix} ${idx + 1}` : altPrefix
            }
            className="mx-auto block max-h-72 w-full object-contain"
            draggable={false}
          />
        </figure>
      ))}
    </div>
  );
}
