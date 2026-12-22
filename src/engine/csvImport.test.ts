import { describe, expect, test } from 'vitest';
import {
  CSV_TEMPLATE_CONTENT,
  buildCardsFromCsvRows,
  parseCsvText,
  suggestCsvMapping,
} from './csvImport';

describe('parseCsvText & suggestCsvMapping', () => {
  test('supprime le BOM UTF-8 (\\uFEFF), auto-détecte le séparateur ";" et mappe les colonnes FR/EN sans tenir compte des accents', () => {
    const csvWithBom =
      '\uFEFFType;Énoncé;Réponse;Indice;Explication;Étiquettes;Option A;Option B;Bonnes réponses\n' +
      'flashcard;Quelle est la formule de l’eau ?;$\\ce{H2O}$;Molécule polaire;Deux H et un O;Chimie|Cours;;;\n';

    const parsed = parseCsvText(csvWithBom);
    expect(parsed.parseErrors).toEqual([]);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.headers[0]).toBe('Type');
    expect(parsed.headers[0].charCodeAt(0)).not.toBe(0xfeff);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].Type).toBe('flashcard');

    const mapping = suggestCsvMapping(parsed.headers);
    expect(mapping).toEqual({
      Type: 'type',
      Énoncé: 'front',
      Réponse: 'back',
      Indice: 'hint',
      Explication: 'explanation',
      Étiquettes: 'tags',
      'Option A': 'optionA',
      'Option B': 'optionB',
      'Bonnes réponses': 'correctOptions',
    });
  });

  test('supporte également le séparateur virgule "," et tabulation "\\t"', () => {
    const commaCsv = 'front,back,tags\n"Question 1","Réponse 1","TagA|TagB"\n';
    const parsedComma = parseCsvText(commaCsv);
    expect(parsedComma.delimiter).toBe(',');
    expect(parsedComma.parseErrors).toEqual([]);
    expect(parsedComma.rows[0].front).toBe('Question 1');

    const tabCsv = 'front\tback\nQuestion T\tRéponse T\n';
    const parsedTab = parseCsvText(tabCsv);
    expect(parsedTab.delimiter).toBe('\t');
    expect(parsedTab.rows[0].back).toBe('Réponse T');
  });
});

describe('buildCardsFromCsvRows', () => {
  test('construit flashcard, cloze, qcm (A,C) et qcs (B), isole les erreurs avec numéro de ligne 2-indexed et filtre Points faibles', () => {
    const csv = [
      'type;front;back;clozeText;optionA;optionB;optionC;optionD;correctOptions;tags',
      'flashcard;Recto 1;Verso 1;;;;;;;Points faibles|Cours',
      'cloze;;;Le pH est {{acide}} sous 7.;;;;;;Chimie',
      'qcm;Propositions exactes ?;;;Prop A;Prop B;Prop C;Prop D;A,C;Annale 2025',
      'qcs;Une seule juste ?;;;Faux;Juste;Faux;;B;QCS',
      'qcs;QCS invalide sans bonne réponse;;;Prop 1;Prop 2;;;;',
      'cloze;;;Texte sans trou;;;;;;',
    ].join('\n');

    const parsed = parseCsvText(csv);
    const mapping = suggestCsvMapping(parsed.headers);
    const result = buildCardsFromCsvRows({
      rows: parsed.rows,
      mapping,
      chapterId: 'ch-1',
      subchapterId: 'sub-1',
      delimiter: parsed.delimiter,
    });

    expect(result.validCards).toHaveLength(4);
    expect(result.validCards[0]).toMatchObject({
      chapterId: 'ch-1',
      subchapterId: 'sub-1',
      type: 'flashcard',
      front: 'Recto 1',
      back: 'Verso 1',
      tags: ['Cours'],
      seenInClass: true,
    });
    expect(result.validCards[1]).toMatchObject({
      type: 'cloze',
      clozeText: 'Le pH est {{acide}} sous 7.',
    });
    expect(result.validCards[2].options).toEqual([
      { id: 'A', text: 'Prop A', isCorrect: true },
      { id: 'B', text: 'Prop B', isCorrect: false },
      { id: 'C', text: 'Prop C', isCorrect: true },
      { id: 'D', text: 'Prop D', isCorrect: false },
    ]);
    expect(result.validCards[3].options).toEqual([
      { id: 'A', text: 'Faux', isCorrect: false },
      { id: 'B', text: 'Juste', isCorrect: true },
      { id: 'C', text: 'Faux', isCorrect: false },
    ]);

    // Lignes 6 et 7 (1 = en-tête, 2..5 = 4 valides, 6 = QCS invalide, 7 = cloze invalide)
    expect(result.rowErrors).toHaveLength(2);
    expect(result.rowErrors[0].rowNumber).toBe(6);
    expect(result.rowErrors[1].rowNumber).toBe(7);

    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('Points faibles');
    expect(result.warnings[0].toLowerCase()).not.toContain('sangsue');
  });

  test("gère les alias FR ('Texte à trous'), correctOptions compacts ('AB'), et isole les erreurs d'option vide ou format non supporté", () => {
    const csv = [
      'type;front;clozeText;optionA;optionB;correctOptions',
      'Texte à trous;;Un {{trou}} ici;;;',
      'qcm;Question AB;;Rep A;Rep B;AB',
      'qcs;Question C vide;;Rep A;Rep B;C',
      'occlusion;Image;;Rep A;Rep B;',
    ].join('\n');

    const parsed = parseCsvText(csv);
    const mapping = suggestCsvMapping(parsed.headers);
    const result = buildCardsFromCsvRows({
      rows: parsed.rows,
      mapping,
      chapterId: 'ch-1',
      delimiter: parsed.delimiter,
    });

    expect(result.validCards).toHaveLength(2);
    expect(result.validCards[0].type).toBe('cloze');
    expect(result.validCards[1].options?.every((o) => o.isCorrect)).toBe(true);
    expect(result.rowErrors).toHaveLength(2);
    expect(result.rowErrors[0]).toMatchObject({ rowNumber: 4 });
    expect(result.rowErrors[1]).toMatchObject({ rowNumber: 5 });
  });

  test('CSV_TEMPLATE_CONTENT parsé par parseCsvText + suggestCsvMapping + buildCardsFromCsvRows produit 0 erreur', () => {
    expect(CSV_TEMPLATE_CONTENT.toLowerCase()).not.toContain('sangsue');
    expect(CSV_TEMPLATE_CONTENT.toLowerCase()).not.toContain('points faibles');

    const parsed = parseCsvText(CSV_TEMPLATE_CONTENT);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.parseErrors).toEqual([]);

    const mapping = suggestCsvMapping(parsed.headers);
    const result = buildCardsFromCsvRows({
      rows: parsed.rows,
      mapping,
      chapterId: 'ch-template',
      delimiter: parsed.delimiter,
    });

    expect(result.rowErrors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.validCards.map((c) => c.type)).toEqual([
      'flashcard',
      'cloze',
      'qcm',
      'qcs',
    ]);
  });
});
