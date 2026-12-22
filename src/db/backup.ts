import { getCardMediaIds } from '../engine/cardValidation';
import type { ConflictResolution, DeckMergePlan } from '../engine/deckMerge';
import {
  revisoFullBackupSchema,
  sanitizeImportedTags,
  type ExportedCard,
  type ExportedHierarchyNode,
  type RevisoDeckPackage,
  type RevisoFullBackup,
} from '../engine/deckSchema';
import {
  buildNodeIndex,
  getAncestors,
  getDescendantIds,
  getNodeEffectiveState,
} from '../engine/hierarchy';
import { nowIso } from '../lib/ids';
import type {
  AppSettings,
  Card,
  HierarchyNode,
  MediaItem,
  StudySheet,
} from '../types';
import { db } from './database';
import { deleteOrphanMediaInTx } from './media';
import { DEFAULT_SETTINGS } from './settings';

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface SelectiveExportOptions {
  scopeNodeId: string | null;
  includeHints: boolean;
  includeTags: boolean;
  includeSheets: boolean;
  meta?: RevisoDeckPackage['meta'];
}

export interface ApplyDeckMergeResult {
  nodesCreated: number;
  cardsCreated: number;
  cardsUpdated: number;
  cardsSkipped: number;
  sheetsCreated: number;
  sheetsUpdated: number;
  sheetsSkipped: number;
}

export interface RestoreBackupSummary {
  nodes: number;
  cards: number;
  progress: number;
  sheets: number;
  questions: number;
  sessions: number;
}

function toExportedNode(node: HierarchyNode): ExportedHierarchyNode {
  const { manualMastery: _manualMastery, offAnkiTasks: _offAnkiTasks, ...rest } =
    node;
  return rest;
}

function toExportedCard(
  card: Card,
  includeHints: boolean,
  includeTags: boolean,
): ExportedCard {
  const {
    locallyModified: _locallyModified,
    isOfficial: _isOfficial,
    sourceDeckId: _sourceDeckId,
    hint,
    tags,
    ...rest
  } = card;

  const exported: ExportedCard = {
    ...rest,
    tags: includeTags ? sanitizeImportedTags(tags).tags : [],
  };

  if (includeHints && hint !== undefined) {
    exported.hint = hint;
  }

  return exported;
}

function isNodeArchived(
  index: ReturnType<typeof buildNodeIndex>,
  nodeId: string,
): boolean {
  const state = getNodeEffectiveState(index, nodeId);
  return state.archived || state.archivedInherited;
}

/**
 * Exporte un périmètre sélectionné sous forme de paquet `.json` partageable,
 * sans jamais exposer `cardProgress`, `manualMastery`, `offAnkiTasks`,
 * `locallyModified`, `isOfficial`, `sourceDeckId` ni le tag « Points faibles ».
 */
export async function exportSelectiveDeck(
  options: SelectiveExportOptions,
): Promise<RevisoDeckPackage> {
  const { allNodes, allCards, allSheets, allMedia } = await db.transaction(
    'r',
    [db.hierarchyNodes, db.cards, db.studySheets, db.media],
    async () => {
      const [nodes, cards, sheets, media] = await Promise.all([
        db.hierarchyNodes.toArray(),
        db.cards.toArray(),
        db.studySheets.toArray(),
        db.media.toArray(),
      ]);
      return {
        allNodes: nodes,
        allCards: cards,
        allSheets: sheets,
        allMedia: media,
      };
    },
  );

  const index = buildNodeIndex(allNodes);
  let scopeNodes: HierarchyNode[] = [];
  let targetSubchapterOnlyId: string | null = null;
  let targetSubchapterParentId: string | null = null;
  const targetChapterIds = new Set<string>();
  const targetSubchapterIds = new Set<string>();

  if (options.scopeNodeId === null) {
    scopeNodes = allNodes.filter((node) => !isNodeArchived(index, node.id));
    for (const node of scopeNodes) {
      if (node.type === 'chapter') {
        targetChapterIds.add(node.id);
      } else if (node.type === 'subchapter') {
        targetSubchapterIds.add(node.id);
      }
    }
  } else {
    const scopeNode = index.byId.get(options.scopeNodeId);
    if (!scopeNode) {
      throw new BackupError('Périmètre sélectionné introuvable.');
    }

    const ancestors = getAncestors(index, scopeNode.id);
    const nonArchivedDescendants: HierarchyNode[] = [];
    for (const descId of getDescendantIds(index, scopeNode.id)) {
      const desc = index.byId.get(descId);
      if (desc && !isNodeArchived(index, desc.id)) {
        nonArchivedDescendants.push(desc);
      }
    }

    const seenNodeIds = new Set<string>();
    for (const node of [...ancestors, scopeNode, ...nonArchivedDescendants]) {
      if (seenNodeIds.has(node.id)) continue;
      seenNodeIds.add(node.id);
      scopeNodes.push(node);
    }

    if (!isNodeArchived(index, scopeNode.id)) {
      if (scopeNode.type === 'subchapter') {
        targetSubchapterOnlyId = scopeNode.id;
        targetSubchapterParentId = scopeNode.parentId;
      } else {
        for (const node of [scopeNode, ...nonArchivedDescendants]) {
          if (node.type === 'chapter') {
            targetChapterIds.add(node.id);
          } else if (node.type === 'subchapter') {
            targetSubchapterIds.add(node.id);
          }
        }
      }
    }
  }

  const isItemInScope = (
    chapterId: string,
    subchapterId?: string | null,
  ): boolean => {
    const normalizedSub =
      subchapterId && subchapterId.trim().length > 0 ? subchapterId : null;
    if (targetSubchapterOnlyId !== null) {
      return (
        chapterId === targetSubchapterParentId &&
        normalizedSub === targetSubchapterOnlyId
      );
    }
    if (!targetChapterIds.has(chapterId)) {
      return false;
    }
    if (normalizedSub !== null && !targetSubchapterIds.has(normalizedSub)) {
      return false;
    }
    return true;
  };

  const retainedCards = allCards.filter((card) =>
    isItemInScope(card.chapterId, card.subchapterId),
  );
  const retainedSheets: StudySheet[] = options.includeSheets
    ? allSheets
        .filter((sheet) => isItemInScope(sheet.chapterId, sheet.subchapterId))
        .map((sheet) => ({ ...sheet, mediaIds: [...sheet.mediaIds] }))
    : [];

  const referencedMediaIds = new Set<string>();
  for (const card of retainedCards) {
    for (const id of getCardMediaIds(card)) {
      referencedMediaIds.add(id);
    }
  }
  if (options.includeSheets) {
    for (const sheet of retainedSheets) {
      for (const id of sheet.mediaIds) {
        if (id.trim().length > 0) {
          referencedMediaIds.add(id);
        }
      }
    }
  }

  const retainedMedia: MediaItem[] = allMedia.filter((item) =>
    referencedMediaIds.has(item.id),
  );

  return {
    kind: 'reviso-deck',
    schemaVersion: 1,
    exportedAt: nowIso(),
    ...(options.meta !== undefined ? { meta: options.meta } : {}),
    hierarchyNodes: scopeNodes.map(toExportedNode),
    cards: retainedCards.map((card) =>
      toExportedCard(card, options.includeHints, options.includeTags),
    ),
    studySheets: retainedSheets,
    media: retainedMedia,
  };
}

function stripOriginFlags(card: Card): Card {
  const {
    isOfficial: _isOfficial,
    sourceDeckId: _sourceDeckId,
    locallyModified: _locallyModified,
    ...rest
  } = card;
  return rest;
}

/**
 * Applique transactionnellement un plan de fusion de paquet en préservant
 * `cardProgress` et `seenInClass`, en nettoyant les médias remplacés devenus
 * orphelins, et en n'octroyant le statut officiel que si `markAsOfficial` est vrai.
 */
export async function applyDeckMerge(params: {
  plan: DeckMergePlan;
  conflictResolutions?: Record<string, ConflictResolution>;
  sheetConflictResolutions?: Record<string, ConflictResolution>;
  markAsOfficial?: boolean;
  sourceDeckId?: string;
  deckVersion?: string;
}): Promise<ApplyDeckMergeResult> {
  if (params.plan.errors.length > 0) {
    throw new BackupError(params.plan.errors[0]);
  }

  const conflictResolutions = params.conflictResolutions ?? {};
  const sheetConflictResolutions = params.sheetConflictResolutions ?? {};
  const isOfficialImport =
    params.markAsOfficial === true &&
    Boolean(params.sourceDeckId) &&
    Boolean(params.deckVersion);

  return db.transaction(
    'rw',
    [
      db.hierarchyNodes,
      db.cards,
      db.studySheets,
      db.media,
      db.installedDecks,
      db.appSettings,
    ],
    async () => {
      const nowStr = nowIso();

      const finalCardsToCreate: Card[] = params.plan.cardsToCreate.map(
        (card) => {
          const clean = stripOriginFlags(card);
          if (isOfficialImport) {
            return {
              ...clean,
              isOfficial: true,
              sourceDeckId: params.sourceDeckId,
              locallyModified: false,
            };
          }
          return clean;
        },
      );

      const resolvedUpdatePairs: Array<{ existing: Card; incoming: Card }> = [
        ...params.plan.cardsToUpdate,
      ];
      let cardsSkipped = params.plan.cardsSkipped;

      for (const conflict of params.plan.conflicts) {
        const resolution = conflictResolutions[conflict.cardId] ?? 'keep_local';
        if (resolution === 'use_incoming') {
          resolvedUpdatePairs.push({
            existing: conflict.existing,
            incoming: conflict.incoming,
          });
        } else {
          cardsSkipped += 1;
        }
      }

      const finalCardsToUpdate: Array<{ existing: Card; incoming: Card }> =
        resolvedUpdatePairs.map(({ existing, incoming }) => {
          const cleanIncoming = stripOriginFlags(incoming);
          const nextCard: Card = {
            ...cleanIncoming,
            seenInClass: existing.seenInClass,
            createdAt: existing.createdAt,
          };
          if (isOfficialImport) {
            nextCard.isOfficial = true;
            nextCard.sourceDeckId = params.sourceDeckId;
            nextCard.locallyModified = false;
          } else if (existing.isOfficial || existing.sourceDeckId) {
            if (existing.isOfficial !== undefined) {
              nextCard.isOfficial = existing.isOfficial;
            }
            if (existing.sourceDeckId !== undefined) {
              nextCard.sourceDeckId = existing.sourceDeckId;
            }
            nextCard.locallyModified = true;
          }
          return { existing, incoming: nextCard };
        });

      const finalSheetsToCreate: StudySheet[] = [...params.plan.sheetsToCreate];
      const finalSheetsToUpdate: Array<{
        existing: StudySheet;
        incoming: StudySheet;
      }> = [...params.plan.sheetsToUpdate];
      let sheetsSkipped = params.plan.sheetsSkipped;

      for (const conflict of params.plan.sheetConflicts) {
        const resolution =
          sheetConflictResolutions[conflict.key] ??
          sheetConflictResolutions[conflict.existing.id] ??
          'keep_local';
        if (resolution === 'use_incoming') {
          finalSheetsToUpdate.push({
            existing: conflict.existing,
            incoming: conflict.incoming,
          });
        } else {
          sheetsSkipped += 1;
        }
      }

      // Médias réellement utilisés par les cartes et fiches retenues
      const retainedMediaIds = new Set<string>();
      for (const card of finalCardsToCreate) {
        for (const id of getCardMediaIds(card)) retainedMediaIds.add(id);
      }
      for (const { incoming } of finalCardsToUpdate) {
        for (const id of getCardMediaIds(incoming)) retainedMediaIds.add(id);
      }
      for (const sheet of finalSheetsToCreate) {
        for (const id of sheet.mediaIds) {
          if (id.trim().length > 0) retainedMediaIds.add(id);
        }
      }
      for (const { incoming } of finalSheetsToUpdate) {
        for (const id of incoming.mediaIds) {
          if (id.trim().length > 0) retainedMediaIds.add(id);
        }
      }

      const mediaToInsertMap = new Map<string, MediaItem>();
      for (const item of params.plan.mediaToUpsert) {
        if (retainedMediaIds.has(item.id) && !mediaToInsertMap.has(item.id)) {
          mediaToInsertMap.set(item.id, item);
        }
      }
      const mediaToInsert = [...mediaToInsertMap.values()];

      // Médias remplacés lors de l'écrasement de cartes ou fiches existantes
      const replacedMediaIds = new Set<string>();
      for (const { existing, incoming } of finalCardsToUpdate) {
        const nextIds = new Set(getCardMediaIds(incoming));
        for (const oldId of getCardMediaIds(existing)) {
          if (!nextIds.has(oldId)) replacedMediaIds.add(oldId);
        }
      }
      for (const { existing, incoming } of finalSheetsToUpdate) {
        const nextIds = new Set(incoming.mediaIds);
        for (const oldId of existing.mediaIds) {
          if (!nextIds.has(oldId)) replacedMediaIds.add(oldId);
        }
      }

      if (params.plan.nodesToCreate.length > 0) {
        await db.hierarchyNodes.bulkPut(params.plan.nodesToCreate);
      }
      if (mediaToInsert.length > 0) {
        await db.media.bulkPut(mediaToInsert);
      }

      const cardsToWrite = [
        ...finalCardsToCreate,
        ...finalCardsToUpdate.map((pair) => pair.incoming),
      ];
      if (cardsToWrite.length > 0) {
        await db.cards.bulkPut(cardsToWrite);
      }

      const sheetsToWrite = [
        ...finalSheetsToCreate,
        ...finalSheetsToUpdate.map((pair) => pair.incoming),
      ];
      if (sheetsToWrite.length > 0) {
        await db.studySheets.bulkPut(sheetsToWrite);
      }

      if (replacedMediaIds.size > 0) {
        await deleteOrphanMediaInTx(replacedMediaIds);
      }

      if (finalCardsToCreate.length > 0) {
        const currentSettings =
          (await db.appSettings.get('settings')) ??
          structuredClone(DEFAULT_SETTINGS);
        await db.appSettings.put({
          ...currentSettings,
          id: 'settings',
          cardsCreatedSinceBackup:
            currentSettings.cardsCreatedSinceBackup +
            finalCardsToCreate.length,
        });
      }

      if (isOfficialImport && params.sourceDeckId && params.deckVersion) {
        await db.installedDecks.put({
          deckId: params.sourceDeckId,
          version: params.deckVersion,
          installedAt: nowStr,
        });
      }

      return {
        nodesCreated: params.plan.nodesToCreate.length,
        cardsCreated: finalCardsToCreate.length,
        cardsUpdated: finalCardsToUpdate.length,
        cardsSkipped,
        sheetsCreated: finalSheetsToCreate.length,
        sheetsUpdated: finalSheetsToUpdate.length,
        sheetsSkipped,
      };
    },
  );
}

const ALL_BACKUP_TABLES = [
  db.hierarchyNodes,
  db.cards,
  db.media,
  db.cardProgress,
  db.studySheets,
  db.questions,
  db.studySessions,
  db.dailyActivity,
  db.installedDecks,
  db.appSettings,
] as const;

/**
 * Construit un instantané complet des 10 tables Dexie en lecture seule, sans
 * muter IndexedDB tant que le téléchargement du fichier n'a pas réussi.
 */
export async function buildFullBackupSnapshot(
  exportedAt = nowIso(),
): Promise<RevisoFullBackup> {
  return db.transaction('r', [...ALL_BACKUP_TABLES], async () => {
    const [
      hierarchyNodes,
      cards,
      media,
      cardProgress,
      studySheets,
      questions,
      studySessions,
      dailyActivity,
      installedDecks,
      rawAppSettings,
    ] = await Promise.all([
      db.hierarchyNodes.toArray(),
      db.cards.toArray(),
      db.media.toArray(),
      db.cardProgress.toArray(),
      db.studySheets.toArray(),
      db.questions.toArray(),
      db.studySessions.toArray(),
      db.dailyActivity.toArray(),
      db.installedDecks.toArray(),
      db.appSettings.toArray(),
    ]);

    const currentSettings =
      rawAppSettings.find((s) => s.id === 'settings') ??
      structuredClone(DEFAULT_SETTINGS);
    const snapshotSettings: AppSettings = {
      ...currentSettings,
      id: 'settings',
      lastBackupDate: exportedAt,
      cardsCreatedSinceBackup: 0,
    };
    const otherSettings = rawAppSettings.filter((s) => s.id !== 'settings');

    return {
      kind: 'reviso-backup',
      schemaVersion: 1,
      exportedAt,
      data: {
        hierarchyNodes,
        cards,
        media,
        cardProgress,
        studySheets,
        questions,
        studySessions,
        dailyActivity,
        installedDecks,
        appSettings: [snapshotSettings, ...otherSettings],
      },
    };
  });
}

/**
 * Enregistre la date de dernière sauvegarde et remet `cardsCreatedSinceBackup`
 * à 0 après confirmation du téléchargement.
 */
export async function markFullBackupCompleted(
  exportedAt: string,
): Promise<void> {
  await db.transaction('rw', db.appSettings, async () => {
    const currentSettings =
      (await db.appSettings.get('settings')) ??
      structuredClone(DEFAULT_SETTINGS);
    await db.appSettings.put({
      ...currentSettings,
      id: 'settings',
      lastBackupDate: exportedAt,
      cardsCreatedSinceBackup: 0,
    });
  });
}

/**
 * Exporte l'intégralité des 10 tables Dexie dans une sauvegarde complète,
 * met à jour `lastBackupDate` et remet `cardsCreatedSinceBackup` à 0.
 */
export async function exportFullBackup(): Promise<RevisoFullBackup> {
  const snapshot = await buildFullBackupSnapshot();
  await markFullBackupCompleted(snapshot.exportedAt);
  return snapshot;
}

/**
 * Valide strictement une sauvegarde complète `.reviso-backup.json` puis remplace
 * atomiquement les 10 tables Dexie en une seule transaction.
 */
export async function restoreFullBackup(
  rawText: string,
): Promise<RestoreBackupSummary> {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    throw new BackupError('Le fichier de sauvegarde est vide.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new BackupError('Le fichier sélectionné ne contient pas un JSON valide.');
  }

  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    !Array.isArray(parsed) &&
    (parsed as Record<string, unknown>).kind === 'reviso-deck'
  ) {
    throw new BackupError(
      'Ce fichier est un paquet de cartes (.json), pas une sauvegarde complète. Importez-le depuis Créer & Partager.',
    );
  }

  const validation = revisoFullBackupSchema.safeParse(parsed);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    const detail = firstIssue ? ` (${firstIssue.message})` : '';
    throw new BackupError(`Sauvegarde complète Reviso invalide${detail}`);
  }

  const { data } = validation.data;

  return db.transaction(
    'rw',
    [
      db.hierarchyNodes,
      db.cards,
      db.media,
      db.cardProgress,
      db.studySheets,
      db.questions,
      db.studySessions,
      db.dailyActivity,
      db.installedDecks,
      db.appSettings,
    ],
    async () => {
      await Promise.all([
        db.hierarchyNodes.clear(),
        db.cards.clear(),
        db.media.clear(),
        db.cardProgress.clear(),
        db.studySheets.clear(),
        db.questions.clear(),
        db.studySessions.clear(),
        db.dailyActivity.clear(),
        db.installedDecks.clear(),
        db.appSettings.clear(),
      ]);

      if (data.hierarchyNodes.length > 0) {
        await db.hierarchyNodes.bulkPut(data.hierarchyNodes);
      }
      if (data.cards.length > 0) {
        await db.cards.bulkPut(data.cards);
      }
      if (data.media.length > 0) {
        await db.media.bulkPut(data.media);
      }
      if (data.cardProgress.length > 0) {
        await db.cardProgress.bulkPut(data.cardProgress);
      }
      if (data.studySheets.length > 0) {
        await db.studySheets.bulkPut(data.studySheets);
      }
      if (data.questions.length > 0) {
        await db.questions.bulkPut(data.questions);
      }
      if (data.studySessions.length > 0) {
        await db.studySessions.bulkPut(data.studySessions);
      }
      if (data.dailyActivity.length > 0) {
        await db.dailyActivity.bulkPut(data.dailyActivity);
      }
      if (data.installedDecks.length > 0) {
        await db.installedDecks.bulkPut(data.installedDecks);
      }

      const rawSettings = data.appSettings.find((s) => s.id === 'settings');
      const restoredSettings: AppSettings = {
        ...structuredClone(DEFAULT_SETTINGS),
        ...(rawSettings ?? {}),
        id: 'settings',
        cardsCreatedSinceBackup: 0,
      };
      const otherSettings = data.appSettings.filter((s) => s.id !== 'settings');
      await db.appSettings.bulkPut([restoredSettings, ...otherSettings]);

      return {
        nodes: data.hierarchyNodes.length,
        cards: data.cards.length,
        progress: data.cardProgress.length,
        sheets: data.studySheets.length,
        questions: data.questions.length,
        sessions: data.studySessions.length,
      };
    },
  );
}
