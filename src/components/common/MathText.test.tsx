import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MathText } from './MathText';

describe('MathText', () => {
  it('rend KaTeX + mhchem et échappe le HTML utilisateur', () => {
    const { container } = render(
      <MathText text={'$\\ce{H2O}$ et <img src=x onerror=alert(1)> **gras**'} />,
    );
    expect(container.querySelector('.katex')).not.toBeNull();
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
    expect(container.querySelector('strong')?.textContent).toBe('gras');
  });

  it('rend les formules en mode display, les italiques, les retours à la ligne et échappe <script>', () => {
    const { container } = render(
      <MathText
        className="text-sm"
        text={'$$\\ce{2 H2O <=> H3O+ + OH-}$$\n*anti* et <script>alert(1)</script>'}
      />,
    );
    expect(container.firstElementChild).toHaveClass('text-sm');
    expect(container.querySelector('.katex-display')).not.toBeNull();
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(container.querySelector('br')).not.toBeNull();
    expect(container.querySelector('em')?.textContent).toBe('anti');
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
  });

  it('ne lève pas d’erreur sur une expression LaTeX invalide', () => {
    const { container } = render(<MathText text={'$\\frac{1}{$'} />);
    expect(container.querySelector('.katex-error')).not.toBeNull();
  });
});
