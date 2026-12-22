import type { AppSettings } from '../types';

export const BACKUP_REMINDER_CARD_THRESHOLD = 100;
export const BACKUP_REMINDER_DAYS_THRESHOLD = 7;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface BackupReminderStatus {
  shouldRemind: boolean;
  reason: 'cards' | 'days' | 'both' | null;
  cardsSinceBackup: number;
  daysSinceBackup: number | null;
}

function getElapsedCalendarDays(fromIso: string | null, now: Date): number | null {
  if (!fromIso) return null;
  const fromDate = new Date(fromIso);
  if (Number.isNaN(fromDate.getTime())) return null;

  const fromUtcDay = Date.UTC(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate(),
  );
  const nowUtcDay = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );

  return Math.max(0, Math.round((nowUtcDay - fromUtcDay) / MS_PER_DAY));
}

/**
 * Évalue si un rappel discret de sauvegarde complète doit être affiché :
 * - jamais sur une base vide (`totalCardsCount === 0`) ;
 * - si `cardsCreatedSinceBackup >= 100` ou `>= 7` jours calendaires écoulés
 *   depuis `lastBackupDate` (ou `oldestCardCreatedAt` si aucune sauvegarde encore faite).
 */
export function getBackupReminderStatus(params: {
  settings: Pick<AppSettings, 'lastBackupDate' | 'cardsCreatedSinceBackup'>;
  totalCardsCount: number;
  oldestCardCreatedAt: string | null;
  now: Date;
}): BackupReminderStatus {
  const { settings, totalCardsCount, oldestCardCreatedAt, now } = params;

  if (totalCardsCount <= 0) {
    return {
      shouldRemind: false,
      reason: null,
      cardsSinceBackup: 0,
      daysSinceBackup: null,
    };
  }

  const cardsSinceBackup = Math.max(0, settings.cardsCreatedSinceBackup);
  const referenceDateIso = settings.lastBackupDate ?? oldestCardCreatedAt;
  const daysSinceBackup = getElapsedCalendarDays(referenceDateIso, now);

  const cardsExceeded = cardsSinceBackup >= BACKUP_REMINDER_CARD_THRESHOLD;
  const daysExceeded =
    daysSinceBackup !== null && daysSinceBackup >= BACKUP_REMINDER_DAYS_THRESHOLD;

  const shouldRemind = cardsExceeded || daysExceeded;
  const reason: BackupReminderStatus['reason'] =
    cardsExceeded && daysExceeded
      ? 'both'
      : cardsExceeded
        ? 'cards'
        : daysExceeded
          ? 'days'
          : null;

  return {
    shouldRemind,
    reason,
    cardsSinceBackup,
    daysSinceBackup,
  };
}
