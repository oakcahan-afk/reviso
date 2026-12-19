import type { NodeType } from '../types';
import { db } from './database';
import { loadDemoData, removeDemoData } from './demo';
import { buildDemoDataset } from './demoData';
import { createNode, deleteNodeCascade } from './hierarchy';
import { getSettings, updateSettings } from './settings';

test('composition minimale du jeu de démo', () => {
  const d = buildDemoDataset(new Date('2026-12-18T08:00:00Z'));
  const by = (t: NodeType) => d.nodes.filter((n) => n.type === t);

  expect(by('year').length).toBeGreaterThanOrEqual(1);
  expect(by('semester').length).toBeGreaterThanOrEqual(2);
  expect(by('semester').some((n) => n.archived)).toBe(true);
  expect(by('subject').length).toBeGreaterThanOrEqual(2);
  expect(by('subject').every((n) => Boolean(n.color && n.examDate))).toBe(true);
  expect(
    by('chapter').some((c) => d.nodes.some((n) => n.parentId === c.id)),
  ).toBe(true);
  expect(
    by('chapter').some((c) => !d.nodes.some((n) => n.parentId === c.id)),
  ).toBe(true);
  expect(
    d.nodes.some(
      (n) => (n.type === 'chapter' || n.type === 'subchapter') && !n.seenInClass,
    ),
  ).toBe(true);

  expect(new Set(d.cards.map((c) => c.type))).toEqual(
    new Set(['flashcard', 'cloze', 'qcm', 'qcs', 'occlusion', 'guided']),
  );
  expect(d.cards.some((c) => c.tags.includes('Annale 2024'))).toBe(true);
  expect(d.cards.some((c) => c.tags.includes('Annale 2025'))).toBe(true);
  expect(
    d.cards.some((c) => (c.front ?? c.clozeText ?? '').includes('\\ce{')),
  ).toBe(true);

  const qcmCards = d.cards.filter((c) => c.type === 'qcm');
  expect(qcmCards.length).toBeGreaterThanOrEqual(1);
  expect(
    qcmCards.every(
      (c) =>
        (c.options?.length ?? 0) === 5 &&
        Boolean(c.explanation) &&
        c.options!.map((o) => o.id).join('') === 'ABCDE',
    ),
  ).toBe(true);

  expect(d.progress.some((p) => p.lapses >= 3 && p.isWeakPoint)).toBe(true);
  expect(d.progress.some((p) => p.due < '2026-12-18')).toBe(true);
  expect(d.progress.some((p) => p.due.startsWith('2026-12-18'))).toBe(true);
  expect(d.progress.length).toBeLessThan(d.cards.length);
  for (const p of d.progress) {
    expect([0, 1, 2, 3]).toContain(p.state);
    expect(p.reps).toBeGreaterThanOrEqual(0);
    expect(p.stability).toBeGreaterThan(0);
    expect(p.difficulty).toBeGreaterThan(0);
    expect(p.totalAttempts).toBeGreaterThanOrEqual(p.correctAttempts);
  }

  expect(d.dailyActivity.length).toBeGreaterThan(0);
  expect(d.media.length).toBeGreaterThanOrEqual(1);
  expect(
    d.media.every(
      (m) =>
        m.mimeType === 'image/svg+xml' &&
        m.dataUrl.startsWith('data:image/svg+xml;base64,'),
    ),
  ).toBe(true);

  const occlusionCards = d.cards.filter((c) => c.type === 'occlusion');
  expect(occlusionCards.length).toBeGreaterThanOrEqual(1);
  expect(
    occlusionCards.every(
      (c) =>
        d.media.some((m) => m.id === c.occlusionImageId) &&
        (c.occlusionRects?.length ?? 0) >= 2 &&
        (c.occlusionRects?.length ?? 0) <= 3,
    ),
  ).toBe(true);

  const forbidden = 'sang' + 'sue';
  expect(JSON.stringify(d).toLowerCase()).not.toContain(forbidden);
});

test('buildDemoDataset génère de nouveaux UUID à chaque appel', () => {
  const d1 = buildDemoDataset(new Date('2026-12-18T08:00:00Z'));
  const d2 = buildDemoDataset(new Date('2026-12-18T08:00:00Z'));

  const ids1 = new Set([
    ...d1.nodes.map((n) => n.id),
    ...d1.cards.map((c) => c.id),
    ...d1.media.map((m) => m.id),
  ]);
  const ids2 = [
    ...d2.nodes.map((n) => n.id),
    ...d2.cards.map((c) => c.id),
    ...d2.media.map((m) => m.id),
  ];

  expect(ids2.every((id) => !ids1.has(id))).toBe(true);
});

test('chaque carte pointe vers un chapitre (et sous-chapitre éventuel) du jeu', () => {
  const d = buildDemoDataset(new Date('2026-12-18T08:00:00Z'));
  const nodeById = new Map(d.nodes.map((n) => [n.id, n]));
  const cardById = new Map(d.cards.map((c) => [c.id, c]));

  const roots = d.nodes.filter((n) => n.parentId === null);
  expect(d.rootIds).toEqual(roots.map((n) => n.id));
  for (const node of d.nodes) {
    if (node.parentId !== null) {
      expect(nodeById.has(node.parentId)).toBe(true);
    }
  }

  for (const card of d.cards) {
    const chapter = nodeById.get(card.chapterId);
    expect(chapter?.type).toBe('chapter');
    if (card.subchapterId != null) {
      const subchapter = nodeById.get(card.subchapterId);
      expect(subchapter?.type).toBe('subchapter');
      expect(subchapter?.parentId).toBe(card.chapterId);
    }
  }

  for (const prog of d.progress) {
    expect(cardById.has(prog.cardId)).toBe(true);
  }
});

test("loadDemoData charge une fois, puis refuse si la base n'est pas vide", async () => {
  await updateSettings({ theme: 'dark' });

  expect(await loadDemoData()).toBe(true);
  const count = await db.hierarchyNodes.count();
  expect(count).toBeGreaterThan(0);
  expect(await db.cards.count()).toBeGreaterThan(0);
  expect(await db.media.count()).toBeGreaterThan(0);
  expect(await db.cardProgress.count()).toBeGreaterThan(0);
  expect(await db.dailyActivity.count()).toBeGreaterThan(0);

  expect(await loadDemoData()).toBe(false);
  expect(await db.hierarchyNodes.count()).toBe(count);

  const settings = await getSettings();
  expect(settings.demoRootIds.length).toBeGreaterThan(0);
  expect(settings.theme).toBe('dark');
});

test('loadDemoData gère les appels concurrents sans double insertion', async () => {
  const results = await Promise.all([loadDemoData(), loadDemoData()]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(results.filter((r) => !r)).toHaveLength(1);

  const demo = buildDemoDataset(new Date());
  expect(await db.hierarchyNodes.count()).toBe(demo.nodes.length);
  expect(await db.cards.count()).toBe(demo.cards.length);
});

test("removeDemoData retire l'exemple mais garde les nœuds de l'utilisateur", async () => {
  await loadDemoData();
  const mine = await createNode(null, 'Mon année');

  await removeDemoData();

  expect((await db.hierarchyNodes.toArray()).map((n) => n.id)).toEqual([
    mine.id,
  ]);
  expect(await db.cards.count()).toBe(0);
  expect(await db.cardProgress.count()).toBe(0);
  expect(await db.media.count()).toBe(0);
  expect((await getSettings()).demoRootIds).toEqual([]);
});

test('removeDemoData gère proprement une racine de démo déjà supprimée', async () => {
  await loadDemoData();
  const { demoRootIds } = await getSettings();
  expect(demoRootIds.length).toBeGreaterThan(0);

  for (const rootId of demoRootIds) {
    await deleteNodeCascade(rootId);
  }
  await updateSettings({ demoRootIds });

  await expect(removeDemoData()).resolves.toBeUndefined();
  expect(await db.hierarchyNodes.count()).toBe(0);
  expect(await db.media.count()).toBe(0);
  expect((await getSettings()).demoRootIds).toEqual([]);
});

test('loadDemoData peut recharger après removeDemoData sans erreur de clé', async () => {
  expect(await loadDemoData()).toBe(true);
  await removeDemoData();
  expect(await loadDemoData()).toBe(true);
  expect(await db.hierarchyNodes.count()).toBeGreaterThan(0);
  expect(await db.cards.count()).toBeGreaterThan(0);
});
