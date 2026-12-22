import { describe, expect, test } from 'vitest';
import {
  BACKUP_REMINDER_CARD_THRESHOLD,
  BACKUP_REMINDER_DAYS_THRESHOLD,
  getBackupReminderStatus,
} from './backupReminder';

describe('getBackupReminderStatus', () => {
  test('retourne shouldRemind: false sur une base vide même avec des dates anciennes', () => {
    const status = getBackupReminderStatus({
      settings: {
        lastBackupDate: '2026-01-01T10:00:00.000Z',
        cardsCreatedSinceBackup: 150,
      },
      totalCardsCount: 0,
      oldestCardCreatedAt: '2026-01-01T10:00:00.000Z',
      now: new Date('2026-12-22T12:00:00'),
    });

    expect(status).toEqual({
      shouldRemind: false,
      reason: null,
      cardsSinceBackup: 0,
      daysSinceBackup: null,
    });
  });

  test('retourne shouldRemind: false sous les seuils (< 100 cartes et < 7 jours)', () => {
    const status = getBackupReminderStatus({
      settings: {
        lastBackupDate: '2026-12-16T10:00:00',
        cardsCreatedSinceBackup: BACKUP_REMINDER_CARD_THRESHOLD - 1,
      },
      totalCardsCount: 120,
      oldestCardCreatedAt: '2026-10-01T10:00:00',
      now: new Date('2026-12-22T12:00:00'),
    });

    expect(status).toEqual({
      shouldRemind: false,
      reason: null,
      cardsSinceBackup: 99,
      daysSinceBackup: 6,
    });
  });

  test('retourne reason: "cards" quand cardsCreatedSinceBackup >= 100 et < 7 jours', () => {
    const status = getBackupReminderStatus({
      settings: {
        lastBackupDate: '2026-12-20T10:00:00',
        cardsCreatedSinceBackup: BACKUP_REMINDER_CARD_THRESHOLD,
      },
      totalCardsCount: 100,
      oldestCardCreatedAt: '2026-12-01T10:00:00',
      now: new Date('2026-12-22T12:00:00'),
    });

    expect(status).toEqual({
      shouldRemind: true,
      reason: 'cards',
      cardsSinceBackup: 100,
      daysSinceBackup: 2,
    });
  });

  test('retourne reason: "days" quand >= 7 jours depuis lastBackupDate ou oldestCardCreatedAt', () => {
    const statusWithLastBackup = getBackupReminderStatus({
      settings: {
        lastBackupDate: '2026-12-15T23:00:00',
        cardsCreatedSinceBackup: 12,
      },
      totalCardsCount: 40,
      oldestCardCreatedAt: '2026-12-01T10:00:00',
      now: new Date('2026-12-22T08:00:00'),
    });

    expect(statusWithLastBackup).toEqual({
      shouldRemind: true,
      reason: 'days',
      cardsSinceBackup: 12,
      daysSinceBackup: BACKUP_REMINDER_DAYS_THRESHOLD,
    });

    const statusFromOldestCard = getBackupReminderStatus({
      settings: {
        lastBackupDate: null,
        cardsCreatedSinceBackup: 5,
      },
      totalCardsCount: 5,
      oldestCardCreatedAt: '2026-12-10T10:00:00',
      now: new Date('2026-12-22T12:00:00'),
    });

    expect(statusFromOldestCard).toEqual({
      shouldRemind: true,
      reason: 'days',
      cardsSinceBackup: 5,
      daysSinceBackup: 12,
    });
  });

  test('retourne reason: "both" quand les deux seuils sont atteints', () => {
    const status = getBackupReminderStatus({
      settings: {
        lastBackupDate: null,
        cardsCreatedSinceBackup: 142,
      },
      totalCardsCount: 142,
      oldestCardCreatedAt: '2026-12-12T10:00:00',
      now: new Date('2026-12-22T12:00:00'),
    });

    expect(status).toEqual({
      shouldRemind: true,
      reason: 'both',
      cardsSinceBackup: 142,
      daysSinceBackup: 10,
    });
  });
});
