import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { applyDeckMerge } from '../../db/backup';
import { db } from '../../db/database';
import { planDeckMerge, type ConflictResolution, type DeckMergePlan } from '../../engine/deckMerge';
import {
  compareVersions,
  normalizeDeckPackage,
  type DeckManifestEntry,
} from '../../engine/deckSchema';
import {
  fetchOfficialDeck,
  loadDeckManifest,
  type LoadedManifest,
} from '../../lib/deckLibrary';
import { ConflictResolutionModal } from './ConflictResolutionModal';

function formatVersionLabel(version: string): string {
  const trimmed = version.trim();
  return /^[vV]/.test(trimmed) ? trimmed : `v${trimmed}`;
}

function formatCachedDate(isoDate?: string): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function LibraryTab() {
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState<LoadedManifest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [busyDeckId, setBusyDeckId] = useState<string | null>(null);
  const [submittingConflict, setSubmittingConflict] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [pendingConflict, setPendingConflict] = useState<{
    entry: DeckManifestEntry;
    plan: DeckMergePlan;
  } | null>(null);

  const installedDecks = useLiveQuery(() => db.installedDecks.toArray());

  const installedById = useMemo(() => {
    const map = new Map<string, { version: string; installedAt: string }>();
    for (const item of installedDecks ?? []) {
      map.set(item.deckId, {
        version: item.version,
        installedAt: item.installedAt,
      });
    }
    return map;
  }, [installedDecks]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await loadDeckManifest();
        if (cancelled) return;
        setLoaded(result);
        setLoadError(null);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Impossible de charger la bibliothèque officielle.';
        setLoadError(message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefresh = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await loadDeckManifest();
      setLoaded(result);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossible de charger la bibliothèque officielle.';
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  };

  const executeOfficialMerge = async (
    entry: DeckManifestEntry,
    plan: DeckMergePlan,
    resolutions?: {
      cards: Record<string, ConflictResolution>;
      sheets: Record<string, ConflictResolution>;
    },
  ) => {
    // Frontière stricte SPEC.md §1.2 : seul LibraryTab marque les paquets officiels.
    const result = await applyDeckMerge({
      plan,
      conflictResolutions: resolutions?.cards,
      sheetConflictResolutions: resolutions?.sheets,
      markAsOfficial: true,
      sourceDeckId: entry.id,
      deckVersion: entry.version,
    });

    setActionSuccess(
      `Paquet officiel « ${entry.title} » (${formatVersionLabel(entry.version)}) installé : ${result.cardsCreated} ajoutée(s), ${result.cardsUpdated} mise(s) à jour.`,
    );
  };

  const handleInstallOrUpdate = async (entry: DeckManifestEntry) => {
    if (busyDeckId || submittingConflict) return;
    setBusyDeckId(entry.id);
    setActionError(null);
    setActionSuccess(null);

    try {
      const pkg = await fetchOfficialDeck(entry.file);
      const parsed = normalizeDeckPackage(pkg);
      if (!parsed.ok) {
        setActionError(parsed.errors[0] ?? 'Paquet officiel invalide.');
        return;
      }

      const [existingNodes, existingCards, existingSheets] = await Promise.all([
        db.hierarchyNodes.toArray(),
        db.cards.toArray(),
        db.studySheets.toArray(),
      ]);

      const plan = planDeckMerge({
        bundle: parsed.bundle,
        existingNodes,
        existingCards,
        existingSheets,
        strategy: 'ask',
      });

      if (plan.errors.length > 0) {
        setActionError(plan.errors[0]);
        return;
      }

      if (plan.conflicts.length > 0 || plan.sheetConflicts.length > 0) {
        setPendingConflict({ entry, plan });
        return;
      }

      await executeOfficialMerge(entry, plan);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Impossible d'installer ce paquet officiel.";
      setActionError(message);
    } finally {
      setBusyDeckId(null);
    }
  };

  const cachedDateLabel = formatCachedDate(loaded?.cachedAt);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-900 dark:text-neutral-100">
              <BookOpen
                className="h-4 w-4 text-sky-600 dark:text-sky-400"
                aria-hidden="true"
              />
              Bibliothèque officielle
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Installez et mettez à jour des paquets officiels vérifiés. Vos
              cartes modifiées localement sont protégées lors des mises à jour.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Actualiser
          </button>
        </div>
      </div>

      {loaded?.fromCache && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs font-medium text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Catalogue affiché depuis le cache hors-ligne
            {cachedDateLabel ? ` (enregistré le ${cachedDateLabel})` : ''}.
          </span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
        >
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <p>{actionSuccess}</p>
        </div>
      )}

      {loadError && loaded && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
        >
          <p>{loadError}</p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRefresh()}
            className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-neutral-900 dark:text-red-200 dark:hover:bg-red-950/50"
          >
            Réessayer
          </button>
        </div>
      )}

      {loading && !loaded ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
          Chargement du catalogue officiel…
        </div>
      ) : loadError && !loaded ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-red-200 bg-red-50/80 p-6 text-center text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
        >
          <p>{loadError}</p>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="rounded-xl border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-neutral-900 dark:text-red-200 dark:hover:bg-red-950/50"
          >
            Réessayer
          </button>
        </div>
      ) : loaded && loaded.manifest.decks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900/50 dark:text-neutral-400">
          Aucun paquet officiel disponible pour le moment.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {loaded?.manifest.decks.map((entry) => {
            const installed = installedById.get(entry.id);
            const hasUpdate =
              installed !== undefined &&
              compareVersions(entry.version, installed.version) > 0;
            const isUpToDate =
              installed !== undefined &&
              compareVersions(entry.version, installed.version) <= 0;
            const isBusy = busyDeckId === entry.id;

            return (
              <article
                key={entry.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs sm:flex-row sm:items-start dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900 dark:bg-sky-950/60 dark:text-sky-200">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Officiel
                    </span>
                    <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      {formatVersionLabel(entry.version)}
                    </span>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">
                      {entry.cardCount}{' '}
                      {entry.cardCount > 1 ? 'cartes' : 'carte'}
                    </span>
                    {isUpToDate && (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                        Installé
                      </span>
                    )}
                    {hasUpdate && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                        Mise à jour dispo (
                        {formatVersionLabel(installed.version)} →{' '}
                        {formatVersionLabel(entry.version)})
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                    {entry.title}
                  </h3>

                  {entry.description && (
                    <p className="text-sm text-neutral-600 dark:text-neutral-300">
                      {entry.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {entry.subject && (
                      <span className="rounded-md border border-neutral-200 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:border-neutral-700 dark:text-neutral-300">
                        {entry.subject}
                      </span>
                    )}
                    {entry.tags?.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {installedDecks === undefined ? (
                    <span
                      aria-hidden="true"
                      className="h-9 w-24 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800"
                    />
                  ) : (
                    <>
                      {!installed && (
                        <button
                          type="button"
                          disabled={Boolean(busyDeckId) || submittingConflict}
                          onClick={() => void handleInstallOrUpdate(entry)}
                          className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                        >
                          {isBusy ? 'Installation…' : 'Installer'}
                        </button>
                      )}

                      {hasUpdate && (
                        <button
                          type="button"
                          disabled={Boolean(busyDeckId) || submittingConflict}
                          onClick={() => void handleInstallOrUpdate(entry)}
                          className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                        >
                          {isBusy ? 'Mise à jour…' : 'Mettre à jour'}
                        </button>
                      )}

                      {isUpToDate && (
                        <button
                          type="button"
                          disabled={Boolean(busyDeckId) || submittingConflict}
                          onClick={() => void handleInstallOrUpdate(entry)}
                          className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800"
                        >
                          {isBusy ? 'Réinstallation…' : 'Réinstaller'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConflictResolutionModal
        open={Boolean(pendingConflict)}
        cardConflicts={pendingConflict?.plan.conflicts ?? []}
        sheetConflicts={pendingConflict?.plan.sheetConflicts ?? []}
        submitting={submittingConflict}
        onCancel={() => {
          if (!submittingConflict) {
            setPendingConflict(null);
          }
        }}
        onConfirm={async (res) => {
          if (!pendingConflict || submittingConflict) return;
          setSubmittingConflict(true);
          setActionError(null);
          try {
            await executeOfficialMerge(
              pendingConflict.entry,
              pendingConflict.plan,
              res,
            );
            setPendingConflict(null);
          } catch (err) {
            const message =
              err instanceof Error
                ? err.message
                : "Échec de l'application des conflits.";
            setPendingConflict(null);
            setActionError(message);
          } finally {
            setSubmittingConflict(false);
          }
        }}
      />
    </div>
  );
}
