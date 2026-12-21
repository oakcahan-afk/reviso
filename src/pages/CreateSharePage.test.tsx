import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { renderApp } from '../test/renderApp';

describe('CreateSharePage', () => {
  test('affiche les 5 sous-onglets avec Éditeur rapide actif par défaut et placeholders Phase 5', async () => {
    const user = userEvent.setup();
    renderApp('/creer');

    const tabQuick = screen.getByRole('tab', { name: /éditeur rapide/i });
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

    for (const tab of [tabAi, tabCsv, tabExport, tabLibrary]) {
      await user.click(tab);
      expect(tab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText(/disponible en phase 5/i)).toBeInTheDocument();
    }
  });
});
