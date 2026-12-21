import type { QcmGradingScale } from './hierarchy';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface AppSettings {
  id: 'settings';
  theme: ThemePreference;
  fsrsRetention: number;
  dailyNewCardLimit: number;
  subjectNewCardLimits: Record<string, number>;
  overdueSmoothingThreshold?: number;
  defaultQcmGradingScale: QcmGradingScale;
  lastBackupDate: string | null;
  cardsCreatedSinceBackup: number;
  demoRootIds: string[];
}
