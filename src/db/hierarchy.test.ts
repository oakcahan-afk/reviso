import type { Card, CardProgress, Question, StudySheet } from '../types';
import { db } from './database';
import {
  HierarchyError,
  createNode,
  deleteNodeCascade,
  getDeletionImpact,
  moveNode,
  setArchived,
  setSeenInClass,
  updateNode,
} from './hierarchy';
import { getSettings, updateSettings } from './settings';

const NOW = '2026-01-01T00:00:00.000Z';

function makeCard(overrides: Partial<Card> & Pick<Card, 'id' | 'chapterId'>): Card {
  return {
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeProgress(cardId: string): CardProgress {
  return {
    cardId,
    due: NOW,
    stability: 1,
    difficulty: 5,
    elapsed_days: 0,
    scheduled_days: 1,
    reps: 1,
    lapses: 0,
    state: 2,
    isWeakPoint: false,
    totalAttempts: 1,
    correctAttempts: 1,
  };
}

function makeSheet(
  overrides: Partial<StudySheet> & Pick<StudySheet, 'id' | 'chapterId'>,
): StudySheet {
  return {
    title: 'Fiche',
    contentMarkdown: '# Contenu',
    mediaIds: [],
    updatedAt: NOW,
    ...overrides,
  };
}

function makeQuestion(
  overrides: Partial<Question> & Pick<Question, 'id' | 'subjectId'>,
): Question {
  return {
    text: 'Question ?',
    resolved: false,
    createdAt: NOW,
    ...overrides,
  };
}

async function createFullChain() {
  const year = await createNode(null, 'L2');
  const semester = await createNode(year.id, 'S3');
  const subject = await createNode(semester.id, 'Anatomie');
  const chapter = await createNode(subject.id, 'Thorax');
  const subchapter = await createNode(chapter.id, 'Médiastin');
  return { year, semester, subject, chapter, subchapter };
}

test('crée une année puis un semestre, type déduit et ordre incrémenté', async () => {
  const y = await createNode(null, '  L2 Médecine ');
  expect(y).toMatchObject({
    type: 'year',
    name: 'L2 Médecine',
    parentId: null,
    order: 0,
    seenInClass: true,
  });
  expect(y.createdAt).toBe(y.updatedAt);

  const s1 = await createNode(y.id, 'S3');
  await setArchived(s1.id, true);
  const s2 = await createNode(y.id, 'S4');
  expect([s1.type, s1.order, s2.order]).toEqual(['semester', 0, 1]);

  const y2 = await createNode(null, 'L3 Médecine');
  expect(y2.order).toBe(1);
});

test("refuse un nom vide ou fait d'espaces (création et renommage)", async () => {
  await expect(createNode(null, '   ')).rejects.toThrow(HierarchyError);
  await expect(createNode(null, '   ')).rejects.toThrow(
    'Le nom ne peut pas être vide.',
  );
  const y = await createNode(null, 'A');
  await expect(updateNode(y.id, { name: ' ' })).rejects.toThrow(
    'Le nom ne peut pas être vide.',
  );
  await updateNode(y.id, { name: '  B  ' });
  expect((await db.hierarchyNodes.get(y.id))?.name).toBe('B');
});

test('refuse un enfant sous un sous-chapitre ou un parent introuvable', async () => {
  const { subchapter } = await createFullChain();
  await expect(createNode(subchapter.id, 'x')).rejects.toThrow(HierarchyError);
  await expect(createNode(subchapter.id, 'x')).rejects.toThrow(
    "Un sous-chapitre ne peut pas contenir d'élément.",
  );
  await expect(createNode('missing-id', 'x')).rejects.toThrow(
    'Élément introuvable.',
  );
});

test('couleur seulement sur matière, date seulement semestre/matière', async () => {
  const { year, semester, subject, chapter, subchapter } = await createFullChain();

  await expect(updateNode(year.id, { color: '#ff0000' })).rejects.toThrow(
    HierarchyError,
  );
  await expect(updateNode(semester.id, { color: '#ff0000' })).rejects.toThrow(
    HierarchyError,
  );
  await expect(updateNode(chapter.id, { color: '#ff0000' })).rejects.toThrow(
    HierarchyError,
  );
  await expect(updateNode(subchapter.id, { color: '#ff0000' })).rejects.toThrow(
    HierarchyError,
  );

  await updateNode(subject.id, { color: '#2563eb' });
  expect((await db.hierarchyNodes.get(subject.id))?.color).toBe('#2563eb');

  await expect(updateNode(year.id, { examDate: '2026-06-01' })).rejects.toThrow(
    HierarchyError,
  );
  await expect(
    updateNode(chapter.id, { examDate: '2026-06-01' }),
  ).rejects.toThrow(HierarchyError);
  await expect(
    updateNode(subchapter.id, { examDate: '2026-06-01' }),
  ).rejects.toThrow(HierarchyError);

  await updateNode(semester.id, { examDate: '2026-06-01' });
  expect((await db.hierarchyNodes.get(semester.id))?.examDate).toBe('2026-06-01');
  await updateNode(semester.id, { examDate: null });
  expect((await db.hierarchyNodes.get(semester.id))?.examDate).toBeUndefined();

  await updateNode(subject.id, { examDate: '2026-06-15' });
  expect((await db.hierarchyNodes.get(subject.id))?.examDate).toBe('2026-06-15');
  await updateNode(subject.id, { examDate: null });
  expect((await db.hierarchyNodes.get(subject.id))?.examDate).toBeUndefined();
});

test('setSeenInClass refusé sur année/semestre/matière et accepté sur chapitre/sous-chapitre', async () => {
  const { year, semester, subject, chapter, subchapter } = await createFullChain();

  await expect(setSeenInClass(year.id, false)).rejects.toThrow(HierarchyError);
  await expect(setSeenInClass(semester.id, false)).rejects.toThrow(
    HierarchyError,
  );
  await expect(setSeenInClass(subject.id, false)).rejects.toThrow(HierarchyError);

  await setSeenInClass(chapter.id, false);
  await setSeenInClass(subchapter.id, false);
  expect((await db.hierarchyNodes.get(chapter.id))?.seenInClass).toBe(false);
  expect((await db.hierarchyNodes.get(subchapter.id))?.seenInClass).toBe(false);
});

test('setArchived ne touche pas aux enfants', async () => {
  const { semester, subject, chapter } = await createFullChain();

  await setArchived(semester.id, true);
  expect((await db.hierarchyNodes.get(semester.id))?.archived).toBe(true);
  expect(
    Boolean((await db.hierarchyNodes.get(subject.id))?.archived),
  ).toBe(false);
  expect(
    Boolean((await db.hierarchyNodes.get(chapter.id))?.archived),
  ).toBe(false);

  await setArchived(semester.id, false);
  expect((await db.hierarchyNodes.get(semester.id))?.archived).toBe(false);
});

test('moveNode préserve les frères archivés masqués', async () => {
  const y = await createNode(null, 'L1');
  const s = await createNode(y.id, 'S1');
  const cleanSubj = await createNode(s.id, 'Physique');

  const a = await createNode(cleanSubj.id, 'A');
  const b = await createNode(cleanSubj.id, 'B');
  await setArchived(b.id, true);
  const c = await createNode(cleanSubj.id, 'C');
  const d = await createNode(cleanSubj.id, 'D');

  await moveNode(d.id, a.id);

  const siblings = (
    await db.hierarchyNodes.where('parentId').equals(cleanSubj.id).toArray()
  ).sort((x, z) => x.order - z.order);

  expect(siblings.map((n) => n.name)).toEqual(['D', 'A', 'B', 'C']);
  expect(siblings.map((n) => n.order)).toEqual([0, 1, 2, 3]);

  // Déplacement vers l'avant (sémantique arrayMove) : D(0) -> C(3) donne A,B,C,D
  await moveNode(d.id, c.id);
  const afterForward = (
    await db.hierarchyNodes.where('parentId').equals(cleanSubj.id).toArray()
  ).sort((x, z) => x.order - z.order);
  expect(afterForward.map((n) => n.name)).toEqual(['A', 'B', 'C', 'D']);
  expect(afterForward.map((n) => n.order)).toEqual([0, 1, 2, 3]);

  // No-op quand id === overId
  await moveNode(a.id, a.id);
  const afterNoOp = (
    await db.hierarchyNodes.where('parentId').equals(cleanSubj.id).toArray()
  ).sort((x, z) => x.order - z.order);
  expect(afterNoOp.map((n) => n.name)).toEqual(['A', 'B', 'C', 'D']);
});

test('moveNode réordonne aussi les années racines', async () => {
  const y1 = await createNode(null, 'Y1');
  const y2 = await createNode(null, 'Y2');
  const y3 = await createNode(null, 'Y3');

  await moveNode(y3.id, y1.id);
  const roots = (
    await db.hierarchyNodes.filter((n) => n.parentId === null).toArray()
  ).sort((a, b) => a.order - b.order);

  expect(roots.map((n) => n.id)).toEqual([y3.id, y1.id, y2.id]);
  expect(roots.map((n) => n.order)).toEqual([0, 1, 2]);
});

test('moveNode refuse deux parents différents et les nœuds introuvables', async () => {
  const y = await createNode(null, 'L2');
  const s1 = await createNode(y.id, 'S3');
  const s2 = await createNode(y.id, 'S4');
  const subj1 = await createNode(s1.id, 'Bio');
  const subj2 = await createNode(s2.id, 'Chimie');

  await expect(moveNode(subj1.id, subj2.id)).rejects.toThrow(HierarchyError);
  await expect(moveNode(subj1.id, subj2.id)).rejects.toThrow(
    'Déplacement impossible entre deux parents différents.',
  );
  await expect(moveNode('missing', subj1.id)).rejects.toThrow(
    'Élément introuvable.',
  );
  await expect(moveNode(subj1.id, 'missing')).rejects.toThrow(
    'Élément introuvable.',
  );
  await expect(moveNode('missing', 'missing')).rejects.toThrow(
    'Élément introuvable.',
  );
});

test('opérations rejettent Élément introuvable sur un id absent', async () => {
  await expect(updateNode('missing', { name: 'Test' })).rejects.toThrow(
    'Élément introuvable.',
  );
  await expect(setArchived('missing', true)).rejects.toThrow(
    'Élément introuvable.',
  );
  await expect(setSeenInClass('missing', false)).rejects.toThrow(
    'Élément introuvable.',
  );
  await expect(getDeletionImpact('missing')).rejects.toThrow(
    'Élément introuvable.',
  );
  await expect(deleteNodeCascade('missing')).rejects.toThrow(
    'Élément introuvable.',
  );
});

test('getDeletionImpact compte descendants par type et contenus liés', async () => {
  const y = await createNode(null, 'L2');
  const s = await createNode(y.id, 'S3');
  const subj = await createNode(s.id, 'Bio');
  const ch1 = await createNode(subj.id, 'Ch1');
  const ch2 = await createNode(subj.id, 'Ch2');
  const sub1 = await createNode(ch1.id, 'Sub1');
  const sub2 = await createNode(ch1.id, 'Sub2');
  const sub3 = await createNode(ch2.id, 'Sub3');

  await db.cards.bulkAdd([
    makeCard({ id: 'c1', chapterId: ch1.id }),
    makeCard({ id: 'c2', chapterId: ch1.id, subchapterId: sub1.id }),
    makeCard({ id: 'c3', chapterId: ch1.id, subchapterId: sub2.id }),
    makeCard({ id: 'c4', chapterId: ch2.id }),
    makeCard({ id: 'c5', chapterId: ch2.id, subchapterId: sub3.id }),
  ]);
  await db.studySheets.add(makeSheet({ id: 'sh1', chapterId: ch1.id }));
  await db.questions.bulkAdd([
    makeQuestion({ id: 'q1', subjectId: subj.id }),
    makeQuestion({ id: 'q2', subjectId: 'other-subj', chapterId: ch2.id }),
  ]);

  expect(await getDeletionImpact(subj.id)).toEqual({
    descendants: {
      year: 0,
      semester: 0,
      subject: 0,
      chapter: 2,
      subchapter: 3,
    },
    cards: 5,
    studySheets: 1,
    questions: 2,
  });
});

test('deleteNodeCascade supprime sous-arbre, cartes, progressions, fiches, questions, médias orphelins', async () => {
  const y = await createNode(null, 'L2');
  const s = await createNode(y.id, 'S3');
  const subj = await createNode(s.id, 'Bio');
  const ch = await createNode(subj.id, 'Ch1');
  const sub = await createNode(ch.id, 'Sub1');

  const otherSubj = await createNode(s.id, 'Maths');
  const otherCh = await createNode(otherSubj.id, 'Analyse');

  await db.media.bulkAdd([
    { id: 'm1', dataUrl: 'data:image/png;base64,1', mimeType: 'image/png', size: 1 },
    { id: 'm2', dataUrl: 'data:image/png;base64,2', mimeType: 'image/png', size: 2 },
    { id: 'm3', dataUrl: 'data:image/png;base64,3', mimeType: 'image/png', size: 3 },
    { id: 'm4', dataUrl: 'data:image/png;base64,4', mimeType: 'image/png', size: 4 },
    { id: 'm5', dataUrl: 'data:image/png;base64,5', mimeType: 'image/png', size: 5 },
    { id: 'm6', dataUrl: 'data:image/png;base64,6', mimeType: 'image/png', size: 6 },
  ]);

  await db.cards.bulkAdd([
    makeCard({
      id: 'c-del',
      chapterId: ch.id,
      subchapterId: sub.id,
      frontMediaIds: ['m1', 'm2'],
      occlusionImageId: 'm4',
    }),
    makeCard({
      id: 'c-keep',
      chapterId: otherCh.id,
      backMediaIds: ['m2'],
    }),
  ]);
  await db.cardProgress.bulkAdd([
    makeProgress('c-del'),
    makeProgress('c-keep'),
  ]);
  await db.studySheets.bulkAdd([
    makeSheet({ id: 'sh-del', chapterId: ch.id, mediaIds: ['m3', 'm6'] }),
    makeSheet({ id: 'sh-keep', chapterId: otherCh.id, mediaIds: ['m6'] }),
  ]);
  await db.questions.bulkAdd([
    makeQuestion({ id: 'q-subj', subjectId: subj.id }),
    makeQuestion({ id: 'q-ch', subjectId: otherSubj.id, chapterId: ch.id }),
    makeQuestion({ id: 'q-card', subjectId: otherSubj.id, cardId: 'c-del' }),
    makeQuestion({ id: 'q-keep', subjectId: otherSubj.id }),
  ]);
  await db.studySessions.add({
    id: 'sess-1',
    subjectId: subj.id,
    mode: 'stopwatch',
    durationSeconds: 1200,
    startedAt: NOW,
    endedAt: NOW,
  });
  await db.dailyActivity.add({
    date: '2026-01-01',
    cardsReviewed: 5,
    studySeconds: 1200,
  });
  await updateSettings({
    subjectNewCardLimits: {
      [subj.id]: 10,
      [otherSubj.id]: 25,
    },
    demoRootIds: [subj.id, ch.id, 'other-demo-root'],
  });

  await deleteNodeCascade(subj.id);

  // Sous-arbre supprimé, reste intact
  expect(await db.hierarchyNodes.get(subj.id)).toBeUndefined();
  expect(await db.hierarchyNodes.get(ch.id)).toBeUndefined();
  expect(await db.hierarchyNodes.get(sub.id)).toBeUndefined();
  expect(await db.hierarchyNodes.get(otherSubj.id)).toBeDefined();
  expect(await db.hierarchyNodes.get(otherCh.id)).toBeDefined();

  // Cartes, progressions, fiches, questions
  expect((await db.cards.toArray()).map((c) => c.id)).toEqual(['c-keep']);
  expect((await db.cardProgress.toArray()).map((p) => p.cardId)).toEqual([
    'c-keep',
  ]);
  expect((await db.studySheets.toArray()).map((sh) => sh.id)).toEqual([
    'sh-keep',
  ]);
  expect((await db.questions.toArray()).map((q) => q.id)).toEqual(['q-keep']);

  // Médias : m1, m3, m4 orphelins supprimés ; m2 et m6 partagés, m5 non référencé conservés
  expect((await db.media.toArray()).map((m) => m.id).sort()).toEqual([
    'm2',
    'm5',
    'm6',
  ]);

  // Historique conservé (design §5.6)
  expect(await db.studySessions.get('sess-1')).toBeDefined();
  expect(await db.dailyActivity.get('2026-01-01')).toBeDefined();

  // Réglages nettoyés
  const settings = await getSettings();
  expect(settings.subjectNewCardLimits).toEqual({ [otherSubj.id]: 25 });
  expect(settings.demoRootIds).toEqual(['other-demo-root']);
});

test('supprimer un chapitre garde les questions liées seulement à la matière', async () => {
  const { subject, chapter } = await createFullChain();
  await db.cards.add(makeCard({ id: 'c-in-ch', chapterId: chapter.id }));
  await db.questions.bulkAdd([
    makeQuestion({ id: 'q-subj-only', subjectId: subject.id }),
    makeQuestion({ id: 'q-ch', subjectId: subject.id, chapterId: chapter.id }),
    makeQuestion({ id: 'q-card', subjectId: subject.id, cardId: 'c-in-ch' }),
  ]);

  await deleteNodeCascade(chapter.id);

  expect((await db.questions.toArray()).map((q) => q.id)).toEqual([
    'q-subj-only',
  ]);
});

test('supprimer un sous-chapitre préserve les cartes du chapitre parent', async () => {
  const { chapter, subchapter } = await createFullChain();
  await db.cards.bulkAdd([
    makeCard({ id: 'c-ch', chapterId: chapter.id, subchapterId: null }),
    makeCard({ id: 'c-sub', chapterId: chapter.id, subchapterId: subchapter.id }),
  ]);
  await db.studySheets.bulkAdd([
    makeSheet({ id: 'sh-ch', chapterId: chapter.id }),
    makeSheet({ id: 'sh-sub', chapterId: chapter.id, subchapterId: subchapter.id }),
  ]);

  await deleteNodeCascade(subchapter.id);

  expect((await db.cards.toArray()).map((c) => c.id)).toEqual(['c-ch']);
  expect((await db.studySheets.toArray()).map((sh) => sh.id)).toEqual(['sh-ch']);
});
