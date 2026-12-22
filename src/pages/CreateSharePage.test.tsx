import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { renderApp } from '../test/renderApp';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('CreateSharePage', () => {
  test('affiche les 5 sous-onglets avec Éditeur rapide actif par défaut et permet de naviguer vers chaque section', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Offline in test')),
    );

    const user = userEvent.setup();
    renderApp('/creer');

    const tabQuick = await screen.findByRole('tab', { name: /éditeur rapide/i });
    const tabAi = screen.getByRole('tab', { name: /import ia/i });
    const tabCsv = screen.getByRole('tab', { name: /import csv/i });
    const tabExport = screen.getByRole('tab', { name: /exporter/i });
    const tabLibrary = screen.getByRole('tab', { name: /bibliothèque/i });

    expect(tabQuick).toHaveAttribute('aria-selected', 'true');
    expect(tabAi).toHaveAttribute('aria-selected', 'false');
    expect(tabCsv).toHaveAttribute('aria-selected', 'false');
    expect(tabExport).toHaveAttribute('aria-selected', 'false');
    expect(tabLibrary).toHaveAttribute('aria-selected', 'false');

    await screen.findByText(/aucun chapitre/i);

    await user.click(tabAi);
    expect(tabAi).toHaveAttribute('aria-selected', 'true');
    expect(
      await screen.findByRole('heading', { name: /prompt ia reviso/i }),
    ).toBeInTheDocument();

    await user.click(tabCsv);
    expect(tabCsv).toHaveAttribute('aria-selected', 'true');
    expect(
      await screen.findByRole('heading', { name: /import tableur/i }),
    ).toBeInTheDocument();

    await user.click(tabExport);
    expect(tabExport).toHaveAttribute('aria-selected', 'true');
    expect(
      await screen.findByRole('heading', { name: /exporter un paquet/i }),
    ).toBeInTheDocument();

    await user.click(tabLibrary);
    expect(tabLibrary).toHaveAttribute('aria-selected', 'true');
    expect(
      await screen.findByRole('heading', { name: /bibliothèque officielle/i }),
    ).toBeInTheDocument();

    await user.click(tabQuick);
    expect(tabQuick).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText(/aucun chapitre/i)).toBeInTheDocument();
  });
});
