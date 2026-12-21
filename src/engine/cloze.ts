import { findClosingMathDelimiter } from './mathText';

export type ClozeMathPart =
  | { type: 'raw'; value: string }
  | { type: 'cloze'; index: number; answer: string };

export type ClozeUnit =
  | { type: 'text'; value: string }
  | { type: 'cloze'; index: number; answer: string }
  | {
      type: 'math-with-cloze';
      display: boolean;
      parts: ClozeMathPart[];
    };

function findClozeClose(input: string, start: number): number {
  let innerDepth = 0;
  let j = start + 2; // après "{{"

  while (j < input.length) {
    if (input[j] === '\\' && j + 1 < input.length) {
      j += 2;
      continue;
    }
    if (input[j] === '{') {
      innerDepth += 1;
    } else if (input[j] === '}') {
      if (innerDepth > 0) {
        innerDepth -= 1;
      } else if (input[j + 1] === '}') {
        return j;
      }
    }
    j += 1;
  }

  return -1;
}

function pushText(units: ClozeUnit[], value: string): void {
  if (value.length === 0) return;
  const last = units[units.length - 1];
  if (last && last.type === 'text') {
    last.value += value;
  } else {
    units.push({ type: 'text', value });
  }
}

function pushRawPart(parts: ClozeMathPart[], value: string): void {
  if (value.length === 0) return;
  const last = parts[parts.length - 1];
  if (last && last.type === 'raw') {
    last.value += value;
  } else {
    parts.push({ type: 'raw', value });
  }
}

function parseMathClozeParts(
  expr: string,
  startIndex: number,
): { parts: ClozeMathPart[]; nextIndex: number; foundCount: number } {
  const parts: ClozeMathPart[] = [];
  let nextIndex = startIndex;
  let foundCount = 0;
  let i = 0;

  while (i < expr.length) {
    if (expr[i] === '{' && expr[i + 1] === '{') {
      const close = findClozeClose(expr, i);
      if (close !== -1) {
        const answer = expr.slice(i + 2, close).trim();
        if (answer.length > 0) {
          parts.push({ type: 'cloze', index: nextIndex, answer });
          nextIndex += 1;
          foundCount += 1;
        } else {
          pushRawPart(parts, expr.slice(i, close + 2));
        }
        i = close + 2;
        continue;
      }
      pushRawPart(parts, '{{');
      i += 2;
      continue;
    }

    pushRawPart(parts, expr[i]);
    i += 1;
  }

  return { parts, nextIndex, foundCount };
}

/**
 * Découpe un texte à trous `{{...}}` en ignorant les trous vides, avec numérotation séquentielle `0..k-1`.
 * Les blocs `$...$` / `$$...$$` contenant au moins un trou non vide produisent `math-with-cloze`.
 */
export function parseClozeSegments(input: string): ClozeUnit[] {
  const src = input.replace(/\r\n?/g, '\n');
  const units: ClozeUnit[] = [];
  let nextIndex = 0;
  let i = 0;

  while (i < src.length) {
    if (src[i] === '\\' && src[i + 1] === '$') {
      pushText(units, '\\$');
      i += 2;
      continue;
    }

    if (src[i] === '$' && src[i + 1] === '$') {
      const close = findClosingMathDelimiter(src, i + 2, true);
      if (close > i + 2) {
        const expr = src.slice(i + 2, close);
        const parsed = parseMathClozeParts(expr, nextIndex);
        if (parsed.foundCount > 0) {
          units.push({
            type: 'math-with-cloze',
            display: true,
            parts: parsed.parts,
          });
          nextIndex = parsed.nextIndex;
        } else {
          pushText(units, src.slice(i, close + 2));
        }
        i = close + 2;
        continue;
      }
      pushText(units, '$$');
      i += 2;
      continue;
    }

    if (src[i] === '$') {
      const close = findClosingMathDelimiter(src, i + 1, false);
      if (close > i + 1) {
        const expr = src.slice(i + 1, close);
        const parsed = parseMathClozeParts(expr, nextIndex);
        if (parsed.foundCount > 0) {
          units.push({
            type: 'math-with-cloze',
            display: false,
            parts: parsed.parts,
          });
          nextIndex = parsed.nextIndex;
        } else {
          pushText(units, src.slice(i, close + 1));
        }
        i = close + 1;
        continue;
      }
      pushText(units, '$');
      i += 1;
      continue;
    }

    if (src[i] === '{' && src[i + 1] === '{') {
      const close = findClozeClose(src, i);
      if (close !== -1) {
        const answer = src.slice(i + 2, close).trim();
        if (answer.length > 0) {
          units.push({ type: 'cloze', index: nextIndex, answer });
          nextIndex += 1;
        } else {
          pushText(units, src.slice(i, close + 2));
        }
        i = close + 2;
        continue;
      }
      pushText(units, '{{');
      i += 2;
      continue;
    }

    pushText(units, src[i]);
    i += 1;
  }

  return units;
}

/**
 * Compte le nombre de trous `{{...}}` non vides (hors maths et dans maths).
 */
export function countClozeBlanks(input: string): number {
  let count = 0;
  for (const unit of parseClozeSegments(input)) {
    if (unit.type === 'cloze') {
      count += 1;
    } else if (unit.type === 'math-with-cloze') {
      for (const part of unit.parts) {
        if (part.type === 'cloze') {
          count += 1;
        }
      }
    }
  }
  return count;
}
