import type { AppSettings } from '../types';
import { db } from './database';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'settings',
  theme: 'system',
  fsrsRetention: 0.9,
  dailyNewCardLimit: 20,
  subjectNewCardLimits: {},
  defaultQcmGradingScale: {
    zeroErrors: 1,
    oneError: 0.5,
    twoErrors: 0.2,
    threeOrMore: 0,
  },
  lastBackupDate: null,
  cardsCreatedSinceBackup: 0,
  demoRootIds: [],
};

export async function getSettings(): Promise<AppSettings> {
  const existing = await db.appSettings.get('settings');
  if (existing) {
    return existing;
  }
  const initial = structuredClone(DEFAULT_SETTINGS);
  await db.appSettings.put(initial);
  return initial;
}

export async function updateSettings(
  patch: Partial<Omit<AppSettings, 'id'>>,
): Promise<void> {
  const current = await getSettings();
  await db.appSettings.put({ ...current, ...patch, id: 'settings' });
}
