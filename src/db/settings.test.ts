import { db } from './database';
import { getSettings, updateSettings } from './settings';

test('getSettings crée et renvoie les défauts SPEC', async () => {
  const s = await getSettings();
  expect(s.fsrsRetention).toBe(0.9);
  expect(s.defaultQcmGradingScale).toEqual({
    zeroErrors: 1,
    oneError: 0.5,
    twoErrors: 0.2,
    threeOrMore: 0,
  });
  expect(s.theme).toBe('system');
  expect(s.dailyNewCardLimit).toBe(20);
  expect(s.subjectNewCardLimits).toEqual({});
  expect(s.lastBackupDate).toBeNull();
  expect(s.cardsCreatedSinceBackup).toBe(0);
  expect(s.demoRootIds).toEqual([]);
  expect(await db.appSettings.count()).toBe(1);
});

test('updateSettings fusionne le patch', async () => {
  await updateSettings({ theme: 'dark' });
  expect((await getSettings()).theme).toBe('dark');
  expect((await getSettings()).fsrsRetention).toBe(0.9);
});
