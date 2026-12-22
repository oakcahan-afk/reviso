import { useState, type ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createHashRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { RootLayout } from '../layout/RootLayout';
import { ErrorBoundary } from './ErrorBoundary';

function Bomb({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Erreur de rendu simulée');
  }
  return <p>Contenu sain</p>;
}

function CrashingRoute(): ReactNode {
  throw new Error('Route cassée simulée');
}

function RecoveryHarness({
  onReload,
  onGoHomeSpy,
}: {
  onReload: () => void;
  onGoHomeSpy: () => void;
}) {
  const [shouldThrow, setShouldThrow] = useState(true);
  return (
    <ErrorBoundary
      onReload={onReload}
      onGoHome={() => {
        onGoHomeSpy();
        setShouldThrow(false);
      }}
    >
      <Bomb shouldThrow={shouldThrow} />
    </ErrorBoundary>
  );
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  test("rend ses enfants normalement quand aucune erreur n'est levée", () => {
    render(
      <ErrorBoundary>
        <Bomb shouldThrow={false} />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Contenu sain')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test("intercepte une erreur de rendu, affiche le fallback français avec mention IndexedDB et gère Recharger / Retour à l'accueil", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    const onReload = vi.fn();
    const onGoHomeSpy = vi.fn();

    render(
      <RecoveryHarness onReload={onReload} onGoHomeSpy={onGoHomeSpy} />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: /Une erreur inattendue est survenue/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Vos données locales restent intactes sur cet appareil/i,
      ),
    ).toBeInTheDocument();

    const reloadButton = screen.getByRole('button', {
      name: /Recharger l'application/i,
    });
    await user.click(reloadButton);
    expect(onReload).toHaveBeenCalledTimes(1);

    const homeButton = screen.getByRole('button', {
      name: /Retour à l'accueil/i,
    });
    await user.click(homeButton);
    expect(onGoHomeSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Contenu sain')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test("utilise la navigation par défaut vers #/ quand onGoHome n'est pas fourni", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    window.location.hash = '#/programme';

    render(
      <ErrorBoundary>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /Retour à l'accueil/i }),
    );
    expect(window.location.hash).toBe('#/');
  });

  test("récupère proprement depuis une sous-route en erreur sous createHashRouter + RootLayout au clic sur Retour à l'accueil", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    window.location.hash = '#/broken';

    const router = createHashRouter([
      {
        element: <RootLayout />,
        children: [
          { path: '/', element: <p>Page d&apos;accueil saine</p> },
          { path: 'broken', element: <CrashingRoute /> },
        ],
      },
    ]);

    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: /Une erreur inattendue est survenue/i,
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Retour à l'accueil/i }),
    );

    expect(
      await screen.findByText("Page d'accueil saine"),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#/');
  });
});
