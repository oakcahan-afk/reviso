import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, test } from 'vitest';
import { createCard } from '../db/cards';
import { createNode } from '../db/hierarchy';
import { DashboardPage } from './DashboardPage';
import type { StudySessionConfig } from '../types';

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

function renderDashboard() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <DashboardPage /> },
      { path: '/session', element: <RouteCapture testId="session-route" /> },
      {
        path: '/entrainement',
        element: <RouteCapture testId="training-route" />,
      },
    ],
    { initialEntries: ['/'] },
  );
  const result = render(<RouterProvider router={router} />);
  return { ...result, router };
}

describe('DashboardPage — Phase 3', () => {
  test('programme non vide : affiche Session du jour avec compteur et le bouton « Tout réviser » navigue vers /session', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const subject = await createNode(semester.id, 'Physiologie');
    const chapter = await createNode(subject.id, 'Cardiovasculaire');

    const card1 = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'Débit cardiaque ?',
      back: 'VES × FC',
      tags: [],
    });
    const card2 = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'Pression artérielle moyenne ?',
      back: '(PAS + 2×PAD)/3',
      tags: [],
    });

    const { router } = renderDashboard();

    expect(
      await screen.findByRole('heading', { name: 'Session du jour' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-daily-total')).toHaveTextContent('2');
    expect(
      screen.getByRole('heading', { name: "Calendrier d'activité" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /entraînement/i }),
    ).toHaveAttribute('href', '/entrainement');

    const reviewAllBtn = screen.getByRole('button', { name: /tout réviser/i });
    expect(reviewAllBtn).toBeEnabled();
    await user.click(reviewAllBtn);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/session');
    });
    const state = JSON.parse(
      screen.getByTestId('session-route-state').textContent ?? 'null',
    ) as StudySessionConfig;
    expect(state.mode).toBe('daily');
    expect(state.updateFsrs).toBe(true);
    expect(state.returnTo).toBe('/');
    expect(state.cardIds).toHaveLength(2);
    expect(new Set(state.cardIds)).toEqual(new Set([card1.id, card2.id]));
  });

  test('programme non vide sans carte à réviser : bouton « Tout réviser » désactivé', async () => {
    await createNode(null, 'L2');
    renderDashboard();

    const reviewAllBtn = await screen.findByRole('button', {
      name: /tout réviser/i,
    });
    expect(reviewAllBtn).toBeDisabled();
  });
});
