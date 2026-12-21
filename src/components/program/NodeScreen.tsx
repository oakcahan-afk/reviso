import { useMemo, useState, type ButtonHTMLAttributes, type CSSProperties } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, FileText, Play, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { db } from '../../db/database';
import {
  HierarchyError,
  createNode,
  deleteNodeCascade,
  moveNode,
  setArchived,
  setManualMastery,
  setSeenInClass,
  updateNode,
} from '../../db/hierarchy';
import { DEFAULT_SETTINGS } from '../../db/settings';
import { findSheetForNode } from '../../db/studySheets';
import { countAnnalesByNode } from '../../engine/annales';
import {
  CHILD_TYPE,
  getAncestors,
  getChildren,
  getNodeEffectiveState,
  type NodeIndex,
} from '../../engine/hierarchy';
import { computeNodeMastery } from '../../engine/mastery';
import { buildDailyQueue } from '../../engine/sessionQueue';
import type {
  Card,
  CardProgress,
  HierarchyNode,
  NodeType,
  StudySessionConfig,
  StudySheet,
} from '../../types';
import { LoadDemoButton } from '../common/LoadDemoButton';
import { Switch } from '../common/Switch';
import { StudySheetModal } from '../sheets/StudySheetModal';
import { resolveScopeSubjectId } from '../training/scopeHelpers';
import { CardListSection } from './CardListSection';
import { ColorDialog } from './ColorDialog';
import { DeleteNodeDialog } from './DeleteNodeDialog';
import { ExamDateDialog } from './ExamDateDialog';
import { GradingScaleDialog } from './GradingScaleDialog';
import { MasteryPicker } from './MasteryBadge';
import { NameDialog } from './NameDialog';
import { NodeActionsMenu } from './NodeActionsMenu';
import { NodeRow, type NodeRowProps } from './NodeRow';
import {
  NODE_TYPE_LABEL,
  NODE_TYPE_PLURAL,
  SUBJECT_COLORS,
  formatExamDate,
} from './labels';

export interface NodeScreenProps {
  nodeId: string | null;
  index: NodeIndex;
  showArchived: boolean;
  onNavigate: (id: string | null) => void;
}

const CREATE_TITLE: Record<NodeType, string> = {
  year: 'Nouvelle année',
  semester: 'Nouveau semestre',
  subject: 'Nouvelle matière',
  chapter: 'Nouveau chapitre',
  subchapter: 'Nouveau sous-chapitre',
};

const EMPTY_CARDS: Card[] = [];
const EMPTY_PROGRESS: CardProgress[] = [];
const EMPTY_SHEETS: StudySheet[] = [];

function capitalize(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text;
}

function isReviewableType(type: NodeType): boolean {
  return type === 'subject' || type === 'chapter' || type === 'subchapter';
}

function SortableNodeRow(props: NodeRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.node.id });

  const transformValue = CSS.Transform.toString(transform);
  const rowStyle: CSSProperties | undefined =
    transformValue || transition
      ? {
          ...(transformValue ? { transform: transformValue } : {}),
          ...(transition ? { transition } : {}),
        }
      : undefined;

  const dragHandleProps = {
    ...attributes,
    ...listeners,
  } as ButtonHTMLAttributes<HTMLButtonElement>;

  return (
    <NodeRow
      {...props}
      rowRef={setNodeRef}
      rowStyle={rowStyle}
      isDragging={isDragging}
      dragHandleProps={dragHandleProps}
    />
  );
}

export function NodeScreen({
  nodeId,
  index,
  showArchived,
  onNavigate,
}: NodeScreenProps) {
  const navigate = useNavigate();
  const [now] = useState(() => new Date());
  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<HierarchyNode | null>(null);
  const [colorTarget, setColorTarget] = useState<HierarchyNode | null>(null);
  const [examDateTarget, setExamDateTarget] = useState<HierarchyNode | null>(
    null,
  );
  const [gradingScaleTarget, setGradingScaleTarget] =
    useState<HierarchyNode | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HierarchyNode | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const cards = useLiveQuery(() => db.cards.toArray());
  const progressList = useLiveQuery(() => db.cardProgress.toArray());
  const studySheets = useLiveQuery(() => db.studySheets.toArray());
  const settings = useLiveQuery(
    async () => (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS,
  );

  const allCards = cards ?? EMPTY_CARDS;
  const allSheets = studySheets ?? EMPTY_SHEETS;
  const activeSettings = settings ?? DEFAULT_SETTINGS;

  const progressMap = useMemo(() => {
    const map = new Map<string, CardProgress>();
    for (const item of progressList ?? EMPTY_PROGRESS) {
      map.set(item.cardId, item);
    }
    return map;
  }, [progressList]);

  const annaleCounts = useMemo(
    () => countAnnalesByNode(allCards, index),
    [allCards, index],
  );

  const currentNode = nodeId !== null ? index.byId.get(nodeId) : undefined;
  const currentState = currentNode
    ? getNodeEffectiveState(index, currentNode.id)
    : null;
  const isHeaderArchived =
    currentState !== null &&
    (currentState.archived || currentState.archivedInherited);

  const allChildren = useMemo(
    () => getChildren(index, nodeId),
    [index, nodeId],
  );
  const visibleChildren = useMemo(
    () =>
      showArchived
        ? allChildren
        : allChildren.filter((child) => {
            const state = getNodeEffectiveState(index, child.id);
            return !state.archived && !state.archivedInherited;
          }),
    [allChildren, index, showArchived],
  );

  const currentDailyQueue = useMemo(() => {
    if (!currentNode || !isReviewableType(currentNode.type) || isHeaderArchived) {
      return EMPTY_CARDS;
    }
    return buildDailyQueue({
      cards: allCards,
      progressMap,
      index,
      settings: activeSettings,
      scopeNodeId: currentNode.id,
      now,
    }).queue;
  }, [
    currentNode,
    isHeaderArchived,
    allCards,
    progressMap,
    index,
    activeSettings,
    now,
  ]);

  const childDailyQueues = useMemo(() => {
    const map = new Map<string, Card[]>();
    for (const child of visibleChildren) {
      if (!isReviewableType(child.type)) continue;
      const childState = getNodeEffectiveState(index, child.id);
      if (childState.archived || childState.archivedInherited) continue;
      const result = buildDailyQueue({
        cards: allCards,
        progressMap,
        index,
        settings: activeSettings,
        scopeNodeId: child.id,
        now,
      });
      map.set(child.id, result.queue);
    }
    return map;
  }, [visibleChildren, index, allCards, progressMap, activeSettings, now]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  if (nodeId !== null && !currentNode) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/40">
        <h1 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          Élément introuvable
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Cet élément a peut-être été supprimé ou déplacé.
        </p>
        <Link
          to="/programme"
          className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
        >
          Retour au programme
        </Link>
      </div>
    );
  }

  const childType: NodeType | null = currentNode
    ? CHILD_TYPE[currentNode.type]
    : 'year';
  const hasHiddenArchived = !showArchived && allChildren.length > visibleChildren.length;
  const isProgramEmpty = nodeId === null && index.byId.size === 0;

  const launchNodeReview = (targetNode: HierarchyNode, queueCards: Card[]) => {
    if (queueCards.length === 0) return;
    const subjectId = resolveScopeSubjectId(targetNode.id, index);
    const sessionConfig: StudySessionConfig = {
      mode: 'daily',
      title: `Révision — ${targetNode.name}`,
      cardIds: queueCards.map((card) => card.id),
      updateFsrs: true,
      ...(subjectId !== undefined ? { subjectId } : {}),
      returnTo: nodeId ? `/programme/${nodeId}` : '/programme',
    };
    void navigate('/session', { state: sessionConfig });
  };

  const handleCreate = async (name: string) => {
    setActionError(null);
    const existingSiblingsCount = getChildren(index, nodeId).length;
    const created = await createNode(nodeId, name);
    if (created.type === 'subject') {
      await updateNode(created.id, {
        color: SUBJECT_COLORS[existingSiblingsCount % SUBJECT_COLORS.length],
      });
    }
  };

  const handleRename = async (name: string) => {
    if (!renameTarget) return;
    setActionError(null);
    await updateNode(renameTarget.id, { name });
  };

  const handleColor = async (target: HierarchyNode, color: string) => {
    setActionError(null);
    await updateNode(target.id, { color });
  };

  const handleExamDate = async (
    target: HierarchyNode,
    examDate: string | null,
  ) => {
    setActionError(null);
    await updateNode(target.id, { examDate });
  };

  const handleToggleArchive = async (target: HierarchyNode) => {
    setActionError(null);
    try {
      await setArchived(target.id, !target.archived);
    } catch (err) {
      setActionError(
        err instanceof HierarchyError
          ? err.message
          : "Impossible de modifier l'archivage.",
      );
    }
  };

  const handleToggleSeenInClass = async (
    target: HierarchyNode,
    next: boolean,
  ) => {
    setActionError(null);
    try {
      await setSeenInClass(target.id, next);
    } catch (err) {
      setActionError(
        err instanceof HierarchyError
          ? err.message
          : "Impossible de modifier l'état « Vu en cours ».",
      );
    }
  };

  const handleDelete = async (target: HierarchyNode) => {
    setActionError(null);
    const shouldNavigateToParent =
      nodeId !== null &&
      (target.id === nodeId ||
        getAncestors(index, nodeId).some((ancestor) => ancestor.id === target.id));
    await deleteNodeCascade(target.id);
    if (shouldNavigateToParent) {
      onNavigate(target.parentId);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setActionError(null);
    void moveNode(String(active.id), String(over.id)).catch((err: unknown) => {
      setActionError(
        err instanceof HierarchyError
          ? err.message
          : 'Impossible de réorganiser les éléments.',
      );
    });
  };

  const isHeaderPaused =
    currentState !== null &&
    (currentState.paused || currentState.pausedInherited);
  const isHeaderPauseable =
    currentNode?.type === 'chapter' || currentNode?.type === 'subchapter';
  const currentMastery =
    currentNode !== undefined && isHeaderPauseable
      ? computeNodeMastery(
          currentNode,
          allCards,
          progressMap,
          index,
          annaleCounts,
        )
      : null;
  const sheetChapterId =
    currentNode?.type === 'chapter'
      ? currentNode.id
      : currentNode?.type === 'subchapter'
        ? (currentNode.parentId ?? null)
        : null;
  const sheetSubchapterId =
    currentNode?.type === 'subchapter' ? currentNode.id : null;
  const currentSheet =
    sheetChapterId !== null
      ? findSheetForNode(allSheets, sheetChapterId, sheetSubchapterId)
      : undefined;
  const showHeaderExamDate =
    currentNode !== undefined &&
    (currentNode.type === 'semester' || currentNode.type === 'subject') &&
    Boolean(currentNode.examDate);
  const currentAnnaleCount = currentNode
    ? (annaleCounts.get(currentNode.id) ?? 0)
    : 0;
  const showHeaderAnnaleBadge =
    currentNode !== undefined &&
    isReviewableType(currentNode.type) &&
    currentAnnaleCount > 0;
  const showHeaderReviewButton =
    currentNode !== undefined &&
    isReviewableType(currentNode.type) &&
    !isHeaderArchived;

  return (
    <div className="space-y-6">
      {currentNode ? (
        <header
          data-node-header=""
          className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4 dark:border-neutral-800"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {NODE_TYPE_LABEL[currentNode.type]}
            </p>
            <div className="flex min-w-0 items-center gap-2.5">
              {currentNode.type === 'subject' && currentNode.color && (
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: currentNode.color }}
                  aria-hidden="true"
                />
              )}
              <h1 className="truncate text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                {currentNode.name}
              </h1>
            </div>
            {(currentMastery !== null ||
              showHeaderExamDate ||
              showHeaderAnnaleBadge ||
              isHeaderArchived ||
              isHeaderPaused) && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {currentMastery !== null && (
                  <MasteryPicker
                    nodeId={currentNode.id}
                    stats={currentMastery}
                    onSelect={(level) => setManualMastery(currentNode.id, level)}
                  />
                )}
                {showHeaderExamDate && currentNode.examDate && (
                  <span
                    title={currentNode.examDate}
                    className="rounded-md bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                  >
                    {formatExamDate(currentNode.examDate)}
                  </span>
                )}
                {showHeaderAnnaleBadge && (
                  <span className="inline-flex items-center rounded-md bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                    Tombé {currentAnnaleCount}×
                  </span>
                )}
                {isHeaderArchived && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                    <Archive className="h-3 w-3" aria-hidden="true" />
                    Archivé
                  </span>
                )}
                {isHeaderPaused && (
                  <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    En pause
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap shrink-0 items-center gap-3">
            {sheetChapterId !== null && (
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                  currentSheet !== undefined
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Fiche de synthèse</span>
              </button>
            )}
            {showHeaderReviewButton && (
              <button
                type="button"
                disabled={currentDailyQueue.length === 0}
                onClick={() => launchNodeReview(currentNode, currentDailyQueue)}
                title={
                  currentDailyQueue.length === 0
                    ? "Aucune carte à réviser aujourd'hui"
                    : `Réviser ${currentNode.name} (${currentDailyQueue.length})`
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Réviser</span>{' '}
                <span className="rounded bg-white/15 px-1.5 py-0.5 text-xs tabular-nums dark:bg-neutral-900/15">
                  ({currentDailyQueue.length})
                </span>
              </button>
            )}
            {isHeaderPauseable && (
              <Switch
                label="Vu en cours"
                showLabel
                checked={currentNode.seenInClass}
                onChange={(next) => void handleToggleSeenInClass(currentNode, next)}
              />
            )}
            <NodeActionsMenu
              node={currentNode}
              onRename={() => setRenameTarget(currentNode)}
              onColor={
                currentNode.type === 'subject'
                  ? () => setColorTarget(currentNode)
                  : undefined
              }
              onExamDate={
                currentNode.type === 'semester' || currentNode.type === 'subject'
                  ? () => setExamDateTarget(currentNode)
                  : undefined
              }
              onGradingScale={
                currentNode.type === 'subject'
                  ? () => setGradingScaleTarget(currentNode)
                  : undefined
              }
              onToggleArchive={() => void handleToggleArchive(currentNode)}
              onDelete={() => setDeleteTarget(currentNode)}
            />
          </div>
        </header>
      ) : (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Programme
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Organisez vos années, semestres, matières et chapitres.
            </p>
          </div>
          <button
            type="button"
            aria-label="+ Année"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-950"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Année</span>
          </button>
        </header>
      )}

      {actionError && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          {actionError}
        </p>
      )}

      {childType !== null && (
        <section className="space-y-3">
          {currentNode && (
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
                {capitalize(NODE_TYPE_PLURAL[childType])}
              </h2>
              <button
                type="button"
                aria-label={`+ ${NODE_TYPE_LABEL[childType]}`}
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-950"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{NODE_TYPE_LABEL[childType]}</span>
              </button>
            </div>
          )}

          {isProgramEmpty ? (
            <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-6 dark:border-neutral-700 dark:bg-neutral-900/40">
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                Votre programme est vide.
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Ajoutez une année pour commencer, ou chargez un exemple prêt à
                explorer.
              </p>
              <LoadDemoButton />
            </div>
          ) : visibleChildren.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-200 px-4 py-6 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              {hasHiddenArchived
                ? 'Tous les éléments de ce niveau sont archivés. Cochez « Afficher archivés » pour les voir.'
                : `Aucun élément dans ce niveau.`}
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={visibleChildren.map((child) => child.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {visibleChildren.map((child) => {
                    const childQueue = childDailyQueues.get(child.id);
                    const childMastery =
                      child.type === 'chapter' || child.type === 'subchapter'
                        ? computeNodeMastery(
                            child,
                            allCards,
                            progressMap,
                            index,
                            annaleCounts,
                          )
                        : undefined;
                    return (
                      <SortableNodeRow
                        key={child.id}
                        node={child}
                        childCount={getChildren(index, child.id).length}
                        childType={CHILD_TYPE[child.type]}
                        state={getNodeEffectiveState(index, child.id)}
                        dueCount={childQueue?.length}
                        annaleCount={annaleCounts.get(child.id) ?? 0}
                        mastery={childMastery}
                        onReview={
                          childQueue !== undefined
                            ? (target) => launchNodeReview(target, childQueue)
                            : undefined
                        }
                        onGradingScale={
                          child.type === 'subject'
                            ? setGradingScaleTarget
                            : undefined
                        }
                        onNavigate={(id) => onNavigate(id)}
                        onToggleSeenInClass={(target, next) =>
                          void handleToggleSeenInClass(target, next)
                        }
                        onRename={setRenameTarget}
                        onColor={setColorTarget}
                        onExamDate={setExamDateTarget}
                        onToggleArchive={(target) =>
                          void handleToggleArchive(target)
                        }
                        onDelete={setDeleteTarget}
                      />
                    );
                  })}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </section>
      )}

      {(currentNode?.type === 'chapter' ||
        currentNode?.type === 'subchapter') && (
        <CardListSection key={currentNode.id} node={currentNode} index={index} />
      )}

      {childType !== null && (
        <NameDialog
          open={createOpen}
          title={CREATE_TITLE[childType]}
          label="Nom"
          placeholder={`Ex. ${NODE_TYPE_LABEL[childType]}`}
          submitLabel="Créer"
          onSubmit={handleCreate}
          onClose={() => setCreateOpen(false)}
        />
      )}

      <NameDialog
        open={renameTarget !== null}
        title="Renommer"
        label="Nom"
        initialValue={renameTarget?.name ?? ''}
        submitLabel="Enregistrer"
        onSubmit={handleRename}
        onClose={() => setRenameTarget(null)}
      />

      <ColorDialog
        node={colorTarget}
        onSubmit={handleColor}
        onClose={() => setColorTarget(null)}
      />

      <ExamDateDialog
        node={examDateTarget}
        onSubmit={handleExamDate}
        onClose={() => setExamDateTarget(null)}
      />

      <GradingScaleDialog
        node={gradingScaleTarget}
        defaultScale={activeSettings.defaultQcmGradingScale}
        onClose={() => setGradingScaleTarget(null)}
      />

      <DeleteNodeDialog
        node={deleteTarget}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />

      {currentNode && sheetChapterId !== null && (
        <StudySheetModal
          open={sheetOpen}
          chapterId={sheetChapterId}
          subchapterId={sheetSubchapterId}
          nodeName={currentNode.name}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}
