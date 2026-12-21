import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, test } from 'vitest';
import { db } from '../db/database';
import { loadDemoData } from '../db/demo';
import { updateSettings } from '../db/settings';
import type { ExamSessionConfig, StudySessionConfig } from '../types';
import { TrainingPage } from './TrainingPage';

function RouteCapture({ testId }: { testId: string }) {
  const location = useLocation();
  return (
    <div data-testid={testId}>
      <span data-testid={`${testId}-pathname`}>{location.pathname}</span>
      <pre data-testid={`${testId}-state`}>
        {JSON.stringify(location.state ?? null)}
      </pre>
    </div>
  );
}

function renderTraining(initialPath = '/entrainement') {
  const router = createMemoryRouter(
    [
      { path: '/entrainement', element: <TrainingPage /> },
      { path: '/session', element: <RouteCapture testId="session-route" /> },
      { path: '/examen', element: <RouteCapture testId="exam-route" /> },
    ],
    { initialEntries: [initialPath] },
  );
  const result = render(<RouterProvider router={router} />);
  return { ...result, router };
}

describe('TrainingPage (Onglet 3 — Entraînement)', () => {
  test('0. Affiche un état vide propre avec bouton Charger un exemple quand le programme est vide', async () => {
    renderTraining();

    expect(
      await screen.findByRole('heading', { name: /entraînement/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /charger un exemple/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  test('0b. Supporte le paramètre ?tab=daily|exam|targeted|guided avec repli sur daily', async () => {
    await loadDemoData();

    const { unmount } = renderTraining('/entrainement?tab=guided');
    const guidedTab = await screen.findByRole('tab', {
      name: /résolution guidée/i,
    });
    expect(guidedTab).toHaveAttribute('aria-selected', 'true');
    unmount();

    renderTraining('/entrainement?tab=inconnu');
    const dailyTab = await screen.findByRole('tab', {
      name: /session du jour/i,
    });
    expect(dailyTab).toHaveAttribute('aria-selected', 'true');
  });

  test('1. Session du jour : compteurs dues/nouvelles/en retard, lancement vers /session (updateFsrs: true) et lissage du retard', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    // Par défaut le jeu de démo a 2 cartes en retard (c5 et c10) et un seuil de 20 : le bouton Lisser est caché
    const { unmount } = renderTraining();

    const dueCard = await screen.findByTestId('daily-due-count');
    expect(dueCard).toHaveTextContent('5');
    expect(screen.getByTestId('daily-new-count')).toHaveTextContent('4');
    expect(screen.getByTestId('daily-overdue-count')).toHaveTextContent('2');
    expect(
      screen.queryByRole('button', { name: /lisser mon retard/i }),
    ).not.toBeInTheDocument();

    // Filtrer par matière Biochimie met à jour les compteurs (c10 due & overdue, c12 new -> 1 due, 1 new, 1 overdue)
    const scopeSelect = screen.getByLabelText(/périmètre de révision/i);
    const bioScopeOption = within(scopeSelect).getByRole('option', {
      name: /biochimie/i,
    }) as HTMLOptionElement;
    await user.selectOptions(scopeSelect, bioScopeOption.value);
    expect(screen.getByTestId('daily-due-count')).toHaveTextContent('1');
    expect(screen.getByTestId('daily-new-count')).toHaveTextContent('1');
    expect(screen.getByTestId('daily-overdue-count')).toHaveTextContent('1');

    // Revenir à tout le programme
    await user.selectOptions(scopeSelect, '');
    expect(screen.getByTestId('daily-due-count')).toHaveTextContent('5');

    // Lancement de la session du jour
    await user.click(
      screen.getByRole('button', { name: /lancer la session/i }),
    );
    expect(await screen.findByTestId('session-route')).toBeInTheDocument();
    const captured = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(captured.mode).toBe('daily');
    expect(captured.updateFsrs).toBe(true);
    expect(captured.cardIds).toHaveLength(9);
    expect(captured.returnTo).toBe('/entrainement');
    unmount();

    // Abaisser le seuil à 2 -> la bannière/bouton "Lisser mon retard" apparaît
    await updateSettings({ overdueSmoothingThreshold: 2 });

    renderTraining();

    const smoothBtn = await screen.findByRole('button', {
      name: /lisser mon retard/i,
    });
    await user.click(smoothBtn);

    const dialog = await screen.findByRole('dialog', {
      name: /lisser mon retard/i,
    });
    // Choisir le preset 3 jours et vérifier l'aperçu par jour
    await user.click(within(dialog).getByRole('button', { name: '3 jours' }));
    const previewList = within(dialog).getByRole('list');
    expect(within(previewList).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(previewList).getByText(/^aujourd’hui$/i),
    ).toBeInTheDocument();
    expect(within(previewList).getByText(/^demain$/i)).toBeInTheDocument();

    // Tester aussi la saisie personnalisée (ex. 4 jours)
    const customInput = within(dialog).getByLabelText(/autre durée/i);
    await user.clear(customInput);
    await user.type(customInput, '4');
    expect(
      within(within(dialog).getByRole('list')).getAllByRole('listitem'),
    ).toHaveLength(4);

    // Mémoriser stabilité/échecs des cartes en retard (hors archivées) avant lissage
    const allCards = await db.cards.toArray();
    const allNodes = await db.hierarchyNodes.toArray();
    const archivedSemester = allNodes.find((n) => n.archived === true);
    const archivedSubjectIds = new Set(
      allNodes
        .filter((n) => n.parentId === archivedSemester?.id)
        .map((n) => n.id),
    );
    const archivedChapterIds = new Set(
      allNodes
        .filter((n) => n.parentId !== null && archivedSubjectIds.has(n.parentId))
        .map((n) => n.id),
    );
    const archivedCardIds = new Set(
      allCards
        .filter((c) => archivedChapterIds.has(c.chapterId))
        .map((c) => c.id),
    );

    const progressBefore = await db.cardProgress.toArray();
    const startOfToday = new Date().setHours(0, 0, 0, 0);
    const activeOverdueBefore = progressBefore.filter(
      (p) =>
        !archivedCardIds.has(p.cardId) &&
        new Date(p.due).getTime() < startOfToday,
    );
    expect(activeOverdueBefore).toHaveLength(2);

    await user.click(
      within(dialog).getByRole('button', { name: /appliquer le lissage/i }),
    );

    // La modale se ferme et le compteur en retard tombe à 0
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId('daily-overdue-count')).toHaveTextContent('0');
    });

    // Vérifier que les cartes actives en retard ont bien été lissées sans modifier stabilité ni lapses
    for (const prev of activeOverdueBefore) {
      const next = await db.cardProgress.get(prev.cardId);
      expect(next).toBeDefined();
      expect(next!.stability).toBe(prev.stability);
      expect(next!.lapses).toBe(prev.lapses);
      expect(new Date(next!.due).getTime()).toBeGreaterThanOrEqual(startOfToday);
    }
  });

  test('2. Examen & Annales : badges Tombé X×, filtres matière/année, inclure non vues en cours, navigation vers /examen', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    renderTraining('/entrainement?tab=exam');

    // Banque d'annales : chapitres avec badge "Tombé X×" (y compris chapitre avec carte en pause)
    const annalesSection = await screen.findByTestId('annales-bank');
    expect(
      within(annalesSection).getByText('Mécanismes réactionnels'),
    ).toBeInTheDocument();
    expect(within(annalesSection).getByText('Tombé 3×')).toBeInTheDocument();
    expect(
      within(annalesSection).getByText('Métabolisme glucidique'),
    ).toBeInTheDocument();

    // Filtrer la banque d'annales par Matière = Biochimie
    const subjectFilter = within(annalesSection).getByLabelText(/matière/i);
    const bioOption = within(subjectFilter).getByRole('option', {
      name: /biochimie/i,
    }) as HTMLOptionElement;
    await user.selectOptions(subjectFilter, bioOption.value);

    expect(
      within(annalesSection).queryByText('Mécanismes réactionnels'),
    ).not.toBeInTheDocument();
    expect(
      within(annalesSection).getByText('Enzymologie'),
    ).toBeInTheDocument();
    expect(
      within(annalesSection).getByText('Métabolisme glucidique'),
    ).toBeInTheDocument();

    // Filtrer par Année = 2025 -> seul Enzymologie reste
    const yearFilter = within(annalesSection).getByLabelText(/année/i);
    await user.selectOptions(yearFilter, '2025');
    expect(
      within(annalesSection).getByText('Enzymologie'),
    ).toBeInTheDocument();
    expect(
      within(annalesSection).queryByText('Métabolisme glucidique'),
    ).not.toBeInTheDocument();

    // Générateur d'examen blanc
    const generator = screen.getByTestId('exam-generator');
    const annalesOnlyCheckbox = within(generator).getByRole('checkbox', {
      name: /annales uniquement/i,
    });
    const includePausedCheckbox = within(generator).getByRole('checkbox', {
      name: /inclure les cartes non vues en cours/i,
    });
    const hideHintCheckbox = within(generator).getByRole('checkbox', {
      name: /masquer le bouton indice/i,
    });

    expect(annalesOnlyCheckbox).toBeChecked();
    expect(includePausedCheckbox).not.toBeChecked();
    expect(hideHintCheckbox).toBeChecked();

    // Par défaut : 3 QCM/QCS d'annales vus en cours (c4, c6, c10)
    expect(
      within(generator).getByTestId('exam-available-count'),
    ).toHaveTextContent('3');

    // Cocher "Inclure les cartes non vues en cours" -> passe à 4 (+ c15)
    await user.click(includePausedCheckbox);
    expect(
      within(generator).getByTestId('exam-available-count'),
    ).toHaveTextContent('4');

    // Décocher "Annales uniquement" -> passe à 5 (+ c12)
    await user.click(annalesOnlyCheckbox);
    expect(
      within(generator).getByTestId('exam-available-count'),
    ).toHaveTextContent('5');

    // Choisir durée 45 min et décocher Masquer Indice
    await user.click(within(generator).getByRole('button', { name: '45 min' }));
    await user.click(hideHintCheckbox);
    expect(hideHintCheckbox).not.toBeChecked();

    // Démarrer l'examen -> navigue vers /examen avec config complète
    await user.click(
      within(generator).getByRole('button', { name: /démarrer l’examen|démarrer l'examen/i }),
    );
    expect(await screen.findByTestId('exam-route')).toBeInTheDocument();
    const examConfig = JSON.parse(
      screen.getByTestId('exam-route-state').textContent ?? 'null',
    ) as ExamSessionConfig;
    expect(examConfig.durationMinutes).toBe(45);
    expect(examConfig.hideHint).toBe(false);
    expect(examConfig.cardIds).toHaveLength(5);
    expect(examConfig.returnTo).toBe('/entrainement?tab=exam');
  });

  test('2b. Banque d’annales : le bouton rapide lance une révision ciblée sur toutes les annales non archivées du chapitre', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    renderTraining('/entrainement?tab=exam');
    const annalesSection = await screen.findByTestId('annales-bank');

    // Trouver la ligne du chapitre "Métabolisme glucidique" (qui n'a qu'une annale en pause c15)
    const metaRow = within(annalesSection)
      .getByText('Métabolisme glucidique')
      .closest('li');
    expect(metaRow).not.toBeNull();
    await user.click(
      within(metaRow as HTMLElement).getByRole('button', {
        name: /réviser/i,
      }),
    );

    expect(await screen.findByTestId('session-route')).toBeInTheDocument();
    const sessionConfig = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(sessionConfig.mode).toBe('targeted');
    expect(sessionConfig.updateFsrs).toBe(false);
    expect(sessionConfig.cardIds).toHaveLength(1);
  });

  test('3. Révision ciblée : filtrage combiné (Points faibles, tags, Tombé X×, format) et updateFsrs décoché par défaut', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    const { unmount } = renderTraining('/entrainement?tab=targeted');

    // Par défaut : 11 cartes éligibles (c3..c13) et FSRS décoché
    expect(await screen.findByTestId('targeted-count')).toHaveTextContent('11');
    const fsrsCheckbox = screen.getByRole('checkbox', {
      name: /mettre à jour mon planning fsrs/i,
    });
    expect(fsrsCheckbox).not.toBeChecked();

    // Activer Points faibles uniquement -> 3 cartes (c3, c5, c13)
    const weakPointsToggle = screen.getByRole('button', {
      name: /points faibles/i,
    });
    await user.click(weakPointsToggle);
    expect(screen.getByTestId('targeted-count')).toHaveTextContent('3');

    // Combiner avec Notions les plus tombées (« Tombé X× ») -> 3 cartes car les chapitres de c3/c5/c13 ont tous des annales
    const highYieldToggle = screen.getByRole('button', {
      name: /notions les plus tombées/i,
    });
    await user.click(highYieldToggle);
    expect(screen.getByTestId('targeted-count')).toHaveTextContent('3');

    // Combiner avec format Flashcard -> 2 cartes (c3, c13)
    await user.click(screen.getByRole('button', { name: 'Flashcard' }));
    expect(screen.getByTestId('targeted-count')).toHaveTextContent('2');

    // Combiner avec tag "Mécanisme" -> 1 carte (c3)
    await user.click(screen.getByRole('button', { name: 'Mécanisme' }));
    expect(screen.getByTestId('targeted-count')).toHaveTextContent('1');

    // Lancer sans FSRS
    await user.click(
      screen.getByRole('button', { name: /lancer la révision ciblée/i }),
    );
    expect(await screen.findByTestId('session-route')).toBeInTheDocument();
    const configNoFsrs = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(configNoFsrs.mode).toBe('targeted');
    expect(configNoFsrs.updateFsrs).toBe(false);
    expect(configNoFsrs.cardIds).toHaveLength(1);
    unmount();

    // Relancer avec FSRS coché
    renderTraining('/entrainement?tab=targeted');
    const fsrsCheckbox2 = await screen.findByRole('checkbox', {
      name: /mettre à jour mon planning fsrs/i,
    });
    await user.click(fsrsCheckbox2);
    expect(fsrsCheckbox2).toBeChecked();

    await user.click(
      screen.getByRole('button', { name: /lancer la révision ciblée/i }),
    );
    expect(await screen.findByTestId('session-route')).toBeInTheDocument();
    const configWithFsrs = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(configWithFsrs.mode).toBe('targeted');
    expect(configWithFsrs.updateFsrs).toBe(true);
    expect(configWithFsrs.cardIds).toHaveLength(11);
  });

  test('4. Résolution guidée : filtre uniquement les cartes guided et lance vers /session (mode: guided)', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    const { unmount } = renderTraining('/entrainement?tab=guided');

    // 2 exercices guidés dans le jeu de démo (c7 et c11)
    expect(await screen.findByTestId('guided-count')).toHaveTextContent('2');
    const fsrsCheckbox = screen.getByRole('checkbox', {
      name: /mettre à jour mon planning fsrs/i,
    });
    expect(fsrsCheckbox).not.toBeChecked();

    // Filtrer par tag "Calcul" -> 1 exercice (c11)
    await user.click(screen.getByRole('button', { name: 'Calcul' }));
    expect(screen.getByTestId('guided-count')).toHaveTextContent('1');

    // Lancer la résolution guidée -> /session mode: 'guided'
    await user.click(
      screen.getByRole('button', { name: /lancer la résolution guidée/i }),
    );
    expect(await screen.findByTestId('session-route')).toBeInTheDocument();
    const guidedConfig = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(guidedConfig.mode).toBe('guided');
    expect(guidedConfig.updateFsrs).toBe(false);
    expect(guidedConfig.cardIds).toHaveLength(1);
    unmount();

    // Vérifier que le lancement d'un exercice précis fonctionne aussi
    renderTraining('/entrainement?tab=guided');
    const exerciseButtons = await screen.findAllByRole('button', {
      name: /lancer cet exercice/i,
    });
    expect(exerciseButtons).toHaveLength(2);
    await user.click(exerciseButtons[0]);

    expect(await screen.findByTestId('session-route')).toBeInTheDocument();
    const singleConfig = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(singleConfig.mode).toBe('guided');
    expect(singleConfig.cardIds).toHaveLength(1);
  });
});
