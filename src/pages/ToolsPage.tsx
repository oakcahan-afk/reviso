import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { setThemePreference } from '../components/layout/theme';
import { db } from '../db/database';
import { removeDemoData } from '../db/demo';
import { DEFAULT_SETTINGS } from '../db/settings';
import type { ThemePreference } from '../types';

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
  { value: 'system', label: 'Système' },
];

export function ToolsPage() {
  const settings = useLiveQuery(() => db.appSettings.get('settings'));
  const currentTheme: ThemePreference =
    settings?.theme ?? DEFAULT_SETTINGS.theme;
  const hasDemoData = (settings?.demoRootIds.length ?? 0) > 0;

  const [themeError, setThemeError] = useState<string | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removingDemo, setRemovingDemo] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const handleSelectTheme = async (pref: ThemePreference) => {
    setThemeError(null);
    try {
      await setThemePreference(pref);
    } catch {
      setThemeError("Impossible d'enregistrer le thème.");
    }
  };

  const handleRemoveDemo = async () => {
    if (removingDemo) return;
    setRemovingDemo(true);
    setRemoveError(null);
    try {
      await removeDemoData();
      setConfirmRemoveOpen(false);
    } catch {
      setRemoveError("Impossible de retirer les données d'exemple.");
    } finally {
      setRemovingDemo(false);
    }
  };

  return (
    <section className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          Outils
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Réglages et outils locaux.
        </p>
      </header>

      <div className="space-y-6">
        <section className="space-y-3 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Apparence
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Choisissez le thème affiché sur cet appareil.
            </p>
          </div>

          <div
            role="group"
            aria-label="Apparence"
            className="inline-flex rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800/80"
          >
            {THEME_OPTIONS.map((option) => {
              const active = currentTheme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void handleSelectTheme(option.value)}
                  className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                    active
                      ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-100'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {themeError && (
            <p
              role="alert"
              className="text-xs font-medium text-red-600 dark:text-red-400"
            >
              {themeError}
            </p>
          )}
        </section>

        {hasDemoData && (
          <section className="space-y-3 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40">
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                Exemple
              </h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Des données de démonstration sont actuellement chargées.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRemoveError(null);
                setConfirmRemoveOpen(true);
              }}
              className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
            >
              Retirer l&apos;exemple
            </button>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={confirmRemoveOpen}
        title="Retirer l'exemple"
        description="Retirer les données d'exemple ? Tes propres éléments sont conservés."
        confirmLabel="Confirmer"
        cancelLabel="Annuler"
        destructive
        loading={removingDemo}
        error={removeError}
        onConfirm={() => void handleRemoveDemo()}
        onCancel={() => {
          if (!removingDemo) {
            setConfirmRemoveOpen(false);
            setRemoveError(null);
          }
        }}
      />
    </section>
  );
}
