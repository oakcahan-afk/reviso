import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { buildDemoDataset } from '../../db/demoData';
import type { Card, MediaItem } from '../../types';
import { CardViewer } from './CardViewer';

function getDemoFixture() {
  const dataset = buildDemoDataset(new Date('2026-12-21T12:00:00Z'));
  const mediaMap = new Map<string, MediaItem>(
    dataset.media.map((item) => [item.id, item]),
  );
  const byIndex = (index: number): Card => {
    const card = dataset.cards[index];
    if (!card) {
      throw new Error(`Carte démo introuvable à l'index ${index}`);
    }
    return card;
  };
  return {
    mediaMap,
    c1: byIndex(0), // flashcard avec hint
    c2: byIndex(1), // cloze math-with-cloze {{pKa}} + explanation
    c4: byIndex(3), // qcm multi-sélection + explanation
    c5: byIndex(4), // occlusion one_by_one + front + 3 rects
    c6: byIndex(5), // qcs choix unique + explanation
    c7: byIndex(6), // guided 3 étapes + back
  };
}

describe('CardViewer', () => {
  test("Flashcard : affiche recto, révèle verso et explication, bascule l'Indice 💡", async () => {
    const user = userEvent.setup();
    const { c1, mediaMap } = getDemoFixture();
    const card: Card = {
      ...c1,
      explanation: 'À retenir : $pK_e = 14$ à $25\\,^\\circ\\text{C}$.',
    };

    render(<CardViewer card={card} mediaMap={mediaMap} />);

    expect(screen.getByText('Flashcard')).toBeInTheDocument();
    expect(screen.getByText(/autoprotolyse de l’eau/i)).toBeInTheDocument();
    expect(screen.queryByText('Réponse')).not.toBeInTheDocument();
    expect(screen.queryByText(/Explication/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/endothermique/i)).not.toBeInTheDocument();

    const hintBtn = screen.getByRole('button', { name: /Indice/i });
    await user.click(hintBtn);
    expect(screen.getByText(/endothermique/i)).toBeInTheDocument();
    await user.click(hintBtn);
    expect(screen.queryByText(/endothermique/i)).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Révéler la réponse/i }),
    );
    expect(screen.getByText('Réponse')).toBeInTheDocument();
    expect(screen.getAllByText('10').length).toBeGreaterThan(0);
    expect(screen.getByText('Explication')).toBeInTheDocument();
    expect(screen.getByText(/À retenir/i)).toBeInTheDocument();
  });

  test('Cloze : masque {{pKa}} dans une formule mathématique (carte démo c2), révèle au clic ou Tout révéler', async () => {
    const user = userEvent.setup();
    const { c2, mediaMap } = getDemoFixture();

    const { unmount } = render(<CardViewer card={c2} mediaMap={mediaMap} />);

    const clozeMathBefore = screen.getByTestId('cloze-math-0');
    expect(clozeMathBefore.querySelector('.katex')).not.toBeNull();
    expect(clozeMathBefore.textContent).toContain('?');
    expect(clozeMathBefore.textContent).not.toContain('pKa');
    expect(screen.queryByText('Explication')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Révéler le trou 1' }));

    const clozeMathAfter = screen.getByTestId('cloze-math-0');
    expect(clozeMathAfter.querySelector('.katex')?.textContent).toContain('pKa');
    expect(screen.getByText('Explication')).toBeInTheDocument();
    expect(screen.getByText(/pouvoir tampon est maximal/i)).toBeInTheDocument();

    unmount();

    // Vérifie aussi « Tout révéler »
    render(<CardViewer card={c2} mediaMap={mediaMap} />);
    await user.click(screen.getByRole('button', { name: 'Tout révéler' }));
    expect(
      screen.getByTestId('cloze-math-0').querySelector('.katex')?.textContent,
    ).toContain('pKa');
    expect(screen.getByText('Explication')).toBeInTheDocument();
  });

  test('QCM multi-sélection : coche plusieurs options, Valider affiche les corrections par proposition', async () => {
    const user = userEvent.setup();
    const onQcmSubmit = vi.fn();
    const { c4, mediaMap } = getDemoFixture();

    render(
      <CardViewer card={c4} mediaMap={mediaMap} onQcmSubmit={onQcmSubmit} />,
    );

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(5);

    // Sélectionne A (correcte) et B (incorrecte), laisse C et E non cochées (attendues)
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Valider' }));

    expect(onQcmSubmit).toHaveBeenCalledTimes(1);
    expect(onQcmSubmit).toHaveBeenCalledWith(['A', 'B']);
    expect(screen.getByText('Bonne réponse')).toBeInTheDocument();
    expect(screen.getByText('Incorrecte')).toBeInTheDocument();
    expect(screen.getAllByText('Réponse attendue')).toHaveLength(2);
    expect(
      screen.getByText(/rupture hétérolytique lente/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/carbocations primaires sont très instables/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Explication')).toBeInTheDocument();
  });

  test('QCS choix unique : cocher B décoche A, Valider affiche la correction', async () => {
    const user = userEvent.setup();
    const onQcmSubmit = vi.fn();
    const { c6, mediaMap } = getDemoFixture();

    render(
      <CardViewer card={c6} mediaMap={mediaMap} onQcmSubmit={onQcmSubmit} />,
    );

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);

    await user.click(radios[0]);
    expect(radios[0]).toBeChecked();

    await user.click(radios[1]);
    expect(radios[0]).not.toBeChecked();
    expect(radios[1]).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Valider' }));

    expect(onQcmSubmit).toHaveBeenCalledWith(['B']);
    expect(screen.getByText('Incorrecte')).toBeInTheDocument();
    expect(screen.getByText('Réponse attendue')).toBeInTheDocument();
    expect(screen.getByText(/meilleur recouvrement/i)).toBeInTheDocument();
    expect(screen.getByText('Explication')).toBeInTheDocument();
  });

  test('Occlusion one_by_one : affiche la consigne front (c5), révèle les caches un à un avec leur légende', async () => {
    const user = userEvent.setup();
    const onRevealChange = vi.fn();
    const { c5, mediaMap } = getDemoFixture();

    render(
      <CardViewer
        card={c5}
        mediaMap={mediaMap}
        onRevealChange={onRevealChange}
      />,
    );

    expect(
      screen.getByText(/Identifier les trois repères clés/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/ET1 \(étape cinétiquement déterminante\)/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Intermédiaire carbocation R\+/i),
    ).not.toBeInTheDocument();

    // Révèle le cache 1 via le bouton « Révéler le cache suivant »
    await user.click(
      screen.getByRole('button', { name: 'Révéler le cache suivant' }),
    );
    expect(
      screen.getByText(/ET1 \(étape cinétiquement déterminante\)/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Intermédiaire carbocation R\+/i),
    ).not.toBeInTheDocument();
    expect(onRevealChange).not.toHaveBeenCalled();

    // Révèle le cache 2 via clic direct sur la zone masquée
    await user.click(screen.getByRole('button', { name: 'Révéler le cache 2' }));
    expect(
      screen.getByText(/Intermédiaire carbocation R\+/i),
    ).toBeInTheDocument();
    expect(onRevealChange).not.toHaveBeenCalled();

    // Révèle le dernier cache
    await user.click(screen.getByRole('button', { name: 'Révéler le cache 3' }));
    expect(
      screen.getByText(/Énergie d’activation Ea1/i),
    ).toBeInTheDocument();
    expect(onRevealChange).toHaveBeenCalledWith(true);
    expect(screen.getByText('Explication')).toBeInTheDocument();
  });

  test("Occlusion all_at_once : révèle tous les caches d'un coup", async () => {
    const user = userEvent.setup();
    const onRevealChange = vi.fn();
    const { c5, mediaMap } = getDemoFixture();
    const allAtOnceCard: Card = {
      ...c5,
      occlusionMode: 'all_at_once',
    };

    render(
      <CardViewer
        card={allAtOnceCard}
        mediaMap={mediaMap}
        onRevealChange={onRevealChange}
      />,
    );

    expect(
      screen.queryByRole('button', { name: 'Révéler le cache suivant' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/ET1 \(étape cinétiquement déterminante\)/i),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tout révéler' }));

    expect(
      screen.getByText(/ET1 \(étape cinétiquement déterminante\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Intermédiaire carbocation R\+/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Énergie d’activation Ea1/i),
    ).toBeInTheDocument();
    expect(onRevealChange).toHaveBeenCalledWith(true);
  });

  test("Résolution guidée : débloque les étapes dans l'ordre via « Révéler l'étape suivante » puis la solution finale", async () => {
    const user = userEvent.setup();
    const onRevealChange = vi.fn();
    const { c7, mediaMap } = getDemoFixture();
    // Mélange volontairement l'ordre du tableau pour vérifier le tri par `order`
    const shuffledCard: Card = {
      ...c7,
      guidedSteps: [
        c7.guidedSteps![2],
        c7.guidedSteps![0],
        c7.guidedSteps![1],
      ],
    };

    render(
      <CardViewer
        card={shuffledCard}
        mediaMap={mediaMap}
        onRevealChange={onRevealChange}
      />,
    );

    expect(screen.getByText(/2-bromo-2-méthylbutane/i)).toBeInTheDocument();
    expect(screen.queryByText(/encombrement stérique de/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Solution finale/i)).not.toBeInTheDocument();

    const nextStepBtn = screen.getByRole('button', {
      name: "Révéler l'étape suivante",
    });

    await user.click(nextStepBtn);
    const step1 = screen.getByTestId('guided-step-0');
    expect(within(step1).getByText(/Étape 1/)).toBeInTheDocument();
    expect(within(step1).getByText(/base forte très encombrée/i)).toBeInTheDocument();
    expect(screen.queryByText(/méthyles terminaux/i)).not.toBeInTheDocument();

    await user.click(nextStepBtn);
    expect(screen.getByText(/méthyles terminaux/i)).toBeInTheDocument();
    expect(screen.queryByText(/produit de Hofmann/i)).not.toBeInTheDocument();

    await user.click(nextStepBtn);
    expect(screen.getByText(/produit de Hofmann/i)).toBeInTheDocument();
    expect(onRevealChange).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', { name: 'Révéler la solution finale' }),
    );
    expect(screen.getByText('Solution finale')).toBeInTheDocument();
    expect(onRevealChange).toHaveBeenCalledWith(true);
  });

  test("hideHint masque le bouton Indice 💡 même si card.hint est présent", () => {
    const { c1, mediaMap } = getDemoFixture();
    render(
      <CardViewer
        card={c1}
        mediaMap={mediaMap}
        hideHint
        hintVisible
      />,
    );

    expect(screen.queryByRole('button', { name: /Indice/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/endothermique/i)).not.toBeInTheDocument();
  });

  test("réinitialise l'état local au changement de carte en mode non contrôlé", async () => {
    const user = userEvent.setup();
    const { c1, c4, mediaMap } = getDemoFixture();

    const { rerender } = render(<CardViewer card={c1} mediaMap={mediaMap} />);
    await user.click(screen.getByRole('button', { name: /Indice/i }));
    await user.click(
      screen.getByRole('button', { name: /Révéler la réponse/i }),
    );
    expect(screen.getByText(/Réponse/)).toBeInTheDocument();

    rerender(<CardViewer card={c4} mediaMap={mediaMap} />);
    expect(screen.queryByText('Explication')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Valider' })).toBeInTheDocument();
  });

  test('échappe le contenu HTML utilisateur dans les trous Cloze mathématiques', async () => {
    const user = userEvent.setup();
    const xssCard: Card = {
      id: 'xss-cloze',
      chapterId: 'ch-1',
      type: 'cloze',
      seenInClass: true,
      tags: [],
      clozeText: 'Formule : $x = {{<img src=x onerror=alert(1)>}}$',
      createdAt: '2026-12-21T12:00:00Z',
      updatedAt: '2026-12-21T12:00:00Z',
    };

    const { container } = render(
      <CardViewer card={xssCard} mediaMap={new Map()} />,
    );
    await user.click(screen.getByRole('button', { name: 'Révéler le trou 1' }));
    expect(container.querySelector('img')).toBeNull();
  });

  test("Cloze math-with-cloze : la couleur #059669 ne déborde pas sur les termes suivants ni sur les trous non révélés", async () => {
    const user = userEvent.setup();
    const multiClozeCard: Card = {
      id: 'multi-cloze-color',
      chapterId: 'ch-1',
      type: 'cloze',
      seenInClass: true,
      tags: [],
      clozeText: 'Formule : $\\text{pH} = {{pKa}} + {{x}}$',
      createdAt: '2026-12-21T12:00:00Z',
      updatedAt: '2026-12-21T12:00:00Z',
    };

    render(<CardViewer card={multiClozeCard} mediaMap={new Map()} />);

    await user.click(screen.getByRole('button', { name: 'Révéler le trou 1' }));

    const katexHtml = screen
      .getByTestId('cloze-math-0')
      .querySelector('.katex-html');
    expect(katexHtml).not.toBeNull();

    const hasEmeraldColor = (el: Element | null): boolean => {
      let current: Element | null = el;
      while (current && current !== katexHtml) {
        const inlineColor = (current as HTMLElement).style?.color ?? '';
        if (
          inlineColor === 'rgb(5, 150, 105)' ||
          inlineColor.toLowerCase() === '#059669'
        ) {
          return true;
        }
        current = current.parentElement;
      }
      return false;
    };

    const pKaSpan = [...katexHtml!.querySelectorAll('span')].find(
      (el) => el.childElementCount === 0 && el.textContent === 'p',
    );
    const plusSpan = [...katexHtml!.querySelectorAll('span')].find(
      (el) => el.childElementCount === 0 && el.textContent === '+',
    );
    const maskedQuestionSpan = [...katexHtml!.querySelectorAll('span')].find(
      (el) => el.childElementCount === 0 && el.textContent === '?',
    );

    expect(pKaSpan).toBeDefined();
    expect(plusSpan).toBeDefined();
    expect(maskedQuestionSpan).toBeDefined();

    expect(hasEmeraldColor(pKaSpan!)).toBe(true);
    expect(hasEmeraldColor(plusSpan!)).toBe(false);
    expect(hasEmeraldColor(maskedQuestionSpan!)).toBe(false);
  });
});
