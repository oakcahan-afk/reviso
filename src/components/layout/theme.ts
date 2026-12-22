import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { updateSettings } from '../../db/settings';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { ThemePreference } from '../../types';

const THEME_STORAGE_KEY = 'reviso-theme';
const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';
export const LIGHT_THEME_COLOR = '#ffffff';
export const DARK_THEME_COLOR = '#0a0a0a';

function readStoredTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
  return 'system';
}

function writeStoredTheme(pref: ThemePreference): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function resolveTheme(
  pref: ThemePreference,
  systemDark: boolean,
): 'light' | 'dark' {
  if (pref === 'light') return 'light';
  if (pref === 'dark') return 'dark';
  return systemDark ? 'dark' : 'light';
}

export function applyTheme(resolved: 'light' | 'dark'): void {
  const isDark = resolved === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute(
      'content',
      isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR,
    );
  }
}

export async function setThemePreference(pref: ThemePreference): Promise<void> {
  await updateSettings({ theme: pref });
  writeStoredTheme(pref);
  const systemDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(DARK_MEDIA_QUERY).matches;
  applyTheme(resolveTheme(pref, systemDark));
}

export function useThemeSync(): void {
  const settings = useLiveQuery(() => db.appSettings.get('settings'));
  const systemDark = useMediaQuery(DARK_MEDIA_QUERY);
  const pref: ThemePreference = settings?.theme ?? readStoredTheme();

  useEffect(() => {
    if (settings?.theme) {
      writeStoredTheme(settings.theme);
    }
    applyTheme(resolveTheme(pref, systemDark));
  }, [pref, systemDark, settings?.theme]);
}
