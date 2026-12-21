import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import {
  StudySheetError,
  deleteStudySheet,
  upsertStudySheet,
} from '../../db/studySheets';
import {
  ImageCompressError,
  compressImageFile,
} from '../../engine/imageCompress';
import { insertSnippetAtCursor, type MathSnippet } from '../../engine/mathToolbar';
import { useMediaMap } from '../../hooks/useMediaMap';
import { newId } from '../../lib/ids';
import type { MediaItem, StudySheet } from '../../types';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ImageAttachmentBar, type DraftImage } from '../editor/ImageAttachmentBar';
import { MathToolbar } from '../editor/MathToolbar';
import { MarkdownMathPreview } from './MarkdownMathPreview';

type DraftImageEntry =
  | { kind: 'existing'; id: string }
  | { kind: 'new'; media: MediaItem };

export interface StudySheetEditorProps {
  chapterId: string;
  subchapterId?: string | null;
  defaultTitle: string;
  sheet?: StudySheet | null;
  compact?: boolean;
  onSaved?: (sheet: StudySheet) => void;
  onDeleted?: () => void;
  onCancel?: () => void;
  onSubmittingChange?: (submitting: boolean) => void;
}

function getEntryId(entry: DraftImageEntry): string {
  return entry.kind === 'existing' ? entry.id : entry.media.id;
}

function toExistingEntries(ids?: string[]): DraftImageEntry[] {
  if (!ids || ids.length === 0) return [];
  return ids.map((id) => ({ kind: 'existing', id }));
}

function extractImagesFromClipboard(e: ClipboardEvent<HTMLElement>): File[] {
  const extracted: File[] = [];
  const items = e.clipboardData?.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          extracted.push(file);
        }
      }
    }
  }
  if (extracted.length > 0) {
    return extracted;
  }
  const files = e.clipboardData?.files;
  if (files) {
    for (const file of Array.from(files)) {
      if (file.type.startsWith('image/')) {
        extracted.push(file);
      }
    }
  }
  return extracted;
}

function buildSyncKey(
  chapterId: string,
  subchapterId: string | null | undefined,
  sheet: StudySheet | null | undefined,
): string {
  return `${chapterId}\u0000${subchapterId ?? ''}\u0000${sheet?.id ?? ''}\u0000${sheet?.updatedAt ?? ''}`;
}

export function StudySheetEditor({
  chapterId,
  subchapterId = null,
  defaultTitle,
  sheet = null,
  compact = false,
  onSaved,
  onDeleted,
  onCancel,
  onSubmittingChange,
}: StudySheetEditorProps) {
  const titleId = useId();
  const markdownId = useId();

  const syncKey = buildSyncKey(chapterId, subchapterId, sheet);
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);

  const [currentSheet, setCurrentSheet] = useState<StudySheet | null>(
    sheet ?? null,
  );
  const [mode, setMode] = useState<'read' | 'edit'>(() =>
    sheet ? 'read' : 'edit',
  );
  const [editTab, setEditTab] = useState<'edit' | 'preview'>('edit');
  const [title, setTitle] = useState(() => sheet?.title ?? defaultTitle);
  const [contentMarkdown, setContentMarkdown] = useState(
    () => sheet?.contentMarkdown ?? '',
  );
  const [images, setImages] = useState<DraftImageEntry[]>(() =>
    toExistingEntries(sheet?.mediaIds),
  );
  const [localMediaCache, setLocalMediaCache] = useState<
    Map<string, MediaItem>
  >(() => new Map());

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    setCurrentSheet(sheet ?? null);
    setMode(sheet ? 'read' : 'edit');
    setEditTab('edit');
    setTitle(sheet?.title ?? defaultTitle);
    setContentMarkdown(sheet?.contentMarkdown ?? '');
    setImages(toExistingEntries(sheet?.mediaIds));
    setSubmitError(null);
    setImageError(null);
    setConfirmDeleteOpen(false);
    setDeleteError(null);
  }

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const draftSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    draftSeqRef.current += 1;
  }, [syncKey]);

  const isDraftActive = (startedSeq: number): boolean =>
    mountedRef.current && draftSeqRef.current === startedSeq;

  const trackedMediaIds = useMemo(() => {
    const ids = new Set<string>(currentSheet?.mediaIds ?? []);
    for (const entry of images) {
      if (entry.kind === 'existing') {
        ids.add(entry.id);
      }
    }
    return [...ids];
  }, [currentSheet?.mediaIds, images]);

  const dbMediaMap = useMediaMap(trackedMediaIds);

  const mergedMediaMap = useMemo(() => {
    const map = new Map<string, MediaItem>(localMediaCache);
    for (const [id, item] of dbMediaMap.entries()) {
      map.set(id, item);
    }
    for (const entry of images) {
      if (entry.kind === 'new') {
        map.set(entry.media.id, entry.media);
      }
    }
    return map;
  }, [localMediaCache, dbMediaMap, images]);

  const resolvedDraftImages = useMemo<DraftImage[]>(() => {
    const result: DraftImage[] = [];
    for (const entry of images) {
      if (entry.kind === 'new') {
        result.push({ media: entry.media, isNew: true });
      } else {
        const existing = mergedMediaMap.get(entry.id);
        if (existing) {
          result.push({ media: existing, isNew: false });
        }
      }
    }
    return result;
  }, [images, mergedMediaMap]);

  const updateSubmitting = (next: boolean) => {
    setSubmitting(next);
    onSubmittingChange?.(next);
  };

  const resetToCurrentSheetOrBlank = () => {
    draftSeqRef.current += 1;
    setSubmitError(null);
    setImageError(null);
    setEditTab('edit');
    if (currentSheet) {
      setTitle(currentSheet.title);
      setContentMarkdown(currentSheet.contentMarkdown);
      setImages(toExistingEntries(currentSheet.mediaIds));
    } else {
      setTitle(defaultTitle);
      setContentMarkdown('');
      setImages([]);
    }
  };

  const enterEditMode = () => {
    resetToCurrentSheetOrBlank();
    setMode('edit');
  };

  const handleCancel = () => {
    if (submitting) return;
    resetToCurrentSheetOrBlank();
    if (currentSheet) {
      setMode('read');
      return;
    }
    onCancel?.();
  };

  const handleInsertSnippet = (snippet: MathSnippet) => {
    const el = textareaRef.current;
    if (!el || !el.isConnected) {
      const next = insertSnippetAtCursor(
        contentMarkdown,
        contentMarkdown.length,
        contentMarkdown.length,
        snippet,
      );
      setContentMarkdown(next.value);
      return;
    }

    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = insertSnippetAtCursor(el.value, start, end, snippet);
    setContentMarkdown(next.value);

    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      el.focus();
      if (typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(next.cursorStart, next.cursorEnd);
      }
    });
  };

  const handleAddFiles = async (files: File[]) => {
    const startedSeq = draftSeqRef.current;
    setImageError(null);
    const added: DraftImageEntry[] = [];

    for (const file of files) {
      try {
        const compressed = await compressImageFile(file);
        if (!isDraftActive(startedSeq)) return;
        added.push({
          kind: 'new',
          media: { id: newId(), ...compressed },
        });
      } catch (err) {
        if (!isDraftActive(startedSeq)) return;
        const message =
          err instanceof ImageCompressError
            ? err.message
            : "Impossible d'ajouter cette image.";
        setImageError(message);
      }
    }

    if (!isDraftActive(startedSeq) || added.length === 0) return;
    setImages((prev) => [...prev, ...added]);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = extractImagesFromClipboard(e);
    if (files.length === 0) return;
    e.preventDefault();
    void handleAddFiles(files);
  };

  const handleRemoveImage = (mediaId: string) => {
    setImages((prev) => prev.filter((item) => getEntryId(item) !== mediaId));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    updateSubmitting(true);

    const newMedia = images
      .filter((entry): entry is { kind: 'new'; media: MediaItem } => entry.kind === 'new')
      .map((entry) => entry.media);

    const existingMediaIds = images
      .filter((entry): entry is { kind: 'existing'; id: string } => entry.kind === 'existing')
      .map((entry) => entry.id);

    let saved: StudySheet;
    try {
      saved = await upsertStudySheet({
        id: currentSheet?.id,
        chapterId,
        subchapterId: subchapterId ?? null,
        title: title.trim() || defaultTitle,
        contentMarkdown,
        existingMediaIds,
        newMedia,
      });
    } catch (err) {
      if (mountedRef.current) {
        if (err instanceof StudySheetError) {
          setSubmitError(err.message);
        } else {
          setSubmitError("Impossible d'enregistrer la fiche.");
        }
      }
      return;
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
      onSubmittingChange?.(false);
    }

    if (mountedRef.current) {
      if (newMedia.length > 0) {
        setLocalMediaCache((prev) => {
          const next = new Map(prev);
          for (const item of newMedia) {
            next.set(item.id, item);
          }
          return next;
        });
      }

      setCurrentSheet(saved);
      setTitle(saved.title);
      setContentMarkdown(saved.contentMarkdown);
      setImages(toExistingEntries(saved.mediaIds));
      setEditTab('edit');
      setMode('read');
    }

    onSaved?.(saved);
  };

  const handleConfirmDelete = async () => {
    if (!currentSheet || deleting) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteStudySheet(currentSheet.id);
    } catch (err) {
      if (mountedRef.current) {
        setDeleteError(
          err instanceof StudySheetError
            ? err.message
            : 'Impossible de supprimer la fiche.',
        );
        setDeleting(false);
      }
      return;
    }

    if (mountedRef.current) {
      draftSeqRef.current += 1;
      setDeleting(false);
      setConfirmDeleteOpen(false);
      setCurrentSheet(null);
      setTitle(defaultTitle);
      setContentMarkdown('');
      setImages([]);
      setEditTab('edit');
      setMode('edit');
    }
    onDeleted?.();
  };

  const toggleWrapperClass = compact ? 'flex' : 'flex lg:hidden';
  const gridClass = compact ? 'space-y-4' : 'lg:grid lg:grid-cols-2 lg:gap-5';
  const editorVisibilityClass =
    editTab === 'edit' ? 'block' : compact ? 'hidden' : 'hidden lg:block';
  const previewVisibilityClass =
    editTab === 'preview' ? 'block' : compact ? 'hidden' : 'hidden lg:block';

  return (
    <div className="space-y-4">
      {mode === 'read' && currentSheet ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              {currentSheet.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={enterEditMode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Modifier
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDeleteOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:border-red-900/60 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Supprimer
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-950/50">
            <MarkdownMathPreview
              content={currentSheet.contentMarkdown}
              mediaIds={currentSheet.mediaIds}
              mediaMap={mergedMediaMap}
            />
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:border-red-900/80 dark:bg-red-950/40 dark:text-red-300"
            >
              {submitError}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor={titleId}
              className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
            >
              Titre
            </label>
            <input
              id={titleId}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={defaultTitle}
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
            />
          </div>

          <div
            className={`${toggleWrapperClass} items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-800 dark:bg-neutral-900`}
          >
            <button
              type="button"
              aria-pressed={editTab === 'edit'}
              onClick={() => setEditTab('edit')}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                editTab === 'edit'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-neutral-100'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Éditer
            </button>
            <button
              type="button"
              aria-pressed={editTab === 'preview'}
              onClick={() => setEditTab('preview')}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                editTab === 'preview'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-neutral-100'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Aperçu
            </button>
          </div>

          <div className={gridClass}>
            <div className={`${editorVisibilityClass} space-y-3`}>
              <MathToolbar onInsert={handleInsertSnippet} />

              <div className="space-y-1.5">
                <label
                  htmlFor={markdownId}
                  className="block text-sm font-medium text-neutral-800 dark:text-neutral-200"
                >
                  Contenu Markdown
                </label>
                <textarea
                  ref={textareaRef}
                  id={markdownId}
                  value={contentMarkdown}
                  onChange={(e) => setContentMarkdown(e.target.value)}
                  onPaste={handlePaste}
                  rows={compact ? 8 : 13}
                  placeholder="Rédigez votre synthèse en Markdown et LaTeX ($...$, $$...$$, \\ce{...})…"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 font-mono text-sm leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:ring-neutral-700"
                />
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Astuce : Ctrl/Cmd+V dans l&apos;éditeur colle une image en pièce jointe.
                </p>
              </div>

              <ImageAttachmentBar
                images={resolvedDraftImages}
                onAddFiles={handleAddFiles}
                onRemove={handleRemoveImage}
                error={imageError}
              />
            </div>

            <div className={`${previewVisibilityClass} space-y-2`}>
              <span className="block text-xs font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Aperçu en direct
              </span>
              <div className="min-h-[14rem] rounded-2xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-950/60">
                <MarkdownMathPreview
                  content={contentMarkdown}
                  mediaIds={images.map(getEntryId)}
                  mediaMap={mergedMediaMap}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
            <div>
              {currentSheet && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmDeleteOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Supprimer la fiche
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={handleCancel}
                className="rounded-lg border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                {submitting ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Supprimer la fiche de synthèse ?"
        description="Cette action supprimera définitivement la fiche et ses images inutilisées."
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        error={deleteError}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => {
          if (!deleting) {
            setConfirmDeleteOpen(false);
          }
        }}
      />
    </div>
  );
}
