export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'code'; language?: string; code: string }
  | { type: 'math-block'; expr: string }
  | { type: 'hr' }
  | { type: 'blockquote'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'paragraph'; text: string };

const HEADING_RE = /^(#{1,3})\s+(.+)$/;
const FENCE_RE = /^```(.*)$/;
const HR_RE = /^(?:-{3,}|\*{3,})$/;
const UNORDERED_LIST_RE = /^[-*]\s+(.+)$/;
const ORDERED_LIST_RE = /^\d+\.\s+(.+)$/;

function isBlockStart(trimmed: string): boolean {
  if (trimmed.length === 0) return true;
  if (HEADING_RE.test(trimmed)) return true;
  if (FENCE_RE.test(trimmed)) return true;
  if (trimmed.startsWith('$$')) return true;
  if (HR_RE.test(trimmed)) return true;
  if (trimmed.startsWith('>')) return true;
  if (UNORDERED_LIST_RE.test(trimmed)) return true;
  if (ORDERED_LIST_RE.test(trimmed)) return true;
  return false;
}

/**
 * Parse un document Markdown scientifique en blocs structurés sûrs
 * (sans interprétation HTML brute).
 */
export function parseMarkdownSheet(input: string): MarkdownBlock[] {
  const normalized = input.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    const fenceMatch = trimmed.match(FENCE_RE);
    if (fenceMatch) {
      const language = fenceMatch[1].trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '```') {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim() === '```') {
        i += 1;
      }
      blocks.push({
        type: 'code',
        ...(language.length > 0 ? { language } : {}),
        code: codeLines.join('\n'),
      });
      continue;
    }

    if (trimmed.startsWith('$$')) {
      const afterOpen = trimmed.slice(2);
      if (
        trimmed.length > 4 &&
        trimmed.endsWith('$$') &&
        !afterOpen.slice(0, -2).includes('$$')
      ) {
        const expr = afterOpen.slice(0, -2).trim();
        if (expr.length > 0) {
          blocks.push({ type: 'math-block', expr });
          i += 1;
          continue;
        }
      }

      if (trimmed === '$$' || !afterOpen.includes('$$')) {
        const mathLines: string[] = [];
        if (afterOpen.length > 0) {
          mathLines.push(afterOpen);
        }
        i += 1;
        while (i < lines.length) {
          const curTrimmed = lines[i].trim();
          if (curTrimmed === '$$') {
            i += 1;
            break;
          }
          if (curTrimmed.endsWith('$$')) {
            const beforeClose = curTrimmed.slice(0, -2);
            if (beforeClose.length > 0) {
              mathLines.push(beforeClose);
            }
            i += 1;
            break;
          }
          mathLines.push(lines[i]);
          i += 1;
        }
        const expr = mathLines.join('\n').trim();
        if (expr.length > 0) {
          blocks.push({ type: 'math-block', expr });
        }
        continue;
      }
    }

    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    if (HR_RE.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        text: quoteLines.join('\n'),
      });
      continue;
    }

    const unorderedMatch = trimmed.match(UNORDERED_LIST_RE);
    const orderedMatch = trimmed.match(ORDERED_LIST_RE);
    if (unorderedMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch);
      const itemRe = ordered ? ORDERED_LIST_RE : UNORDERED_LIST_RE;
      const items: string[] = [];
      while (i < lines.length) {
        const match = lines[i].trim().match(itemRe);
        if (!match) break;
        items.push(match[1].trim());
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    const paragraphLines: string[] = [line.trimEnd()];
    i += 1;
    while (i < lines.length && !isBlockStart(lines[i].trim())) {
      paragraphLines.push(lines[i].trimEnd());
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      text: paragraphLines.join('\n'),
    });
  }

  return blocks;
}
