import type {
  Card,
  CardType,
  GuidedStep,
  OcclusionRect,
  QcmOption,
} from '../types';
import { countClozeBlanks } from './cloze';

export const CARD_TYPE_LABEL: Record<CardType, string> = {
  flashcard: 'Flashcard',
  cloze: 'Texte à trous',
  qcm: 'QCM',
  qcs: 'QCS',
  occlusion: "Occlusion d'image",
  guided: 'Résolution guidée',
};

const RESERVED_TAGS = new Set(['points faibles', 'sangsue']);

export class CardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CardError';
  }
}

export type CardPayload = Omit<
  Card,
  'id' | 'createdAt' | 'updatedAt' | 'sourceDeckId' | 'isOfficial' | 'locallyModified'
>;

function cleanOptionalText(value?: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function cleanMediaIds(ids?: string[]): string[] | undefined {
  if (!ids || ids.length === 0) return undefined;
  const unique = new Set<string>();
  for (const id of ids) {
    const trimmed = id.trim();
    if (trimmed.length > 0) {
      unique.add(trimmed);
    }
  }
  return unique.size > 0 ? [...unique] : undefined;
}

function normalizeOptions(
  rawOptions: QcmOption[] | undefined,
  type: 'qcm' | 'qcs',
): QcmOption[] {
  const options = rawOptions ?? [];
  if (options.length < 2) {
    throw new CardError('Veuillez renseigner au moins 2 propositions.');
  }

  const normalized: QcmOption[] = options.map((opt, index) => {
    const text = opt.text.trim();
    if (text.length === 0) {
      throw new CardError(
        `La proposition ${index + 1} ne peut pas être vide.`,
      );
    }
    const explanation = cleanOptionalText(opt.explanation);
    const id = opt.id.trim() || String(index + 1);
    const next: QcmOption = {
      id,
      text,
      isCorrect: Boolean(opt.isCorrect),
    };
    if (explanation !== undefined) {
      next.explanation = explanation;
    }
    return next;
  });

  const correctCount = normalized.filter((opt) => opt.isCorrect).length;
  if (type === 'qcm' && correctCount < 1) {
    throw new CardError('Un QCM doit comporter au moins une réponse correcte.');
  }
  if (type === 'qcs' && correctCount !== 1) {
    throw new CardError(
      'Un QCS doit comporter exactement une réponse correcte.',
    );
  }

  return normalized;
}

function normalizeOcclusionRects(
  rawRects: OcclusionRect[] | undefined,
): OcclusionRect[] {
  const rects = rawRects ?? [];
  if (rects.length < 1) {
    throw new CardError("Veuillez dessiner au moins une zone d'occlusion.");
  }

  return rects.map((rect) => {
    const validDimensions =
      Number.isFinite(rect.x) &&
      Number.isFinite(rect.y) &&
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height) &&
      rect.width > 0 &&
      rect.height > 0;
    if (!validDimensions) {
      throw new CardError(
        "Chaque zone d'occlusion doit avoir une largeur et une hauteur positives.",
      );
    }
    const label = cleanOptionalText(rect.label);
    const next: OcclusionRect = {
      id: rect.id,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
    if (label !== undefined) {
      next.label = label;
    }
    return next;
  });
}

function normalizeGuidedSteps(
  rawSteps: GuidedStep[] | undefined,
): GuidedStep[] {
  const steps = rawSteps ?? [];
  if (steps.length < 1) {
    throw new CardError(
      'La résolution guidée doit comporter au moins une étape.',
    );
  }

  return steps.map((step) => {
    const prompt = step.prompt.trim();
    const solution = step.solution.trim();
    if (prompt.length === 0 && solution.length === 0) {
      throw new CardError(
        'Chaque étape doit contenir un indice ou une solution.',
      );
    }
    return {
      id: step.id,
      order: step.order,
      prompt,
      solution,
    };
  });
}

/**
 * Nettoie les tags d'une carte : trim, suppression des vides, dédoublonnage
 * insensible à la casse et blocage des tags réservés gérés automatiquement.
 */
export function normalizeCardTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of tags) {
    const trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (RESERVED_TAGS.has(key)) {
      throw new CardError(
        'Le tag « Points faibles » est géré automatiquement par Reviso.',
      );
    }
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }

  return result;
}

/**
 * Retourne la liste dédoublonnée des identifiants médias référencés par une carte.
 */
export function getCardMediaIds(card: Partial<Card>): string[] {
  const ids = new Set<string>();
  for (const list of [card.frontMediaIds, card.backMediaIds]) {
    if (!list) continue;
    for (const id of list) {
      if (id.trim().length > 0) {
        ids.add(id);
      }
    }
  }
  if (card.occlusionImageId && card.occlusionImageId.trim().length > 0) {
    ids.add(card.occlusionImageId);
  }
  return [...ids];
}

/**
 * Valide un brouillon de carte selon son format et retourne un payload normalisé
 * ne contenant que les champs valides pour ce `CardType`.
 */
export function validateAndNormalizeCardPayload(draft: CardPayload): CardPayload {
  const chapterId = draft.chapterId.trim();
  if (chapterId.length === 0) {
    throw new CardError('Veuillez sélectionner un chapitre.');
  }

  const base: CardPayload = {
    chapterId,
    type: draft.type,
    seenInClass: Boolean(draft.seenInClass),
    tags: normalizeCardTags(draft.tags ?? []),
  };

  if (draft.subchapterId !== undefined) {
    if (draft.subchapterId === null) {
      base.subchapterId = null;
    } else {
      const trimmedSub = draft.subchapterId.trim();
      base.subchapterId = trimmedSub.length > 0 ? trimmedSub : null;
    }
  }

  const hint = cleanOptionalText(draft.hint);
  if (hint !== undefined) {
    base.hint = hint;
  }

  const explanation = cleanOptionalText(draft.explanation);
  if (explanation !== undefined) {
    base.explanation = explanation;
  }

  switch (draft.type) {
    case 'flashcard': {
      const front = cleanOptionalText(draft.front);
      const back = cleanOptionalText(draft.back);
      const frontMediaIds = cleanMediaIds(draft.frontMediaIds);
      const backMediaIds = cleanMediaIds(draft.backMediaIds);
      if (!front && !frontMediaIds) {
        throw new CardError(
          'Le recto doit contenir du texte ou au moins une image.',
        );
      }
      if (!back && !backMediaIds) {
        throw new CardError(
          'Le verso doit contenir du texte ou au moins une image.',
        );
      }
      if (front !== undefined) base.front = front;
      if (back !== undefined) base.back = back;
      if (frontMediaIds !== undefined) base.frontMediaIds = frontMediaIds;
      if (backMediaIds !== undefined) base.backMediaIds = backMediaIds;
      return base;
    }

    case 'cloze': {
      const clozeText = cleanOptionalText(draft.clozeText);
      if (!clozeText || countClozeBlanks(clozeText) < 1) {
        throw new CardError(
          'Le texte à trous doit contenir au moins un trou non vide {{...}}.',
        );
      }
      base.clozeText = clozeText;
      return base;
    }

    case 'qcm':
    case 'qcs': {
      const front = cleanOptionalText(draft.front);
      const frontMediaIds = cleanMediaIds(draft.frontMediaIds);
      if (!front && !frontMediaIds) {
        throw new CardError(
          "L'énoncé doit contenir du texte ou au moins une image.",
        );
      }
      const options = normalizeOptions(draft.options, draft.type);
      if (front !== undefined) base.front = front;
      if (frontMediaIds !== undefined) base.frontMediaIds = frontMediaIds;
      base.options = options;
      return base;
    }

    case 'occlusion': {
      const occlusionImageId = cleanOptionalText(draft.occlusionImageId);
      if (!occlusionImageId) {
        throw new CardError("Veuillez ajouter une image pour l'occlusion.");
      }
      const occlusionRects = normalizeOcclusionRects(draft.occlusionRects);
      const front = cleanOptionalText(draft.front);
      if (front !== undefined) base.front = front;
      base.occlusionImageId = occlusionImageId;
      base.occlusionRects = occlusionRects;
      base.occlusionMode =
        draft.occlusionMode === 'all_at_once' ? 'all_at_once' : 'one_by_one';
      return base;
    }

    case 'guided': {
      const front = cleanOptionalText(draft.front);
      const frontMediaIds = cleanMediaIds(draft.frontMediaIds);
      const back = cleanOptionalText(draft.back);
      const backMediaIds = cleanMediaIds(draft.backMediaIds);
      if (!front && !frontMediaIds) {
        throw new CardError(
          "L'énoncé doit contenir du texte ou au moins une image.",
        );
      }
      const guidedSteps = normalizeGuidedSteps(draft.guidedSteps);
      if (front !== undefined) base.front = front;
      if (frontMediaIds !== undefined) base.frontMediaIds = frontMediaIds;
      if (back !== undefined) base.back = back;
      if (backMediaIds !== undefined) base.backMediaIds = backMediaIds;
      base.guidedSteps = guidedSteps;
      return base;
    }

    default:
      throw new CardError('Type de carte non pris en charge.');
  }
}
