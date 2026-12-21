export type MathSnippet =
  | { kind: 'macro'; template: string }
  | { kind: 'wrap'; before: string; after: string }
  | { kind: 'cloze' };

export interface MathToolbarItem {
  id: string;
  label: string;
  title: string;
  snippet: MathSnippet;
}

export const MATH_TOOLBAR_ITEMS: MathToolbarItem[] = [
  {
    id: 'chem',
    label: '\\ce{}',
    title: 'Formule chimique (\\ce{})',
    snippet: { kind: 'macro', template: '\\ce{$0}' },
  },
  {
    id: 'arrow',
    label: '→',
    title: 'Flèche de réaction (\\to)',
    snippet: { kind: 'macro', template: '\\to' },
  },
  {
    id: 'equilibrium',
    label: '⇌',
    title: 'Équilibre (\\rightleftharpoons)',
    snippet: { kind: 'macro', template: '\\rightleftharpoons' },
  },
  {
    id: 'frac',
    label: 'a/b',
    title: 'Fraction (\\frac{}{})',
    snippet: { kind: 'macro', template: '\\frac{$0}{}' },
  },
  {
    id: 'sup',
    label: 'x²',
    title: 'Exposant (^{})',
    snippet: { kind: 'macro', template: '^{$0}' },
  },
  {
    id: 'sub',
    label: 'x₂',
    title: 'Indice (_{})',
    snippet: { kind: 'macro', template: '_{$0}' },
  },
  {
    id: 'alpha',
    label: 'α',
    title: 'Alpha (\\alpha)',
    snippet: { kind: 'macro', template: '\\alpha' },
  },
  {
    id: 'beta',
    label: 'β',
    title: 'Beta (\\beta)',
    snippet: { kind: 'macro', template: '\\beta' },
  },
  {
    id: 'delta',
    label: 'Δ',
    title: 'Delta (\\Delta)',
    snippet: { kind: 'macro', template: '\\Delta' },
  },
  {
    id: 'mu',
    label: 'μ',
    title: 'Mu (\\mu)',
    snippet: { kind: 'macro', template: '\\mu' },
  },
  {
    id: 'inline-math',
    label: '$…$',
    title: 'Maths en ligne ($...$)',
    snippet: { kind: 'wrap', before: '$', after: '$' },
  },
  {
    id: 'block-math',
    label: '$$…$$',
    title: 'Maths en bloc ($$...$$)',
    snippet: { kind: 'wrap', before: '$$', after: '$$' },
  },
];

/**
 * Détermine si la position `pos` se situe à l'intérieur d'une zone mathématique
 * (`$...$`, `$$...$$`) ou d'une formule chimique `\ce{...}` nue.
 */
export function isCursorInsideMath(text: string, pos: number): boolean {
  const clampedPos = Math.max(0, Math.min(pos, text.length));
  let mode: 'text' | 'inline' | 'display' = 'text';
  let ceDepth = 0;
  let i = 0;

  while (i < clampedPos) {
    if (text[i] === '\\' && i + 1 < text.length) {
      if (mode === 'text' && ceDepth === 0 && text.startsWith('\\ce{', i)) {
        ceDepth = 1;
        i += 4;
        continue;
      }
      i += 2;
      continue;
    }

    if (mode === 'text' && ceDepth > 0) {
      if (text[i] === '{') {
        ceDepth += 1;
      } else if (text[i] === '}') {
        ceDepth -= 1;
      }
      i += 1;
      continue;
    }

    if (mode === 'inline' && text[i] === '\n' && text[i + 1] === '\n') {
      mode = 'text';
      i += 2;
      continue;
    }

    if (text[i] === '$' && text[i + 1] === '$') {
      if (mode === 'display') {
        if (i + 2 <= clampedPos) {
          mode = 'text';
          i += 2;
          continue;
        }
        return true;
      }
      if (mode === 'text') {
        if (i + 2 <= clampedPos) {
          mode = 'display';
          i += 2;
          continue;
        }
        // Curseur entre les deux `$` d'un bloc vide `$$` : traité comme maths en ligne.
        if (i + 2 === text.length || /\s/.test(text[i + 2])) {
          mode = 'inline';
        }
        i += 1;
        continue;
      }
      mode = 'text';
      i += 1;
      continue;
    }

    if (text[i] === '$') {
      if (mode === 'inline') {
        mode = 'text';
        i += 1;
        continue;
      }
      if (mode === 'text') {
        if (i + 1 < text.length && !/\s/.test(text[i + 1])) {
          mode = 'inline';
        }
        i += 1;
        continue;
      }
    }

    i += 1;
  }

  return mode !== 'text' || ceDepth > 0;
}

/**
 * Insère un extrait scientifique ou un trou `{{...}}` autour de la sélection
 * courante. Les macros scientifiques sont automatiquement entourées de `$...$`
 * lorsque le curseur est hors maths.
 */
export function insertSnippetAtCursor(
  text: string,
  selStart: number,
  selEnd: number,
  snippet: MathSnippet,
): { value: string; cursorStart: number; cursorEnd: number } {
  const start = Math.max(0, Math.min(selStart, text.length));
  const end = Math.max(start, Math.min(selEnd, text.length));
  const before = text.slice(0, start);
  const selected = text.slice(start, end);
  const after = text.slice(end);

  if (snippet.kind === 'cloze') {
    if (selected.length > 0) {
      const inserted = `{{${selected}}}`;
      const cursor = start + inserted.length;
      return {
        value: `${before}${inserted}${after}`,
        cursorStart: cursor,
        cursorEnd: cursor,
      };
    }
    const inserted = '{{}}';
    return {
      value: `${before}${inserted}${after}`,
      cursorStart: start + 2,
      cursorEnd: start + 2,
    };
  }

  if (snippet.kind === 'wrap') {
    const inserted = `${snippet.before}${selected}${snippet.after}`;
    const cursor =
      selected.length > 0
        ? start + inserted.length
        : start + snippet.before.length;
    return {
      value: `${before}${inserted}${after}`,
      cursorStart: cursor,
      cursorEnd: cursor,
    };
  }

  const inside = isCursorInsideMath(text, start);
  const placeholderIndex = snippet.template.indexOf('$0');
  let core: string;
  let relCursorStart: number;
  let relCursorEnd: number;

  if (placeholderIndex !== -1) {
    const head = snippet.template.slice(0, placeholderIndex);
    const tail = snippet.template.slice(placeholderIndex + 2);
    core = `${head}${selected}${tail}`;
    relCursorStart = head.length;
    relCursorEnd = head.length + selected.length;
  } else {
    core = snippet.template;
    relCursorStart = core.length;
    relCursorEnd = core.length;
  }

  const wrapperOffset = inside ? 0 : 1;
  const inserted = inside ? core : `$${core}$`;

  return {
    value: `${before}${inserted}${after}`,
    cursorStart: start + wrapperOffset + relCursorStart,
    cursorEnd: start + wrapperOffset + relCursorEnd,
  };
}
