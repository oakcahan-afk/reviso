import { describe, expect, test } from 'vitest';
import {
  MATH_TOOLBAR_ITEMS,
  insertSnippetAtCursor,
  isCursorInsideMath,
} from './mathToolbar';

describe('isCursorInsideMath', () => {
  test('détecte si le curseur est dans $...$, $$...$$ ou hors maths', () => {
    expect(isCursorInsideMath('Eau ', 4)).toBe(false);
    expect(isCursorInsideMath('$\\text{pH} + $', 13)).toBe(true);
    expect(isCursorInsideMath('$\\text{pH} + $', 14)).toBe(false);
    expect(isCursorInsideMath('$\\text{pH} + $', 0)).toBe(false);
    expect(isCursorInsideMath('$$x + 1$$', 4)).toBe(true);
    expect(isCursorInsideMath('$$x + 1$$', 9)).toBe(false);
    expect(isCursorInsideMath('Prix \\$5 ici', 8)).toBe(false);
    expect(isCursorInsideMath('Formule \\ce{H2O} fin', 15)).toBe(true);
    expect(isCursorInsideMath('Formule \\ce{H2O} fin', 16)).toBe(false);
    expect(isCursorInsideMath('Coût 5$ et plus', 10)).toBe(false);
  });

  test('détecte le curseur entre les deux dollars de $$ vide', () => {
    expect(isCursorInsideMath('$$', 1)).toBe(true);
  });

  test('arrête le mode maths en ligne après un saut de paragraphe', () => {
    expect(isCursorInsideMath('$non fermé\n\nParagraphe suivant', 20)).toBe(
      false,
    );
  });
});

describe('insertSnippetAtCursor', () => {
  test('auto-entoure \\ce{} de $...$ hors maths et insère nu dans $...$', () => {
    const outside = insertSnippetAtCursor('Eau ', 4, 4, {
      kind: 'macro',
      template: '\\ce{$0}',
    });
    expect(outside.value).toBe('Eau $\\ce{}$');
    expect(outside.cursorStart).toBe(9);
    expect(outside.cursorEnd).toBe(9);

    const inside = insertSnippetAtCursor('$\\text{pH} + $', 13, 13, {
      kind: 'macro',
      template: '\\ce{$0}',
    });
    expect(inside.value).toBe('$\\text{pH} + \\ce{}$');
    expect(inside.cursorStart).toBe(17);
    expect(inside.cursorEnd).toBe(17);
  });

  test('place la sélection dans le marqueur $0 pour une macro', () => {
    const res = insertSnippetAtCursor('Formule H2O pure', 8, 11, {
      kind: 'macro',
      template: '\\ce{$0}',
    });
    expect(res.value).toBe('Formule $\\ce{H2O}$ pure');
    expect(res.cursorStart).toBe(13);
    expect(res.cursorEnd).toBe(16);
  });

  test('wrap entoure la sélection avec $...$ ou $$...$$', () => {
    const wrapped = insertSnippetAtCursor('Soit x+1 ici', 5, 8, {
      kind: 'wrap',
      before: '$',
      after: '$',
    });
    expect(wrapped.value).toBe('Soit $x+1$ ici');
    expect(wrapped.cursorStart).toBe(10);
    expect(wrapped.cursorEnd).toBe(10);

    const empty = insertSnippetAtCursor('Soit ', 5, 5, {
      kind: 'wrap',
      before: '$$',
      after: '$$',
    });
    expect(empty.value).toBe('Soit $$$$');
    expect(empty.cursorStart).toBe(7);
    expect(empty.cursorEnd).toBe(7);
  });

  test('cloze entoure la sélection avec {{...}} ou place le curseur au centre', () => {
    const res = insertSnippetAtCursor('Le pH est acide', 10, 15, {
      kind: 'cloze',
    });
    expect(res.value).toBe('Le pH est {{acide}}');
    expect(res.cursorStart).toBe(19);
    expect(res.cursorEnd).toBe(19);

    const empty = insertSnippetAtCursor('Le pH est ', 10, 10, {
      kind: 'cloze',
    });
    expect(empty.value).toBe('Le pH est {{}}');
    expect(empty.cursorStart).toBe(12);
    expect(empty.cursorEnd).toBe(12);
  });

  test('expose les boutons scientifiques attendus dans MATH_TOOLBAR_ITEMS', () => {
    const templates = MATH_TOOLBAR_ITEMS.flatMap((item) =>
      item.snippet.kind === 'macro' ? [item.snippet.template] : [],
    );
    expect(templates).toContain('\\ce{$0}');
    expect(templates).toContain('\\to');
    expect(templates).toContain('\\rightleftharpoons');
    expect(templates).toContain('\\frac{$0}{}');
    expect(templates).toContain('^{$0}');
    expect(templates).toContain('_{$0}');
    expect(templates).toContain('\\alpha');
    expect(templates).toContain('\\beta');
    expect(templates).toContain('\\Delta');
    expect(templates).toContain('\\mu');
  });
});
