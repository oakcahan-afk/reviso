import { describe, expect, test } from 'vitest';
import {
  CARD_TYPE_LABEL,
  CardError,
  getCardMediaIds,
  normalizeCardTags,
  validateAndNormalizeCardPayload,
  type CardPayload,
} from './cardValidation';

function basePayload(overrides: Partial<CardPayload> = {}): CardPayload {
  return {
    chapterId: 'ch-1',
    type: 'flashcard',
    seenInClass: true,
    tags: [],
    ...overrides,
  };
}

describe('CARD_TYPE_LABEL', () => {
  test('expose les libellés français des 6 formats', () => {
    expect(CARD_TYPE_LABEL).toEqual({
      flashcard: 'Flashcard',
      cloze: 'Texte à trous',
      qcm: 'QCM',
      qcs: 'QCS',
      occlusion: "Occlusion d'image",
      guided: 'Résolution guidée',
    });
  });
});

describe('validateAndNormalizeCardPayload', () => {
  test('valide les 6 formats et rejette les cas invalides', () => {
    // flashcard vide -> erreur ; flashcard image-only -> OK
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({ type: 'flashcard', front: '   ', back: '   ' }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({ type: 'flashcard', front: 'Recto', back: '   ' }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({ type: 'flashcard', front: '   ', back: 'Verso' }),
      ),
    ).toThrow(CardError);
    expect(
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'flashcard',
          frontMediaIds: ['img-front'],
          backMediaIds: ['img-back'],
          hint: '  indice  ',
          explanation: '   ',
        }),
      ),
    ).toEqual({
      chapterId: 'ch-1',
      type: 'flashcard',
      seenInClass: true,
      tags: [],
      frontMediaIds: ['img-front'],
      backMediaIds: ['img-back'],
      hint: 'indice',
    });

    // cloze sans {{...}} ou trou vide -> erreur ; cloze avec {{acide}} -> OK
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({ type: 'cloze', clozeText: 'Le pH est acide.' }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({ type: 'cloze', clozeText: 'Le pH est {{   }}.' }),
      ),
    ).toThrow(CardError);
    expect(
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'cloze',
          clozeText: '  Le pH est {{acide}} en dessous de 7.  ',
        }),
      ),
    ).toEqual({
      chapterId: 'ch-1',
      type: 'cloze',
      seenInClass: true,
      tags: [],
      clozeText: 'Le pH est {{acide}} en dessous de 7.',
    });

    // qcm 1 seule option, texte d'option vide ou 0 correcte -> erreur
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'qcm',
          front: 'Question',
          options: [{ id: 'A', text: 'Seule', isCorrect: true }],
        }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'qcm',
          front: 'Question',
          options: [
            { id: 'A', text: 'Opt A', isCorrect: true },
            { id: 'B', text: '   ', isCorrect: false },
          ],
        }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'qcm',
          front: 'Question',
          options: [
            { id: 'A', text: 'Opt A', isCorrect: false },
            { id: 'B', text: 'Opt B', isCorrect: false },
          ],
        }),
      ),
    ).toThrow(CardError);
    expect(
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'qcm',
          frontMediaIds: ['img-q'],
          options: [
            { id: 'A', text: '  Vrai 1 ', isCorrect: true, explanation: '  car... ' },
            { id: 'B', text: 'Vrai 2', isCorrect: true, explanation: '   ' },
          ],
        }),
      ),
    ).toEqual({
      chapterId: 'ch-1',
      type: 'qcm',
      seenInClass: true,
      tags: [],
      frontMediaIds: ['img-q'],
      options: [
        { id: 'A', text: 'Vrai 1', isCorrect: true, explanation: 'car...' },
        { id: 'B', text: 'Vrai 2', isCorrect: true },
      ],
    });

    // qcs 0 ou 2 correctes -> erreur ; qcs 1 correcte -> OK
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'qcs',
          front: 'Question',
          options: [
            { id: 'A', text: 'Opt A', isCorrect: false },
            { id: 'B', text: 'Opt B', isCorrect: false },
          ],
        }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'qcs',
          front: 'Question',
          options: [
            { id: 'A', text: 'Opt A', isCorrect: true },
            { id: 'B', text: 'Opt B', isCorrect: true },
          ],
        }),
      ),
    ).toThrow(CardError);
    expect(
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'qcs',
          front: 'Question QCS',
          options: [
            { id: 'A', text: 'Opt A', isCorrect: false },
            { id: 'B', text: 'Opt B', isCorrect: true },
          ],
        }),
      ),
    ).toEqual({
      chapterId: 'ch-1',
      type: 'qcs',
      seenInClass: true,
      tags: [],
      front: 'Question QCS',
      options: [
        { id: 'A', text: 'Opt A', isCorrect: false },
        { id: 'B', text: 'Opt B', isCorrect: true },
      ],
    });

    // occlusion sans image, 0 rect, ou rect de taille nulle -> erreur ; front optionnel -> OK
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'occlusion',
          occlusionRects: [{ id: 'r1', x: 10, y: 10, width: 20, height: 20 }],
        }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'occlusion',
          occlusionImageId: 'img-occ',
          occlusionRects: [],
        }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'occlusion',
          occlusionImageId: 'img-occ',
          occlusionRects: [{ id: 'r1', x: 10, y: 10, width: 0, height: 20 }],
        }),
      ),
    ).toThrow(CardError);
    expect(
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'occlusion',
          front: '  Identifiez la zone  ',
          occlusionImageId: 'img-occ',
          occlusionRects: [
            { id: 'r1', x: 10, y: 20, width: 30, height: 15, label: '  Apex ' },
          ],
        }),
      ),
    ).toEqual({
      chapterId: 'ch-1',
      type: 'occlusion',
      seenInClass: true,
      tags: [],
      front: 'Identifiez la zone',
      occlusionImageId: 'img-occ',
      occlusionRects: [
        { id: 'r1', x: 10, y: 20, width: 30, height: 15, label: 'Apex' },
      ],
      occlusionMode: 'one_by_one',
    });

    // guided 0 étape ou étape vide -> erreur ; guided 1 étape sans back -> OK
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'guided',
          front: 'Énoncé',
          guidedSteps: [],
        }),
      ),
    ).toThrow(CardError);
    expect(() =>
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'guided',
          front: 'Énoncé',
          guidedSteps: [{ id: 's1', order: 0, prompt: '   ', solution: '' }],
        }),
      ),
    ).toThrow(CardError);
    expect(
      validateAndNormalizeCardPayload(
        basePayload({
          type: 'guided',
          front: 'Énoncé',
          backMediaIds: ['img-sol'],
          guidedSteps: [{ id: 's1', order: 0, prompt: '  Étape 1 ', solution: '' }],
        }),
      ),
    ).toEqual({
      chapterId: 'ch-1',
      type: 'guided',
      seenInClass: true,
      tags: [],
      front: 'Énoncé',
      backMediaIds: ['img-sol'],
      guidedSteps: [{ id: 's1', order: 0, prompt: 'Étape 1', solution: '' }],
    });
  });

  test('normalizeCardTags dédoublonne et refuse Points faibles et sangsue', () => {
    expect(
      normalizeCardTags([' Annale 2025 ', 'annale 2025', 'Mécanisme', '']),
    ).toEqual(['Annale 2025', 'Mécanisme']);
    expect(() => normalizeCardTags(['Points faibles'])).toThrow(
      new CardError('Le tag « Points faibles » est géré automatiquement par Reviso.'),
    );
    expect(() => normalizeCardTags(['  points FAIBLES '])).toThrow(CardError);
    expect(() => normalizeCardTags(['sangsue'])).toThrow(
      new CardError('Le tag « Points faibles » est géré automatiquement par Reviso.'),
    );
  });

  test('retire les champs spécifiques d\'un ancien format', () => {
    const fromOcclusion = validateAndNormalizeCardPayload(
      basePayload({
        type: 'flashcard',
        front: 'Recto',
        back: 'Verso',
        occlusionImageId: 'img-occ',
        occlusionRects: [{ id: 'r1', x: 5, y: 5, width: 10, height: 10 }],
        occlusionMode: 'all_at_once',
        clozeText: '{{ancien}}',
        options: [{ id: 'A', text: 'opt', isCorrect: true }],
        guidedSteps: [{ id: 's1', order: 0, prompt: 'p', solution: 's' }],
      }),
    );

    expect(fromOcclusion).not.toHaveProperty('occlusionImageId');
    expect(fromOcclusion).not.toHaveProperty('occlusionRects');
    expect(fromOcclusion).not.toHaveProperty('occlusionMode');
    expect(fromOcclusion).not.toHaveProperty('clozeText');
    expect(fromOcclusion).not.toHaveProperty('options');
    expect(fromOcclusion).not.toHaveProperty('guidedSteps');

    const fromFlashcardToCloze = validateAndNormalizeCardPayload(
      basePayload({
        type: 'cloze',
        front: 'Ancien recto',
        back: 'Ancien verso',
        frontMediaIds: ['m1'],
        backMediaIds: ['m2'],
        clozeText: 'Le {{pH}} est neutre à 7.',
      }),
    );

    expect(fromFlashcardToCloze).not.toHaveProperty('front');
    expect(fromFlashcardToCloze).not.toHaveProperty('back');
    expect(fromFlashcardToCloze).not.toHaveProperty('frontMediaIds');
    expect(fromFlashcardToCloze).not.toHaveProperty('backMediaIds');
    expect(fromFlashcardToCloze.clozeText).toBe('Le {{pH}} est neutre à 7.');
  });

  test('getCardMediaIds retourne les identifiants uniques front, back et occlusion', () => {
    expect(
      getCardMediaIds({
        frontMediaIds: ['m1', 'm2', 'm1'],
        backMediaIds: ['m2', 'm3'],
        occlusionImageId: 'm4',
      }),
    ).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(getCardMediaIds({})).toEqual([]);
  });
});
