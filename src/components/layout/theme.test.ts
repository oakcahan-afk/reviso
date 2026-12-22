import { getSettings } from '../../db/settings';
import type { ThemePreference } from '../../types';
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  applyTheme,
  resolveTheme,
  setThemePreference,
} from './theme';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.head.querySelector('meta[name="theme-color"]')?.remove();
});

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.head.querySelector('meta[name="theme-color"]')?.remove();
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

test('applyTheme synchronise la balise meta theme-color', () => {
  expect(LIGHT_THEME_COLOR).toBe('#ffffff');
  expect(DARK_THEME_COLOR).toBe('#0a0a0a');

  const meta = document.createElement('meta');
  meta.setAttribute('name', 'theme-color');
  meta.setAttribute('content', LIGHT_THEME_COLOR);
  document.head.appendChild(meta);

  applyTheme('dark');
  expect(meta.getAttribute('content')).toBe('#0a0a0a');

  applyTheme('light');
  expect(meta.getAttribute('content')).toBe('#ffffff');
});
