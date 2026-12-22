import { useId, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Download, Share2, ShieldCheck } from 'lucide-react';
import { exportSelectiveDeck } from '../../db/backup';
import { db } from '../../db/database';
import { getCardMediaIds } from '../../engine/cardValidation';
import { toLocalDateKey } from '../../engine/fsrs';
import {
  getDescendantIds,
  getNodeEffectiveState,
  type NodeIndex,
} from '../../engine/hierarchy';
import { downloadJsonFile, slugifyFilename } from '../../lib/download';
import type { Card, StudySheet } from '../../types';
import { ScopeSelect } from '../training/ScopeSelect';

export interface ExportDeckTabProps {
  index: NodeIndex;
}

function isNodeArchived(index: NodeIndex, nodeId: string): boolean {
  const state = getNodeEffectiveState(index, nodeId);
  return state.archived || state.archivedInherited;
}

function computeScopeCounts(params: {
  index: NodeIndex;
  scopeNodeId: string | null;
  includeSheets: boolean;
  allCards: Card[];
  allSheets: StudySheet[];
  allMediaIds: Set<string>;
}): { cards: number; sheets: number; media: number } {
  const {
    index,
    scopeNodeId,
    includeSheets,
    allCards,
    allSheets,
    allMediaIds,
  } = params;

  let targetSubchapterOnlyId: string | null = null;
  let targetSubchapterParentId: string | null = null;
  const targetChapterIds = new Set<string>();
  const targetSubchapterIds = new Set<string>();

  if (scopeNodeId === null) {
    for (const node of index.byId.values()) {
      if (isNodeArchived(index, node.id)) continue;
      if (node.type === 'chapter') {
        targetChapterIds.add(node.id);
      } else if (node.type === 'subchapter') {
        targetSubchapterIds.add(node.id);
      }
    }
  } else {
    const scopeNode = index.byId.get(scopeNodeId);
    if (scopeNode && !isNodeArchived(index, scopeNode.id)) {
      if (scopeNode.type === 'subchapter') {
        targetSubchapterOnlyId = scopeNode.id;
        targetSubchapterParentId = scopeNode.parentId;
      } else {
        for (const id of [
          scopeNode.id,
          ...getDescendantIds(index, scopeNode.id),
        ]) {
          const node = index.byId.get(id);
          if (!node || isNodeArchived(index, node.id)) continue;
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
    if (!targetChapterIds.has(chapterId)) return false;
    if (normalizedSub !== null && !targetSubchapterIds.has(normalizedSub)) {
      return false;
    }
    return true;
  };

  const retainedCards = allCards.filter((card) =>
    isItemInScope(card.chapterId, card.subchapterId),
  );
  const retainedSheets = includeSheets
    ? allSheets.filter((sheet) =>
        isItemInScope(sheet.chapterId, sheet.subchapterId),
      )
    : [];

  const referencedMediaIds = new Set<string>();
  for (const card of retainedCards) {
    for (const id of getCardMediaIds(card)) {
      if (allMediaIds.has(id)) referencedMediaIds.add(id);
    }
  }
  if (includeSheets) {
    for (const sheet of retainedSheets) {
      for (const id of sheet.mediaIds) {
        if (id.trim().length > 0 && allMediaIds.has(id)) {
          referencedMediaIds.add(id);
        }
      }
    }
  }

  return {
    cards: retainedCards.length,
    sheets: retainedSheets.length,
    media: referencedMediaIds.size,
  };
}

export function ExportDeckTab({ index }: ExportDeckTabProps) {
  const scopeSelectId = useId();
  const [scopeNodeId, setScopeNodeId] = useState<string | null>(null);
  const [includeHints, setIncludeHints] = useState(true);
  const [includeTags, setIncludeTags] = useState(true);
  const [includeSheets, setIncludeSheets] = useState(true);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  const counts = useLiveQuery(async () => {
    const [allCards, allSheets, allMedia] = await Promise.all([
      db.cards.toArray(),
      db.studySheets.toArray(),
      db.media.toArray(),
    ]);
    const allMediaIds = new Set(allMedia.map((m) => m.id));
    return computeScopeCounts({
      index,
      scopeNodeId,
      includeSheets,
      allCards,
      allSheets,
      allMediaIds,
    });
  }, [index, scopeNodeId, includeSheets]);

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    setExportSuccess(null);

    try {
      const pkg = await exportSelectiveDeck({
        scopeNodeId,
        includeHints,
        includeTags,
        includeSheets,
      });

      const scopeLabel = scopeNodeId
        ? (index.byId.get(scopeNodeId)?.name ?? 'paquet')
        : 'programme-complet';
      const dateKey = toLocalDateKey(new Date());
      const filename = `reviso-paquet-${slugifyFilename(scopeLabel)}-${dateKey}.json`;

      downloadJsonFile(filename, pkg);
      setExportSuccess(
        `Paquet exporté : ${filename} (${pkg.cards.length} carte(s), ${pkg.studySheets?.length ?? 0} fiche(s)).`,
      );
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : "Impossible d'exporter ce paquet.";
      setExportError(detail);
    } finally {
      setExporting(false);
    }
  };

  const hasContent = (counts?.cards ?? 0) > 0 || (counts?.sheets ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-900 dark:text-neutral-100">
            <Share2
              className="h-4 w-4 text-sky-600 dark:text-sky-400"
              aria-hidden="true"
            />
            Exporter un paquet partageable (.json)
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Partagez une matière, un chapitre ou tout votre programme actif
            avec vos camarades sans exposer vos données personnelles.
          </p>
        </div>
      </div>

      <div className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <ScopeSelect
          id={scopeSelectId}
          index={index}
          value={scopeNodeId}
          onChange={(next) => {
            setScopeNodeId(next);
            setExportError(null);
            setExportSuccess(null);
          }}
          label="Périmètre à exporter"
        />

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
            Éléments inclus dans le paquet
          </legend>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={includeHints}
                onChange={(event) => {
                  setIncludeHints(event.target.checked);
                  setExportSuccess(null);
                }}
                className="h-4 w-4 rounded accent-neutral-900 dark:accent-neutral-100"
              />
              <span>Inclure les Indices 💡</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={includeTags}
                onChange={(event) => {
                  setIncludeTags(event.target.checked);
                  setExportSuccess(null);
                }}
                className="h-4 w-4 rounded accent-neutral-900 dark:accent-neutral-100"
              />
              <span>Inclure les Tags (sans Points faibles)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={includeSheets}
                onChange={(event) => {
                  setIncludeSheets(event.target.checked);
                  setExportSuccess(null);
                }}
                className="h-4 w-4 rounded accent-neutral-900 dark:accent-neutral-100"
              />
              <span>Inclure les Fiches de synthèse</span>
            </label>
          </div>
        </fieldset>

        <div className="grid grid-cols-3 gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-center dark:border-neutral-800 dark:bg-neutral-950/50">
          <div>
            <p
              data-testid="export-count-cards"
              className="text-xl font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
            >
              {counts ? counts.cards : '…'}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Carte(s)
            </p>
          </div>
          <div>
            <p
              data-testid="export-count-sheets"
              className="text-xl font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
            >
              {counts ? counts.sheets : '…'}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Fiche(s)
            </p>
          </div>
          <div>
            <p
              data-testid="export-count-media"
              className="text-xl font-semibold tabular-nums text-neutral-900 dark:text-neutral-100"
            >
              {counts ? counts.media : '…'}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Média(s)
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50/60 p-3.5 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/40 dark:text-neutral-300">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <p>
            Confidentialité garantie : votre progression FSRS, vos statistiques
            personnelles, vos tâches hors-ligne, le tag{' '}
            <strong>Points faibles</strong> et les drapeaux officiels ne sont
            jamais exportés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={exporting || !counts || !hasContent}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Export en cours…' : 'Exporter le paquet (.json)'}
          </button>

          {counts && !hasContent && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Aucune carte ni fiche de synthèse à exporter dans ce périmètre.
            </p>
          )}
        </div>

        {exportError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
          >
            {exportError}
          </div>
        )}

        {exportSuccess && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <p>{exportSuccess}</p>
          </div>
        )}
      </div>
    </div>
  );
}
