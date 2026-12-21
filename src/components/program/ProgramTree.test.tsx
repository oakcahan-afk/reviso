import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { db } from '../../db/database';
import { loadDemoData } from '../../db/demo';
import { createNode } from '../../db/hierarchy';
import { renderApp } from '../../test/renderApp';

const originalMatchMedia = window.matchMedia;

function mockDesktopMatchMedia(isDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: query.includes('min-width: 1024px') ? isDesktop : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

beforeEach(() => {
  localStorage.clear();
  mockDesktopMatchMedia(true);
});

afterEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: originalMatchMedia,
  });
});

describe('ProgramTree & desktop ProgramPage', () => {
  test("desktop : sélectionner dans l'arbre affiche le détail à droite et met à jour l'URL", async () => {
    const user = userEvent.setup();
    await loadDemoData();
    const biochimie = await db.hierarchyNodes
      .filter((node) => node.name === 'Biochimie')
      .first();
    expect(biochimie).toBeDefined();

    const { router } = renderApp('/programme');
    const tree = await screen.findByRole('navigation', {
      name: 'Arborescence du programme',
    });

    await user.click(
      within(tree).getByRole('button', {
        name: 'Déplier L2 Sciences de la santé',
      }),
    );
    await user.click(
      within(tree).getByRole('button', { name: 'Déplier S4' }),
    );
    await user.click(
      within(tree).getByRole('button', { name: 'Biochimie' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Biochimie' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        `/programme/${biochimie!.id}`,
      );
    });
  });

  test("desktop : ouvrir /programme/<sous-chapitre> déplie ses ancêtres dans l'arbre", async () => {
    await loadDemoData();
    const subchapter = await db.hierarchyNodes
      .filter((node) => node.type === 'subchapter' && node.name === 'Glycolyse')
      .first();
    expect(subchapter).toBeDefined();

    renderApp(`/programme/${subchapter!.id}`);

    const tree = await screen.findByRole('navigation', {
      name: 'Arborescence du programme',
    });

    expect(
      within(tree).getByRole('button', { name: 'L2 Sciences de la santé' }),
    ).toBeInTheDocument();
    expect(
      within(tree).getByRole('button', {
        name: 'Replier L2 Sciences de la santé',
      }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(tree).getByRole('button', { name: 'Replier S4' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(tree).getByRole('button', { name: 'Replier Biochimie' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(tree).getByRole('button', {
        name: 'Replier Métabolisme glucidique',
      }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(tree).getByRole('button', { name: 'Glycolyse' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(within(tree).getByText('En pause')).toBeInTheDocument();
  });

  test('desktop : double-clic renomme en ligne (Entrée valide, vide et Échap annulent)', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');

    renderApp('/programme');
    const tree = await screen.findByRole('navigation', {
      name: 'Arborescence du programme',
    });

    const nodeBtn = within(tree).getByRole('button', { name: 'L2' });
    await user.dblClick(nodeBtn);

    const input = within(tree).getByRole('textbox', { name: 'Renommer L2' });
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, 'L2 Santé{Enter}');

    await waitFor(async () => {
      const updated = await db.hierarchyNodes.get(year.id);
      expect(updated?.name).toBe('L2 Santé');
    });
    expect(
      await within(tree).findByRole('button', { name: 'L2 Santé' }),
    ).toBeInTheDocument();

    // Whitespace cancels without modifying DB
    await user.dblClick(within(tree).getByRole('button', { name: 'L2 Santé' }));
    const blankInput = within(tree).getByRole('textbox', {
      name: 'Renommer L2 Santé',
    });
    await user.clear(blankInput);
    await user.type(blankInput, '   {Enter}');

    expect(within(tree).queryByRole('textbox')).not.toBeInTheDocument();
    expect((await db.hierarchyNodes.get(year.id))?.name).toBe('L2 Santé');

    // Escape cancels without modifying DB
    await user.dblClick(within(tree).getByRole('button', { name: 'L2 Santé' }));
    const escInput = within(tree).getByRole('textbox', {
      name: 'Renommer L2 Santé',
    });
    await user.clear(escInput);
    await user.type(escInput, 'Annulé{Escape}');

    expect(within(tree).queryByRole('textbox')).not.toBeInTheDocument();
    expect((await db.hierarchyNodes.get(year.id))?.name).toBe('L2 Santé');
  });

  test('la poignée de réorganisation est présente sur chaque enfant', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const s3 = await createNode(year.id, 'S3');
    await createNode(s3.id, 'Chimie');
    await createNode(s3.id, 'Biochimie');
    await createNode(s3.id, 'Physique');

    const { router } = renderApp(`/programme/${s3.id}`);
    await screen.findByRole('heading', { name: 'S3' });

    const handles = screen.getAllByRole('button', { name: /Réorganiser/ });
    expect(handles).toHaveLength(3);

    await user.click(handles[0]);
    expect(router.state.location.pathname).toBe(`/programme/${s3.id}`);
  });

  test('desktop : un seul bouton « + Année » est rendu à la racine', async () => {
    await createNode(null, 'L2');
    renderApp('/programme');
    await screen.findByRole('navigation', {
      name: 'Arborescence du programme',
    });
    expect(screen.getAllByRole('button', { name: /\+ Année/ })).toHaveLength(1);
  });

  test('desktop : changer de nœud réinitialise les dialogues ouverts', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const s3 = await createNode(year.id, 'S3');

    renderApp(`/programme/${year.id}`);
    const tree = await screen.findByRole('navigation', {
      name: 'Arborescence du programme',
    });

    await user.click(
      await screen.findByRole('button', { name: '+ Semestre' }),
    );
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await user.click(within(tree).getByRole('button', { name: 'Déplier L2' }));
    await user.click(within(tree).getByRole('button', { name: 'S3' }));

    expect(
      await screen.findByRole('heading', { name: 'S3' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(s3.name).toBe('S3');
  });

  test('desktop : le dialogue « Nouvelle année » ne se rouvre pas après un retour vers /programme', async () => {
    const user = userEvent.setup();
    const l2 = await createNode(null, 'L2');
    const l3 = await createNode(null, 'L3');

    const { router } = renderApp('/programme');
    const tree = await screen.findByRole('navigation', {
      name: 'Arborescence du programme',
    });

    await user.click(within(tree).getByRole('button', { name: 'L2' }));
    expect(
      await screen.findByRole('heading', { name: 'L2' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/programme/${l2.id}`);

    await user.click(screen.getByRole('button', { name: '+ Année' }));
    expect(
      await screen.findByRole('dialog', { name: 'Nouvelle année' }),
    ).toBeInTheDocument();

    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/programme');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(within(tree).getByRole('button', { name: 'L3' }));
    expect(
      await screen.findByRole('heading', { name: 'L3' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/programme/${l3.id}`);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
