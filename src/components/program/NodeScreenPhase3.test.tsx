import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { beforeEach, describe, expect, test } from 'vitest';
import { createCard } from '../../db/cards';
import { db } from '../../db/database';
import { createNode, setArchived } from '../../db/hierarchy';
import { ProgramPage } from '../../pages/ProgramPage';
import type { StudySessionConfig } from '../../types';

function SessionRouteCapture() {
  const location = useLocation();
  return (
    <div data-testid="session-route">
      <span data-testid="session-pathname">{location.pathname}</span>
      <pre data-testid="session-state">
        {JSON.stringify(location.state ?? null)}
      </pre>
    </div>
  );
}

function renderProgram(initialPath = '/programme') {
  const router = createMemoryRouter(
    [
      { path: '/programme', element: <ProgramPage /> },
      { path: '/programme/:nodeId', element: <ProgramPage /> },
      { path: '/session', element: <SessionRouteCapture /> },
    ],
    { initialEntries: [initialPath] },
  );
  const result = render(<RouterProvider router={router} />);
  return { ...result, router };
}

async function seedProgramFixture() {
  const year = await createNode(null, 'L2');
  const semester = await createNode(year.id, 'S3');
  const subject = await createNode(semester.id, 'Biochimie');
  const chapter = await createNode(subject.id, 'Enzymologie');
  const subchapter = await createNode(chapter.id, 'Cinétique');

  const card1 = await createCard({
    chapterId: chapter.id,
    subchapterId: subchapter.id,
    type: 'flashcard',
    front: 'Question Km',
    back: 'Réponse Km',
    tags: ['Annale 2024'],
  });
  const card2 = await createCard({
    chapterId: chapter.id,
    type: 'flashcard',
    front: 'Question Vmax',
    back: 'Réponse Vmax',
    tags: ['Annales 2025'],
  });

  return { year, semester, subject, chapter, subchapter, card1, card2 };
}

beforeEach(() => {
  localStorage.clear();
});

describe('NodeScreen / NodeRow / NodeActionsMenu — Phase 3', () => {
  test('affiche Réviser avec le compteur sur matière, chapitre et sous-chapitre non archivés et lance /session sans naviguer sur la ligne', async () => {
    const user = userEvent.setup();
    const { semester, subject, chapter, subchapter, card1, card2 } =
      await seedProgramFixture();

    const { router, unmount } = renderProgram(`/programme/${semester.id}`);

    const subjectRow = (await screen.findByText(subject.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    const subjectReviewBtn = await within(subjectRow).findByRole('button', {
      name: /réviser/i,
    });
    await waitFor(() => {
      expect(subjectReviewBtn).toHaveTextContent('2');
      expect(subjectReviewBtn).toBeEnabled();
    });

    await user.click(subjectReviewBtn);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/session');
    });
    const subjectState = JSON.parse(
      screen.getByTestId('session-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(subjectState.mode).toBe('daily');
    expect(subjectState.updateFsrs).toBe(true);
    expect(subjectState.subjectId).toBe(subject.id);
    expect(subjectState.returnTo).toBe(`/programme/${semester.id}`);
    expect(subjectState.cardIds).toEqual(
      expect.arrayContaining([card1.id, card2.id]),
    );
    unmount();

    // Au niveau Matière : bouton Réviser dans l'en-tête et sur la ligne du Chapitre
    const { unmount: unmountSubject } = renderProgram(`/programme/${subject.id}`);
    const header = (await screen.findByRole('heading', { name: subject.name }))
      .closest('[data-node-header]') as HTMLElement;
    const headerBtn = await within(header).findByRole('button', {
      name: /réviser/i,
    });
    await waitFor(() => {
      expect(headerBtn).toHaveTextContent('2');
    });

    const chapterRow = screen
      .getByText(chapter.name)
      .closest('[data-node-row]') as HTMLElement;
    expect(
      within(chapterRow).getByRole('button', { name: /réviser/i }),
    ).toHaveTextContent('2');
    unmountSubject();

    // Au niveau Chapitre : bouton Réviser sur le Sous-chapitre (1 carte)
    renderProgram(`/programme/${chapter.id}`);
    const subRow = (await screen.findByText(subchapter.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    const subBtn = await within(subRow).findByRole('button', {
      name: /réviser/i,
    });
    await waitFor(() => {
      expect(subBtn).toHaveTextContent('1');
    });
  });

  test('désactive Réviser à 0 carte et le masque si le nœud est archivé', async () => {
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    await createNode(semester.id, 'Biophysique');
    const archivedSubject = await createNode(semester.id, 'Anatomie');
    await setArchived(archivedSubject.id, true);
    localStorage.setItem('reviso-show-archived', 'true');

    renderProgram(`/programme/${semester.id}`);

    const emptyRow = (await screen.findByText('Biophysique')).closest(
      '[data-node-row]',
    ) as HTMLElement;
    const emptyReviewBtn = await within(emptyRow).findByRole('button', {
      name: /réviser/i,
    });
    expect(emptyReviewBtn).toBeDisabled();

    const archivedRow = screen
      .getByText('Anatomie')
      .closest('[data-node-row]') as HTMLElement;
    expect(
      within(archivedRow).queryByRole('button', { name: /réviser/i }),
    ).not.toBeInTheDocument();
  });

  test('affiche le badge « Tombé X× » sur matière, chapitre et sous-chapitre contenant des annales', async () => {
    const { semester, subject, chapter, subchapter } =
      await seedProgramFixture();

    const { unmount } = renderProgram(`/programme/${semester.id}`);
    const subjectRow = (await screen.findByText(subject.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    expect(await within(subjectRow).findByText('Tombé 2×')).toBeInTheDocument();
    unmount();

    const { unmount: unmountSub } = renderProgram(`/programme/${subject.id}`);
    const chapterRow = (await screen.findByText(chapter.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    expect(await within(chapterRow).findByText('Tombé 2×')).toBeInTheDocument();
    unmountSub();

    renderProgram(`/programme/${chapter.id}`);
    const subRow = (await screen.findByText(subchapter.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    expect(await within(subRow).findByText('Tombé 1×')).toBeInTheDocument();
  });

  test('menu actions d’une matière -> Barème QCM enregistre customGradingScale et permet de revenir au barème par défaut', async () => {
    const user = userEvent.setup();
    const { semester, subject } = await seedProgramFixture();

    renderProgram(`/programme/${semester.id}`);

    const subjectRow = (await screen.findByText(subject.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    await user.click(
      within(subjectRow).getByRole('button', {
        name: `Actions pour ${subject.name}`,
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: 'Barème QCM' }),
    );

    const dialog = await screen.findByRole('dialog');
    const zeroInput = within(dialog).getByLabelText('0 faute');
    const oneInput = within(dialog).getByLabelText('1 faute');
    const twoInput = within(dialog).getByLabelText('2 fautes');
    const threeInput = within(dialog).getByLabelText('3+ fautes');

    // Validation décroissante : rejette 1 faute < 2 fautes
    await user.clear(oneInput);
    await user.type(oneInput, '0.2');
    await user.clear(twoInput);
    await user.type(twoInput, '0.5');
    await user.click(
      within(dialog).getByRole('button', { name: 'Enregistrer' }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /décroissant/i,
    );
    expect((await db.hierarchyNodes.get(subject.id))?.customGradingScale).toBeUndefined();

    // Saisie valide
    await user.clear(zeroInput);
    await user.type(zeroInput, '1');
    await user.clear(oneInput);
    await user.type(oneInput, '0.75');
    await user.clear(twoInput);
    await user.type(twoInput, '0.25');
    await user.clear(threeInput);
    await user.type(threeInput, '0');
    await user.click(
      within(dialog).getByRole('button', { name: 'Enregistrer' }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect((await db.hierarchyNodes.get(subject.id))?.customGradingScale).toEqual({
      zeroErrors: 1,
      oneError: 0.75,
      twoErrors: 0.25,
      threeOrMore: 0,
    });

    // Réouverture puis "Revenir au barème par défaut"
    await user.click(
      within(subjectRow).getByRole('button', {
        name: `Actions pour ${subject.name}`,
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: 'Barème QCM' }),
    );
    const reopenedDialog = await screen.findByRole('dialog');
    await user.click(
      within(reopenedDialog).getByRole('button', {
        name: 'Revenir au barème par défaut',
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(
      (await db.hierarchyNodes.get(subject.id))?.customGradingScale,
    ).toBeUndefined();
  });
});
