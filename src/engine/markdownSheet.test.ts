import { parseMarkdownSheet } from './markdownSheet';

describe('parseMarkdownSheet', () => {
  test('retourne un tableau vide pour une entrée vide ou uniquement blanche', () => {
    expect(parseMarkdownSheet('')).toEqual([]);
    expect(parseMarkdownSheet('   \n\t\r\n  ')).toEqual([]);
  });

  test('normalise les retours chariot \\r\\n et \\r et parse titres #, ##, ###, séparateurs, citations, listes et paragraphes', () => {
    const md = [
      '# Titre principal',
      '## Sous-titre',
      '### Section 3',
      '#### Pas un h4',
      '',
      'Premier paragraphe sur',
      'deux lignes consécutives.',
      '',
      '---',
      '***',
      '',
      '> Ligne de citation 1',
      '> Ligne de citation 2',
      '',
      '- Item A',
      '* Item B',
      '',
      '1. Étape 1',
      '2. Étape 2',
    ].join('\r\n');

    expect(parseMarkdownSheet(md)).toEqual([
      { type: 'heading', level: 1, text: 'Titre principal' },
      { type: 'heading', level: 2, text: 'Sous-titre' },
      { type: 'heading', level: 3, text: 'Section 3' },
      { type: 'paragraph', text: '#### Pas un h4' },
      {
        type: 'paragraph',
        text: 'Premier paragraphe sur\ndeux lignes consécutives.',
      },
      { type: 'hr' },
      { type: 'hr' },
      {
        type: 'blockquote',
        text: 'Ligne de citation 1\nLigne de citation 2',
      },
      { type: 'list', ordered: false, items: ['Item A', 'Item B'] },
      { type: 'list', ordered: true, items: ['Étape 1', 'Étape 2'] },
    ]);
  });

  test('parse les blocs de code clôturés ``` avec ou sans langage et préserve le contenu brut', () => {
    const md = [
      '```ts',
      'const x = 1;',
      '# pas un titre',
      '```',
      '',
      '```',
      'bloc sans langage',
      '```',
    ].join('\n');

    expect(parseMarkdownSheet(md)).toEqual([
      {
        type: 'code',
        language: 'ts',
        code: 'const x = 1;\n# pas un titre',
      },
      {
        type: 'code',
        code: 'bloc sans langage',
      },
    ]);
  });

  test('parse les blocs mathématiques $$...$$ multi-lignes et sur une ligne dédiée', () => {
    const md = [
      'Formule importante :',
      '$$',
      '\\Delta G = \\Delta H - T\\Delta S',
      '\\ce{A + B -> C}',
      '$$',
      '',
      '$$E = mc^2$$',
    ].join('\n');

    expect(parseMarkdownSheet(md)).toEqual([
      { type: 'paragraph', text: 'Formule importante :' },
      {
        type: 'math-block',
        expr: '\\Delta G = \\Delta H - T\\Delta S\n\\ce{A + B -> C}',
      },
      {
        type: 'math-block',
        expr: 'E = mc^2',
      },
    ]);
  });

  test('traite le HTML brut (<script>, <img onerror=...>) comme du texte brut sans l’interpréter', () => {
    const md = [
      '<script>alert(1)</script>',
      '',
      '<img src=x onerror=alert(1)>',
      '',
      '```html',
      '<script>alert(2)</script>',
      '```',
    ].join('\n');

    expect(parseMarkdownSheet(md)).toEqual([
      { type: 'paragraph', text: '<script>alert(1)</script>' },
      { type: 'paragraph', text: '<img src=x onerror=alert(1)>' },
      { type: 'code', language: 'html', code: '<script>alert(2)</script>' },
    ]);
  });
});
