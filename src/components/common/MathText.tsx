import { type ReactNode, useMemo } from 'react';
import { type MathTextToken, parseMathText } from '../../engine/mathText';
import { renderMath } from '../../lib/katex';

export interface MathTextProps {
  text: string;
  className?: string;
}

function renderTokens(tokens: MathTextToken[], prefix = ''): ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${prefix}${idx}`;
    switch (token.type) {
      case 'text':
        return token.value;
      case 'newline':
        return <br key={key} />;
      case 'bold':
        return <strong key={key}>{renderTokens(token.children, `${key}.`)}</strong>;
      case 'italic':
        return <em key={key}>{renderTokens(token.children, `${key}.`)}</em>;
      case 'math': {
        const html = renderMath(token.expr, token.display);
        if (token.display) {
          return (
            <span
              key={key}
              className="my-2 block overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return <span key={key} dangerouslySetInnerHTML={{ __html: html }} />;
      }
    }
  });
}

export function MathText({ text, className }: MathTextProps) {
  const tokens = useMemo(() => parseMathText(text), [text]);
  return <span className={className}>{renderTokens(tokens)}</span>;
}
