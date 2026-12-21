import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, Pencil, Plus, Trash2 } from 'lucide-react';
import { deleteCard, setCardSeenInClass } from '../../db/cards';
import { db } from '../../db/database';
import { CARD_TYPE_LABEL, CardError } from '../../engine/cardValidation';
import { parseClozeSegments } from '../../engine/cloze';
import { getNodeEffectiveState, type NodeIndex } from '../../engine/hierarchy';
import type { Card, HierarchyNode } from '../../types';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { MathText } from '../common/MathText';
import { Switch } from '../common/Switch';
import { CardEditorModal } from '../editor/CardEditorModal';
import { CardPreviewModal } from './CardPreviewModal';

export interface CardListSectionProps {
  node: HierarchyNode;
  index: NodeIndex;
}

const MAX_VISIBLE_TAGS = 3;

function compareCards(a: Card, b: Card): number {
  const cmp = a.createdAt.localeCompare(b.createdAt);
  return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
}

function maskClozeText(clozeText: string): string {
  const units = parseClozeSegments(clozeText);
  return units
    .map((unit) => {
      if (unit.type === 'text') return unit.value;
      if (unit.type === 'cloze') return '[…]';
      const delim = unit.display ? '$$' : '$';
      const expr = unit.parts
        .map((part) => (part.type === 'raw' ? part.value : '\\text{[…]}'))
        .join('');
      return `${delim}${expr}${delim}`;
    })
    .join('');
}

function getCardExcerpt(card: Card): string {
  if (card.front && card.front.trim().length > 0) {
    return card.front;
  }
  if (card.clozeText && card.clozeText.trim().length > 0) {
    return maskClozeText(card.clozeText);
  }
  if (card.type === 'occlusion') {
    return `Occlusion d'image (${card.occlusionRects?.length ?? 0} caches)`;
  }
  return CARD_TYPE_LABEL[card.type];
}

export function CardListSection({ node, index }: CardListSectionProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Card | null>(null);
  const [previewCard, setPreviewCard] = useState<Card | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Card | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryResult = useLiveQuery(async () => {
    if (node.type === 'chapter') {
      const allChapterCards = await db.cards
        .where('chapterId')
        .equals(node.id)
        .toArray();
      const directCards: Card[] = [];
      let subchapterCardCount = 0;
      for (const card of allChapterCards) {
        if (card.subchapterId == null) {
          directCards.push(card);
        } else {
          subchapterCardCount += 1;
        }
      }
      directCards.sort(compareCards);
      return { directCards, subchapterCardCount };
    }

    const subCards = await db.cards
      .where('subchapterId')
      .equals(node.id)
      .toArray();
    subCards.sort(compareCards);
    return { directCards: subCards, subchapterCardCount: 0 };
  }, [node.id, node.type]);

  const directCards = queryResult?.directCards ?? [];
  const subchapterCardCount = queryResult?.subchapterCardCount ?? 0;

  const parentState = getNodeEffectiveState(index, node.id);
  const isParentArchived =
    parentState.archived || parentState.archivedInherited;
  const isParentPaused = parentState.paused || parentState.pausedInherited;

  const defaultChapterId =
    node.type === 'chapter' ? node.id : (node.parentId ?? '');
  const defaultSubchapterId = node.type === 'subchapter' ? node.id : null;

  const handleToggleCardSeen = async (card: Card, next: boolean) => {
    setActionError(null);
    try {
      await setCardSeenInClass(card.id, next);
    } catch (err) {
      setActionError(
        err instanceof CardError
          ? err.message
          : "Impossible de modifier l'état « Vu en cours ».",
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteCard(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof CardError
          ? err.message
          : 'Impossible de supprimer la carte.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const editorOpen = createOpen || editTarget !== null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
            Cartes
          </h2>
          {queryResult !== undefined && (
            <span className="text-xs text-neutral-400 dark:text-neutral-500">
              {directCards.length}
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label="+ Carte"
          onClick={() => {
            setEditTarget(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-950"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Carte</span>
        </button>
      </div>

      {actionError && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          {actionError}
        </p>
      )}

      {queryResult !== undefined && directCards.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-200 px-4 py-6 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          {node.type === 'chapter'
            ? 'Aucune carte directement dans ce chapitre.'
            : 'Aucune carte dans ce sous-chapitre.'}
        </div>
      ) : (
        <div className="space-y-2">
          {directCards.map((card) => {
            const isArchived = isParentArchived;
            const isPaused = !card.seenInClass || isParentPaused;
            const isDimmed = isArchived || isPaused;
            const visibleTags = card.tags.slice(0, MAX_VISIBLE_TAGS);
            const extraTagCount = card.tags.length - visibleTags.length;

            return (
              <div
                key={card.id}
                data-card-row=""
                onClick={() => setPreviewCard(card)}
                className={`group relative flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                  isDimmed
                    ? 'border-neutral-200/60 bg-neutral-50/70 hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-800/70 dark:bg-neutral-900/30 dark:hover:border-neutral-700 dark:hover:bg-neutral-900/60'
                    : 'border-neutral-200/80 bg-white hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-700 dark:hover:bg-neutral-900'
                }`}
              >
                <div
                  data-card-content=""
                  className={`min-w-0 flex-1 space-y-1.5 ${isDimmed ? 'opacity-60' : ''}`}
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                      {CARD_TYPE_LABEL[card.type]}
                    </span>
                    {isArchived && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        <Archive className="h-3 w-3" aria-hidden="true" />
                        Archivé
                      </span>
                    )}
                    {isPaused && (
                      <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                        En pause
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPreviewCard(card);
                    }}
                    className="block w-full text-left text-sm leading-snug text-neutral-900 focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-100"
                  >
                    <MathText
                      text={getCardExcerpt(card)}
                      className="line-clamp-2"
                    />
                  </button>

                  {visibleTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 text-xs">
                      {visibleTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-neutral-200 px-1.5 py-0.5 text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"
                        >
                          {tag}
                        </span>
                      ))}
                      {extraTagCount > 0 && (
                        <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                          +{extraTagCount}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div
                  className="flex shrink-0 items-center gap-1.5"
                  onClick={(event) => event.stopPropagation()}
                >
                  <Switch
                    label="Vu en cours"
                    checked={card.seenInClass}
                    onChange={(next) => void handleToggleCardSeen(card, next)}
                    className={isDimmed ? 'opacity-60' : undefined}
                  />
                  <button
                    type="button"
                    aria-label="Modifier la carte"
                    title="Modifier"
                    onClick={(event) => {
                      event.stopPropagation();
                      setCreateOpen(false);
                      setEditTarget(card);
                    }}
                    className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Supprimer la carte"
                    title="Supprimer"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDeleteError(null);
                      setDeleteTarget(card);
                    }}
                    className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {node.type === 'chapter' && subchapterCardCount > 0 && (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          + {subchapterCardCount}{' '}
          {subchapterCardCount === 1 ? 'carte' : 'cartes'} dans les
          sous-chapitres
        </p>
      )}

      <CardPreviewModal
        card={previewCard}
        onClose={() => setPreviewCard(null)}
        onEdit={(card) => {
          setPreviewCard(null);
          setCreateOpen(false);
          setEditTarget(card);
        }}
      />

      <CardEditorModal
        open={editorOpen}
        mode={editTarget ? 'edit' : 'create'}
        initialCard={editTarget ?? undefined}
        defaultChapterId={defaultChapterId}
        defaultSubchapterId={defaultSubchapterId}
        onClose={() => {
          setCreateOpen(false);
          setEditTarget(null);
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Supprimer la carte"
        description="Supprimer cette carte définitivement ? Sa progression sera également perdue."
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
