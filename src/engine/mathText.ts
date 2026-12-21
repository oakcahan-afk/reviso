export type MathTextToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: MathTextToken[] }
  | { type: 'italic'; children: MathTextToken[] }
  | { type: 'math'; expr: string; display: boolean }
  | { type: 'newline' };

/**
 * Trouve l'index du délimiteur fermant (`$$` ou `$`) à partir de `openEnd`.
 * Ignore les séquences échappées (`\$`, `\\`) et empêche `$...$` de traverser `\n\n`
 * ou de s'ouvrir/se fermer sur un espace (règle Pandoc évitant les faux positifs).
 */
export function findClosingMathDelimiter(
  input: string,
  openEnd: number,
  display: boolean,
): number {
  if (!display && (openEnd >= input.length || /\s/.test(input[openEnd]))) {
    return -1;
  }

  let j = openEnd;
  while (j < input.length) {
    if (input[j] === '\\' && j + 1 < input.length) {
      j += 2;
      continue;
    }

    if (display) {
      if (input[j] === '$' && input[j + 1] === '$') {
        return j;
      }
    } else {
      if (input[j] === '\n' && input[j + 1] === '\n') {
        return -1;
      }
      if (input[j] === '$') {
        if (j > openEnd && !/\s/.test(input[j - 1])) {
          return j;
        }
        return -1;
      }
    }

    j += 1;
  }

  return -1;
}

function findBareCeEnd(input: string, start: number): number {
  let depth = 1;
  let j = start + 4; // après "\ce{"

  while (j < input.length) {
    if (input[j] === '\\' && j + 1 < input.length) {
      j += 2;
      continue;
    }
    if (input[j] === '{') {
      depth += 1;
    } else if (input[j] === '}') {
      depth -= 1;
      if (depth === 0) {
        return j;
      }
    }
    j += 1;
  }

  return -1;
}

function skipMathOrEscape(input: string, pos: number): number {
  if (input[pos] === '\\' && input[pos + 1] === '$') {
    return pos + 2;
  }

  if (input[pos] === '$' && input[pos + 1] === '$') {
    const close = findClosingMathDelimiter(input, pos + 2, true);
    return close > pos + 2 ? close + 2 : -1;
  }

  if (input[pos] === '$') {
    const close = findClosingMathDelimiter(input, pos + 1, false);
    return close > pos + 1 ? close + 1 : -1;
  }

  if (input.startsWith('\\ce{', pos)) {
    const end = findBareCeEnd(input, pos);
    return end !== -1 ? end + 1 : -1;
  }

  return -1;
}

function findClosingEmphasis(
  input: string,
  openStart: number,
  markerLen: 1 | 2,
): number {
  const openEnd = openStart + markerLen;
  if (openEnd >= input.length || /\s/.test(input[openEnd])) {
    return -1;
  }

  let j = openEnd;
  while (j < input.length) {
    if (input[j] === '\n' && input[j + 1] === '\n') {
      return -1;
    }

    const skipped = skipMathOrEscape(input, j);
    if (skipped !== -1) {
      j = skipped;
      continue;
    }

    if (markerLen === 2) {
      if (input[j] === '*' && input[j + 1] === '*') {
        // Pour `***texte***`, laisse l'étoile interne fermer l'italique avant `**`.
        if (input[j + 2] === '*') {
          j += 1;
          continue;
        }
        if (j > openEnd && !/\s/.test(input[j - 1])) {
          return j;
        }
      }
    } else if (input[j] === '*' && input[j + 1] === '*') {
      const nestedClose = findClosingEmphasis(input, j, 2);
      j = nestedClose !== -1 ? nestedClose + 2 : j + 2;
      continue;
    } else if (input[j] === '*' && j > openEnd && !/\s/.test(input[j - 1])) {
      return j;
    }

    j += 1;
  }

  return -1;
}

function pushText(tokens: MathTextToken[], value: string): void {
  if (value.length === 0) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === 'text') {
    last.value += value;
  } else {
    tokens.push({ type: 'text', value });
  }
}

/**
 * Découpe une chaîne contenant texte enrichi (`**gras**`, `*italique*`, `\n`),
 * échappements `\$`, maths (`$$...$$`, `$...$`) et formules chimiques `\ce{...}` nues.
 */
export function parseMathText(input: string): MathTextToken[] {
  const src = input.replace(/\r\n?/g, '\n');
  const tokens: MathTextToken[] = [];
  let i = 0;

  while (i < src.length) {
    if (src[i] === '\\' && src[i + 1] === '$') {
      pushText(tokens, '$');
      i += 2;
      continue;
    }

    if (src[i] === '$' && src[i + 1] === '$') {
      const close = findClosingMathDelimiter(src, i + 2, true);
      if (close > i + 2) {
        tokens.push({
          type: 'math',
          expr: src.slice(i + 2, close),
          display: true,
        });
        i = close + 2;
        continue;
      }
      pushText(tokens, '$$');
      i += 2;
      continue;
    }

    if (src[i] === '$') {
      const close = findClosingMathDelimiter(src, i + 1, false);
      if (close > i + 1) {
        tokens.push({
          type: 'math',
          expr: src.slice(i + 1, close),
          display: false,
        });
        i = close + 1;
        continue;
      }
      pushText(tokens, '$');
      i += 1;
      continue;
    }

    if (src.startsWith('\\ce{', i)) {
      const end = findBareCeEnd(src, i);
      if (end !== -1) {
        tokens.push({
          type: 'math',
          expr: src.slice(i, end + 1),
          display: false,
        });
        i = end + 1;
        continue;
      }
      pushText(tokens, '\\ce{');
      i += 4;
      continue;
    }

    if (src[i] === '\n') {
      tokens.push({ type: 'newline' });
      i += 1;
      continue;
    }

    if (src[i] === '*' && src[i + 1] === '*') {
      const close = findClosingEmphasis(src, i, 2);
      if (close !== -1) {
        tokens.push({
          type: 'bold',
          children: parseMathText(src.slice(i + 2, close)),
        });
        i = close + 2;
        continue;
      }
      pushText(tokens, '**');
      i += 2;
      continue;
    }

    if (src[i] === '*') {
      const close = findClosingEmphasis(src, i, 1);
      if (close !== -1) {
        tokens.push({
          type: 'italic',
          children: parseMathText(src.slice(i + 1, close)),
        });
        i = close + 1;
        continue;
      }
      pushText(tokens, '*');
      i += 1;
      continue;
    }

    pushText(tokens, src[i]);
    i += 1;
  }

  return tokens;
}
