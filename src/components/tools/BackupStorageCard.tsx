import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, HardDrive, Upload } from 'lucide-react';
import {
  buildFullBackupSnapshot,
  markFullBackupCompleted,
  restoreFullBackup,
  type RestoreBackupSummary,
} from '../../db/backup';
import { db } from '../../db/database';
import { DEFAULT_SETTINGS } from '../../db/settings';
import { revisoFullBackupSchema } from '../../engine/deckSchema';
import { toLocalDateKey } from '../../engine/fsrs';
import { downloadJsonFile } from '../../lib/download';
import type { AppSettings } from '../../types';
import { ConfirmDialog } from '../common/ConfirmDialog';

export interface BackupStorageCardProps {
  settings?: AppSettings;
}

interface StorageEstimateState {
  loaded: boolean;
  supported: boolean;
  usage: number | null;
  quota: number | null;
}

interface PendingRestore {
  rawText: string;
  summary: RestoreBackupSummary;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${Math.round(bytes)} o`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',')} Go`;
}

function formatBackupDate(iso: string | null): string {
  if (!iso) return 'Jamais sauvegardé';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Jamais sauvegardé';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function BackupStorageCard({ settings: settingsProp }: BackupStorageCardProps = {}) {
  const headingId = useId();
  const restoreInputId = useId();

  const queriedSettings = useLiveQuery(
    async () => {
      if (settingsProp !== undefined) return settingsProp;
      return (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS;
    },
    [settingsProp],
  );
  const settings = settingsProp ?? queriedSettings;

  const [storageState, setStorageState] = useState<StorageEstimateState>({
    loaded: false,
    supported: false,
    usage: null,
    quota: null,
  });

  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(
    null,
  );
  const [confirmError, setConfirmError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadStorageEstimate() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.storage ||
        typeof navigator.storage.estimate !== 'function'
      ) {
        if (!cancelled) {
          setStorageState({
            loaded: true,
            supported: false,
            usage: null,
            quota: null,
          });
        }
        return;
      }

      try {
        const estimate = await navigator.storage.estimate();
        if (cancelled) return;
        const usage =
          typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)
            ? estimate.usage
            : null;
        const quota =
          typeof estimate.quota === 'number' && Number.isFinite(estimate.quota)
            ? estimate.quota
            : null;
        setStorageState({
          loaded: true,
          supported: usage !== null,
          usage,
          quota,
        });
      } catch {
        if (!cancelled) {
          setStorageState({
            loaded: true,
            supported: false,
            usage: null,
            quota: null,
          });
        }
      }
    }

    void loadStorageEstimate();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleExportFullBackup = async () => {
    if (exporting) return;
    setExporting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const backup = await buildFullBackupSnapshot();
      const filename = `reviso-backup-${toLocalDateKey(new Date())}.reviso-backup.json`;
      downloadJsonFile(filename, backup);
      await markFullBackupCompleted(backup.exportedAt);
      setStatusMessage(
        `Sauvegarde complète téléchargée (${backup.data.cards.length} ${
          backup.data.cards.length > 1 ? 'cartes' : 'carte'
        }).`,
      );
    } catch (err) {
      const detail =
        err instanceof Error
          ? err.message
          : "Impossible d'exporter la sauvegarde complète.";
      setError(detail);
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelection = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    setStatusMessage(null);
    setConfirmError(null);

    let rawText = '';
    try {
      rawText = await file.text();
    } catch {
      setError('Impossible de lire le fichier sélectionné.');
      return;
    }

    const trimmed = rawText.trim();
    if (trimmed.length === 0) {
      setError('Le fichier de sauvegarde est vide.');
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      setError('Le fichier sélectionné ne contient pas un JSON valide.');
      return;
    }

    if (isPlainRecord(parsed) && parsed.kind === 'reviso-deck') {
      setError(
        'Ce fichier est un paquet de cartes (.json), pas une sauvegarde complète. Importez-le depuis Créer & Partager.',
      );
      return;
    }

    const validation = revisoFullBackupSchema.safeParse(parsed);
    if (!validation.success) {
      const firstIssue = validation.error.issues[0];
      const detail = firstIssue ? ` (${firstIssue.message})` : '';
      setError(`Sauvegarde complète Reviso invalide${detail}`);
      return;
    }

    const { data } = validation.data;
    setPendingRestore({
      rawText: trimmed,
      summary: {
        nodes: data.hierarchyNodes.length,
        cards: data.cards.length,
        progress: data.cardProgress.length,
        sheets: data.studySheets.length,
        questions: data.questions.length,
        sessions: data.studySessions.length,
      },
    });
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || restoring) return;
    setRestoring(true);
    setConfirmError(null);
    setError(null);
    try {
      const result = await restoreFullBackup(pendingRestore.rawText);
      setPendingRestore(null);
      setStatusMessage(
        `Sauvegarde restaurée : ${result.cards} carte(s), ${result.nodes} nœud(s), ${result.progress} progression(s).`,
      );
    } catch (err) {
      const detail =
        err instanceof Error
          ? err.message
          : 'Impossible de restaurer la sauvegarde.';
      setConfirmError(detail);
    } finally {
      setRestoring(false);
    }
  };

  const currentSettings = settings ?? DEFAULT_SETTINGS;

  let storageText = 'Calcul en cours…';
  if (storageState.loaded) {
    if (!storageState.supported || storageState.usage === null) {
      storageText =
        "Estimation de l'espace de stockage indisponible sur ce navigateur.";
    } else if (storageState.quota !== null && storageState.quota > 0) {
      const percent = ((storageState.usage / storageState.quota) * 100)
        .toFixed(1)
        .replace('.', ',');
      storageText = `${formatBytes(storageState.usage)} utilisés sur ${formatBytes(
        storageState.quota,
      )} (${percent} %)`;
    } else {
      storageText = `${formatBytes(storageState.usage)} utilisés localement`;
    }
  }

  const restoreDescription = pendingRestore
    ? `Remplacer toutes vos données locales par cette sauvegarde ? Contenu détecté : ${pendingRestore.summary.nodes} nœud(s), ${pendingRestore.summary.cards} carte(s), ${pendingRestore.summary.progress} progression(s), ${pendingRestore.summary.sheets} fiche(s), ${pendingRestore.summary.questions} question(s), ${pendingRestore.summary.sessions} session(s). Cette action est irréversible.`
    : '';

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
          Sauvegarde &amp; Stockage
        </h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Exportez une copie intégrale de votre base locale (.reviso-backup.json)
          ou restaurez un instantané précédent.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-950/40">
          <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Stockage local</span>
          </div>
          <p className="mt-1 text-xs font-medium text-neutral-900 tabular-nums dark:text-neutral-100">
            {storageText}
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-950/40">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Dernière sauvegarde
          </p>
          <p className="mt-1 text-xs font-medium text-neutral-900 dark:text-neutral-100">
            {formatBackupDate(currentSettings.lastBackupDate)}
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-950/40">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Cartes créées depuis
          </p>
          <p className="mt-1 text-xs font-medium text-neutral-900 tabular-nums dark:text-neutral-100">
            {currentSettings.cardsCreatedSinceBackup}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={exporting || restoring}
          onClick={() => void handleExportFullBackup()}
          className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>
            {exporting ? 'Export en cours…' : 'Exporter une sauvegarde complète'}
          </span>
        </button>

        <label
          htmlFor={restoreInputId}
          className={`inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition-colors focus-within:ring-2 focus-within:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 ${
            exporting || restoring
              ? 'pointer-events-none cursor-not-allowed opacity-50'
              : 'cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800'
          }`}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Restaurer une sauvegarde</span>
          <input
            id={restoreInputId}
            type="file"
            accept=".json,.reviso-backup.json"
            disabled={exporting || restoring}
            onChange={(event) => void handleFileSelection(event)}
            className="sr-only"
          />
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-600 dark:text-red-400"
        >
          {error}
        </p>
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
        open={pendingRestore !== null}
        title="Restaurer une sauvegarde"
        description={restoreDescription}
        confirmLabel="Remplacer les données"
        cancelLabel="Annuler"
        destructive
        loading={restoring}
        error={confirmError}
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => {
          if (!restoring) {
            setPendingRestore(null);
            setConfirmError(null);
          }
        }}
      />
    </section>
  );
}
