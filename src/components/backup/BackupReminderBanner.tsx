import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, ShieldAlert } from 'lucide-react';
import {
  buildFullBackupSnapshot,
  markFullBackupCompleted,
} from '../../db/backup';
import { db } from '../../db/database';
import { DEFAULT_SETTINGS } from '../../db/settings';
import { getBackupReminderStatus } from '../../engine/backupReminder';
import { toLocalDateKey } from '../../engine/fsrs';
import { downloadJsonFile } from '../../lib/download';

export function BackupReminderBanner() {
  const [now] = useState(() => new Date());
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const settings = useLiveQuery(
    async () => (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS,
  );

  const cardStats = useLiveQuery(async () => {
    const cards = await db.cards.toArray();
    let oldestCardCreatedAt: string | null = null;
    for (const card of cards) {
      if (
        oldestCardCreatedAt === null ||
        card.createdAt < oldestCardCreatedAt
      ) {
        oldestCardCreatedAt = card.createdAt;
      }
    }
    return {
      totalCardsCount: cards.length,
      oldestCardCreatedAt,
    };
  });

  if (settings === undefined || cardStats === undefined) {
    return null;
  }

  const status = getBackupReminderStatus({
    settings,
    totalCardsCount: cardStats.totalCardsCount,
    oldestCardCreatedAt: cardStats.oldestCardCreatedAt,
    now,
  });

  if (!status.shouldRemind) {
    return null;
  }

  const cardsLabel = `${status.cardsSinceBackup} ${
    status.cardsSinceBackup > 1 ? 'cartes créées' : 'carte créée'
  } depuis votre dernière sauvegarde`;
  const daysLabel =
    status.daysSinceBackup !== null
      ? `Dernière sauvegarde il y a ${status.daysSinceBackup} ${
          status.daysSinceBackup > 1 ? 'jours' : 'jour'
        }`
      : null;

  let reasonMessage = cardsLabel;
  if (status.reason === 'days' && daysLabel) {
    reasonMessage = daysLabel;
  } else if (status.reason === 'both' && daysLabel) {
    reasonMessage = `${cardsLabel} · ${daysLabel.toLowerCase()}`;
  }

  const handleBackupNow = async () => {
    if (exporting) return;
    setExporting(true);
    setError(null);
    try {
      const backup = await buildFullBackupSnapshot();
      const filename = `reviso-backup-${toLocalDateKey(new Date())}.reviso-backup.json`;
      downloadJsonFile(filename, backup);
      await markFullBackupCompleted(backup.exportedAt);
    } catch (err) {
      const detail =
        err instanceof Error
          ? err.message
          : 'Impossible de créer la sauvegarde complète.';
      setError(detail);
    } finally {
      setExporting(false);
    }
  };

  return (
    <aside
      aria-label="Rappel de sauvegarde"
      className="rounded-2xl border border-amber-300/70 bg-amber-50/75 px-4 py-3 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <ShieldAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="text-sm font-medium">
              Pensez à sauvegarder vos données locales
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-200/90">
              {reasonMessage}.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleBackupNow()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-400/80 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-50 dark:hover:bg-amber-900"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{exporting ? 'Sauvegarde…' : 'Sauvegarder maintenant'}</span>
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-2 text-xs font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      )}
    </aside>
  );
}
