import { useId, type ChangeEvent } from 'react';
import { ImagePlus, X } from 'lucide-react';
import type { MediaItem } from '../../types';

export interface DraftImage {
  media: MediaItem;
  isNew: boolean;
}

export interface ImageAttachmentBarProps {
  images: DraftImage[];
  onAddFiles: (files: File[]) => Promise<void>;
  onRemove: (mediaId: string) => void;
  error?: string | null;
}

function formatSizeKb(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} Ko`;
}

export function ImageAttachmentBar({
  images,
  onAddFiles,
  onRemove,
  error,
}: ImageAttachmentBarProps) {
  const inputId = useId();

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.currentTarget.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.currentTarget.value = '';
    void onAddFiles(files);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={inputId}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileChange}
          className="peer sr-only"
        />
        <label
          htmlFor={inputId}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-neutral-400 peer-focus-visible:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:peer-focus-visible:ring-offset-neutral-950"
        >
          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
          Ajouter une image
        </label>
        {images.length > 0 && (
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            {images.length} {images.length > 1 ? 'images jointes' : 'image jointe'}
          </span>
        )}
      </div>

      {images.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {images.map((item, idx) => (
            <li
              key={item.media.id}
              className="group relative overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900"
            >
              <img
                src={item.media.dataUrl}
                alt={`Pièce jointe ${idx + 1}`}
                className="h-16 w-16 object-cover"
              />
              <span className="block bg-white/90 px-1 py-0.5 text-center text-[10px] text-neutral-600 dark:bg-neutral-950/85 dark:text-neutral-300">
                {formatSizeKb(item.media.size)}
              </span>
              <button
                type="button"
                aria-label={`Supprimer l'image ${idx + 1}`}
                onClick={() => onRemove(item.media.id)}
                className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900/80 text-white transition-colors hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}
