import type { Card, HierarchyNode, NodeType } from '../types';
import {
  CHILD_TYPE,
  buildNodeIndex,
  getAncestors,
  getChildren,
  getDescendantIds,
  getNodeEffectiveState,
  isCardEligible,
} from './hierarchy';

const NOW = '2026-01-01T00:00:00.000Z';

function node(
  id: string,
  type: NodeType,
  parentId: string | null,
  extra: Partial<HierarchyNode> = {},
): HierarchyNode {
  return {
    id,
    parentId,
    type,
    name: id,
    order: 0,
    seenInClass: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  };
}

const y = node('y', 'year', null);
const s = node('s', 'semester', 'y');
const subj = node('subj', 'subject', 's');
const ch = node('ch', 'chapter', 'subj');
const sub = node('sub', 'subchapter', 'ch');
const base: HierarchyNode[] = [y, s, subj, ch, sub];

describe('CHILD_TYPE', () => {
  test('mappe chaque NodeType vers son type enfant attendu', () => {
    expect(CHILD_TYPE).toEqual({
      year: 'semester',
      semester: 'subject',
      subject: 'chapter',
      chapter: 'subchapter',
      subchapter: null,
    });
  });
});

describe('buildNodeIndex et getChildren', () => {
  test('indexe les nœuds et trie les enfants par order croissant', () => {
    const c2 = node('c2', 'chapter', 'subj', { order: 2 });
    const c0 = node('c0', 'chapter', 'subj', { order: 0 });
    const c1 = node('c1', 'chapter', 'subj', { order: 1 });
    const idx = buildNodeIndex([y, s, subj, c2, c0, c1]);

    expect(idx.byId.get('c1')).toEqual(c1);
    expect(getChildren(idx, null).map((n) => n.id)).toEqual(['y']);
    expect(getChildren(idx, 'subj').map((n) => n.id)).toEqual(['c0', 'c1', 'c2']);
    expect(getChildren(idx, 'missing')).toEqual([]);
  });
});

describe('getAncestors', () => {
  test('getAncestors renvoie la chaîne racine → parent', () => {
    const idx = buildNodeIndex(base);
    expect(getAncestors(idx, 'sub').map((n) => n.id)).toEqual([
      'y',
      's',
      'subj',
      'ch',
    ]);
    expect(getAncestors(idx, 'y')).toEqual([]);
  });

  test('gère un id absent, un parentId cassé ou un cycle sans boucle infinie', () => {
    const orphan = node('orphan', 'chapter', 'missing-parent');
    const cycA = node('cycA', 'year', 'cycB');
    const cycB = node('cycB', 'semester', 'cycA');
    const idx = buildNodeIndex([orphan, cycA, cycB]);

    expect(getAncestors(idx, 'unknown')).toEqual([]);
    expect(getAncestors(idx, 'orphan')).toEqual([]);
    expect(getAncestors(idx, 'cycA').map((n) => n.id)).toEqual(['cycB']);
  });
});

describe('getDescendantIds', () => {
  test('getDescendantIds sur subj', () => {
    const idx = buildNodeIndex(base);
    expect(getDescendantIds(idx, 'subj').sort()).toEqual(['ch', 'sub']);
  });

  test('gère un nœud feuille, un id absent et un cycle hypothétique', () => {
    const cycA = node('cycA', 'year', 'cycB');
    const cycB = node('cycB', 'semester', 'cycA');
    const idx = buildNodeIndex([...base, cycA, cycB]);

    expect(getDescendantIds(idx, 'sub')).toEqual([]);
    expect(getDescendantIds(idx, 'unknown')).toEqual([]);
    expect(getDescendantIds(idx, 'cycA')).toEqual(['cycB']);
  });
});

describe('getNodeEffectiveState', () => {
  test('archivage hérité sans modifier les enfants', () => {
    const idx = buildNodeIndex([y, { ...s, archived: true }, subj, ch, sub]);
    expect(getNodeEffectiveState(idx, 's')).toMatchObject({
      archived: true,
      archivedInherited: false,
    });
    expect(getNodeEffectiveState(idx, 'ch')).toMatchObject({
      archived: false,
      archivedInherited: true,
    });
    expect(getNodeEffectiveState(idx, 'sub')).toMatchObject({
      archived: false,
      archivedInherited: true,
    });
  });

  test('chapitre en pause → sous-chapitre pausedInherited, son propre flag intact', () => {
    const idx = buildNodeIndex([y, s, subj, { ...ch, seenInClass: false }, sub]);
    expect(getNodeEffectiveState(idx, 'ch')).toMatchObject({
      paused: true,
      pausedInherited: false,
    });
    expect(getNodeEffectiveState(idx, 'sub')).toMatchObject({
      paused: false,
      pausedInherited: true,
    });
  });

  test('paused est toujours false pour year/semester/subject', () => {
    const idx = buildNodeIndex([
      { ...y, seenInClass: false },
      { ...s, seenInClass: false },
      { ...subj, seenInClass: false },
      ch,
      sub,
    ]);
    expect(getNodeEffectiveState(idx, 'y').paused).toBe(false);
    expect(getNodeEffectiveState(idx, 's').paused).toBe(false);
    expect(getNodeEffectiveState(idx, 'subj').paused).toBe(false);
    expect(getNodeEffectiveState(idx, 'ch').pausedInherited).toBe(false);
  });

  test('nœud inexistant renvoie tout à false', () => {
    const idx = buildNodeIndex(base);
    expect(getNodeEffectiveState(idx, 'nope')).toEqual({
      archived: false,
      archivedInherited: false,
      paused: false,
      pausedInherited: false,
    });
  });
});

describe('isCardEligible', () => {
  type Overrides = {
    y?: Partial<HierarchyNode>;
    s?: Partial<HierarchyNode>;
    subj?: Partial<HierarchyNode>;
    ch?: Partial<HierarchyNode>;
    sub?: Partial<HierarchyNode>;
    card?: Partial<Pick<Card, 'chapterId' | 'subchapterId' | 'seenInClass'>>;
  };

  test.each<[string, Overrides, boolean]>([
    ['tout actif', {}, true],
    ['carte en pause', { card: { seenInClass: false } }, false],
    ['chapitre en pause', { ch: { seenInClass: false } }, false],
    ['sous-chapitre en pause', { sub: { seenInClass: false } }, false],
    ['année archivée', { y: { archived: true } }, false],
    ['semestre archivé', { s: { archived: true } }, false],
    ['matière archivée', { subj: { archived: true } }, false],
    ['chapitre archivé', { ch: { archived: true } }, false],
    ['sous-chapitre archivé', { sub: { archived: true } }, false],
    ['sous-chapitre inconnu', { card: { subchapterId: 'nope' } }, false],
    ['chapitre inconnu', { card: { chapterId: 'nope' } }, false],
  ])('isCardEligible — %s', (_label, overrides, expected) => {
    const idx = buildNodeIndex([
      { ...y, ...overrides.y },
      { ...s, ...overrides.s },
      { ...subj, ...overrides.subj },
      { ...ch, ...overrides.ch },
      { ...sub, ...overrides.sub },
    ]);
    const card: Pick<Card, 'chapterId' | 'subchapterId' | 'seenInClass'> = {
      chapterId: 'ch',
      subchapterId: 'sub',
      seenInClass: true,
      ...overrides.card,
    };
    expect(isCardEligible(card, idx)).toBe(expected);
  });

  test('carte rattachée directement au chapitre ignore le sous-chapitre en pause', () => {
    const idx = buildNodeIndex([y, s, subj, ch, { ...sub, seenInClass: false }]);
    expect(
      isCardEligible(
        { chapterId: 'ch', subchapterId: null, seenInClass: true },
        idx,
      ),
    ).toBe(true);
    expect(
      isCardEligible(
        { chapterId: 'ch', subchapterId: undefined, seenInClass: true },
        idx,
      ),
    ).toBe(true);
  });
});
