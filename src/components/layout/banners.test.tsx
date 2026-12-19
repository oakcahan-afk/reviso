import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { renderApp } from '../../test/renderApp';
import {
  resetPwaRegisterMock,
  setMockNeedRefresh,
  updateServiceWorkerMock,
} from '../../test/pwaRegisterMock';
import { IosInstallHint, IOS_HINT_DISMISSED_KEY } from './IosInstallHint';
import { UpdateBanner } from './UpdateBanner';

const iphoneUA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';

beforeEach(() => {
  resetPwaRegisterMock();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('UpdateBanner', () => {
  test('ne rend rien par défaut', () => {
    const { container } = render(<UpdateBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  test('UpdateBanner affiche « Nouvelle version disponible » quand needRefresh', async () => {
    const user = userEvent.setup();
    setMockNeedRefresh(true);

    render(<UpdateBanner />);

    expect(screen.getByText('Nouvelle version disponible')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Recharger' });
    await user.click(button);
    expect(updateServiceWorkerMock).toHaveBeenCalledWith(true);
  });

  test('UpdateBanner apparaît sur reviso:db-outdated et recharge au clic', async () => {
    const user = userEvent.setup();
    const reloadSpy = vi.fn();
    vi.stubGlobal('location', {
      ...window.location,
      reload: reloadSpy,
    });

    render(<UpdateBanner />);
    expect(screen.queryByText('Nouvelle version disponible')).toBeNull();

    act(() => {
      window.dispatchEvent(new Event('reviso:db-outdated'));
    });

    expect(screen.getByText('Nouvelle version disponible')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Recharger' });
    await user.click(button);
    expect(reloadSpy).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  test('UpdateBanner est monté dans AppLayout', () => {
    setMockNeedRefresh(true);
    renderApp('/');
    expect(screen.getByText('Nouvelle version disponible')).toBeInTheDocument();
  });
});

describe('IosInstallHint', () => {
  function mockIosSafari() {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: iphoneUA,
    });
    Object.defineProperty(navigator, 'maxTouchPoints', {
      configurable: true,
      value: 5,
    });
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      value: false,
    });
  }

  test('affiche le conseil sur iPhone Safari non installé et sauvegarde le masquage', async () => {
    const user = userEvent.setup();
    mockIosSafari();

    render(<IosInstallHint />);

    expect(
      screen.getByText(
        "Sur iPhone/iPad, installe Reviso pour protéger tes données : touche Partager puis « Sur l'écran d'accueil ».",
      ),
    ).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /fermer|masquer/i });
    await user.click(closeBtn);

    expect(localStorage.getItem(IOS_HINT_DISMISSED_KEY)).toBe('1');
    expect(
      screen.queryByText(/Sur iPhone\/iPad, installe Reviso/i),
    ).toBeNull();
  });

  test("n'apparaît pas si déjà masqué dans localStorage", () => {
    mockIosSafari();
    localStorage.setItem(IOS_HINT_DISMISSED_KEY, '1');

    const { container } = render(<IosInstallHint />);
    expect(container).toBeEmptyDOMElement();
  });
});
