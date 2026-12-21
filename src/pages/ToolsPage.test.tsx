import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../db/database';
import { loadDemoData } from '../db/demo';
import { createNode } from '../db/hierarchy';
import { getSettings } from '../db/settings';
import { renderApp } from '../test/renderApp';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

describe('ToolsPage', () => {
  test('sélecteur de thème Clair / Sombre / Système', async () => {
    const user = userEvent.setup();
    renderApp('/outils?tab=settings');

    await screen.findByRole('heading', { name: 'Outils' });
    const darkBtn = screen.getByRole('button', { name: 'Sombre' });
    const lightBtn = screen.getByRole('button', { name: 'Clair' });
    const systemBtn = screen.getByRole('button', { name: 'Système' });

    await user.click(darkBtn);
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(darkBtn).toHaveAttribute('aria-pressed', 'true');
    });
    expect((await getSettings()).theme).toBe('dark');

    await user.click(lightBtn);
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(lightBtn).toHaveAttribute('aria-pressed', 'true');
    });
    expect((await getSettings()).theme).toBe('light');

    await user.click(systemBtn);
    await waitFor(async () => {
      expect((await getSettings()).theme).toBe('system');
      expect(systemBtn).toHaveAttribute('aria-pressed', 'true');
    });
  });

  test("« Retirer l'exemple » visible seulement si l'exemple est chargé, et le retire après confirmation", async () => {
    const user = userEvent.setup();
    const { unmount } = renderApp('/outils?tab=settings');

    await screen.findByRole('heading', { name: 'Outils' });
    expect(
      screen.queryByRole('button', { name: "Retirer l'exemple" }),
    ).not.toBeInTheDocument();
    unmount();

    await loadDemoData();
    const userYear = await createNode(null, 'Mes cours');
    renderApp('/outils?tab=settings');

    const removeBtn = await screen.findByRole('button', {
      name: "Retirer l'exemple",
    });
    await user.click(removeBtn);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        "Retirer les données d'exemple ? Tes propres éléments sont conservés.",
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirmer' }));

    await waitFor(async () => {
      expect((await getSettings()).demoRootIds).toEqual([]);
    });
    expect(await db.hierarchyNodes.get(userYear.id)).toBeDefined();
    expect(await db.hierarchyNodes.count()).toBe(1);
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: "Retirer l'exemple" }),
      ).not.toBeInTheDocument();
    });
  });
});

describe('DashboardPage', () => {
  test('base vide : affiche Accueil et « Charger un exemple »', async () => {
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: 'Accueil' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Charger un exemple' }),
    ).toBeInTheDocument();
  });

  test('base non vide : affiche les blocs du tableau de bord Phase 4', async () => {
    await createNode(null, 'L2');
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: 'Accueil' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Session du jour' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: "Jours d'affilée" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Temps travaillé' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: "Calendrier d'activité" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Examens à venir' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Chapitres prioritaires/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Charger un exemple' }),
    ).not.toBeInTheDocument();
  });
});
