import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../../db/database';
import { createNode, setArchived } from '../../db/hierarchy';
import { renderApp } from '../../test/renderApp';
import { SUBJECT_COLORS } from './labels';

beforeEach(() => {
  localStorage.clear();
});

describe('ProgramPage / NodeScreen', () => {
  test('état vide : « Charger un exemple » et « + Année »', async () => {
    renderApp('/programme');
    expect(
      await screen.findByRole('button', { name: 'Charger un exemple' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '+ Année' }),
    ).toBeInTheDocument();
  });

  test('créer une année ; bouton Créer désactivé tant que le nom est vide', async () => {
    const user = userEvent.setup();
    renderApp('/programme');

    await user.click(await screen.findByRole('button', { name: '+ Année' }));
    const dialog = await screen.findByRole('dialog');
    const createBtn = within(dialog).getByRole('button', { name: 'Créer' });
    expect(createBtn).toBeDisabled();

    const input = within(dialog).getByRole('textbox');
    expect(input).toHaveFocus();

    await user.type(input, 'L2{Enter}');
    expect(await screen.findByText('L2')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test("ouvrir un élément navigue vers son niveau et affiche le fil d'Ariane", async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const { router } = renderApp('/programme');

    await user.click(await screen.findByRole('button', { name: 'L2' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/programme/${year.id}`);
    });

    await user.click(await screen.findByRole('button', { name: 'S3' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/programme/${semester.id}`);
    });

    const breadcrumb = screen.getByRole('navigation', {
      name: "Fil d'Ariane",
    });
    expect(within(breadcrumb).getByText('L2')).toBeInTheDocument();
    expect(within(breadcrumb).getByText('S3')).toBeInTheDocument();
  });

  test('couper « Vu en cours » d\'un chapitre affiche ses sous-chapitres « En pause »', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const subject = await createNode(semester.id, 'Biochimie');
    const chapter = await createNode(subject.id, 'Enzymologie');
    const sub = await createNode(chapter.id, 'Cinétique');

    renderApp(`/programme/${chapter.id}`);

    const header = (await screen.findByRole('heading', { name: chapter.name }))
      .closest('[data-node-header]') as HTMLElement;
    const headerSwitch = within(header).getByRole('switch', {
      name: 'Vu en cours',
    });
    expect(headerSwitch).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText('En pause')).not.toBeInTheDocument();

    await user.click(headerSwitch);

    await waitFor(() => {
      expect(headerSwitch).toHaveAttribute('aria-checked', 'false');
    });
    const pausedBadges = await screen.findAllByText('En pause');
    expect(pausedBadges.length).toBeGreaterThanOrEqual(2);

    const subRow = screen.getByText(sub.name).closest('[data-node-row]');
    expect(subRow).not.toBeNull();
    expect(within(subRow as HTMLElement).getByText('En pause')).toBeInTheDocument();
  });

  test("cliquer sur le switch d'une ligne ne déclenche pas la navigation", async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const subject = await createNode(semester.id, 'Biochimie');
    const chapter = await createNode(subject.id, 'Enzymologie');

    const { router } = renderApp(`/programme/${subject.id}`);
    const row = (await screen.findByText(chapter.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    const rowSwitch = within(row).getByRole('switch', { name: 'Vu en cours' });

    await user.click(rowSwitch);

    await waitFor(() => {
      expect(rowSwitch).toHaveAttribute('aria-checked', 'false');
    });
    expect(router.state.location.pathname).toBe(`/programme/${subject.id}`);
  });

  test('un élément archivé est masqué, puis visible grisé avec « Archivé » si « Afficher archivés »', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L1');
    await setArchived(year.id, true);
    renderApp('/programme');

    await screen.findByRole('button', { name: '+ Année' });
    expect(screen.queryByText('L1')).not.toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox', { name: 'Afficher archivés' });
    await user.click(checkbox);

    expect(localStorage.getItem('reviso-show-archived')).toBe('true');
    const row = (await screen.findByText('L1')).closest(
      '[data-node-row]',
    ) as HTMLElement;
    expect(row).not.toBeNull();
    expect(row).not.toHaveClass('opacity-60');
    expect(row.querySelector('[data-node-content]')).toHaveClass('opacity-60');
    expect(within(row).getByText('Archivé')).toBeInTheDocument();
  });

  test("ouvrir le menu d'une ligne archivée adjacente lève sa pile sans opacité sur le menu", async () => {
    const user = userEvent.setup();
    const first = await createNode(null, 'L1');
    const second = await createNode(null, 'L2');
    await setArchived(first.id, true);
    await setArchived(second.id, true);
    localStorage.setItem('reviso-show-archived', 'true');
    renderApp('/programme');

    const firstRow = (await screen.findByText('L1')).closest(
      '[data-node-row]',
    ) as HTMLElement;
    expect(firstRow).not.toHaveClass('opacity-60');
    expect(firstRow).toHaveClass('relative');
    expect(firstRow).toHaveClass('has-[[aria-expanded="true"]]:z-30');

    await user.click(
      within(firstRow).getByRole('button', { name: 'Actions pour L1' }),
    );
    const menu = await within(firstRow).findByRole('menu');
    expect(menu).toBeVisible();
    expect(menu.closest('.opacity-60')).toBeNull();
    expect(
      within(menu).getByRole('menuitem', { name: 'Désarchiver' }),
    ).toBeVisible();
    expect(
      within(menu).getByRole('menuitem', { name: 'Supprimer' }),
    ).toBeVisible();
  });

  test('Désarchiver depuis le menu ⋯ le rend à nouveau visible', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L1');
    await setArchived(year.id, true);
    localStorage.setItem('reviso-show-archived', 'true');
    renderApp('/programme');

    await screen.findByText('L1');
    await user.click(screen.getByRole('button', { name: 'Actions pour L1' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Désarchiver' }),
    );

    const checkbox = screen.getByRole('checkbox', { name: 'Afficher archivés' });
    await user.click(checkbox);

    expect(await screen.findByText('L1')).toBeInTheDocument();
    expect(screen.queryByText('Archivé')).not.toBeInTheDocument();
  });

  test('URL vers un id inconnu → « Élément introuvable » + « Retour au programme »', async () => {
    renderApp('/programme/inexistant');
    expect(await screen.findByText('Élément introuvable')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Retour au programme' }),
    ).toBeInTheDocument();
  });

  test('supprimer le nœud affiché confirme avec les comptes puis revient au parent', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const subject = await createNode(semester.id, 'Biochimie');
    await createNode(subject.id, 'Glucides');

    const { router } = renderApp(`/programme/${semester.id}`);

    await user.click(
      await screen.findByRole('button', { name: 'Actions pour S3' }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: 'Supprimer' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'Supprimer « S3 » ? 1 matière, 1 chapitre seront supprimés définitivement.',
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirmer' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/programme/${year.id}`);
    });
    expect(await db.hierarchyNodes.get(semester.id)).toBeUndefined();
  });

  test('Charger un exemple remplit le programme et disparaît', async () => {
    const user = userEvent.setup();
    renderApp('/programme');

    const button = await screen.findByRole('button', {
      name: 'Charger un exemple',
    });
    await user.click(button);

    await waitFor(async () => {
      expect(await db.hierarchyNodes.count()).toBeGreaterThan(0);
    });
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Charger un exemple' }),
      ).not.toBeInTheDocument();
    });
  });

  test('créer une matière applique une couleur par défaut cyclique', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    renderApp(`/programme/${semester.id}`);

    await user.click(await screen.findByRole('button', { name: '+ Matière' }));
    const dialog1 = await screen.findByRole('dialog');
    await user.type(within(dialog1).getByRole('textbox'), 'Physique{Enter}');

    await waitFor(async () => {
      const subjects = await db.hierarchyNodes
        .where('parentId')
        .equals(semester.id)
        .toArray();
      expect(subjects).toHaveLength(1);
      expect(subjects[0].color).toBe(SUBJECT_COLORS[0]);
    });

    await user.click(screen.getByRole('button', { name: '+ Matière' }));
    const dialog2 = await screen.findByRole('dialog');
    await user.type(within(dialog2).getByRole('textbox'), 'Chimie{Enter}');

    await waitFor(async () => {
      const subjects = (
        await db.hierarchyNodes.where('parentId').equals(semester.id).toArray()
      ).sort((a, b) => a.order - b.order);
      expect(subjects).toHaveLength(2);
      expect(subjects[1].color).toBe(SUBJECT_COLORS[1]);
    });
  });

  test("un sous-chapitre n'affiche pas de bouton d'ajout d'enfant", async () => {
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const subject = await createNode(semester.id, 'Bio');
    const chapter = await createNode(subject.id, 'Ch1');
    const sub = await createNode(chapter.id, 'Sub1');

    renderApp(`/programme/${sub.id}`);
    await screen.findByRole('heading', { name: 'Sub1' });
    expect(
      screen.queryByRole('button', {
        name: /^\+ (Année|Semestre|Matière|Chapitre|Sous-chapitre)$/,
      }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: '+ Carte' })).toBeInTheDocument();
  });
});
