import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from '../../test/renderApp';
import { setThemePreference } from './theme';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

test("les 5 onglets sont présents dans l'ordre", () => {
  renderApp('/');
  const nav = screen.getAllByRole('navigation')[0];
  expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual([
    'Accueil',
    'Programme',
    'Entraînement',
    'Créer & Partager',
    'Outils',
  ]);
});

test('cliquer sur Outils affiche la page Outils', async () => {
  const user = userEvent.setup();
  renderApp('/');
  const nav = screen.getAllByRole('navigation')[0];
  await user.click(within(nav).getByRole('link', { name: 'Outils' }));
  expect(
    await screen.findByRole('heading', { name: 'Outils' }),
  ).toBeInTheDocument();
});

test("aucun bouton ni lien d'administration / connexion", () => {
  renderApp('/');
  expect(screen.queryByText(/admin|connexion|se connecter/i)).toBeNull();
});

test("Accueil n'est actif que sur /", () => {
  renderApp('/outils');
  const nav = screen.getAllByRole('navigation')[0];
  const accueilLink = within(nav).getByRole('link', { name: 'Accueil' });
  const outilsLink = within(nav).getByRole('link', { name: 'Outils' });
  expect(accueilLink).not.toHaveAttribute('aria-current', 'page');
  expect(outilsLink).toHaveAttribute('aria-current', 'page');
});

test('le pliage de la barre latérale est persisté dans localStorage', async () => {
  const user = userEvent.setup();
  renderApp('/');
  const toggle = screen.getByRole('button', {
    name: /replier la barre latérale/i,
  });
  await user.click(toggle);
  expect(localStorage.getItem('reviso-sidebar-collapsed')).toBe('true');
  expect(
    screen.getByRole('button', { name: /déplier la barre latérale/i }),
  ).toBeInTheDocument();
});

test('useThemeSync synchronise le thème avec les réglages', async () => {
  renderApp('/');
  await screen.findByRole('heading', { name: 'Accueil' });
  await act(async () => {
    await setThemePreference('dark');
  });
  await waitFor(() => {
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
