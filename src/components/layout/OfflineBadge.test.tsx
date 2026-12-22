import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { OfflineBadge } from './OfflineBadge';

describe('OfflineBadge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('retourne null quand navigator.onLine est true', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    const { container } = render(<OfflineBadge />);

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('affiche le bandeau Mode hors-ligne (role="status") quand navigator.onLine est false', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    render(<OfflineBadge />);

    const status = screen.getByRole('status');
    expect(status).toBeInTheDocument();
    expect(status).toHaveTextContent(
      /Mode hors-ligne — vos révisions et modifications restent enregistrées sur cet appareil\./i,
    );
  });

  test("réagit dynamiquement aux événements window 'offline' puis 'online'", () => {
    let online = true;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);

    render(<OfflineBadge />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() => {
      online = false;
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/Mode hors-ligne/i);

    act(() => {
      online = true;
      window.dispatchEvent(new Event('online'));
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
