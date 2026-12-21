import { describe, expect, it } from 'vitest';
import { buildDemoDataset } from '../db/demoData';
import { parseMathText } from './mathText';

describe('parseMathText', () => {
  it('parse $$display$$, $inline$, \\$ échappé, \\ce{} nu et **gras**/*italique* englobant des maths', () => {
    expect(parseMathText('Eau $$\\ce{2 H2O <=> H3O+ + OH-}$$ et $pK_e = 14$'))
      .toEqual([
        { type: 'text', value: 'Eau ' },
        { type: 'math', expr: '\\ce{2 H2O <=> H3O+ + OH-}', display: true },
        { type: 'text', value: ' et ' },
        { type: 'math', expr: 'pK_e = 14', display: false },
      ]);
    expect(parseMathText('Formule \\ce{Fe^{2+} + H2O} nue')).toContainEqual({
      type: 'math',
      expr: '\\ce{Fe^{2+} + H2O}',
      display: false,
    });
    expect(parseMathText('Prix \\$10')).toEqual([
      { type: 'text', value: 'Prix $10' },
    ]);
    expect(parseMathText('**$\\text{S}_\\text{N}2$** en *anti*')).toEqual([
      {
        type: 'bold',
        children: [
          { type: 'math', expr: '\\text{S}_\\text{N}2', display: false },
        ],
      },
      { type: 'text', value: ' en ' },
      { type: 'italic', children: [{ type: 'text', value: 'anti' }] },
    ]);
  });

  it('gère les retours à la ligne et empêche $...$ de traverser \\n\\n', () => {
    expect(parseMathText('Ligne 1\nLigne 2')).toEqual([
      { type: 'text', value: 'Ligne 1' },
      { type: 'newline' },
      { type: 'text', value: 'Ligne 2' },
    ]);

    expect(parseMathText('Prix $5\n\nEnsuite $x = 1$')).toEqual([
      { type: 'text', value: 'Prix $5' },
      { type: 'newline' },
      { type: 'newline' },
      { type: 'text', value: 'Ensuite ' },
      { type: 'math', expr: 'x = 1', display: false },
    ]);
  });

  it('gère les accolades imbriquées dans \\ce{} et ignore \\ce non fermé', () => {
    expect(parseMathText('Ion \\ce{[Cu(NH3)4]^{2+}} stable')).toEqual([
      { type: 'text', value: 'Ion ' },
      { type: 'math', expr: '\\ce{[Cu(NH3)4]^{2+}}', display: false },
      { type: 'text', value: ' stable' },
    ]);
    expect(parseMathText('Incomplet \\ce{H2O')).toEqual([
      { type: 'text', value: 'Incomplet \\ce{H2O' },
    ]);
  });

  it('gère les blocs $$...$$ multilignes, \\$ dans les maths et délimiteurs non fermés', () => {
    expect(parseMathText('$$a = 1\nb = 2$$')).toEqual([
      { type: 'math', expr: 'a = 1\nb = 2', display: true },
    ]);
    expect(parseMathText('Un $ isolé et $$ aussi')).toEqual([
      { type: 'text', value: 'Un $ isolé et $$ aussi' },
    ]);
    expect(parseMathText('$a + \\$5$')).toEqual([
      { type: 'math', expr: 'a + \\$5', display: false },
    ]);
    expect(parseMathText('2 * 3 * 4')).toEqual([
      { type: 'text', value: '2 * 3 * 4' },
    ]);
  });

  it('parse correctement les chaînes réelles du jeu de démonstration', () => {
    const dataset = buildDemoDataset(new Date('2026-12-21T12:00:00Z'));
    const c1 = dataset.cards[0];
    const c3 = dataset.cards[2];
    const c13 = dataset.cards[12];

    expect(parseMathText(c1.back ?? '')).toContainEqual({
      type: 'math',
      expr: '\\ce{2 H2O <=> H3O+ + OH-}',
      display: true,
    });
    expect(parseMathText(c3.back ?? '')).toContainEqual({
      type: 'bold',
      children: [
        { type: 'math', expr: '\\text{S}_\\text{N}2', display: false },
      ],
    });
    expect(parseMathText(c13.back ?? '')).toContainEqual({
      type: 'bold',
      children: [
        { type: 'text', value: '2 ' },
        { type: 'math', expr: '\\text{NADH},\\text{H}^+', display: false },
      ],
    });
  });

  it('retourne un tableau vide pour une chaîne vide', () => {
    expect(parseMathText('')).toEqual([]);
  });
});
