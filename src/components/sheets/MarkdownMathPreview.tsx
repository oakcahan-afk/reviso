import { useMemo } from 'react';
import { parseMarkdownSheet } from '../../engine/markdownSheet';
import type { MediaItem } from '../../types';
import { CardMediaGallery } from '../cards/CardMediaGallery';
import { MathText } from '../common/MathText';

export interface MarkdownMathPreviewProps {
  content: string;
  mediaIds?: string[];
  mediaMap?: Map<string, MediaItem>;
  className?: string;
}

export function MarkdownMathPreview({
  content,
  mediaIds,
  mediaMap,
  className = '',
}: MarkdownMathPreviewProps) {
  const blocks = useMemo(() => parseMarkdownSheet(content), [content]);

  const hasMedia = useMemo(() => {
    if (!mediaIds || mediaIds.length === 0 || !mediaMap) return false;
    return mediaIds.some((id) => mediaMap.has(id));
  }, [mediaIds, mediaMap]);

  if (blocks.length === 0 && !hasMedia) {
    return (
      <div className={className}>
        <p className="text-sm italic text-neutral-400 dark:text-neutral-500">
          Aucun contenu pour le moment.
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h1
                  key={idx}
                  className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100"
                >
                  <MathText text={block.text} />
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2
                  key={idx}
                  className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
                >
                  <MathText text={block.text} />
                </h2>
              );
            }
            return (
              <h3
                key={idx}
                className="text-base font-semibold text-neutral-900 dark:text-neutral-100"
              >
                <MathText text={block.text} />
              </h3>
            );
          }

          case 'paragraph':
            return (
              <p
                key={idx}
                className="text-sm leading-relaxed text-neutral-800 dark:text-neutral-200"
              >
                <MathText text={block.text} />
              </p>
            );

          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-neutral-300 pl-3.5 text-sm italic leading-relaxed text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"
              >
                <MathText text={block.text} />
              </blockquote>
            );

          case 'list':
            if (block.ordered) {
              return (
                <ol
                  key={idx}
                  className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200"
                >
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx}>
                      <MathText text={item} />
                    </li>
                  ))}
                </ol>
              );
            }
            return (
              <ul
                key={idx}
                className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>
                    <MathText text={item} />
                  </li>
                ))}
              </ul>
            );

          case 'code':
            return (
              <pre
                key={idx}
                className="overflow-x-auto rounded-xl border border-neutral-200 bg-neutral-100/80 p-3 font-mono text-xs leading-relaxed text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
              >
                {block.language && (
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    {block.language}
                  </div>
                )}
                <code>{block.code}</code>
              </pre>
            );

          case 'math-block':
            return (
              <div key={idx} className="overflow-x-auto">
                <MathText text={`$$\n${block.expr}\n$$`} />
              </div>
            );

          case 'hr':
            return (
              <hr
                key={idx}
                className="border-neutral-200 dark:border-neutral-800"
              />
            );
        }
      })}

      {mediaIds && mediaIds.length > 0 && mediaMap && (
        <CardMediaGallery
          mediaIds={mediaIds}
          mediaMap={mediaMap}
          altPrefix="Illustration de la fiche"
          className="pt-1"
        />
      )}
    </div>
  );
}
