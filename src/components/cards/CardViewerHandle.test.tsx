import { createRef, useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { buildDemoDataset } from '../../db/demoData';
import type { Card, MediaItem } from '../../types';
import { CardViewer, type CardViewerHandle } from './CardViewer';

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
    c1: byIndex(0), // flashcard
    c2: byIndex(1), // cloze
    c4: byIndex(3), // qcm
    c5: byIndex(4), // occlusion (3 rects)
    c6: byIndex(5), // qcs
    c7: byIndex(6), // guided (3 steps + back)
  };
}

describe('CardViewerHandle & mode QCM contrôlé', () => {
  test('1. flashcard : triggerPrimaryAction() révèle le verso et retourne true ; second appel retourne false', () => {
    const { c1, mediaMap } = getDemoFixture();
    const ref = createRef<CardViewerHandle>();
    const onRevealChange = vi.fn();

    render(
      <CardViewer
        ref={ref}
        card={c1}
        mediaMap={mediaMap}
        onRevealChange={onRevealChange}
      />,
    );

    expect(screen.queryByText('Réponse')).not.toBeInTheDocument();

    let firstResult = false;
    act(() => {
      firstResult = ref.current?.triggerPrimaryAction() ?? false;
    });
    expect(firstResult).toBe(true);
    expect(onRevealChange).toHaveBeenCalledWith(true);
    expect(screen.getByText('Réponse')).toBeInTheDocument();

    let secondResult = true;
    act(() => {
      secondResult = ref.current?.triggerPrimaryAction() ?? true;
    });
    expect(secondResult).toBe(false);
    expect(onRevealChange).toHaveBeenCalledTimes(1);
  });

  test('2. cloze : triggerPrimaryAction() révèle tous les trous et retourne true, puis false', () => {
    const { c2, mediaMap } = getDemoFixture();
    const ref = createRef<CardViewerHandle>();
    const onRevealChange = vi.fn();

    render(
      <CardViewer
        ref={ref}
        card={c2}
        mediaMap={mediaMap}
        onRevealChange={onRevealChange}
      />,
    );

    expect(screen.getByTestId('cloze-math-0').textContent).not.toContain('pKa');

    let firstResult = false;
    act(() => {
      firstResult = ref.current?.triggerPrimaryAction() ?? false;
    });
    expect(firstResult).toBe(true);
    expect(onRevealChange).toHaveBeenCalledWith(true);
    expect(
      screen.getByTestId('cloze-math-0').querySelector('.katex')?.textContent,
    ).toContain('pKa');

    let secondResult = true;
    act(() => {
      secondResult = ref.current?.triggerPrimaryAction() ?? true;
    });
    expect(secondResult).toBe(false);
  });

  test('3. qcm & qcs : coche une option puis triggerPrimaryAction() appelle onQcmSubmit et révèle la correction', async () => {
    const user = userEvent.setup();
    const { c4, c6, mediaMap } = getDemoFixture();
    const refQcm = createRef<CardViewerHandle>();
    const onQcmSubmit = vi.fn();

    const { unmount } = render(
      <CardViewer
        ref={refQcm}
        card={c4}
        mediaMap={mediaMap}
        onQcmSubmit={onQcmSubmit}
      />,
    );

    const checkboxes = screen.getAllByRole('checkbox');
    await user.click(checkboxes[0]); // A
    await user.click(checkboxes[2]); // C

    let qcmResult = false;
    act(() => {
      qcmResult = refQcm.current?.triggerPrimaryAction() ?? false;
    });
    expect(qcmResult).toBe(true);
    expect(onQcmSubmit).toHaveBeenCalledTimes(1);
    expect(onQcmSubmit).toHaveBeenCalledWith(['A', 'C']);
    expect(screen.getAllByText('Bonne réponse')).toHaveLength(2);
    expect(screen.getByText('Explication')).toBeInTheDocument();

    // Pas de <div> imbriqué dans <label>/<span> pour les explications d'options
    const fieldset = screen.getByRole('group');
    expect(fieldset.querySelectorAll('label div')).toHaveLength(0);

    let qcmSecond = true;
    act(() => {
      qcmSecond = refQcm.current?.triggerPrimaryAction() ?? true;
    });
    expect(qcmSecond).toBe(false);

    unmount();

    // QCS
    const refQcs = createRef<CardViewerHandle>();
    const onQcsSubmit = vi.fn();
    render(
      <CardViewer
        ref={refQcs}
        card={c6}
        mediaMap={mediaMap}
        onQcmSubmit={onQcsSubmit}
      />,
    );

    const radios = screen.getAllByRole('radio');
    await user.click(radios[1]); // B

    let qcsResult = false;
    act(() => {
      qcsResult = refQcs.current?.triggerPrimaryAction() ?? false;
    });
    expect(qcsResult).toBe(true);
    expect(onQcsSubmit).toHaveBeenCalledWith(['B']);
    expect(screen.getByText('Incorrecte')).toBeInTheDocument();
  });

  test('4. occlusion (one_by_one et all_at_once) : révèle les caches via triggerPrimaryAction()', () => {
    const { c5, mediaMap } = getDemoFixture();
    const refOneByOne = createRef<CardViewerHandle>();
    const onRevealOne = vi.fn();

    const { unmount } = render(
      <CardViewer
        ref={refOneByOne}
        card={c5}
        mediaMap={mediaMap}
        onRevealChange={onRevealOne}
      />,
    );

    // Cache 1
    let res1 = false;
    act(() => {
      res1 = refOneByOne.current?.triggerPrimaryAction() ?? false;
    });
    expect(res1).toBe(true);
    expect(
      screen.getByText(/ET1 \(étape cinétiquement déterminante\)/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Intermédiaire carbocation R\+/i),
    ).not.toBeInTheDocument();
    expect(onRevealOne).not.toHaveBeenCalled();

    // Cache 2
    let res2 = false;
    act(() => {
      res2 = refOneByOne.current?.triggerPrimaryAction() ?? false;
    });
    expect(res2).toBe(true);
    expect(
      screen.getByText(/Intermédiaire carbocation R\+/i),
    ).toBeInTheDocument();
    expect(onRevealOne).not.toHaveBeenCalled();

    // Cache 3 (dernier) -> revealed = true
    let res3 = false;
    act(() => {
      res3 = refOneByOne.current?.triggerPrimaryAction() ?? false;
    });
    expect(res3).toBe(true);
    expect(screen.getByText(/Énergie d’activation Ea1/i)).toBeInTheDocument();
    expect(onRevealOne).toHaveBeenCalledWith(true);

    // Appel suivant -> false
    let res4 = true;
    act(() => {
      res4 = refOneByOne.current?.triggerPrimaryAction() ?? true;
    });
    expect(res4).toBe(false);

    unmount();

    // all_at_once
    const refAll = createRef<CardViewerHandle>();
    const onRevealAll = vi.fn();
    const allAtOnceCard: Card = { ...c5, occlusionMode: 'all_at_once' };

    render(
      <CardViewer
        ref={refAll}
        card={allAtOnceCard}
        mediaMap={mediaMap}
        onRevealChange={onRevealAll}
      />,
    );

    let resAll1 = false;
    act(() => {
      resAll1 = refAll.current?.triggerPrimaryAction() ?? false;
    });
    expect(resAll1).toBe(true);
    expect(
      screen.getByText(/ET1 \(étape cinétiquement déterminante\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Intermédiaire carbocation R\+/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Énergie d’activation Ea1/i)).toBeInTheDocument();
    expect(onRevealAll).toHaveBeenCalledWith(true);

    let resAll2 = true;
    act(() => {
      resAll2 = refAll.current?.triggerPrimaryAction() ?? true;
    });
    expect(resAll2).toBe(false);
  });

  test('4b. occlusion sans rectangles : triggerPrimaryAction() retourne false', () => {
    const { c5, mediaMap } = getDemoFixture();
    const ref = createRef<CardViewerHandle>();
    const emptyCard: Card = { ...c5, occlusionRects: [] };

    render(<CardViewer ref={ref} card={emptyCard} mediaMap={mediaMap} />);

    let res = true;
    act(() => {
      res = ref.current?.triggerPrimaryAction() ?? true;
    });
    expect(res).toBe(false);
  });

  test('5. guided : dévoile étape 1, étape 2, étape 3, puis solution finale (revealed=true)', () => {
    const { c7, mediaMap } = getDemoFixture();
    const ref = createRef<CardViewerHandle>();
    const onRevealChange = vi.fn();

    render(
      <CardViewer
        ref={ref}
        card={c7}
        mediaMap={mediaMap}
        onRevealChange={onRevealChange}
      />,
    );

    // Étape 1
    let r1 = false;
    act(() => {
      r1 = ref.current?.triggerPrimaryAction() ?? false;
    });
    expect(r1).toBe(true);
    expect(screen.getByTestId('guided-step-0')).toBeInTheDocument();
    expect(screen.queryByTestId('guided-step-1')).not.toBeInTheDocument();
    expect(onRevealChange).not.toHaveBeenCalled();

    // Étape 2
    let r2 = false;
    act(() => {
      r2 = ref.current?.triggerPrimaryAction() ?? false;
    });
    expect(r2).toBe(true);
    expect(screen.getByTestId('guided-step-1')).toBeInTheDocument();
    expect(onRevealChange).not.toHaveBeenCalled();

    // Étape 3
    let r3 = false;
    act(() => {
      r3 = ref.current?.triggerPrimaryAction() ?? false;
    });
    expect(r3).toBe(true);
    expect(screen.getByTestId('guided-step-2')).toBeInTheDocument();
    expect(screen.queryByText('Solution finale')).not.toBeInTheDocument();
    expect(onRevealChange).not.toHaveBeenCalled();

    // Solution finale -> revealed = true
    let r4 = false;
    act(() => {
      r4 = ref.current?.triggerPrimaryAction() ?? false;
    });
    expect(r4).toBe(true);
    expect(screen.getByText('Solution finale')).toBeInTheDocument();
    expect(onRevealChange).toHaveBeenCalledWith(true);

    // Appel suivant -> false
    let r5 = true;
    act(() => {
      r5 = ref.current?.triggerPrimaryAction() ?? true;
    });
    expect(r5).toBe(false);
  });

  test('6. mode examen QCM (hideSubmitButton=true, qcmSelectedIds contrôlé) : masque Valider et synchronise onQcmSelectedIdsChange', async () => {
    const user = userEvent.setup();
    const { c4, mediaMap } = getDemoFixture();
    const onChangeSpy = vi.fn();

    function ControlledExamWrapper() {
      const [selected, setSelected] = useState<string[]>(['B']);
      return (
        <CardViewer
          card={c4}
          mediaMap={mediaMap}
          revealed={false}
          hideSubmitButton
          qcmSelectedIds={selected}
          onQcmSelectedIdsChange={(ids) => {
            onChangeSpy(ids);
            setSelected(ids);
          }}
        />
      );
    }

    render(<ControlledExamWrapper />);

    expect(
      screen.queryByRole('button', { name: 'Valider' }),
    ).not.toBeInTheDocument();

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes[1]).toBeChecked(); // B pré-sélectionné
    expect(checkboxes[0]).not.toBeChecked();

    await user.click(checkboxes[0]); // coche A -> ['A', 'B']
    expect(onChangeSpy).toHaveBeenLastCalledWith(['A', 'B']);
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeChecked();

    await user.click(checkboxes[1]); // décoche B -> ['A']
    expect(onChangeSpy).toHaveBeenLastCalledWith(['A']);
    expect(checkboxes[1]).not.toBeChecked();
  });

  test('7. isWeakPoint=true affiche le badge "Points faibles" dans l\'en-tête', () => {
    const { c1, mediaMap } = getDemoFixture();

    const { rerender } = render(
      <CardViewer card={c1} mediaMap={mediaMap} isWeakPoint />,
    );
    expect(screen.getByText('Points faibles')).toBeInTheDocument();

    rerender(<CardViewer card={c1} mediaMap={mediaMap} isWeakPoint={false} />);
    expect(screen.queryByText('Points faibles')).not.toBeInTheDocument();
  });
});
