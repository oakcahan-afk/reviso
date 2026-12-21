import type { AppSettings, Card, QcmGradingScale, QcmOption } from '../types';
import { getAncestors } from './hierarchy';
import type { NodeIndex } from './hierarchy';

export const DEFAULT_QCM_GRADING_SCALE: QcmGradingScale = {
  zeroErrors: 1,
  oneError: 0.5,
  twoErrors: 0.2,
  threeOrMore: 0,
};

export interface GradeResult {
  score: number;
  maxScore: 1;
  errors: number;
  falsePositives: number;
  missedCorrects: number;
  isPerfect: boolean;
}

export interface ExamGradedItem {
  card: Card;
  selectedOptionIds: string[];
  result: GradeResult;
}

export interface ExamSummary {
  totalScore: number;
  maxScore: number;
  scoreOutOf20: number;
  answeredCount: number;
  perfectCount: number;
  partialCount: number;
  zeroCount: number;
  failedCardIds: string[];
}

/**
 * Valide un barème QCM : valeurs finies dans [0, 1] et ordre décroissant ou égal.
 */
export function validateGradingScale(scale: QcmGradingScale): string | null {
  const values: Array<[string, number]> = [
    ['0 faute', scale.zeroErrors],
    ['1 faute', scale.oneError],
    ['2 fautes', scale.twoErrors],
    ['3+ fautes', scale.threeOrMore],
  ];

  for (const [label, value] of values) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      return `La note pour "${label}" doit être comprise entre 0 et 1.`;
    }
  }

  if (
    scale.zeroErrors < scale.oneError ||
    scale.oneError < scale.twoErrors ||
    scale.twoErrors < scale.threeOrMore
  ) {
    return 'Le barème doit être décroissant : 0 faute >= 1 faute >= 2 fautes >= 3+ fautes.';
  }

  return null;
}

function countOptionDiscrepancies(
  options: QcmOption[],
  selectedSet: Set<string>,
): { missedCorrects: number; falsePositives: number } {
  let missedCorrects = 0;
  let falsePositives = 0;

  for (const option of options) {
    const selected = selectedSet.has(option.id);
    if (option.isCorrect && !selected) {
      missedCorrects += 1;
    } else if (!option.isCorrect && selected) {
      falsePositives += 1;
    }
  }

  return { missedCorrects, falsePositives };
}

/**
 * Note un QCM selon le barème fourni.
 * Règle copie blanche : si aucune proposition valide n'est sélectionnée, la note est toujours 0.
 */
export function gradeQcm(
  options: QcmOption[],
  selectedOptionIds: string[],
  scale: QcmGradingScale = DEFAULT_QCM_GRADING_SCALE,
): GradeResult {
  const validIds = new Set(options.map((o) => o.id));
  const selectedSet = new Set(selectedOptionIds.filter((id) => validIds.has(id)));
  const { missedCorrects, falsePositives } = countOptionDiscrepancies(options, selectedSet);
  const errors = missedCorrects + falsePositives;

  // Copie blanche : évite d'attribuer des points partiels (ex. 0,5 ou 0,2) sur une question non répondue.
  if (selectedSet.size === 0) {
    return {
      score: 0,
      maxScore: 1,
      errors,
      falsePositives,
      missedCorrects,
      isPerfect: false,
    };
  }

  let score: number;
  if (errors === 0) {
    score = scale.zeroErrors;
  } else if (errors === 1) {
    score = scale.oneError;
  } else if (errors === 2) {
    score = scale.twoErrors;
  } else {
    score = scale.threeOrMore;
  }

  return {
    score,
    maxScore: 1,
    errors,
    falsePositives,
    missedCorrects,
    isPerfect: errors === 0,
  };
}

/**
 * Note un QCS (choix simple : tout ou rien).
 */
export function gradeQcs(
  options: QcmOption[],
  selectedOptionIds: string[],
): GradeResult {
  const validIds = new Set(options.map((o) => o.id));
  const selectedSet = new Set(selectedOptionIds.filter((id) => validIds.has(id)));
  const correctIds = options.filter((o) => o.isCorrect).map((o) => o.id);
  const { missedCorrects, falsePositives } = countOptionDiscrepancies(options, selectedSet);

  const isPerfect =
    selectedOptionIds.length === 1 &&
    correctIds.length === 1 &&
    selectedOptionIds[0] === correctIds[0];

  return {
    score: isPerfect ? 1 : 0,
    maxScore: 1,
    errors: isPerfect ? 0 : 1,
    falsePositives,
    missedCorrects,
    isPerfect,
  };
}

/**
 * Note une réponse QCM ou QCS selon `card.type`.
 */
export function gradeCardAnswer(
  card: Pick<Card, 'type' | 'options'>,
  selectedOptionIds: string[],
  scale?: QcmGradingScale,
): GradeResult {
  const options = card.options ?? [];
  if (card.type === 'qcs') {
    return gradeQcs(options, selectedOptionIds);
  }
  if (card.type === 'qcm') {
    return gradeQcm(options, selectedOptionIds, scale);
  }
  throw new Error(`Type de carte non évaluable par barème QCM/QCS : ${card.type}`);
}

/**
 * Résout le barème QCM applicable à une carte (barème de sa matière ou barème global par défaut).
 */
export function resolveCardGradingScale(
  card: Pick<Card, 'chapterId'>,
  index: NodeIndex,
  settings: Pick<AppSettings, 'defaultQcmGradingScale'>,
): QcmGradingScale {
  const chapter = index.byId.get(card.chapterId);
  if (!chapter) {
    return settings.defaultQcmGradingScale;
  }

  const ancestors = getAncestors(index, chapter.id);
  const subject = ancestors.find((node) => node.type === 'subject');
  return subject?.customGradingScale ?? settings.defaultQcmGradingScale;
}

/**
 * Agrège les résultats d'un examen blanc (note sur 20, compteurs et cartes échouées).
 */
export function computeExamSummary(items: ExamGradedItem[]): ExamSummary {
  let rawTotal = 0;
  let answeredCount = 0;
  let perfectCount = 0;
  let partialCount = 0;
  let zeroCount = 0;
  const failedCardIds: string[] = [];

  for (const item of items) {
    rawTotal += item.result.score;
    if (item.selectedOptionIds.length > 0) {
      answeredCount += 1;
    }
    if (item.result.isPerfect) {
      perfectCount += 1;
    } else {
      failedCardIds.push(item.card.id);
      if (item.result.score > 0) {
        partialCount += 1;
      } else {
        zeroCount += 1;
      }
    }
  }

  const totalScore = Math.round(rawTotal * 1_000_000) / 1_000_000;
  const maxScore = items.length;
  const scoreOutOf20 =
    maxScore > 0 ? Math.round((totalScore / maxScore) * 20 * 100) / 100 : 0;

  return {
    totalScore,
    maxScore,
    scoreOutOf20,
    answeredCount,
    perfectCount,
    partialCount,
    zeroCount,
    failedCardIds,
  };
}
