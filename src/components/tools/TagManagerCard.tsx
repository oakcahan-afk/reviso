import { useId, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Tag, Trash2 } from 'lucide-react';
import {
  deleteTagGlobally,
  listAllTags,
  renameOrMergeTag,
  type TagSummary,
} from '../../db/tags';
import { ConfirmDialog } from '../common/ConfirmDialog';

export function TagManagerCard() {
  const headingId = useId();
  const tags = useLiveQuery(() => listAllTags(), []);

  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [saving, setSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<TagSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const startEditing = (tag: string) => {
    setEditingTag(tag);
    setDraftName(tag);
    setRenameError(null);
    setStatusMessage(null);
  };

  const cancelEditing = () => {
    setEditingTag(null);
    setDraftName('');
    setRenameError(null);
  };

  const trimmedDraft = draftName.trim();
  const editingKey = editingTag?.trim().toLowerCase() ?? '';
  const draftKey = trimmedDraft.toLowerCase();

  const mergeMatch =
    editingTag !== null &&
    trimmedDraft.length > 0 &&
    draftKey !== editingKey &&
    tags
      ? tags.find((item) => item.tag.trim().toLowerCase() === draftKey) ?? null
      : null;

  const handleRenameSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingTag || saving) return;

    setSaving(true);
    setRenameError(null);
    setStatusMessage(null);
    try {
      const result = await renameOrMergeTag(editingTag, draftName);
      const fromLabel = editingTag;
      const toLabel = draftName.trim();
      setEditingTag(null);
      setDraftName('');
      if (result.merged) {
        setStatusMessage(
          `Tag « ${fromLabel} » fusionné avec « ${toLabel} » (${result.updatedCards} ${
            result.updatedCards > 1 ? 'cartes mises' : 'carte mise'
          } à jour).`,
        );
      } else {
        setStatusMessage(
          `Tag « ${fromLabel} » renommé en « ${toLabel} » (${result.updatedCards} ${
            result.updatedCards > 1 ? 'cartes mises' : 'carte mise'
          } à jour).`,
        );
      }
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : 'Impossible de renommer ce tag.';
      setRenameError(detail);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    setRenameError(null);
    setStatusMessage(null);
    try {
      const count = await deleteTagGlobally(deleteTarget.tag);
      const removedName = deleteTarget.tag;
      if (editingTag === removedName) {
        setEditingTag(null);
        setDraftName('');
      }
      setDeleteTarget(null);
      setStatusMessage(
        `Tag « ${removedName} » supprimé (${count} ${
          count > 1 ? 'cartes modifiées' : 'carte modifiée'
        }).`,
      );
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : 'Impossible de supprimer ce tag.';
      setDeleteError(detail);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      <div className="space-y-0.5">
        <h2
          id={headingId}
          className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
        >
          Gestionnaire de tags
        </h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Renommez, fusionnez ou supprimez vos tags personnalisés sur l&apos;ensemble
          de vos cartes.
        </p>
      </div>

      {tags === undefined ? (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Chargement…
        </p>
      ) : tags.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 px-4 py-3 text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950/30 dark:text-neutral-400">
          Aucun tag utilisé sur vos cartes pour le moment.
        </p>
      ) : (
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200/80 dark:divide-neutral-800 dark:border-neutral-800">
          {tags.map((item) => {
            const isEditing = editingTag === item.tag;
            return (
              <li
                key={item.tag}
                className="flex flex-col gap-2.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Tag
                    className="h-3.5 w-3.5 shrink-0 text-neutral-400"
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    {item.tag}
                  </span>
                  <span className="shrink-0 rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-300">
                    {item.count} {item.count > 1 ? 'cartes' : 'carte'}
                  </span>
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(event) => void handleRenameSubmit(event)}
                    className="flex flex-col gap-2 sm:items-end"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Nouveau nom pour le tag ${item.tag}`}
                        value={draftName}
                        onChange={(event) => {
                          setDraftName(event.target.value);
                          if (renameError) setRenameError(null);
                        }}
                        className="w-44 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                      />
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-neutral-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
                      >
                        Valider
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={cancelEditing}
                        className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      >
                        Annuler
                      </button>
                    </div>
                    {mergeMatch && (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        Fusionnera avec le tag existant « {mergeMatch.tag} ».
                      </p>
                    )}
                    {renameError && (
                      <p
                        role="alert"
                        className="text-xs font-medium text-red-600 dark:text-red-400"
                      >
                        {renameError}
                      </p>
                    )}
                  </form>
                ) : (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditing(item.tag)}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      <span>Renommer / Fusionner</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(item);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Supprimer</span>
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {statusMessage && (
        <p
          role="status"
          className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          {statusMessage}
        </p>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Supprimer le tag"
        description={
          deleteTarget
            ? `Supprimer ce tag de toutes les cartes ? Le tag « ${deleteTarget.tag} » sera retiré de ${deleteTarget.count} ${
                deleteTarget.count > 1 ? 'cartes' : 'carte'
              }.`
            : ''
        }
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        destructive
        loading={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />
    </section>
  );
}
