import { describe, expect, it } from 'vitest';
import { buildDemoDataset } from '../db/demoData';
import { countClozeBlanks, parseClozeSegments } from './cloze';

describe('cloze', () => {
  it('parse {{...}} hors maths et dans $...$ (cas démo c2)', () => {
    expect(countClozeBlanks('Le pH est {{acide}} sous {{7}}')).toBe(2);
    expect(countClozeBlanks('Vide {{   }} ignoré')).toBe(0);
    const units = parseClozeSegments('donc $\\text{pH} = {{pKa}}$.');
    expect(units).toContainEqual({
      type: 'math-with-cloze',
      display: false,
      parts: [
        { type: 'raw', value: '\\text{pH} = ' },
        { type: 'cloze', index: 0, answer: 'pKa' },
      ],
    });
  });

  it('numérote séquentiellement les trous hors maths et dans maths (inline et display)', () => {
    const input =
      'Couple {{acide}}/{{base}}, donc $$\\text{pH} = {{pKa}} + \\log({{r}})$$';
    expect(parseClozeSegments(input)).toEqual([
      { type: 'text', value: 'Couple ' },
      { type: 'cloze', index: 0, answer: 'acide' },
      { type: 'text', value: '/' },
      { type: 'cloze', index: 1, answer: 'base' },
      { type: 'text', value: ', donc ' },
      {
        type: 'math-with-cloze',
        display: true,
        parts: [
          { type: 'raw', value: '\\text{pH} = ' },
          { type: 'cloze', index: 2, answer: 'pKa' },
          { type: 'raw', value: ' + \\log(' },
          { type: 'cloze', index: 3, answer: 'r' },
          { type: 'raw', value: ')' },
        ],
      },
    ]);
    expect(countClozeBlanks(input)).toBe(4);
  });

  it('laisse en texte brut les blocs maths sans trou non vide', () => {
    const input = 'Formule $E = mc^2$ et vide $\\text{pH} = {{   }}$';
    expect(parseClozeSegments(input)).toEqual([{ type: 'text', value: input }]);
    expect(countClozeBlanks(input)).toBe(0);
  });

  it('gère les accolades LaTeX imbriquées dans un trou et les trous non fermés', () => {
    expect(parseClozeSegments('Espèce {{\\ce{H2O}}} et {{ouvert')).toEqual([
      { type: 'text', value: 'Espèce ' },
      { type: 'cloze', index: 0, answer: '\\ce{H2O}' },
      { type: 'text', value: ' et {{ouvert' },
    ]);
  });

  it('parse correctement la carte cloze c2 réelle du jeu de démonstration', () => {
    const dataset = buildDemoDataset(new Date('2026-12-21T12:00:00Z'));
    const c2 = dataset.cards[1];
    expect(countClozeBlanks(c2.clozeText ?? '')).toBe(1);
    expect(parseClozeSegments(c2.clozeText ?? '')).toContainEqual({
      type: 'math-with-cloze',
      display: false,
      parts: [
        { type: 'raw', value: '\\text{pH} = ' },
        { type: 'cloze', index: 0, answer: 'pKa' },
      ],
    });
  });

  it('gère la carte cloze c14 avec plusieurs trous hors maths', () => {
    const dataset = buildDemoDataset(new Date('2026-12-21T12:00:00Z'));
    const c14 = dataset.cards[13];
    expect(countClozeBlanks(c14.clozeText ?? '')).toBe(3);
  });

  it('normalise CRLF pour empêcher $...$ de traverser \\r\\n\\r\\n', () => {
    expect(parseClozeSegments('Prix $5\r\n\r\n{{a}}$')).toEqual([
      { type: 'text', value: 'Prix $5\n\n' },
      { type: 'cloze', index: 0, answer: 'a' },
      { type: 'text', value: '$' },
    ]);
    expect(parseClozeSegments('Prix $a\r\n\r\n{{b}}$')).toEqual([
      { type: 'text', value: 'Prix $a\n\n' },
      { type: 'cloze', index: 0, answer: 'b' },
      { type: 'text', value: '$' },
    ]);
    expect(parseClozeSegments('Un $a\r\n\r\n$x = {{b}}$')).toEqual([
      { type: 'text', value: 'Un $a\n\n' },
      {
        type: 'math-with-cloze',
        display: false,
        parts: [
          { type: 'raw', value: 'x = ' },
          { type: 'cloze', index: 0, answer: 'b' },
        ],
      },
    ]);
  });
});
