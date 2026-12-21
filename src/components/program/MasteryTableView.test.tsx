import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { createCard } from '../../db/cards';
import { db } from '../../db/database';
import { createNode, setArchived } from '../../db/hierarchy';
import { upsertStudySheet } from '../../db/studySheets';
import { renderApp } from '../../test/renderApp';

async function seedTableFixture() {
  const year = await createNode(null, 'L2');
  const s3 = await createNode(year.id, 'S3');
  const s4 = await createNode(year.id, 'S4');

  const bio = await createNode(s3.id, 'Biochimie');
  const phys = await createNode(s4.id, 'Physiologie');
  const archivedSubj = await createNode(s3.id, 'Histologie');
  await setArchived(archivedSubj.id, true);

  const chEnzymo = await createNode(bio.id, 'Enzymologie');
  const subCinetique = await createNode(chEnzymo.id, 'Cinétique');
  const chCardio = await createNode(phys.id, 'Cardiologie');
  const chHisto = await createNode(archivedSubj.id, 'Tissus');

  const card1 = await createCard({
    chapterId: chEnzymo.id,
    subchapterId: subCinetique.id,
    type: 'flashcard',
    front: 'Km définition',
    back: 'Affinité',
    tags: ['Annale 2024'],
  });
  const card2 = await createCard({
    chapterId: chEnzymo.id,
    type: 'flashcard',
    front: 'Vmax définition',
    back: 'Vitesse max',
    tags: ['Annales 2025'],
  });
  const card3 = await createCard({
    chapterId: chCardio.id,
    type: 'flashcard',
    front: 'Débit cardiaque',
    back: 'FC × VES',
    tags: [],
  });

  const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000).toISOString();
  await db.cardProgress.bulkPut([
    {
      cardId: card1.id,
      due: new Date().toISOString(),
      stability: 6,
      difficulty: 5,
      elapsed_days: 3,
      scheduled_days: 6,
      reps: 4,
      lapses: 0,
      state: 2,
      last_review: threeDaysAgo,
      isWeakPoint: false,
      totalAttempts: 4,
      correctAttempts: 4,
    },
    {
      cardId: card2.id,
      due: new Date().toISOString(),
      stability: 6,
      difficulty: 5,
      elapsed_days: 3,
      scheduled_days: 6,
      reps: 4,
      lapses: 1,
      state: 2,
      last_review: threeDaysAgo,
      isWeakPoint: false,
      totalAttempts: 4,
      correctAttempts: 2,
    },
    {
      cardId: card3.id,
      due: new Date().toISOString(),
      stability: 2,
      difficulty: 7,
      elapsed_days: 1,
      scheduled_days: 2,
      reps: 3,
      lapses: 2,
      state: 2,
      last_review: new Date().toISOString(),
      isWeakPoint: false,
      totalAttempts: 3,
      correctAttempts: 1,
    },
  ]);

  await upsertStudySheet({
    chapterId: chEnzymo.id,
    title: 'Enzymologie',
    contentMarkdown: '# Enzymologie\nFormule de Michaelis-Menten',
    existingMediaIds: [],
  });

  return {
    year,
    s3,
    s4,
    bio,
    phys,
    archivedSubj,
    chEnzymo,
    subCinetique,
    chCardio,
    chHisto,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('MasteryTableView & intégrations Programme', () => {
  test('basculeur Arborescence / Tableau de suivi (?view=table) affiche les chapitres groupés par matière avec les 8 colonnes et navigue vers le nœud au clic', async () => {
    const user = userEvent.setup();
    const { chEnzymo, subCinetique, chCardio } = await seedTableFixture();

    const { router } = renderApp('/programme');

    const tableToggle = await screen.findByRole('button', {
      name: 'Tableau de suivi',
    });
    await user.click(tableToggle);

    await waitFor(() => {
      expect(router.state.location.search).toContain('view=table');
    });

    const table = await screen.findByRole('table');
    const headers = within(table).getAllByRole('columnheader');
    const headerTexts = headers.map((h) => h.textContent?.trim());
    expect(headerTexts).toEqual(
      expect.arrayContaining([
        'Nom',
        'Maîtrise (0–4)',
        'Dernière révision',
        'Passages',
        'Réussite',
        'Annales',
        'Hors-Anki',
        'Fiche',
      ]),
    );

    expect(within(table).getByText('Biochimie')).toBeInTheDocument();
    expect(within(table).getByText('Physiologie')).toBeInTheDocument();

    const enzymoRow = within(table)
      .getByRole('button', { name: chEnzymo.name })
      .closest('tr') as HTMLElement;
    expect(within(enzymoRow).getByText('Il y a 3 j')).toBeInTheDocument();
    expect(within(enzymoRow).getByText('8')).toBeInTheDocument();
    expect(within(enzymoRow).getByText('75 %')).toBeInTheDocument();
    expect(within(enzymoRow).getByText('Tombé 2×')).toBeInTheDocument();

    const subRow = within(table)
      .getByRole('button', { name: subCinetique.name })
      .closest('tr') as HTMLElement;
    expect(within(subRow).getByText('Tombé 1×')).toBeInTheDocument();
    expect(within(subRow).getByText('100 %')).toBeInTheDocument();

    const cardioRow = within(table)
      .getByRole('button', { name: chCardio.name })
      .closest('tr') as HTMLElement;
    expect(within(cardioRow).getByText("Aujourd'hui")).toBeInTheDocument();
    expect(within(cardioRow).getByText('33 %')).toBeInTheDocument();

    // Cliquer sur le nom du chapitre bascule vers /programme/:id en vue Arborescence
    await user.click(
      within(table).getByRole('button', { name: chEnzymo.name }),
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/programme/${chEnzymo.id}`);
      expect(router.state.location.search).toBe('');
    });
    expect(
      await screen.findByRole('heading', { name: chEnzymo.name }),
    ).toBeInTheDocument();
  });

  test('forçage manuel en 1 clic via MasteryPicker puis "Revenir en auto" persiste dans db.hierarchyNodes', async () => {
    const user = userEvent.setup();
    const { chEnzymo } = await seedTableFixture();

    renderApp('/programme?view=table');
    const table = await screen.findByRole('table');
    const enzymoRow = within(table)
      .getByRole('button', { name: chEnzymo.name })
      .closest('tr') as HTMLElement;

    const pickerBtn = within(enzymoRow).getByRole('button', {
      name: /Acquis|Maîtrisé|En cours|En difficulté|Non vu/,
    });
    await user.click(pickerBtn);

    const dialog = await screen.findByRole('dialog', {
      name: 'Choisir le niveau de maîtrise',
    });
    const tableWrapper = table.parentElement as HTMLElement;
    expect(dialog.parentElement).toBe(document.body);
    expect(tableWrapper.contains(dialog)).toBe(false);
    expect(dialog).toHaveClass('fixed');
    expect(within(dialog).getByText(/Auto : 3 — Acquis/)).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: /4 — Maîtrisé/ }),
    );

    await waitFor(async () => {
      const updated = await db.hierarchyNodes.get(chEnzymo.id);
      expect(updated?.manualMastery).toBe(4);
      expect(within(enzymoRow).getByText('Manuel')).toBeInTheDocument();
      expect(within(enzymoRow).getByText('Maîtrisé')).toBeInTheDocument();
    });

    // Réouverture et "Revenir en auto"
    const updatedPickerBtn = within(enzymoRow).getByRole('button', {
      name: /Maîtrisé/,
    });
    await user.click(updatedPickerBtn);
    await user.click(
      await screen.findByRole('button', { name: 'Revenir en auto' }),
    );

    await waitFor(async () => {
      const updated = await db.hierarchyNodes.get(chEnzymo.id);
      expect(updated?.manualMastery).toBeUndefined();
      expect(within(enzymoRow).queryByText('Manuel')).not.toBeInTheDocument();
      expect(within(enzymoRow).getByText('Acquis')).toBeInTheDocument();
    });

    // Fermeture par Escape puis clic extérieur
    await user.click(
      within(enzymoRow).getByRole('button', { name: /Acquis/ }),
    );
    expect(await screen.findByText(/Auto : 3 — Acquis/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText(/Auto : 3 — Acquis/)).not.toBeInTheDocument();

    await user.click(
      within(enzymoRow).getByRole('button', { name: /Acquis/ }),
    );
    expect(await screen.findByText(/Auto : 3 — Acquis/)).toBeInTheDocument();
    await user.click(table);
    expect(screen.queryByText(/Auto : 3 — Acquis/)).not.toBeInTheDocument();
  });

  test('cases Hors-Anki (Cours lu, TD fait, Annales papier) persistent immédiatement dans offAnkiTasks', async () => {
    const user = userEvent.setup();
    const { chEnzymo } = await seedTableFixture();

    renderApp('/programme?view=table');
    const table = await screen.findByRole('table');
    const enzymoRow = within(table)
      .getByRole('button', { name: chEnzymo.name })
      .closest('tr') as HTMLElement;

    const courseCb = within(enzymoRow).getByRole('checkbox', {
      name: `Cours lu — ${chEnzymo.name}`,
    });
    const tdCb = within(enzymoRow).getByRole('checkbox', {
      name: `TD fait — ${chEnzymo.name}`,
    });
    const paperCb = within(enzymoRow).getByRole('checkbox', {
      name: `Annales papier — ${chEnzymo.name}`,
    });

    await user.click(courseCb);
    await user.click(paperCb);

    await waitFor(async () => {
      const updated = await db.hierarchyNodes.get(chEnzymo.id);
      expect(updated?.offAnkiTasks).toMatchObject({
        courseRead: true,
        tdDone: false,
        paperAnnalesDone: true,
      });
    });

    await waitFor(() => {
      expect(courseCb).toBeChecked();
      expect(tdCb).not.toBeChecked();
      expect(paperCb).toBeChecked();
    });
  });

  test('filtre par matière/semestre et par niveau de maîtrise ; respecte « Afficher archivés »', async () => {
    const user = userEvent.setup();
    const { bio, phys, chEnzymo, chCardio, chHisto } = await seedTableFixture();

    renderApp('/programme?view=table');
    const table = await screen.findByRole('table');

    // Archivés masqués par défaut
    expect(
      within(table).queryByRole('button', { name: chHisto.name }),
    ).not.toBeInTheDocument();

    // Afficher archivés révèle le chapitre archivé
    await user.click(screen.getByRole('checkbox', { name: 'Afficher archivés' }));
    expect(
      await within(table).findByRole('button', { name: chHisto.name }),
    ).toBeInTheDocument();

    // Filtre par matière : Physiologie
    const scopeFilter = screen.getByLabelText(
      'Filtrer par semestre ou matière',
    );
    await user.selectOptions(scopeFilter, phys.id);
    expect(
      within(table).getByRole('button', { name: chCardio.name }),
    ).toBeInTheDocument();
    expect(
      within(table).queryByRole('button', { name: chEnzymo.name }),
    ).not.toBeInTheDocument();

    // Revenir à Tout puis filtrer par niveau 3 (Acquis)
    await user.selectOptions(scopeFilter, 'all');
    const masteryFilter = screen.getByLabelText(
      'Filtrer par niveau de maîtrise',
    );
    await user.selectOptions(masteryFilter, '3');

    expect(
      within(table).getByRole('button', { name: chEnzymo.name }),
    ).toBeInTheDocument();
    expect(
      within(table).queryByRole('button', { name: chCardio.name }),
    ).not.toBeInTheDocument();

    // Vérifie que Biochimie est bien disponible comme filtre
    expect(
      within(scopeFilter).getByRole('option', { name: bio.name }),
    ).toBeInTheDocument();
  });

  test('clic sur Fiche ouvre StudySheetModal ; en vue Arborescence, NodeScreen affiche MasteryPicker, NodeRow la pastille et le bouton "Fiche de synthèse"', async () => {
    const user = userEvent.setup();
    const { bio, chEnzymo, subCinetique, chCardio } = await seedTableFixture();

    // 1. Depuis le tableau, ouvrir Fiche
    const { unmount } = renderApp('/programme?view=table');
    const table = await screen.findByRole('table');
    const enzymoRow = within(table)
      .getByRole('button', { name: chEnzymo.name })
      .closest('tr') as HTMLElement;
    const cardioRow = within(table)
      .getByRole('button', { name: chCardio.name })
      .closest('tr') as HTMLElement;

    const enzymoSheetBtn = within(enzymoRow).getByRole('button', {
      name: `Fiche de synthèse — ${chEnzymo.name}`,
    });
    const cardioSheetBtn = within(cardioRow).getByRole('button', {
      name: `Fiche de synthèse — ${chCardio.name}`,
    });
    await waitFor(() => {
      expect(enzymoSheetBtn).toHaveAttribute('data-has-sheet', 'true');
    });
    expect(cardioSheetBtn).toHaveAttribute('data-has-sheet', 'false');

    await user.click(enzymoSheetBtn);
    const modal = await screen.findByRole('dialog');
    expect(
      within(modal).getByText(`Fiche de synthèse — ${chEnzymo.name}`),
    ).toBeInTheDocument();
    expect(
      await within(modal).findByText(/Formule de Michaelis-Menten/),
    ).toBeInTheDocument();
    unmount();

    // 2. En vue Arborescence (Matière -> NodeRow de chapitre affiche MasteryBadge)
    const { unmount: unmountSubject } = renderApp(`/programme/${bio.id}`);
    const chRow = (await screen.findByText(chEnzymo.name)).closest(
      '[data-node-row]',
    ) as HTMLElement;
    expect(await within(chRow).findByText('Acquis')).toBeInTheDocument();
    unmountSubject();

    // 3. En vue Arborescence (Chapitre -> NodeScreen header affiche MasteryPicker + bouton Fiche de synthèse, NodeRow sous-chapitre affiche MasteryBadge)
    renderApp(`/programme/${chEnzymo.id}`);
    const header = (await screen.findByRole('heading', { name: chEnzymo.name }))
      .closest('[data-node-header]') as HTMLElement;

    const headerPicker = await within(header).findByRole('button', {
      name: /Acquis/,
    });
    await user.click(headerPicker);
    await user.click(
      await screen.findByRole('button', { name: /2 — En cours/ }),
    );
    await waitFor(async () => {
      expect((await db.hierarchyNodes.get(chEnzymo.id))?.manualMastery).toBe(2);
    });

    const subRow = screen
      .getByText(subCinetique.name)
      .closest('[data-node-row]') as HTMLElement;
    expect(await within(subRow).findByText('Acquis')).toBeInTheDocument();

    const headerSheetBtn = within(header).getByRole('button', {
      name: /Fiche de synthèse/,
    });
    await user.click(headerSheetBtn);
    const headerModal = await screen.findByRole('dialog');
    expect(
      within(headerModal).getByText(`Fiche de synthèse — ${chEnzymo.name}`),
    ).toBeInTheDocument();
  });
});
