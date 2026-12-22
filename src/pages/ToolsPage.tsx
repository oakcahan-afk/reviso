import { useId, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { BackupReminderBanner } from '../components/backup/BackupReminderBanner';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { setThemePreference } from '../components/layout/theme';
import { BackupStorageCard } from '../components/tools/BackupStorageCard';
import { QuestionsTab } from '../components/tools/QuestionsTab';
import { TagManagerCard } from '../components/tools/TagManagerCard';
import { TimerTab } from '../components/tools/TimerTab';
import { db } from '../db/database';
import { removeDemoData } from '../db/demo';
import { DEFAULT_SETTINGS, updateSettings } from '../db/settings';
import { DEFAULT_OVERDUE_THRESHOLD } from '../engine/fsrs';
import {
  DEFAULT_QCM_GRADING_SCALE,
  validateGradingScale,
} from '../engine/grading';
import { collectActiveSubjects, type NodeIndex } from '../engine/hierarchy';
import { useNodeIndex } from '../hooks/useNodeIndex';
import type {
  AppSettings,
  QcmGradingScale,
  ThemePreference,
} from '../types';

type ToolsTabId = 'questions' | 'timer' | 'settings';

interface ToolsTabDef {
  id: ToolsTabId;
  label: string;
}

const TOOLS_TABS: readonly ToolsTabDef[] = [
  { id: 'questions', label: 'Carnet de questions' },
  { id: 'timer', label: 'Chronomètre' },
  { id: 'settings', label: 'Paramètres' },
];

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
  { value: 'system', label: 'Système' },
];

function parseToolsTab(raw: string | null): ToolsTabId {
  if (raw === 'questions' || raw === 'timer' || raw === 'settings') {
    return raw;
  }
  return 'questions';
}

function parseNumericInput(raw: string): number {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) return Number.NaN;
  return Number(trimmed);
}

function FsrsSettingsCard({
  initialSettings,
  index,
}: {
  initialSettings: AppSettings;
  index: NodeIndex;
}) {
  const headingId = useId();
  const retentionId = useId();
  const globalLimitId = useId();
  const thresholdId = useId();

  const [retention, setRetention] = useState(() =>
    String(initialSettings.fsrsRetention),
  );
  const [dailyLimit, setDailyLimit] = useState(() =>
    String(initialSettings.dailyNewCardLimit),
  );
  const [threshold, setThreshold] = useState(() =>
    String(
      initialSettings.overdueSmoothingThreshold ?? DEFAULT_OVERDUE_THRESHOLD,
    ),
  );
  const [subjectLimits, setSubjectLimits] = useState<Record<string, string>>(
    () => {
      const drafts: Record<string, string> = {};
      for (const [subjectId, limit] of Object.entries(
        initialSettings.subjectNewCardLimits,
      )) {
        drafts[subjectId] = String(limit);
      }
      return drafts;
    },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const activeSubjects = useMemo(
    () => collectActiveSubjects(index),
    [index],
  );

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const rawRetention = parseNumericInput(retention);
    if (
      !Number.isFinite(rawRetention) ||
      rawRetention < 0.7 ||
      rawRetention > 0.97
    ) {
      setError('La rétention cible doit être comprise entre 0,70 et 0,97.');
      setSavedMessage(null);
      return;
    }
    const nextRetention = rawRetention;

    const parsedDailyLimit = parseNumericInput(dailyLimit);
    if (
      !Number.isInteger(parsedDailyLimit) ||
      parsedDailyLimit < 0 ||
      parsedDailyLimit > 500
    ) {
      setError(
        'Le plafond quotidien global doit être un entier entre 0 et 500.',
      );
      setSavedMessage(null);
      return;
    }

    const parsedThreshold = parseNumericInput(threshold);
    if (
      !Number.isInteger(parsedThreshold) ||
      parsedThreshold < 5 ||
      parsedThreshold > 200
    ) {
      setError(
        'Le seuil d’affichage « Lisser mon retard » doit être un entier entre 5 et 200.',
      );
      setSavedMessage(null);
      return;
    }

    const nextSubjectLimits: Record<string, number> = {};
    for (const [subjectId, limit] of Object.entries(
      initialSettings.subjectNewCardLimits,
    )) {
      if (index.byId.has(subjectId)) {
        nextSubjectLimits[subjectId] = limit;
      }
    }

    for (const subject of activeSubjects) {
      const raw = subjectLimits[subject.id] ?? '';
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        delete nextSubjectLimits[subject.id];
        continue;
      }
      const parsed = parseNumericInput(trimmed);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 500) {
        setError(
          `Le plafond pour « ${subject.name} » doit être un entier entre 0 et 500.`,
        );
        setSavedMessage(null);
        return;
      }
      nextSubjectLimits[subject.id] = parsed;
    }

    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      await updateSettings({
        fsrsRetention: nextRetention,
        dailyNewCardLimit: parsedDailyLimit,
        overdueSmoothingThreshold: parsedThreshold,
        subjectNewCardLimits: nextSubjectLimits,
      });
      setRetention(String(nextRetention));
      setSavedMessage('Réglages FSRS enregistrés.');
    } catch {
      setError("Impossible d'enregistrer les réglages FSRS.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      <div className="space-y-0.5">
        <h2
          id={headingId}
          className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
        >
          Répétition espacée (FSRS)
        </h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Paramétrez votre charge quotidienne de nouvelles cartes et votre taux
          de rétention cible.
        </p>
      </div>

      <form
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <label
              htmlFor={retentionId}
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              Rétention cible (0,70 – 0,97)
            </label>
            <input
              id={retentionId}
              type="number"
              step="0.01"
              min="0.70"
              max="0.97"
              value={retention}
              onChange={(event) => {
                setRetention(event.target.value);
                if (error) setError(null);
                if (savedMessage) setSavedMessage(null);
              }}
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor={globalLimitId}
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              Plafond quotidien global (nouvelles cartes)
            </label>
            <input
              id={globalLimitId}
              type="number"
              step="1"
              min="0"
              max="500"
              value={dailyLimit}
              onChange={(event) => {
                setDailyLimit(event.target.value);
                if (error) setError(null);
                if (savedMessage) setSavedMessage(null);
              }}
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor={thresholdId}
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
            >
              Seuil « Lisser mon retard »
            </label>
            <input
              id={thresholdId}
              type="number"
              step="1"
              min="5"
              max="200"
              value={threshold}
              onChange={(event) => {
                setThreshold(event.target.value);
                if (error) setError(null);
                if (savedMessage) setSavedMessage(null);
              }}
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            />
          </div>
        </div>

        {activeSubjects.length > 0 && (
          <div className="space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
            <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Plafonds personnalisés par matière (optionnel)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {activeSubjects.map((subject) => {
                const inputValue = subjectLimits[subject.id] ?? '';
                return (
                  <div
                    key={subject.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50/60 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950/40"
                  >
                    <label
                      htmlFor={`subject-limit-${subject.id}`}
                      className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200"
                    >
                      {subject.color && (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: subject.color }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{subject.name}</span>
                    </label>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        id={`subject-limit-${subject.id}`}
                        type="number"
                        step="1"
                        min="0"
                        max="500"
                        placeholder={dailyLimit || '20'}
                        aria-label={`Plafond nouvelles cartes — ${subject.name}`}
                        value={inputValue}
                        onChange={(event) => {
                          const nextVal = event.target.value;
                          setSubjectLimits((prev) => ({
                            ...prev,
                            [subject.id]: nextVal,
                          }));
                          if (error) setError(null);
                          if (savedMessage) setSavedMessage(null);
                        }}
                        className="w-20 rounded-lg border border-neutral-300 bg-white px-2 py-1 text-right text-xs tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                      />
                      {inputValue.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSubjectLimits((prev) => ({
                              ...prev,
                              [subject.id]: '',
                            }));
                            if (savedMessage) setSavedMessage(null);
                          }}
                          className="rounded px-1.5 py-1 text-[11px] font-medium text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                        >
                          Défaut
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="text-xs font-medium text-red-600 dark:text-red-400"
          >
            {error}
          </p>
        )}

        {savedMessage && (
          <p
            role="status"
            className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            {savedMessage}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            {saving ? 'En cours…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </section>
  );
}

function DefaultGradingScaleCard({
  initialScale,
}: {
  initialScale: QcmGradingScale;
}) {
  const headingId = useId();
  const zeroId = useId();
  const oneId = useId();
  const twoId = useId();
  const threeId = useId();

  const [zeroErrors, setZeroErrors] = useState(() =>
    String(initialScale.zeroErrors),
  );
  const [oneError, setOneError] = useState(() => String(initialScale.oneError));
  const [twoErrors, setTwoErrors] = useState(() =>
    String(initialScale.twoErrors),
  );
  const [threeOrMore, setThreeOrMore] = useState(() =>
    String(initialScale.threeOrMore),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const scale: QcmGradingScale = {
      zeroErrors: parseNumericInput(zeroErrors),
      oneError: parseNumericInput(oneError),
      twoErrors: parseNumericInput(twoErrors),
      threeOrMore: parseNumericInput(threeOrMore),
    };

    const validationError = validateGradingScale(scale);
    if (validationError !== null) {
      setError(validationError);
      setSavedMessage(null);
      return;
    }

    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      await updateSettings({ defaultQcmGradingScale: scale });
      setSavedMessage('Barème QCM par défaut enregistré.');
    } catch {
      setError("Impossible d'enregistrer le barème QCM par défaut.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      await updateSettings({
        defaultQcmGradingScale: DEFAULT_QCM_GRADING_SCALE,
      });
      setZeroErrors(String(DEFAULT_QCM_GRADING_SCALE.zeroErrors));
      setOneError(String(DEFAULT_QCM_GRADING_SCALE.oneError));
      setTwoErrors(String(DEFAULT_QCM_GRADING_SCALE.twoErrors));
      setThreeOrMore(String(DEFAULT_QCM_GRADING_SCALE.threeOrMore));
      setSavedMessage('Valeurs par défaut rétablies.');
    } catch {
      setError('Impossible de rétablir le barème par défaut.');
    } finally {
      setSaving(false);
    }
  };

  const fields = [
    {
      id: zeroId,
      label: '0 faute',
      value: zeroErrors,
      onChange: setZeroErrors,
    },
    { id: oneId, label: '1 faute', value: oneError, onChange: setOneError },
    { id: twoId, label: '2 fautes', value: twoErrors, onChange: setTwoErrors },
    {
      id: threeId,
      label: '3+ fautes',
      value: threeOrMore,
      onChange: setThreeOrMore,
    },
  ];

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      <div className="space-y-0.5">
        <h2
          id={headingId}
          className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
        >
          Barème QCM par défaut
        </h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Notation sur 1 point appliquée aux matières sans barème personnalisé
          (une copie blanche vaut toujours 0).
        </p>
      </div>

      <form
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {fields.map((field) => (
            <div key={field.id} className="space-y-1">
              <label
                htmlFor={field.id}
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                {field.label}
              </label>
              <input
                id={field.id}
                type="number"
                step="any"
                min="0"
                max="1"
                value={field.value}
                onChange={(event) => {
                  field.onChange(event.target.value);
                  if (error) setError(null);
                  if (savedMessage) setSavedMessage(null);
                }}
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums text-neutral-900 focus:border-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-400/40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />
            </div>
          ))}
        </div>

        {error && (
          <p
            role="alert"
            className="text-xs font-medium text-red-600 dark:text-red-400"
          >
            {error}
          </p>
        )}

        {savedMessage && (
          <p
            role="status"
            className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            {savedMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleReset()}
            className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            Rétablir les valeurs par défaut
          </button>

          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-neutral-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            {saving ? 'En cours…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </section>
  );
}

export function ToolsPage() {
  const tabsPrefix = useId();
  const [searchParams, setSearchParams] = useSearchParams();
  const settings = useLiveQuery(
    async () => (await db.appSettings.get('settings')) ?? DEFAULT_SETTINGS,
  );
  const index = useNodeIndex();

  const [themeError, setThemeError] = useState<string | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removingDemo, setRemovingDemo] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const activeTab = parseToolsTab(searchParams.get('tab'));

  const handleSelectTab = (tabId: ToolsTabId) => {
    const next = new URLSearchParams(searchParams);
    if (tabId === 'questions') {
      next.delete('tab');
    } else {
      next.set('tab', tabId);
    }
    setSearchParams(next, { replace: true });
  };

  if (settings === undefined || index === undefined) {
    return (
      <section className="py-8 text-sm text-neutral-500 dark:text-neutral-400">
        Chargement…
      </section>
    );
  }

  const currentTheme: ThemePreference = settings.theme;
  const hasDemoData = settings.demoRootIds.length > 0;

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
    <section className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          Outils
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Carnet de questions, chronomètre et réglages locaux.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Outils"
        className="flex flex-wrap gap-1 border-b border-neutral-200 dark:border-neutral-800"
      >
        {TOOLS_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`${tabsPrefix}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`${tabsPrefix}-panel-${tab.id}`}
              onClick={() => handleSelectTab(tab.id)}
              className={`-mb-px border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 ${
                isActive
                  ? 'border-neutral-900 text-neutral-900 dark:border-neutral-100 dark:text-neutral-100'
                  : 'border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-neutral-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={`${tabsPrefix}-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`${tabsPrefix}-tab-${activeTab}`}
      >
        {activeTab === 'questions' && <QuestionsTab index={index} />}
        {activeTab === 'timer' && <TimerTab index={index} />}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            <BackupReminderBanner />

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

            <FsrsSettingsCard
              initialSettings={settings}
              index={index}
            />

            <DefaultGradingScaleCard
              initialScale={
                settings.defaultQcmGradingScale ?? DEFAULT_QCM_GRADING_SCALE
              }
            />

            <BackupStorageCard settings={settings} />

            <TagManagerCard />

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
