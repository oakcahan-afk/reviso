import type { AppSettings, Card, HierarchyNode, NodeType, QcmGradingScale, QcmOption } from '../types';
import { buildNodeIndex } from './hierarchy';
import {
  DEFAULT_QCM_GRADING_SCALE,
  computeExamSummary,
  gradeCardAnswer,
  gradeQcm,
  gradeQcs,
  resolveCardGradingScale,
  validateGradingScale,
} from './grading';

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

function makeCard(id: string, type: 'qcm' | 'qcs', options: QcmOption[], chapterId = 'ch'): Card {
  return {
    id,
    chapterId,
    type,
    seenInClass: true,
    tags: [],
    front: `Question ${id}`,
    options,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

const sampleQcmOptions: QcmOption[] = [
  { id: 'A', text: 'Option A', isCorrect: true },
  { id: 'B', text: 'Option B', isCorrect: true },
  { id: 'C', text: 'Option C', isCorrect: false },
  { id: 'D', text: 'Option D', isCorrect: false },
  { id: 'E', text: 'Option E', isCorrect: false },
];

const sampleQcsOptions: QcmOption[] = [
  { id: 'A', text: 'Option A', isCorrect: false },
  { id: 'B', text: 'Option B', isCorrect: true },
  { id: 'C', text: 'Option C', isCorrect: false },
];

describe('gradeQcm', () => {
  test('applique le barème par défaut selon le nombre de fautes (0, 1, 2, 3+)', () => {
    expect(gradeQcm(sampleQcmOptions, ['A', 'B'])).toEqual({
      score: 1,
      maxScore: 1,
      errors: 0,
      falsePositives: 0,
      missedCorrects: 0,
      isPerfect: true,
    });

    // 1 oubli (B manquant)
    expect(gradeQcm(sampleQcmOptions, ['A'])).toEqual({
      score: 0.5,
      maxScore: 1,
      errors: 1,
      falsePositives: 0,
      missedCorrects: 1,
      isPerfect: false,
    });

    // 1 faux positif (C coché en trop)
    expect(gradeQcm(sampleQcmOptions, ['A', 'B', 'C'])).toEqual({
      score: 0.5,
      maxScore: 1,
      errors: 1,
      falsePositives: 1,
      missedCorrects: 0,
      isPerfect: false,
    });

    // 2 fautes (1 oubli + 1 faux positif)
    expect(gradeQcm(sampleQcmOptions, ['A', 'C'])).toEqual({
      score: 0.2,
      maxScore: 1,
      errors: 2,
      falsePositives: 1,
      missedCorrects: 1,
      isPerfect: false,
    });

    // 3+ fautes (2 oublis + 1 faux positif, ou 3 faux positifs)
    expect(gradeQcm(sampleQcmOptions, ['C', 'D', 'E'])).toEqual({
      score: 0,
      maxScore: 1,
      errors: 5,
      falsePositives: 3,
      missedCorrects: 2,
      isPerfect: false,
    });
  });

  test('règle copie blanche : aucune sélection donne toujours score = 0 et isPerfect = false', () => {
    const oneCorrect: QcmOption[] = [
      { id: 'A', text: 'Option A', isCorrect: true },
      { id: 'B', text: 'Option B', isCorrect: false },
      { id: 'C', text: 'Option C', isCorrect: false },
    ];
    expect(gradeQcm(oneCorrect, [])).toEqual({
      score: 0,
      maxScore: 1,
      errors: 1,
      falsePositives: 0,
      missedCorrects: 1,
      isPerfect: false,
    });

    expect(gradeQcm(sampleQcmOptions, [])).toEqual({
      score: 0,
      maxScore: 1,
      errors: 2,
      falsePositives: 0,
      missedCorrects: 2,
      isPerfect: false,
    });

    // Même si des identifiants invalides sont passés, ils sont filtrés et la copie est blanche
    expect(gradeQcm(oneCorrect, ['Z'])).toEqual({
      score: 0,
      maxScore: 1,
      errors: 1,
      falsePositives: 0,
      missedCorrects: 1,
      isPerfect: false,
    });
  });

  test('utilise un barème personnalisé lorsque fourni', () => {
    const customScale: QcmGradingScale = {
      zeroErrors: 1,
      oneError: 0.6,
      twoErrors: 0.2,
      threeOrMore: 0,
    };

    expect(gradeQcm(sampleQcmOptions, ['A'], customScale).score).toBe(0.6);
    expect(gradeQcm(sampleQcmOptions, ['A', 'C'], customScale).score).toBe(0.2);
    expect(gradeQcm(sampleQcmOptions, ['C'], customScale).score).toBe(0);
  });
});

describe('gradeQcs', () => {
  test('accorde 1 uniquement si exactement la bonne option est sélectionnée', () => {
    expect(gradeQcs(sampleQcsOptions, ['B'])).toEqual({
      score: 1,
      maxScore: 1,
      errors: 0,
      falsePositives: 0,
      missedCorrects: 0,
      isPerfect: true,
    });

    const wrong = gradeQcs(sampleQcsOptions, ['A']);
    expect(wrong.score).toBe(0);
    expect(wrong.isPerfect).toBe(false);
    expect(wrong.errors).toBe(1);

    const blank = gradeQcs(sampleQcsOptions, []);
    expect(blank.score).toBe(0);
    expect(blank.isPerfect).toBe(false);
    expect(blank.errors).toBe(1);

    const multiple = gradeQcs(sampleQcsOptions, ['A', 'B']);
    expect(multiple.score).toBe(0);
    expect(multiple.isPerfect).toBe(false);
    expect(multiple.errors).toBe(1);
  });
});

describe('gradeCardAnswer', () => {
  test('dispatche vers gradeQcm ou gradeQcs selon card.type', () => {
    const qcm = makeCard('c1', 'qcm', sampleQcmOptions);
    const qcs = makeCard('c2', 'qcs', sampleQcsOptions);

    expect(gradeCardAnswer(qcm, ['A']).score).toBe(0.5);
    expect(gradeCardAnswer(qcs, ['B']).score).toBe(1);
    expect(gradeCardAnswer(qcs, ['A']).score).toBe(0);
  });
});

describe('resolveCardGradingScale', () => {
  test('retourne subject.customGradingScale si défini, sinon settings.defaultQcmGradingScale', () => {
    const customScale: QcmGradingScale = {
      zeroErrors: 1,
      oneError: 0.7,
      twoErrors: 0.3,
      threeOrMore: 0,
    };

    const y = makeNode('y', 'year', null);
    const s = makeNode('s', 'semester', 'y');
    const subjCustom = makeNode('subj-custom', 'subject', 's', { customGradingScale: customScale });
    const subjDefault = makeNode('subj-default', 'subject', 's');
    const chCustom = makeNode('ch-custom', 'chapter', 'subj-custom');
    const chDefault = makeNode('ch-default', 'chapter', 'subj-default');

    const index = buildNodeIndex([y, s, subjCustom, subjDefault, chCustom, chDefault]);
    const settings: Pick<AppSettings, 'defaultQcmGradingScale'> = {
      defaultQcmGradingScale: DEFAULT_QCM_GRADING_SCALE,
    };

    expect(resolveCardGradingScale({ chapterId: 'ch-custom' }, index, settings)).toEqual(customScale);
    expect(resolveCardGradingScale({ chapterId: 'ch-default' }, index, settings)).toEqual(
      DEFAULT_QCM_GRADING_SCALE,
    );
    expect(resolveCardGradingScale({ chapterId: 'unknown' }, index, settings)).toEqual(
      DEFAULT_QCM_GRADING_SCALE,
    );
  });
});

describe('computeExamSummary', () => {
  test('calcule la note /20 arrondie à 2 décimales et les compteurs', () => {
    const c1 = makeCard('c1', 'qcm', sampleQcmOptions);
    const c2 = makeCard('c2', 'qcm', sampleQcmOptions);
    const c3 = makeCard('c3', 'qcs', sampleQcsOptions);

    const summary = computeExamSummary([
      { card: c1, selectedOptionIds: ['A', 'B'], result: gradeQcm(sampleQcmOptions, ['A', 'B']) },
      { card: c2, selectedOptionIds: ['A'], result: gradeQcm(sampleQcmOptions, ['A']) },
      { card: c3, selectedOptionIds: [], result: gradeQcs(sampleQcsOptions, []) },
    ]);

    // totalScore = 1 + 0.5 + 0 = 1.5 sur 3 -> (1.5 / 3) * 20 = 10
    expect(summary).toEqual({
      totalScore: 1.5,
      maxScore: 3,
      scoreOutOf20: 10,
      answeredCount: 2,
      perfectCount: 1,
      partialCount: 1,
      zeroCount: 1,
      failedCardIds: ['c2', 'c3'],
    });
  });

  test('arrondit scoreOutOf20 à 2 décimales et gère une liste vide', () => {
    const c1 = makeCard('c1', 'qcm', sampleQcmOptions);
    const c2 = makeCard('c2', 'qcm', sampleQcmOptions);
    const c3 = makeCard('c3', 'qcm', sampleQcmOptions);

    const summary = computeExamSummary([
      { card: c1, selectedOptionIds: ['A', 'B'], result: gradeQcm(sampleQcmOptions, ['A', 'B']) },
      { card: c2, selectedOptionIds: ['A', 'C'], result: gradeQcm(sampleQcmOptions, ['A', 'C']) },
      { card: c3, selectedOptionIds: ['C'], result: gradeQcm(sampleQcmOptions, ['C']) },
    ]);

    // totalScore = 1.2 / 3 -> (1.2 / 3) * 20 = 8 ; testons 0.2 / 3 = 1.3333...
    expect(summary.scoreOutOf20).toBe(8);

    const rounding = computeExamSummary([
      { card: c1, selectedOptionIds: ['A', 'C'], result: gradeQcm(sampleQcmOptions, ['A', 'C']) },
      { card: c2, selectedOptionIds: ['C'], result: gradeQcm(sampleQcmOptions, ['C']) },
      { card: c3, selectedOptionIds: ['C'], result: gradeQcm(sampleQcmOptions, ['C']) },
    ]);
    // (0.2 / 3) * 20 = 1.3333... -> 1.33
    expect(rounding.scoreOutOf20).toBe(1.33);

    expect(computeExamSummary([])).toEqual({
      totalScore: 0,
      maxScore: 0,
      scoreOutOf20: 0,
      answeredCount: 0,
      perfectCount: 0,
      partialCount: 0,
      zeroCount: 0,
      failedCardIds: [],
    });
  });
});

describe('validateGradingScale', () => {
  test('valide un barème correct et rejette NaN, valeurs hors [0,1] et ordre non décroissant', () => {
    expect(validateGradingScale(DEFAULT_QCM_GRADING_SCALE)).toBeNull();
    expect(
      validateGradingScale({ zeroErrors: 1, oneError: 1, twoErrors: 0.5, threeOrMore: 0 }),
    ).toBeNull();

    expect(
      validateGradingScale({ zeroErrors: Number.NaN, oneError: 0.5, twoErrors: 0.2, threeOrMore: 0 }),
    ).not.toBeNull();
    expect(
      validateGradingScale({ zeroErrors: 1.2, oneError: 0.5, twoErrors: 0.2, threeOrMore: 0 }),
    ).not.toBeNull();
    expect(
      validateGradingScale({ zeroErrors: 1, oneError: 0.5, twoErrors: 0.2, threeOrMore: -0.1 }),
    ).not.toBeNull();
    expect(
      validateGradingScale({ zeroErrors: 0.5, oneError: 0.8, twoErrors: 0.2, threeOrMore: 0 }),
    ).not.toBeNull();
    expect(
      validateGradingScale({ zeroErrors: 1, oneError: 0.4, twoErrors: 0.5, threeOrMore: 0 }),
    ).not.toBeNull();
  });
});
