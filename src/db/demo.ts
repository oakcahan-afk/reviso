import { db } from './database';
import { buildDemoDataset } from './demoData';
import { deleteNodeCascade } from './hierarchy';
import { DEFAULT_SETTINGS, getSettings, updateSettings } from './settings';

/**
 * Charge le jeu de données de démonstration si l'arborescence est vide.
 * Retourne `false` sans rien écrire si au moins un nœud existe déjà.
 */
export async function loadDemoData(): Promise<boolean> {
  return db.transaction(
    'rw',
    [
      db.hierarchyNodes,
      db.cards,
      db.media,
      db.cardProgress,
      db.dailyActivity,
      db.appSettings,
    ],
    async () => {
      const existingCount = await db.hierarchyNodes.count();
      if (existingCount > 0) {
        return false;
      }

      const dataset = buildDemoDataset(new Date());

      await db.hierarchyNodes.bulkAdd(dataset.nodes);
      await db.cards.bulkAdd(dataset.cards);
      await db.media.bulkAdd(dataset.media);
      await db.cardProgress.bulkAdd(dataset.progress);
      await db.dailyActivity.bulkPut(dataset.dailyActivity);

      const existingSettings = await db.appSettings.get('settings');
      const baseSettings =
        existingSettings ?? structuredClone(DEFAULT_SETTINGS);
      await db.appSettings.put({
        ...baseSettings,
        demoRootIds: dataset.rootIds,
        id: 'settings',
      });

      return true;
    },
  );
}

/**
 * Supprime en cascade les racines de démonstration encore présentes et réinitialise `demoRootIds`.
 */
export async function removeDemoData(): Promise<void> {
  const { demoRootIds } = await getSettings();
  const rootIds = [...demoRootIds];

  for (const rootId of rootIds) {
    const existing = await db.hierarchyNodes.get(rootId);
    if (existing) {
      await deleteNodeCascade(rootId);
    }
  }

  await updateSettings({ demoRootIds: [] });
}
