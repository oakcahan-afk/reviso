import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, test } from 'vitest';
import { createCard } from '../db/cards';
import { db } from '../db/database';
import { loadDemoData } from '../db/demo';
import { createNode, updateNode } from '../db/hierarchy';
import { toLocalDateKey } from '../engine/fsrs';
import type { StudySessionConfig } from '../types';
import { DashboardPage } from './DashboardPage';

function RouteCapture({ testId }: { testId: string }) {
  const location = useLocation();
  return (
    <div data-testid={testId}>
      <span data-testid={`${testId}-pathname`}>
        {location.pathname + location.search}
      </span>
      <pre data-testid={`${testId}-state`}>
        {JSON.stringify(location.state ?? null)}
      </pre>
    </div>
  );
}

function renderDashboard() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <DashboardPage /> },
      { path: '/session', element: <RouteCapture testId="session-route" /> },
      {
        path: '/entrainement',
        element: <RouteCapture testId="training-route" />,
      },
      { path: '/outils', element: <RouteCapture testId="tools-route" /> },
      { path: '/programme', element: <RouteCapture testId="program-route" /> },
    ],
    { initialEntries: ['/'] },
  );
  const result = render(<RouterProvider router={router} />);
  return { ...result, router };
}

describe('DashboardPage — Phase 4', () => {
  test('base vide : conserve état vide avec bouton « Charger un exemple »', async () => {
    renderDashboard();

    expect(
      await screen.findByRole('heading', { name: 'Accueil' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Charger un exemple' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Session du jour' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: "Jours d'affilée" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: "Calendrier d'activité" }),
    ).not.toBeInTheDocument();
  });

  test('sur le jeu de démo : affiche Session du jour + matières dues, Streak, Temps travaillé, Heatmap 84 jours, Examens J-XX et Chapitres Haut rendement', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    const { router } = renderDashboard();

    // 1. Session du jour + chips matières dues
    expect(
      await screen.findByRole('heading', { name: 'Session du jour' }),
    ).toBeInTheDocument();
    const totalEl = screen.getByTestId('dashboard-daily-total');
    expect(Number(totalEl.textContent)).toBeGreaterThan(0);

    const chimieOrgChip = screen.getByRole('button', {
      name: /Chimie organique/i,
    });
    expect(chimieOrgChip).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Biochimie/i }),
    ).toBeInTheDocument();
    // Chimie générale appartient au semestre S3 archivé : exclue des matières dues
    expect(
      screen.queryByRole('button', { name: /Chimie générale/i }),
    ).not.toBeInTheDocument();

    // 2. Streak
    expect(
      screen.getByRole('heading', { name: "Jours d'affilée" }),
    ).toBeInTheDocument();
    const streakCard = screen.getByTestId('dashboard-streak-card');
    expect(within(streakCard).getByText(/10\s*jours/i)).toBeInTheDocument();
    expect(
      within(streakCard).getByText("Validé aujourd'hui"),
    ).toBeInTheDocument();
    expect(within(streakCard).getByText('Record : 10 j')).toBeInTheDocument();

    // 3. Temps travaillé + lien Chronomètre
    expect(
      screen.getByRole('heading', { name: 'Temps travaillé' }),
    ).toBeInTheDocument();
    const timeCard = screen.getByTestId('dashboard-time-card');
    expect(
      within(timeCard).getAllByText('17 min').length,
    ).toBeGreaterThanOrEqual(1);
    const timerLink = within(timeCard).getByRole('link', {
      name: /Chronomètre/i,
    });
    expect(timerLink).toHaveAttribute('href', '/outils?tab=timer');

    // 4. Heatmap 12 semaines (84 jours)
    expect(
      screen.getByRole('heading', { name: "Calendrier d'activité" }),
    ).toBeInTheDocument();
    const dayCells = screen.getAllByTestId('heatmap-day');
    expect(dayCells).toHaveLength(84);
    expect(screen.getByText('Moins')).toBeInTheDocument();
    expect(screen.getByText('Plus')).toBeInTheDocument();

    const todayKey = toLocalDateKey(new Date());
    const todayCell = dayCells.find(
      (cell) => cell.getAttribute('data-date') === todayKey,
    );
    expect(todayCell).toBeDefined();
    expect(todayCell).toHaveAttribute('data-today', 'true');
    expect(todayCell?.getAttribute('aria-label')).toMatch(
      /^\d{4}-\d{2}-\d{2} : \d+ cartes? · \d+ min$/,
    );
    expect(todayCell?.getAttribute('title')).toMatch(
      /^\d{4}-\d{2}-\d{2} : \d+ cartes? · \d+ min$/,
    );

    // 5. Examens à venir (S3 archivé exclu)
    expect(
      screen.getByRole('heading', { name: 'Examens à venir' }),
    ).toBeInTheDocument();
    const examsCard = screen.getByTestId('dashboard-exams-card');
    expect(within(examsCard).getByText('Chimie organique')).toBeInTheDocument();
    expect(within(examsCard).getByText('J-42')).toBeInTheDocument();
    expect(within(examsCard).getByText('S4')).toBeInTheDocument();
    expect(within(examsCard).getByText('J-45')).toBeInTheDocument();
    expect(within(examsCard).getByText('Biochimie')).toBeInTheDocument();
    expect(within(examsCard).getByText('J-49')).toBeInTheDocument();
    expect(within(examsCard).queryByText('S3')).not.toBeInTheDocument();
    expect(
      within(examsCard).queryByText('Chimie générale'),
    ).not.toBeInTheDocument();

    // 6. Chapitres prioritaires (Haut rendement)
    expect(
      screen.getByRole('heading', { name: /Chapitres prioritaires/i }),
    ).toBeInTheDocument();
    const highYieldCard = screen.getByTestId('dashboard-high-yield-card');
    const mecaRow = within(highYieldCard)
      .getByText('Mécanismes réactionnels')
      .closest('li');
    expect(mecaRow).not.toBeNull();
    expect(within(mecaRow!).getByText('Tombé 3×')).toBeInTheDocument();
    expect(within(mecaRow!).getByText('En cours')).toBeInTheDocument();

    const stereoRow = within(highYieldCard)
      .getByText('Stéréochimie')
      .closest('li');
    expect(stereoRow).not.toBeNull();
    expect(within(stereoRow!).getByText('Tombé 1×')).toBeInTheDocument();
    expect(within(stereoRow!).getByText('Non vu')).toBeInTheDocument();

    // Clic sur chip matière due -> /session scopé sur Chimie organique
    const allNodes = await db.hierarchyNodes.toArray();
    const chimieOrgNode = allNodes.find((n) => n.name === 'Chimie organique');
    expect(chimieOrgNode).toBeDefined();

    await user.click(chimieOrgChip);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/session');
    });
    const subjectState = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(subjectState.mode).toBe('daily');
    expect(subjectState.title).toBe('Chimie organique');
    expect(subjectState.updateFsrs).toBe(true);
    expect(subjectState.subjectId).toBe(chimieOrgNode!.id);
    expect(subjectState.returnTo).toBe('/');
    expect(subjectState.cardIds.length).toBeGreaterThan(0);
  });

  test('chapitre Haut rendement avec cartes dues FSRS -> clic Réviser lance mode daily', async () => {
    const user = userEvent.setup();
    await loadDemoData();

    const allNodes = await db.hierarchyNodes.toArray();
    const chimieOrgNode = allNodes.find((n) => n.name === 'Chimie organique');
    expect(chimieOrgNode).toBeDefined();

    const { router } = renderDashboard();

    const highYieldCard = await screen.findByTestId(
      'dashboard-high-yield-card',
    );
    const reviewMecanismesBtn = within(highYieldCard).getByRole('button', {
      name: /Réviser Mécanismes réactionnels/i,
    });
    await user.click(reviewMecanismesBtn);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/session');
    });
    const state = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(state.mode).toBe('daily');
    expect(state.title).toBe('Mécanismes réactionnels');
    expect(state.updateFsrs).toBe(true);
    expect(state.subjectId).toBe(chimieOrgNode!.id);
    expect(state.returnTo).toBe('/');
    expect(state.cardIds.length).toBeGreaterThan(0);
  });

  test('chapitre Haut rendement avec 0 carte due FSRS mais cartes éligibles -> clic Réviser lance mode targeted', async () => {
    const user = userEvent.setup();
    const now = new Date();
    const todayKey = toLocalDateKey(now);
    const yesterday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
    );
    const yesterdayKey = toLocalDateKey(yesterday);
    const futureDue = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 10,
    ).toISOString();

    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S4');
    const subject = await createNode(semester.id, 'Physiologie');
    await updateNode(subject.id, {
      color: '#3B82F6',
      examDate: todayKey,
    });
    const chapter = await createNode(subject.id, 'Cardiovasculaire');
    const card = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'Débit cardiaque ?',
      back: 'VES × FC',
      tags: ['Annale 2025'],
    });

    await db.cardProgress.put({
      cardId: card.id,
      due: futureDue,
      stability: 2.1,
      difficulty: 6.5,
      elapsed_days: 1,
      scheduled_days: 10,
      reps: 3,
      lapses: 2,
      state: 2,
      last_review: yesterday.toISOString(),
      isWeakPoint: false,
      totalAttempts: 3,
      correctAttempts: 1,
    });

    await db.dailyActivity.put({
      date: yesterdayKey,
      cardsReviewed: 5,
      studySeconds: 600,
    });

    const { router } = renderDashboard();

    // Streak à valider aujourd'hui + examen Aujourd'hui
    const streakCard = await screen.findByTestId('dashboard-streak-card');
    expect(
      within(streakCard).getByText("À valider aujourd'hui"),
    ).toBeInTheDocument();

    const examsCard = screen.getByTestId('dashboard-exams-card');
    expect(within(examsCard).getByText("Aujourd'hui")).toBeInTheDocument();

    // High yield chapter Cardiovasculaire avec 0 carte due -> mode targeted
    const highYieldCard = screen.getByTestId('dashboard-high-yield-card');
    expect(
      within(highYieldCard).getByText('Cardiovasculaire'),
    ).toBeInTheDocument();
    expect(within(highYieldCard).getByText('Tombé 1×')).toBeInTheDocument();

    const reviewBtn = within(highYieldCard).getByRole('button', {
      name: /Réviser/i,
    });
    await user.click(reviewBtn);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/session');
    });
    const state = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(state.mode).toBe('targeted');
    expect(state.updateFsrs).toBe(false);
    expect(state.subjectId).toBe(subject.id);
    expect(state.returnTo).toBe('/');
    expect(state.cardIds).toEqual([card.id]);
  });

  test("base sans examens ni chapitres haut rendement : affiche les états vides dédiés", async () => {
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S4');
    await createNode(semester.id, 'Anatomie');

    renderDashboard();

    const examsCard = await screen.findByTestId('dashboard-exams-card');
    expect(
      within(examsCard).getByText(/Aucune date d'examen renseignée/i),
    ).toBeInTheDocument();
    const programLinks = within(examsCard).getAllByRole('link', {
      name: /Programme/i,
    });
    expect(programLinks.length).toBeGreaterThanOrEqual(1);
    expect(programLinks[0]).toHaveAttribute('href', '/programme');

    const highYieldCard = screen.getByTestId('dashboard-high-yield-card');
    expect(
      within(highYieldCard).getByText(/Aucun chapitre prioritaire/i),
    ).toBeInTheDocument();
  });
});
