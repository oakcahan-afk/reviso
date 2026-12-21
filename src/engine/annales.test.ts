import type { Card, HierarchyNode, NodeType } from '../types';
import { buildNodeIndex } from './hierarchy';
import {
  countAnnalesByNode,
  extractAnnaleYear,
  getAvailableAnnaleYears,
  getCardAnnaleYears,
  isAnnaleCard,
  isAnnaleTag,
} from './annales';

const NOW = '2026-01-01T00:00:00.000Z';

function makeNode(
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

function makeCard(
  id: string,
  chapterId: string,
  tags: string[],
  extra: Partial<Card> = {},
): Card {
  return {
    id,
    chapterId,
    type: 'qcm',
    seenInClass: true,
    tags,
    front: `Card ${id}`,
    options: [
      { id: 'A', text: 'A', isCorrect: true },
      { id: 'B', text: 'B', isCorrect: false },
    ],
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  };
}

describe('isAnnaleTag', () => {
  test('détecte les variantes de tags Annale(s) et rejette les faux positifs', () => {
    expect(isAnnaleTag('Annale 2025')).toBe(true);
    expect(isAnnaleTag('annales 2024')).toBe(true);
    expect(isAnnaleTag('ANNALE')).toBe(true);
    expect(isAnnaleTag('  Annale Session 2 2023  ')).toBe(true);

    expect(isAnnaleTag('Canal')).toBe(false);
    expect(isAnnaleTag('Mécanisme')).toBe(false);
    expect(isAnnaleTag('Annalen')).toBe(false);
  });
});

describe('extractAnnaleYear', () => {
  test('extrait l’année sur un tag Annale valide et retourne null sinon', () => {
    expect(extractAnnaleYear('Annale 2025')).toBe('2025');
    expect(extractAnnaleYear('Annale Session 2 2023')).toBe('2023');
    expect(extractAnnaleYear('Annale')).toBeNull();
    expect(extractAnnaleYear('Canal 2025')).toBeNull();
  });
});

describe('isAnnaleCard et getCardAnnaleYears', () => {
  test('identifie les cartes annales et dédoublonne leurs années', () => {
    const annale = makeCard('c1', 'ch', ['Mécanisme', 'Annale 2024', 'Annales 2025', 'Annale 2024']);
    const normal = makeCard('c2', 'ch', ['Mécanisme', 'Cours 2025']);

    expect(isAnnaleCard(annale)).toBe(true);
    expect(isAnnaleCard(normal)).toBe(false);
    expect(getCardAnnaleYears(annale)).toEqual(['2025', '2024']);
    expect(getCardAnnaleYears(normal)).toEqual([]);
  });
});

describe('countAnnalesByNode', () => {
  test('remonte subchapter -> chapter -> subject -> semester -> year, ignore les archivées par défaut et compte les cartes en pause', () => {
    const y = makeNode('y', 'year', null);
    const s = makeNode('s', 'semester', 'y');
    const subj = makeNode('subj', 'subject', 's');
    const ch = makeNode('ch', 'chapter', 'subj');
    const sub = makeNode('sub', 'subchapter', 'ch');

    const sArch = makeNode('s-arch', 'semester', 'y', { archived: true });
    const subjArch = makeNode('subj-arch', 'subject', 's-arch');
    const chArch = makeNode('ch-arch', 'chapter', 'subj-arch');

    const index = buildNodeIndex([y, s, subj, ch, sub, sArch, subjArch, chArch]);

    const cards: Card[] = [
      // Dans sous-chapitre actif
      makeCard('c1', 'ch', ['Annale 2025'], { subchapterId: 'sub' }),
      // En pause individuelle mais non archivée -> doit être comptée
      makeCard('c2', 'ch', ['Annale 2024'], { seenInClass: false }),
      // Non-annale -> ignorée
      makeCard('c3', 'ch', ['Mécanisme']),
      // Dans branche archivée -> ignorée par défaut
      makeCard('c4', 'ch-arch', ['Annale 2023']),
    ];

    const defaultCounts = countAnnalesByNode(cards, index);
    expect(defaultCounts.get('sub')).toBe(1);
    expect(defaultCounts.get('ch')).toBe(2);
    expect(defaultCounts.get('subj')).toBe(2);
    expect(defaultCounts.get('s')).toBe(2);
    expect(defaultCounts.get('y')).toBe(2);
    expect(defaultCounts.get('ch-arch')).toBeUndefined();

    const withArchived = countAnnalesByNode(cards, index, { includeArchived: true });
    expect(withArchived.get('ch-arch')).toBe(1);
    expect(withArchived.get('s-arch')).toBe(1);
    expect(withArchived.get('y')).toBe(3);
  });
});

describe('getAvailableAnnaleYears', () => {
  test('retourne les années uniques triées par ordre décroissant', () => {
    const cards: Card[] = [
      makeCard('c1', 'ch', ['Annale 2024']),
      makeCard('c2', 'ch', ['Annales 2025', 'Cours']),
      makeCard('c3', 'ch', ['Annale 2024', 'Annale']),
      makeCard('c4', 'ch', ['Cours 2026']),
    ];

    expect(getAvailableAnnaleYears(cards)).toEqual(['2025', '2024']);
  });
});
