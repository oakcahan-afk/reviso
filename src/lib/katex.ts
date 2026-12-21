import katex from 'katex';
import 'katex/contrib/mhchem';
import 'katex/dist/katex.min.css';

/**
 * Rend une expression LaTeX/mhchem en HTML via KaTeX hors-ligne sans jamais lever d'exception.
 */
export function renderMath(expr: string, displayMode: boolean): string {
  return katex.renderToString(expr, {
    displayMode,
    throwOnError: false,
    strict: 'ignore',
  });
}
