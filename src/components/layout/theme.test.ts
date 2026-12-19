import { getSettings } from '../../db/settings';
import type { ThemePreference } from '../../types';
import { applyTheme, resolveTheme, setThemePreference } from './theme';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

test.each([
  ['light', true, 'light'],
  ['dark', false, 'dark'],
  ['system', true, 'dark'],
  ['system', false, 'light'],
])('resolveTheme(%s, %s) = %s', (p, sys, out) =>
  expect(resolveTheme(p as ThemePreference, sys)).toBe(out),
);

test('applyTheme bascule la classe dark sur html', () => {
  applyTheme('dark');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  applyTheme('light');
  expect(document.documentElement.classList.contains('dark')).toBe(false);
});

test('setThemePreference persiste en base et en localStorage', async () => {
  await setThemePreference('dark');
  expect((await getSettings()).theme).toBe('dark');
  expect(localStorage.getItem('reviso-theme')).toBe('dark');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
});
