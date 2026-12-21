import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { createCard } from '../../db/cards';
import { db } from '../../db/database';
import { loadDemoData } from '../../db/demo';
import { createNode, setArchived, setSeenInClass } from '../../db/hierarchy';
import { renderApp } from '../../test/renderApp';

beforeEach(() => {
  localStorage.clear();
});

describe('CardListSection & CardPreviewModal', () => {
  test("affiche les cartes de démo d'un sous-chapitre et ouvre l'aperçu interactif au clic", async () => {
    const user = userEvent.setup();
    await loadDemoData();

    const sn1Sn2 = await db.hierarchyNodes
      .filter((n) => n.name === 'SN1 / SN2')
      .first();
    expect(sn1Sn2).toBeDefined();

    renderApp(`/programme/${sn1Sn2!.id}`);

    const cardRows = await waitFor(() => {
      const rows = document.querySelectorAll('[data-card-row]');
      expect(rows).toHaveLength(3);
      return Array.from(rows) as HTMLElement[];
    });

    // c3 (flashcard), c4 (qcm), c5 (occlusion)
    expect(
      cardRows.some((r) => within(r).queryByText('Flashcard') !== null),
    ).toBe(true);
    expect(cardRows.some((r) => within(r).queryByText('QCM') !== null)).toBe(
      true,
    );
    expect(
      cardRows.some((r) => within(r).queryByText("Occlusion d'image") !== null),
    ).toBe(true);

    const qcmRow = cardRows.find((r) => within(r).queryByText('QCM') !== null)!;
    await user.click(qcmRow);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'QCM' })).toBeVisible();

    // Aperçu interactif : sélectionner une option et valider
    const checkboxes = within(dialog).getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(5);
    await user.click(checkboxes[0]);
    await user.click(within(dialog).getByRole('button', { name: 'Valider' }));

    expect(await within(dialog).findByText('Bonne réponse')).toBeVisible();

    // Bouton Modifier dans le pied du dialogue bascule vers l'éditeur
    await user.click(within(dialog).getByRole('button', { name: 'Modifier' }));
    expect(
      await screen.findByRole('heading', { name: 'Modifier la carte' }),
    ).toBeVisible();
  });

  test('interrupteur Vu en cours niveau 3 met en pause une carte sans toucher le chapitre ; parent en pause grise toutes les cartes', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const subject = await createNode(semester.id, 'Biochimie');
    const chapter = await createNode(subject.id, 'Enzymologie');
    const sub = await createNode(chapter.id, 'Cinétique');

    const cardA = await createCard({
      chapterId: chapter.id,
      subchapterId: sub.id,
      type: 'flashcard',
      front: 'Question Alpha',
      back: 'Réponse Alpha',
      tags: [],
    });
    const cardB = await createCard({
      chapterId: chapter.id,
      subchapterId: sub.id,
      type: 'flashcard',
      front: 'Question Bêta',
      back: 'Réponse Bêta',
      tags: [],
    });

    renderApp(`/programme/${sub.id}`);

    const rowA = (await screen.findByText('Question Alpha')).closest(
      '[data-card-row]',
    ) as HTMLElement;
    const rowB = (await screen.findByText('Question Bêta')).closest(
      '[data-card-row]',
    ) as HTMLElement;

    const switchA = within(rowA).getByRole('switch', { name: 'Vu en cours' });
    expect(switchA).toHaveAttribute('aria-checked', 'true');
    expect(within(rowA).queryByText('En pause')).toBeNull();

    // Désactiver la carte A ne doit ni ouvrir l'aperçu ni toucher le chapitre ou le sous-chapitre
    await user.click(switchA);

    await waitFor(async () => {
      const updated = await db.cards.get(cardA.id);
      expect(updated?.seenInClass).toBe(false);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      await within(rowA).findByText('En pause'),
    ).toBeInTheDocument();
    expect(rowA.querySelector('[data-card-content]')).toHaveClass('opacity-60');
    expect(
      within(rowA)
        .getByRole('button', { name: 'Modifier la carte' })
        .closest('.opacity-60'),
    ).toBeNull();
    expect(
      within(rowA)
        .getByRole('button', { name: 'Supprimer la carte' })
        .closest('.opacity-60'),
    ).toBeNull();

    expect((await db.hierarchyNodes.get(chapter.id))?.seenInClass).toBe(true);
    expect((await db.hierarchyNodes.get(sub.id))?.seenInClass).toBe(true);
    expect(within(rowB).queryByText('En pause')).toBeNull();

    // Mettre en pause le chapitre parent : cardB est affichée « En pause » tout en gardant seenInClass === true en DB
    await setSeenInClass(chapter.id, false);

    await waitFor(() => {
      expect(within(rowB).getByText('En pause')).toBeInTheDocument();
    });
    expect(rowB.querySelector('[data-card-content]')).toHaveClass('opacity-60');
    expect((await db.cards.get(cardB.id))?.seenInClass).toBe(true);
    expect(
      within(rowB)
        .getByRole('button', { name: 'Modifier la carte' })
        .closest('.opacity-60'),
    ).toBeNull();

    // On peut toujours basculer cardB.seenInClass sans modifier le parent
    const switchB = within(rowB).getByRole('switch', { name: 'Vu en cours' });
    await user.click(switchB);
    await waitFor(async () => {
      expect((await db.cards.get(cardB.id))?.seenInClass).toBe(false);
    });
    expect((await db.hierarchyNodes.get(chapter.id))?.seenInClass).toBe(false);
  });

  test('créer, modifier et supprimer une carte depuis un chapitre', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const subject = await createNode(semester.id, 'Chimie');
    const chapter = await createNode(subject.id, 'Thermodynamique');

    renderApp(`/programme/${chapter.id}`);

    // Création
    await user.click(await screen.findByRole('button', { name: '+ Carte' }));
    const createDialog = await screen.findByRole('dialog');
    expect(
      within(createDialog).getByRole('heading', { name: 'Nouvelle carte' }),
    ).toBeVisible();
    expect(within(createDialog).getByLabelText('Chapitre')).toHaveValue(
      chapter.id,
    );

    await user.type(
      within(createDialog).getByLabelText('Recto'),
      'Premier principe ?',
    );
    await user.type(
      within(createDialog).getByLabelText('Verso'),
      'Conservation de énergie',
    );
    await user.click(
      within(createDialog).getByRole('button', { name: 'Enregistrer' }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    const cardRow = (await screen.findByText('Premier principe ?')).closest(
      '[data-card-row]',
    ) as HTMLElement;
    expect(cardRow).not.toBeNull();

    // Modification
    await user.click(
      within(cardRow).getByRole('button', { name: 'Modifier la carte' }),
    );
    const editDialog = await screen.findByRole('dialog');
    expect(
      within(editDialog).getByRole('heading', { name: 'Modifier la carte' }),
    ).toBeVisible();

    const versoInput = within(editDialog).getByLabelText('Verso');
    await user.clear(versoInput);
    await user.type(versoInput, 'Delta U = W + Q');
    await user.click(
      within(editDialog).getByRole('button', {
        name: 'Enregistrer les modifications',
      }),
    );

    await waitFor(async () => {
      expect(screen.queryByRole('dialog')).toBeNull();
      const allCards = await db.cards.toArray();
      expect(allCards).toHaveLength(1);
      expect(allCards[0].back).toBe('Delta U = W + Q');
    });

    // Suppression avec confirmation
    await user.click(
      within(cardRow).getByRole('button', { name: 'Supprimer la carte' }),
    );
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(
      within(confirmDialog).getByRole('button', { name: 'Confirmer' }),
    );

    await waitFor(async () => {
      expect(await db.cards.count()).toBe(0);
    });
    expect(screen.queryByText('Premier principe ?')).toBeNull();
  });

  test('un chapitre ayant des cartes dans ses sous-chapitres affiche leur décompte discret', async () => {
    await loadDemoData();

    const mecanismes = await db.hierarchyNodes
      .filter((n) => n.name === 'Mécanismes réactionnels')
      .first();
    expect(mecanismes).toBeDefined();

    renderApp(`/programme/${mecanismes!.id}`);

    expect(
      await screen.findByText('+ 5 cartes dans les sous-chapitres'),
    ).toBeInTheDocument();
  });

  test("affiche les extraits cloze masqués, le repli occlusion, les badges de tags et l'état archivé hérité", async () => {
    const year = await createNode(null, 'L1');
    const semester = await createNode(year.id, 'S1');
    const subject = await createNode(semester.id, 'Biologie');
    const chapter = await createNode(subject.id, 'Cellule');

    await createCard({
      chapterId: chapter.id,
      type: 'cloze',
      clozeText: 'La {{mitochondrie}} produit de {{ATP}}.',
      tags: ['Tag1', 'Tag2', 'Tag3', 'Tag4'],
    });
    await createCard({
      chapterId: chapter.id,
      type: 'occlusion',
      occlusionImageId: 'img-1',
      occlusionRects: [
        { id: 'r1', x: 10, y: 10, width: 20, height: 20 },
        { id: 'r2', x: 40, y: 40, width: 20, height: 20 },
      ],
      occlusionMode: 'one_by_one',
      tags: [],
    });
    await setArchived(subject.id, true);

    renderApp(`/programme/${chapter.id}`);

    expect(
      await screen.findByText('La […] produit de […].'),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Occlusion d'image (2 caches)"),
    ).toBeInTheDocument();

    expect(screen.getByText('Tag1')).toBeInTheDocument();
    expect(screen.getByText('Tag2')).toBeInTheDocument();
    expect(screen.getByText('Tag3')).toBeInTheDocument();
    expect(screen.queryByText('Tag4')).toBeNull();
    expect(screen.getByText('+1')).toBeInTheDocument();

    const rows = Array.from(
      document.querySelectorAll('[data-card-row]'),
    ) as HTMLElement[];
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(within(row).getByText('Archivé')).toBeInTheDocument();
      expect(row.querySelector('[data-card-content]')).toHaveClass('opacity-60');
      expect(
        within(row)
          .getByRole('button', { name: 'Modifier la carte' })
          .closest('.opacity-60'),
      ).toBeNull();
    }
  });
});
